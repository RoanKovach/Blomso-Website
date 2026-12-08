"use client";

/**
 * The /demo/ page's storm player: layout C (controls on the canvas, field cards under it).
 *
 * Every control mirrors the app's (Blomso-OS-Frontend at 5f0c1dd97): the play bar is `src/rx/StormPlayer.jsx` (52 px round Play or Pause,
 * 48 px Restart, the clock words, the scrubber with the rain's end marked, 15x to 120x with 60x to start); the two numbers are
 * `StormPlaybackPanel.jsx`'s tiles; Height stretch is `ElevationStretchControl.jsx`; Fit to view is `RxMapZoom.jsx`'s press. Their words
 * come from the vendored `rxWords` excerpt.
 *
 * The page runs no model. It plays frames the app's own model made (`src/rx/stormSim.js`), stored as static files, one folder per field
 * under `public/demo-fields/`. A new field is a new folder plus its name in `index.json`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  RX_MAP_VIEW_WORDS,
  RX_PAINT_WORDS,
  RX_STORM_WORDS,
  SPEEDS,
  SPEED_START,
  paintWater as paintWaterJs,
  stormClockWords as stormClockWordsJs,
} from "@/vendor/blomso-app/rx/storm-excerpts";
import { rainDropCount } from "@/vendor/blomso-app/elevation3d/elevationRain";
import styles from "./storm-demo.module.css";

// the vendored JavaScript, typed for this file (its `= null` defaults read as `null` to TypeScript)
const paintWater = paintWaterJs as (pair: {
  before: { depthMm: Uint16Array } | null;
  after: { depthMm: Uint16Array } | null;
  mix: number;
  cells: number;
}) => Uint8ClampedArray;
const stormClockWords = stormClockWordsJs as (a: { t: number; stormSeconds: number; atEnd: boolean; endKind: string | null }) => string;

const ROOT = "/demo-fields";
// r1760: every field opens on the run that shows the water moving
const OPEN_ON = { rain: 3, hours: 1 };
const SECONDS_PER_HOUR = 3600;
const RAIN_CHOICES = [1, 3] as const;
const HOUR_CHOICES = [1, 2] as const;

type Tiles = { rainSoFarIn: number; standingAcres: number; deepestIn: number; leftPct: number; movingPct: number | null };
type RunFrame = { t: number; flowScale?: number; tiles: Tiles; end?: string | null };
type RunJson = {
  rainInPerHour: number;
  hours: number;
  frameCount: number;
  settings: { soilGroup?: string; tileDrains?: boolean };
  frames: RunFrame[];
};
type FieldJson = { name: string; state: string; acres: number; runs: { rain: number; hours: number; file: string }[] };
type MeshJson = {
  gridWidth: number;
  gridHeight: number;
  cellSizeM: number;
  zoneIndex: number[];
  picture?: { repeat: number[]; offset: number[] };
};
type FrameData = { depthMm: Uint16Array; flowX: Int8Array; flowY: Int8Array };
type Run = { json: RunJson; frames: FrameData[] };
type Flow = {
  frame: { width: number; height: number; cellM: number; depthMm: Uint16Array; flowX: Int8Array; flowY: Int8Array; flowScale: number };
  rate: number;
} | null;
type StormView = {
  stretch(): { auto: number; factor: number; min: number; max: number };
  setStretch(chosen: number | null): void;
  setWater(rgba: Uint8ClampedArray): void;
  setRain(r: { count: number; falling: boolean }): void;
  setFlow(f: Flow): void;
  fit(): void;
  dispose(): void;
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  return (await res.json()) as T;
}

/** a .gz file, unpacked by the browser; a host that already unpacked it (Content-Encoding) is read as is */
async function getGzip(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status}`);
  const bytes = await res.arrayBuffer();
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** each frame is depthMm (uint16), then flowX and flowY (int8), per cell, end to end */
function splitFrames(buffer: ArrayBuffer, frames: number, cells: number): FrameData[] {
  const per = cells * 4;
  const out: FrameData[] = [];
  for (let i = 0; i < frames && (i + 1) * per <= buffer.byteLength; i += 1) {
    const at = i * per;
    out.push({
      depthMm: new Uint16Array(buffer, at, cells),
      flowX: new Int8Array(buffer, at + 2 * cells, cells),
      flowY: new Int8Array(buffer, at + 3 * cells, cells),
    });
  }
  return out;
}

const oneDecimal = (n: number) => n.toFixed(1);
const wholePct = (n: number) => String(Math.round(n));

function soilWord(group: string | undefined): string {
  const letter = String(group ?? "").trim().charAt(0).toUpperCase();
  return /[A-D]/.test(letter) ? `Soil ${letter}` : "Soil";
}

// how far below the fold the section starts loading `three` and the field data (r1762)
const NEAR_VIEW = "600px 0px";
// the chips a run shows, held invisible until it loads so the line keeps its height
const CHIPS_HELD = ["Soil B", "Tile off", "3 in per hour", "1 hour"];

/**
 * The storm player. Nothing loads until the section comes near view: no `three`, no field data. Until the first run draws,
 * `still` (a picture of the first field's end frame) holds the canvas, and the panels, chips and cards sit at their final size.
 */
export function StormDemo({ still }: { still?: string } = {}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [fieldsLoaded, setFieldsLoaded] = useState(false);
  const [slots, setSlots] = useState(3);
  const [fields, setFields] = useState<{ slug: string; field: FieldJson }[]>([]);
  const [slug, setSlug] = useState<string | null>(null);
  // `slug` names the field the mesh belongs to, so a view is never built from one field's mesh during the switch to another
  const [mesh, setMesh] = useState<{ slug: string; json: MeshJson; z: Float32Array } | null>(null);
  const [choice, setChoice] = useState<{ rain: number; hours: number } | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(SPEED_START);
  const [stretch, setStretch] = useState<{ auto: number; factor: number; min: number; max: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<StormView | null>(null);

  // ---- near view: the one switch that starts every load ----
  useEffect(() => {
    const root = rootRef.current;
    if (!root || near) return;
    if (typeof IntersectionObserver !== "function") {
      setNear(true);
      return;
    }
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setNear(true);
    }, { rootMargin: NEAR_VIEW });
    seen.observe(root);
    return () => seen.disconnect();
  }, [near]);

  // ---- the fields: index.json names the folders, in order ----
  useEffect(() => {
    if (!near) return;
    let live = true;
    (async () => {
      try {
        const index = await getJson<{ fields: string[]; slots?: number }>(`${ROOT}/index.json`);
        const loaded = await Promise.all(index.fields.map(async (s) => ({ slug: s, field: await getJson<FieldJson>(`${ROOT}/${s}/field.json`) })));
        if (!live) return;
        setSlots(Math.max(index.slots ?? 3, loaded.length));
        setFields(loaded);
        setFieldsLoaded(true);
        setSlug(loaded[0]?.slug ?? null);
      } catch {
        if (live) setFailed("The demo fields did not load. Try again later.");
      }
    })();
    return () => {
      live = false;
    };
  }, [near]);

  // the still steps aside once, when the first run has drawn on a live view
  useEffect(() => {
    if (run && stretch && !drawn) setDrawn(true);
  }, [run, stretch, drawn]);

  const field = useMemo(() => fields.find((f) => f.slug === slug)?.field ?? null, [fields, slug]);

  // ---- one field: its mesh and heights ----
  useEffect(() => {
    if (!slug || !field) return;
    let live = true;
    setMesh(null);
    setRun(null);
    setPlaying(false);
    setT(0);
    const first = field.runs.find((r) => r.rain === OPEN_ON.rain && r.hours === OPEN_ON.hours) ?? field.runs[0];
    setChoice(first ? { rain: first.rain, hours: first.hours } : null);
    (async () => {
      try {
        const [json, zBuf] = await Promise.all([
          getJson<MeshJson>(`${ROOT}/${slug}/mesh.json`),
          fetch(`${ROOT}/${slug}/z.bin`).then((r) => {
            if (!r.ok) throw new Error(`${r.status}`);
            return r.arrayBuffer();
          }),
        ]);
        if (live) setMesh({ slug, json, z: new Float32Array(zBuf) });
      } catch {
        if (live) setFailed("This field did not load. Try again later.");
      }
    })();
    return () => {
      live = false;
    };
  }, [slug, field]);

  // ---- the view: `three` loads only here, on this page ----
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !mesh || !slug || mesh.slug !== slug) return;
    let live = true;
    let view: StormView | null = null;
    (async () => {
      try {
        const { createStormView } = await import("./storm-engine");
        if (!live) return;
        view = createStormView(canvas, { mesh: mesh.json, z: mesh.z, pictureUrl: `${ROOT}/${slug}/aerial.webp` }) as StormView;
        viewRef.current = view;
        setStretch(view.stretch());
      } catch {
        if (live) setFailed("This 3D view needs WebGL, which this browser has turned off.");
      }
    })();
    return () => {
      live = false;
      view?.dispose();
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [mesh, slug]);

  // ---- one run ----
  const runFile = useMemo(() => {
    if (!field || !choice) return null;
    return field.runs.find((r) => r.rain === choice.rain && r.hours === choice.hours)?.file ?? null;
  }, [field, choice]);

  useEffect(() => {
    if (!slug || !runFile || !mesh || mesh.slug !== slug) return;
    let live = true;
    setRun(null);
    setPlaying(false);
    setT(0);
    (async () => {
      try {
        const [json, buf] = await Promise.all([getJson<RunJson>(`${ROOT}/${slug}/${runFile}.json`), getGzip(`${ROOT}/${slug}/${runFile}.bin.gz`)]);
        if (!live) return;
        const cells = mesh.json.gridWidth * mesh.json.gridHeight;
        setRun({ json, frames: splitFrames(buf, json.frames.length, cells) });
      } catch {
        if (live) setFailed("This storm did not load. Try again later.");
      }
    })();
    return () => {
      live = false;
    };
  }, [slug, runFile, mesh]);

  const stormSeconds = run ? run.json.hours * SECONDS_PER_HOUR : (choice?.hours ?? 1) * SECONDS_PER_HOUR;
  const endSeconds = run && run.json.frames.length ? run.json.frames[run.json.frames.length - 1].t : stormSeconds;
  const atEnd = Boolean(run) && t >= endSeconds;
  const endKind = run?.json.frames[run.json.frames.length - 1]?.end ?? null;

  // ---- the playhead: speed is a rate only; it stops at the run's end ----
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
      last = now;
      setT((prev) => {
        const next = Math.min(endSeconds, prev + dt * speed);
        if (next >= endSeconds) setPlaying(false);
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, endSeconds]);

  // ---- the frame at t: the latest frame at or before t for the numbers; the two either side for the water ----
  const at = useMemo(() => {
    if (!run) return { index: -1, before: null as FrameData | null, after: null as FrameData | null, mix: 0 };
    const frames = run.json.frames;
    let i = -1;
    while (i + 1 < frames.length && frames[i + 1].t <= t) i += 1;
    const before = i >= 0 ? run.frames[i] ?? null : null;
    const after = run.frames[i + 1] ?? null;
    const t0 = i >= 0 ? frames[i].t : 0;
    const t1 = frames[i + 1]?.t ?? t0;
    const mix = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    return { index: i, before, after: after ?? before, mix };
  }, [run, t]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !mesh) return;
    const cells = mesh.json.gridWidth * mesh.json.gridHeight;
    view.setWater(paintWater({ before: at.before, after: at.after, mix: at.mix, cells }));
  }, [at, mesh, stretch]);

  // RxCanvas.jsx's `flow`: the frame at or before t, moving at the play speed while it plays and not at the end
  const flowRate = playing && !atEnd ? speed : 0;
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !mesh || !run) return;
    const before = at.before;
    const flowScale = run.json.frames[at.index]?.flowScale;
    if (!before || !Number.isFinite(flowScale)) {
      view.setFlow(null);
      return;
    }
    view.setFlow({
      frame: { width: mesh.json.gridWidth, height: mesh.json.gridHeight, cellM: mesh.json.cellSizeM, depthMm: before.depthMm, flowX: before.flowX, flowY: before.flowY, flowScale: Number(flowScale) },
      rate: flowRate,
    });
  }, [at.before, at.index, run, mesh, flowRate, stretch]);

  useEffect(() => {
    viewRef.current?.setRain({ count: rainDropCount(choice?.rain ?? 0), falling: playing && t < stormSeconds });
  }, [choice, playing, t, stormSeconds, stretch]);

  // StormPlaybackPanel's `tilesOf`: the dry field (zeros) before the first frame; a dash only while nothing is loaded
  const tiles = run ? (at.index >= 0 ? run.json.frames[at.index].tiles : { rainSoFarIn: 0, standingAcres: 0, deepestIn: 0, leftPct: 0, movingPct: null }) : null;

  const onMain = useCallback(() => {
    if (!run) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (t >= endSeconds) setT(0);
    setPlaying(true);
  }, [run, playing, t, endSeconds]);

  const onStretch = (value: number) => {
    const view = viewRef.current;
    if (!view) return;
    view.setStretch(value);
    setStretch(view.stretch());
  };

  const words = stormClockWords({ t, stormSeconds, atEnd, endKind });
  const rainEndPct = endSeconds > 0 ? (100 * stormSeconds) / endSeconds : 100;
  const timePct = endSeconds > 0 ? (100 * Math.min(endSeconds, t)) / endSeconds : 0;
  const settings = run?.json.settings;

  const panel = "rounded-xl bg-white/95 shadow-md";
  const seg = "inline-flex min-h-[52px] min-w-[52px] items-center justify-center border-l px-3 text-base font-semibold first:border-l-0";

  return (
    <div ref={rootRef} className={styles.demo}>
      <div className="relative overflow-hidden rounded-2xl border bg-[#1d2a1a]" style={{ borderColor: "var(--board-line)" }}>
        <div className="relative aspect-[4/3] sm:aspect-auto sm:h-[480px] md:h-[600px]">
          {/* a fresh canvas per field: the old view's dispose() drops its WebGL context for good */}
          <canvas
            key={slug ?? "none"}
            ref={canvasRef}
            className={styles.canvas}
            aria-label="The field in 3D. Drag to turn it. Ctrl and scroll, or pinch, to zoom."
            role="img"
          />
          {!drawn && still && !failed ? (
            // eslint-disable-next-line @next/next/no-img-element -- static export, images are unoptimized
            <img src={still} alt="" loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
          ) : null}
          {drawn && !run && !failed ? (
            <p className="absolute inset-0 flex items-center justify-center text-base text-white">Loading the field</p>
          ) : null}
          {/* r1763: the wheel hint, for a mouse only; a phone pinches */}
          <p aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-4 hidden text-center text-base text-white/80 lg:block", styles.mouseOnly)}>
            Ctrl + scroll to zoom
          </p>
          {failed ? <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-base text-white">{failed}</p> : null}
        </div>

        {/* the two numbers, StormPlaybackPanel's tiles; on a phone they sit under the canvas */}
        <div className={cn(panel, "m-3 flex gap-6 px-4 py-3 md:absolute md:left-1 md:top-1")}>
          {[
            [tiles ? oneDecimal(tiles.standingAcres) : "–", tiles ? "ac" : "", RX_STORM_WORDS.standing],
            [tiles ? wholePct(tiles.leftPct) : "–", tiles ? "%" : "", RX_STORM_WORDS.left],
          ].map(([number, unit, label]) => (
            <div key={label} className="flex flex-col gap-0.5">
              <span className="text-base">{label}</span>
              <span className="flex items-baseline gap-1">
                <span className="text-[22px] font-bold leading-tight">{number}</span>
                {unit ? <span className="text-base font-semibold">{unit}</span> : null}
              </span>
            </div>
          ))}
        </div>

        {/* the storm menu, Height stretch and Fit to view */}
        <div className={cn(panel, "m-3 flex flex-col gap-2 p-3 md:absolute md:right-1 md:top-1")}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base">Rain</span>
            <div role="radiogroup" aria-label="Rain per hour" className="flex overflow-hidden rounded-[10px] border" style={{ borderColor: "var(--board-line)" }}>
              {RAIN_CHOICES.map((r) => {
                const has = Boolean(field?.runs.some((x) => x.rain === r && x.hours === (choice?.hours ?? 1)) || field?.runs.some((x) => x.rain === r));
                const on = choice?.rain === r;
                return (
                  <button key={r} type="button" role="radio" aria-checked={on} disabled={!has}
                    onClick={() => {
                      const same = field?.runs.find((x) => x.rain === r && x.hours === choice?.hours) ?? field?.runs.find((x) => x.rain === r);
                      if (same) setChoice({ rain: same.rain, hours: same.hours });
                    }}
                    className={cn(seg, on ? "bg-[var(--board-tint)] text-[var(--board-tintink)]" : "bg-white", "disabled:cursor-not-allowed disabled:opacity-50")}
                    style={{ borderColor: "var(--board-line)" }}>
                    {r} in
                  </button>
                );
              })}
            </div>
            <span className="text-base">per hour, for</span>
            <div role="radiogroup" aria-label="How long" className="flex overflow-hidden rounded-[10px] border" style={{ borderColor: "var(--board-line)" }}>
              {HOUR_CHOICES.map((h) => {
                const has = Boolean(field?.runs.some((x) => x.hours === h && x.rain === choice?.rain));
                const on = choice?.hours === h;
                return (
                  <button key={h} type="button" role="radio" aria-checked={on} disabled={!has}
                    onClick={() => choice && setChoice({ rain: choice.rain, hours: h })}
                    className={cn(seg, on ? "bg-[var(--board-tint)] text-[var(--board-tintink)]" : "bg-white", "disabled:cursor-not-allowed disabled:opacity-50")}
                    style={{ borderColor: "var(--board-line)" }}>
                    {h} h
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="demo-stretch" className="shrink-0 text-base">{RX_MAP_VIEW_WORDS.stretchShown(stretch?.factor)}</label>
            <input
              id="demo-stretch" type="range" min={stretch?.min ?? 1} max={stretch?.max ?? 10} step={1} value={stretch?.factor ?? 1}
              disabled={!stretch} aria-label={RX_MAP_VIEW_WORDS.stretch}
              style={{ ["--rx-pct" as string]: stretch ? `${(100 * (stretch.factor - stretch.min)) / Math.max(1, stretch.max - stretch.min)}%` : "0%" }}
              className={cn(styles.range, "min-w-[120px] flex-1")}
              onChange={(e) => onStretch(Number(e.target.value))}
            />
            <button type="button" onClick={() => viewRef.current?.fit()} disabled={!stretch}
              className="inline-flex min-h-[52px] shrink-0 items-center justify-center rounded-md border bg-white px-3 text-base hover:bg-slate-50"
              style={{ borderColor: "var(--board-line)" }}>
              {RX_PAINT_WORDS.fit}
            </button>
          </div>
        </div>

        {/* the player, StormPlayer's */}
        <div role="group" aria-label={RX_STORM_WORDS.player}
          className={cn(panel, "m-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-base md:absolute md:inset-x-1 md:bottom-1")}>
          <button type="button" disabled={!run} onClick={onMain}
            className="inline-flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full text-white disabled:opacity-50"
            style={{ background: "var(--board-green)" }}>
            {playing ? <Pause aria-hidden className="h-6 w-6" fill="currentColor" /> : <Play aria-hidden className="ml-0.5 h-6 w-6" fill="currentColor" />}
            <span className="sr-only">{playing ? RX_STORM_WORDS.pause : RX_STORM_WORDS.play}</span>
          </button>
          <button type="button" title={RX_STORM_WORDS.restart} aria-disabled={!run}
            onClick={() => {
              if (!run) return;
              setT(0);
              setPlaying(true);
            }}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] border bg-white hover:bg-slate-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            style={{ borderColor: "var(--board-line)" }}>
            <RotateCcw aria-hidden className="h-5 w-5" />
            <span className="sr-only">{RX_STORM_WORDS.restart}</span>
          </button>
          <span className="shrink-0 font-semibold">{run ? words : "–"}</span>
          <div className="relative flex min-w-[160px] flex-1 items-center">
            <input
              type="range" min={0} max={endSeconds} step={1} value={Math.round(t)} disabled={!run}
              aria-label={RX_STORM_WORDS.timeline} aria-valuetext={words}
              style={{ ["--rx-pct" as string]: `${timePct}%` }}
              className={cn(styles.range, "w-full")}
              onChange={(e) => {
                setPlaying(false);
                setT(Number(e.target.value));
              }}
            />
            {rainEndPct < 100 ? (
              <span aria-hidden className="pointer-events-none absolute top-1 h-2 w-0.5 -translate-x-1/2 rounded-full"
                style={{ left: `${rainEndPct}%`, background: "var(--board-muted)" }} />
            ) : null}
          </div>
          <div role="radiogroup" aria-label={RX_STORM_WORDS.speed} className="flex shrink-0 overflow-hidden rounded-[10px] border" style={{ borderColor: "var(--board-line)" }}>
            {SPEEDS.map((x: number) => (
              <button key={x} type="button" role="radio" aria-checked={speed === x} onClick={() => setSpeed(x)}
                className={cn(seg, speed === x ? "bg-[var(--board-tint)] text-[var(--board-tintink)]" : "bg-white hover:bg-slate-50")}
                style={{ borderColor: "var(--board-line)" }}>
                {RX_STORM_WORDS.speedValue(x)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* the line, with this run's own settings */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-base">A model, not a forecast. Soil and tile are settings.</p>
        <ul className={cn("flex flex-wrap gap-2", run ? "" : "invisible")} aria-label="This storm's settings" aria-hidden={run ? undefined : true}>
          {(run ? [soilWord(settings?.soilGroup), settings?.tileDrains ? "Tile on" : "Tile off", `${run.json.rainInPerHour} in per hour`, `${run.json.hours} ${run.json.hours === 1 ? "hour" : "hours"}`] : CHIPS_HELD).map((c) => (
            <li key={c} className="rounded-full px-3 py-1 text-base" style={{ background: "var(--board-tint)", color: "var(--board-tintink)" }}>{c}</li>
          ))}
        </ul>
      </div>

      {/* the fields */}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        {Array.from({ length: slots }, (_, i) => fields[i] ?? null).map((f, i) =>
          f ? (
            <button key={f.slug} type="button" onClick={() => setSlug(f.slug)} aria-pressed={slug === f.slug}
              className={cn("overflow-hidden rounded-2xl border bg-white text-left", slug === f.slug ? "border-[3px]" : "")}
              style={{ borderColor: slug === f.slug ? "var(--board-green)" : "var(--board-line)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static export, images are unoptimized */}
              <img src={`${ROOT}/${f.slug}/aerial.webp`} alt="" className="block h-36 w-full object-cover" loading="lazy" />
              <span className="block px-4 py-3 text-base">
                <b>{f.field.name}</b>{f.field.name.includes(f.field.state) ? "" : ` · ${f.field.state}`} · {f.field.acres} ac
              </span>
            </button>
          ) : !fieldsLoaded ? (
            // held at a field card's size until the fields load
            <div key={`held-${i}`} aria-hidden className={cn("overflow-hidden rounded-2xl border bg-white", i === 0 ? "border-[3px]" : "")}
              style={{ borderColor: i === 0 ? "var(--board-green)" : "var(--board-line)" }}>
              <div className="h-36 w-full" style={{ background: "var(--board-tile)" }} />
              <span className="block px-4 py-3 text-base">&nbsp;</span>
            </div>
          ) : (
            <div key={`soon-${i}`} className="flex min-h-[188px] items-center justify-center rounded-2xl border border-dashed text-base"
              style={{ borderColor: "var(--board-line)", color: "var(--board-muted)" }}>
              Coming soon
            </div>
          ),
        )}
      </div>
    </div>
  );
}
