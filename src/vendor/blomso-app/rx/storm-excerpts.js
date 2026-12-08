// Excerpts vendored from Blomso-OS-Frontend at 5f0c1dd97, one block per origin file.
// Changes: comments removed; only the pieces the demo page uses; the imports they had are replaced by the
// excerpts below. The code of each piece is otherwise the app's, unchanged. The vendored elevation3d modules
// that imported from src/rx (stormSim, stormWater) import these excerpts instead.

// ---- src/rx/rxWords.js (RX_STORM_WORDS, RX_MAP_VIEW_WORDS and RX_PAINT_WORDS, the entries the player and the view use) ----
export const RX_STORM_WORDS = Object.freeze({
    rainSoFar: "Rain so far",
    left: "Left the field",
    standing: "Standing water",
    deepest: "Deepest spot",
    player: "Storm player",
    speed: "Playback speed",
    speedValue: (x) => `${x}x`,
    pause: "Pause",
    play: "Play",
    restart: "Restart",
    timeline: "Storm time",
    rainStopped: (at) => `rain stopped at ${at}`,
    settledAt: (at) => `Settled at ${at}`,
    stillDraining: (after) => `${after} after the rain, still draining`,
    stillMoving: (pct) => `Still moving on the field: ${pct} %`,
});
export const RX_MAP_VIEW_WORDS = Object.freeze({
    stretch: "Height stretch",
    stretchShown: (factor) => (Number.isFinite(Number(factor)) && Number(factor) > 0 ? `Height stretch ${Number(factor)}x` : "Height stretch"),
});
export const RX_PAINT_WORDS = Object.freeze({
    fit: "Fit to view",
});

// ---- src/rx/stormSim.js ----
const STANDING_DEPTH_M = 0.05;
const FLOW_CODE_MAX = 127;
export const isStanding = (depthM) => depthM >= STANDING_DEPTH_M;
export function decodeFlow(code, scale) {
    const k = code / FLOW_CODE_MAX;
    return Math.sign(code) * scale * k * k;
}

// ---- src/rx/stormNumbers.js ----
export const stormWindowSeconds = (stormSeconds) => stormSeconds + Math.min(3 * stormSeconds, 3 * 3600);

// ---- src/rx/StormPlayer.jsx ----
export const SPEEDS = Object.freeze([15, 30, 60, 120]);

// ---- src/rx/useStormPlayback.js ----
export const SPEED_START = 60;

// ---- src/rx/stormWater.js ----
export const WATER_MOVING = Object.freeze([0x5b, 0x9b, 0xd5]);
export const WATER_STANDING = Object.freeze([0x1d, 0x5f, 0xa3]);
const DRAW_FLOOR_MM = 1;
const STANDING_ALPHA = 217;
const MOVING_ALPHA_LOW = 0.25;
const MOVING_ALPHA_SPAN = 0.6;
const MOVING_FULL_MM = 50;
const FLOOR_RAMP_MM = 2;
const FLOOR_RAMP_START = 0.1;
const STANDING_ONLY_START = 0.2;
const STANDING_LINE_MM = 50;
const STANDING_FULL_MM = 70;
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const STANDING_RGB_WORD = LITTLE_ENDIAN
    ? (WATER_STANDING[0] | (WATER_STANDING[1] << 8) | (WATER_STANDING[2] << 16)) >>> 0
    : ((WATER_STANDING[0] << 24) | (WATER_STANDING[1] << 16) | (WATER_STANDING[2] << 8)) >>> 0;
const MM_PER_M = 1000;

export function paintWater({ before = null, after = null, mix = 0, cells, standingOnly = false }) {
    const rgba = new Uint8ClampedArray(4 * cells);
    const b = before?.depthMm ?? null;
    const a = after?.depthMm ?? null;
    const m = Number.isFinite(mix) ? Math.min(1, Math.max(0, mix)) : 0;
    if (standingOnly && cells > 0) new Uint32Array(rgba.buffer).fill(STANDING_RGB_WORD);
    for (let i = 0; i < cells; i += 1) {
        const from = b ? b[i] : 0;
        const to = a ? a[i] : from;
        const mm = from + (to - from) * m;
        const o = 4 * i;
        if (standingOnly) {
            if (!isStanding(mm / MM_PER_M)) continue;
            const deep = Math.min(1, Math.max(0, (mm - STANDING_LINE_MM) / (STANDING_FULL_MM - STANDING_LINE_MM)));
            rgba[o + 3] = Math.round(STANDING_ALPHA * (STANDING_ONLY_START + (1 - STANDING_ONLY_START) * deep));
            continue;
        }
        if (mm < DRAW_FLOOR_MM) continue;
        if (isStanding(mm / MM_PER_M)) {
            rgba[o] = WATER_STANDING[0];
            rgba[o + 1] = WATER_STANDING[1];
            rgba[o + 2] = WATER_STANDING[2];
            rgba[o + 3] = STANDING_ALPHA;
        } else {
            rgba[o] = WATER_MOVING[0];
            rgba[o + 1] = WATER_MOVING[1];
            rgba[o + 2] = WATER_MOVING[2];
            const share = Math.min(1, (mm - DRAW_FLOOR_MM) / (MOVING_FULL_MM - DRAW_FLOOR_MM));
            const fadeIn = Math.min(1, FLOOR_RAMP_START + (1 - FLOOR_RAMP_START) * ((mm - DRAW_FLOOR_MM) / FLOOR_RAMP_MM));
            rgba[o + 3] = Math.round(255 * (MOVING_ALPHA_LOW + MOVING_ALPHA_SPAN * share) * fadeIn);
        }
    }
    return rgba;
}

function durationWords(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) / 60));
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h && m) return `${h} h ${m} min`;
    return h ? `${h} h` : `${m} min`;
}

export function stormTimeWords(t, stormSeconds) {
    return `${durationWords(t)} of ${durationWords(stormSeconds)}`;
}

export function stormClockWords({ t, stormSeconds, atEnd = false, endKind = null }) {
    if (atEnd && endKind === "settled") return RX_STORM_WORDS.settledAt(durationWords(t));
    if (atEnd && endKind === "cap") return RX_STORM_WORDS.stillDraining(durationWords(t - stormSeconds));
    if (t <= stormSeconds) return stormTimeWords(t, stormSeconds);
    return `${durationWords(t)} · ${RX_STORM_WORDS.rainStopped(durationWords(stormSeconds))}`;
}
