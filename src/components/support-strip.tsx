import { supporters } from "@/content/supporters";
import type { Supporter, SupporterBand } from "@/content/supporters";
import { cn } from "@/lib/utils";
import styles from "./support-strip.module.css";

const BAND_LABELS: Record<SupporterBand, string> = {
  partners: "Official Partners",
  programs: "Programs",
  ecosystem: "Ecosystem",
};

// Partners band is intentionally not shown on the page (r1902). Its label and
// type key are kept so the Supporter data model and BAND_LABELS stay complete.
const BAND_ORDER: SupporterBand[] = ["programs", "ecosystem"];

/**
 * Copies of the group sequence in the track. The ribbon spans the full
 * viewport, so a single copy can be narrower than the screen; with too few,
 * the content runs out at the right edge before the loop wraps. Four copies
 * keep the strip covered on screens up to three times a copy's width. Must match
 * the divisor in the ribbon keyframes in support-strip.module.css.
 */
const RIBBON_COPIES = 4;

const HEADING_CLASS =
  "text-xs font-semibold uppercase tracking-wide text-muted-foreground";

const LOGO_CLASS = [
  "h-[54px] w-auto max-w-[270px] object-contain sm:h-[66px] sm:max-w-[330px]",
  "grayscale opacity-60 transition-[filter,opacity] duration-200",
  "hover:grayscale-0 hover:opacity-100 focus-within:grayscale-0 focus-within:opacity-100",
].join(" ");

/** Caption under a paired unit: 16px, grey like the strip, wraps and centres. */
const CAPTION_CLASS =
  "max-w-[260px] text-center text-base leading-snug text-muted-foreground sm:max-w-[360px]";

/** Bob durations between 4 and 6 seconds, cycled per logo. */
const BOB_DURATIONS = [4.2, 5.4, 4.7, 5.8, 4.4, 5.1, 6.0];

/**
 * Timing for one logo's bob, keyed by its position in the full list rather
 * than by copy, so a logo and its duplicate always share a phase. That keeps
 * the loop free of vertical jumps when the second copy takes over. Negative
 * delays start each logo mid-cycle, so nothing sits still on load.
 */
function bobTiming(phaseIndex: number) {
  return {
    animationDuration: `${BOB_DURATIONS[phaseIndex % BOB_DURATIONS.length]}s`,
    animationDelay: `-${(phaseIndex * 0.7).toFixed(1)}s`,
  };
}

function logoImage(s: Supporter) {
  return (
    <img
      src={s.logo}
      alt={`${s.name} logo`}
      className={cn(LOGO_CLASS, s.invertOnLight && "invert")}
      loading="lazy"
      draggable={false}
    />
  );
}

function linkLabel(s: Supporter) {
  return s.relationshipLabel
    ? `${s.name}, ${s.relationshipLabel} (opens in a new tab)`
    : `${s.name} (opens in a new tab)`;
}

/** A band renders as units: a lone logo, or a captioned pair of logos. */
type SupporterUnit =
  | { kind: "single"; supporter: Supporter }
  | { kind: "pair"; lead: Supporter; partner: Supporter; caption: string };

/**
 * Group a band's supporters into units. A supporter with `pairWithId` and a
 * `caption` pulls the referenced supporter beside it as one captioned pair; the
 * pulled supporter is not shown again on its own.
 */
function unitsFor(items: Supporter[]): SupporterUnit[] {
  const byId = new Map(items.map((s) => [s.id, s]));
  const pulled = new Set<string>();
  for (const s of items) {
    if (s.pairWithId && s.caption && byId.has(s.pairWithId)) pulled.add(s.pairWithId);
  }
  const units: SupporterUnit[] = [];
  for (const s of items) {
    if (pulled.has(s.id)) continue;
    const partner = s.pairWithId ? byId.get(s.pairWithId) : undefined;
    if (partner && s.caption) {
      units.push({ kind: "pair", lead: s, partner, caption: s.caption });
    } else {
      units.push({ kind: "single", supporter: s });
    }
  }
  return units;
}

/** One logo. The bob sits inside the link, so the link's box stays still. */
function RibbonLogo({
  supporter,
  phaseIndex,
  duplicate,
}: {
  supporter: Supporter;
  phaseIndex: number;
  duplicate: boolean;
}) {
  const bobbing = (
    <span className={styles.bob} style={bobTiming(phaseIndex)}>
      {logoImage(supporter)}
    </span>
  );

  return supporter.href ? (
    <a
      href={supporter.href}
      target="_blank"
      rel="noopener noreferrer"
      className="group shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      aria-label={linkLabel(supporter)}
      tabIndex={duplicate ? -1 : undefined}
    >
      {bobbing}
    </a>
  ) : (
    <span className="shrink-0" aria-label={supporter.ariaLabel}>
      {bobbing}
    </span>
  );
}

/** A unit in the ribbon: one logo, or a captioned pair travelling together. */
function RibbonUnit({
  unit,
  phaseOf,
  duplicate,
}: {
  unit: SupporterUnit;
  phaseOf: (id: string) => number;
  duplicate: boolean;
}) {
  if (unit.kind === "single") {
    return (
      <RibbonLogo
        supporter={unit.supporter}
        phaseIndex={phaseOf(unit.supporter.id)}
        duplicate={duplicate}
      />
    );
  }
  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <div className="flex items-center gap-4 sm:gap-6">
        <RibbonLogo
          supporter={unit.lead}
          phaseIndex={phaseOf(unit.lead.id)}
          duplicate={duplicate}
        />
        <RibbonLogo
          supporter={unit.partner}
          phaseIndex={phaseOf(unit.partner.id)}
          duplicate={duplicate}
        />
      </div>
      <p className={CAPTION_CLASS}>{unit.caption}</p>
    </div>
  );
}

/** A heading with the logos it belongs to, travelling together. */
function RibbonGroup({
  band,
  items,
  phaseOf,
  duplicate,
}: {
  band: SupporterBand;
  items: Supporter[];
  phaseOf: (id: string) => number;
  duplicate: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className={styles.group}>
      <p className={HEADING_CLASS}>{BAND_LABELS[band]}</p>
      <div className={styles.groupLogos}>
        {unitsFor(items).map((unit) => (
          <RibbonUnit
            key={unit.kind === "pair" ? `pair-${unit.lead.id}` : unit.supporter.id}
            unit={unit}
            phaseOf={phaseOf}
            duplicate={duplicate}
          />
        ))}
      </div>
    </div>
  );
}

/** One logo in the static grid: its link, or a labelled span if there is no href. */
function StaticLogo({ supporter }: { supporter: Supporter }) {
  return supporter.href ? (
    <a
      href={supporter.href}
      target="_blank"
      rel="noopener noreferrer"
      className="group shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
      aria-label={linkLabel(supporter)}
    >
      {logoImage(supporter)}
    </a>
  ) : (
    <span className="shrink-0" aria-label={supporter.ariaLabel}>
      {logoImage(supporter)}
    </span>
  );
}

/** The original three-column layout, rendered only when motion is reduced. */
function StaticColumn({
  band,
  items,
}: {
  band: SupporterBand;
  items: Supporter[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex min-w-0 w-full flex-col items-center justify-center gap-4 text-center">
      <p className={HEADING_CLASS}>{BAND_LABELS[band]}</p>
      {/* Top-align so a paired unit's caption hangs under the pair only and
          every logo sits on one even row. */}
      <div className="flex flex-wrap items-start justify-center gap-6">
        {unitsFor(items).map((unit) =>
          unit.kind === "single" ? (
            <StaticLogo key={unit.supporter.id} supporter={unit.supporter} />
          ) : (
            <div
              key={`pair-${unit.lead.id}`}
              className="flex flex-col items-center gap-2"
            >
              <div className="flex flex-wrap items-center justify-center gap-6">
                <StaticLogo supporter={unit.lead} />
                <StaticLogo supporter={unit.partner} />
              </div>
              <p className={CAPTION_CLASS}>{unit.caption}</p>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

/**
 * Trust band: Official Partners, Programs, Ecosystem.
 *
 * Travels as a continuous full-width ribbon, with the pre-existing static grid
 * shown instead when the viewer prefers reduced motion.
 *
 * Placement: homepage, below the hero.
 */
export function SupportStrip() {
  const byBand: Record<SupporterBand, Supporter[]> = {
    partners: supporters.filter((s) => s.band === "partners"),
    programs: supporters.filter((s) => s.band === "programs"),
    ecosystem: supporters.filter((s) => s.band === "ecosystem"),
  };

  const ordered = BAND_ORDER.flatMap((band) => byBand[band]);
  const phaseById = new Map(ordered.map((s, i) => [s.id, i]));
  const phaseOf = (id: string) => phaseById.get(id) ?? 0;

  const copy = (duplicate: boolean) =>
    BAND_ORDER.map((band) => (
      <RibbonGroup
        key={`${duplicate ? "dup" : "main"}-${band}`}
        band={band}
        items={byBand[band]}
        phaseOf={phaseOf}
        duplicate={duplicate}
      />
    ));

  return (
    <section
      aria-label="Programs and ecosystem"
      className="border-y border-border/60 bg-muted/40 py-12"
    >
      {/* Full width: outside the content container, so the ribbon runs edge
          to edge instead of clipping at the container's sides. */}
      <div className={styles.viewport}>
        <div className={styles.track}>
          <div className={styles.trackCopy}>{copy(false)}</div>
          {Array.from({ length: RIBBON_COPIES - 1 }, (_, i) => (
            <div key={i} className={styles.trackCopy} aria-hidden="true">
              {copy(true)}
            </div>
          ))}
        </div>
      </div>

      <div className={cn(styles.staticFallback, "mx-auto max-w-[100rem] px-4 sm:px-6")}>
        {/* One band per row, each full width, so a band's logos sit on one even
            row instead of wrapping in a half-width column. */}
        <div className="flex flex-col items-center gap-10">
          <StaticColumn band="programs" items={byBand.programs} />
          <StaticColumn band="ecosystem" items={byBand.ecosystem} />
        </div>
      </div>
    </section>
  );
}
