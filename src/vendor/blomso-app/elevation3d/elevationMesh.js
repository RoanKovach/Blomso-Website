// Vendored from Blomso-OS-Frontend src/elevation3d/elevationMesh.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
const EMPTY_MESH = Object.freeze({
    vertexCount: 0,
    z: Float32Array.from([]),
    hidden: Uint8Array.from([]),
    colors: Float32Array.from([]),
    widthM: 0,
    heightM: 0,
    reliefM: 0,
    minM: 0,
    maxM: 0,
    baselineM: 0,
    missingCells: 0,
    outsideCells: 0,
    verticalExaggeration: 1,
    autoVerticalExaggeration: 1,
});
function hexToUnitRgb(hex) {
    if (typeof hex !== "string")
        return null;
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m)
        return null;
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const NEUTRAL = [0.62, 0.62, 0.62];
const ELEVATION_OUTSIDE_ZONE_INDEX = -1;
const OUTSIDE = [0.86, 0.85, 0.83];
const ELEVATION_APRON_ZONE_INDEX = -2;
import { resolveElevationExaggeration } from "./elevationExaggeration";
const TARGET_RELIEF_FRACTION = 0.06;
const MAX_EXAGGERATION = 12;
export function resolveVerticalExaggeration({ reliefM = 0, widthM = 0, heightM = 0 } = {}) {
    const relief = Number(reliefM);
    const extent = Math.max(Number(widthM) || 0, Number(heightM) || 0);
    if (!Number.isFinite(relief) || relief <= 0 || extent <= 0)
        return 1;
    const raw = (TARGET_RELIEF_FRACTION * extent) / relief;
    if (!Number.isFinite(raw) || raw <= 1)
        return 1;
    const clamped = Math.min(raw, MAX_EXAGGERATION);
    const nice = clamped >= 2 ? Math.round(clamped) : Math.round(clamped * 2) / 2;
    return Math.max(1, nice);
}
export function describeFieldReliefWithScale(reliefM, verticalExaggeration = 1) {
    const base = describeFieldRelief(reliefM);
    if (base == null)
        return null;
    const x = Number(verticalExaggeration);
    if (!Number.isFinite(x) || x <= 1)
        return `${base} · shown ×1 (true scale)`;
    const shown = Number.isInteger(x) ? String(x) : String(x);
    return `${base} · shown ×${shown}`;
}
export const NO_ELEVATION_ZONES = Object.freeze([]);
const zoneAtBySidecar = new WeakMap();
function zoneAtFor(sidecar) {
    if (!sidecar || typeof sidecar !== "object")
        return null;
    if (zoneAtBySidecar.has(sidecar))
        return zoneAtBySidecar.get(sidecar);
    const zoneIndex = Array.isArray(sidecar.zoneIndex) ? sidecar.zoneIndex : null;
    const gridWidth = Number(sidecar.gridWidth) || 0;
    const meaning = sidecar.zoneIndexMeaning && typeof sidecar.zoneIndexMeaning === "object" ? sidecar.zoneIndexMeaning : null;
    const isField = (code) => code != null && meaning[String(code)] === "field";
    let zoneAt = null;
    if (zoneIndex) {
        const codeFor = (code) => (isField(code) ? 0 : code != null && meaning[String(code)] === "ring" ? ELEVATION_APRON_ZONE_INDEX : ELEVATION_OUTSIDE_ZONE_INDEX);
        zoneAt = meaning ? (col, row) => codeFor(zoneIndex[row * gridWidth + col]) : (col, row) => zoneIndex[row * gridWidth + col];
    }
    zoneAtBySidecar.set(sidecar, zoneAt);
    return zoneAt;
}
export function elevationColourInputs({ sidecar = null, zones = NO_ELEVATION_ZONES, draftGeojson = null, colorForRank = null, terrainClasses = null } = {}) {
    const zoneAt = zoneAtFor(sidecar);
    const isTerrainMesh = Boolean(sidecar?.zoneIndexMeaning && typeof sidecar.zoneIndexMeaning === "object");
    if (!isTerrainMesh)
        return { zones, draftGeojson, colorForRank, zoneAt, leaveOut: false, terrainClasses: null };
    return { zones: NO_ELEVATION_ZONES, draftGeojson: null, colorForRank: null, zoneAt, leaveOut: true, terrainClasses };
}
export function buildElevationMesh({ gridWidth = 0, gridHeight = 0, cellSizeM = 0, z = [], zones = [], zoneAt = null, verticalExaggeration: chosenExaggeration = null, leaveOutOutside = false, } = {}) {
    const w = Number(gridWidth) || 0;
    const h = Number(gridHeight) || 0;
    if (w <= 0 || h <= 0)
        return EMPTY_MESH;
    const count = w * h;
    const outZ = new Float32Array(count);
    const hidden = new Uint8Array(count);
    const outColors = new Float32Array(count * 3);
    const colorByIndex = new Map();
    for (const zone of Array.isArray(zones) ? zones : []) {
        const rgb = hexToUnitRgb(zone?.color);
        if (rgb)
            colorByIndex.set(zone?.index, rgb);
    }
    const zoneAtFn = typeof zoneAt === "function" ? zoneAt : null;
    const readZ = (i) => {
        const raw = Array.isArray(z) ? z[i] : undefined;
        if (raw == null)
            return null;
        const v = Number(raw);
        return Number.isFinite(v) ? v : null;
    };
    let min = Infinity;
    let max = -Infinity;
    let anyInField = false;
    let missingCells = 0;
    let outsideCells = 0;
    for (let row = 0; row < h; row += 1) {
        for (let col = 0; col < w; col += 1) {
            const i = row * w + col;
            const v = readZ(i);
            if (v == null)
                missingCells += 1;
            const zi = zoneAtFn ? zoneAtFn(col, row) : null;
            const outside = zi === ELEVATION_OUTSIDE_ZONE_INDEX;
            if (outside)
                outsideCells += 1;
            if (v == null || outside || zi === ELEVATION_APRON_ZONE_INDEX)
                continue;
            anyInField = true;
            if (v < min)
                min = v;
            if (v > max)
                max = v;
        }
    }
    if (!anyInField && !zoneAtFn) {
        for (let i = 0; i < count; i += 1) {
            const v = readZ(i);
            if (v == null)
                continue;
            if (v < min)
                min = v;
            if (v > max)
                max = v;
        }
        anyInField = Number.isFinite(min);
    }
    const hasReading = anyInField && Number.isFinite(min) && Number.isFinite(max);
    const minM = hasReading ? min : 0;
    const maxM = hasReading ? max : 0;
    let floor = hasReading ? minM : Infinity;
    if (!hasReading) {
        for (let i = 0; i < count; i += 1) {
            const v = readZ(i);
            if (v != null && v < floor)
                floor = v;
        }
        if (!Number.isFinite(floor))
            floor = 0;
    }
    const baselineM = floor;
    const cell = Number(cellSizeM) || 0;
    const widthM = Math.max(0, w - 1) * cell;
    const heightM = Math.max(0, h - 1) * cell;
    const autoVerticalExaggeration = resolveVerticalExaggeration({
        reliefM: maxM - minM,
        widthM,
        heightM,
    });
    const verticalExaggeration = resolveElevationExaggeration({
        chosen: chosenExaggeration,
        auto: autoVerticalExaggeration,
    });
    for (let row = 0; row < h; row += 1) {
        for (let col = 0; col < w; col += 1) {
            const i = row * w + col;
            const v = readZ(i);
            const zi = zoneAtFn ? zoneAtFn(col, row) : null;
            const outside = zi === ELEVATION_OUTSIDE_ZONE_INDEX;
            outZ[i] = outside || v == null ? 0 : (v - baselineM) * verticalExaggeration;
            hidden[i] = leaveOutOutside && (outside || v == null) ? 1 : 0;
            const apron = zi === ELEVATION_APRON_ZONE_INDEX;
            const rgb = outside || apron ? OUTSIDE : (colorByIndex.get(zi) ?? NEUTRAL);
            outColors[i * 3] = rgb[0];
            outColors[i * 3 + 1] = rgb[1];
            outColors[i * 3 + 2] = rgb[2];
        }
    }
    return {
        vertexCount: count,
        z: outZ,
        hidden,
        colors: outColors,
        widthM,
        heightM,
        reliefM: maxM - minM,
        minM,
        maxM,
        baselineM,
        missingCells,
        outsideCells,
        verticalExaggeration,
        autoVerticalExaggeration,
    };
}
export function describeFieldRelief(reliefM) {
    const v = Number(reliefM);
    if (reliefM == null || !Number.isFinite(v))
        return null;
    if (v === 0)
        return "Flat across this field";
    return `${v.toFixed(1)} m across this field`;
}
export const ELEVATION_RENDER_FAILED_MESSAGE = "3D view failed to load";
const NO_ELEVATION_MESSAGE = "No elevation data for this field yet.";
const FETCH_REASON_MESSAGES = Object.freeze({
    checking: "Checking elevation…",
    no_payload: NO_ELEVATION_MESSAGE,
    no_elevation_data: NO_ELEVATION_MESSAGE,
    no_artifact_key: "Elevation needs this zone set's artifacts, which aren't loaded yet.",
    key_field_mismatch: "Elevation is unavailable for this view (artifact/field mismatch).",
    fetch_failed: "Couldn't load elevation for this field.",
    unsupported_schema: "This field's elevation data is in a format this build can't read.",
    array_length_mismatch: "This field's elevation data is inconsistent and wasn't drawn.",
    grid_size_mismatch: "This field's elevation data is inconsistent and wasn't drawn.",
});
const UNKNOWN_REASON_MESSAGE = "Elevation is unavailable for this view.";
export function resolveElevationAvailability({ flagEnabled = false, sidecar = null, failed = false, fetchReason = null, meshState = null, } = {}) {
    if (flagEnabled !== true) {
        return { rendered: false, available: false, reason: "flag_off", message: null, meshState: null };
    }
    const withState = (verdict) => ({ ...verdict, meshState: meshState ?? null });
    if (failed === true) {
        return withState({
            rendered: true,
            available: false,
            reason: "render_failed",
            message: ELEVATION_RENDER_FAILED_MESSAGE,
        });
    }
    const usable = Boolean(sidecar) &&
        Number(sidecar.gridWidth) > 0 &&
        Number(sidecar.gridHeight) > 0 &&
        Array.isArray(sidecar.z) &&
        sidecar.z.length > 0;
    if (!usable) {
        if (fetchReason) {
            return withState({
                rendered: true,
                available: false,
                reason: fetchReason,
                message: FETCH_REASON_MESSAGES[fetchReason] ?? UNKNOWN_REASON_MESSAGE,
            });
        }
        return withState({
            rendered: true,
            available: false,
            reason: "no_elevation_data",
            message: NO_ELEVATION_MESSAGE,
        });
    }
    return withState({ rendered: true, available: true, reason: null, message: null });
}
export function resolveElevationToggleState({ availability = null, elevationVisible = false } = {}) {
    const rendered = availability?.rendered === true;
    const available = availability?.available === true;
    return {
        rendered,
        pressed: rendered && available && elevationVisible === true,
        disabled: !available,
        message: rendered && !available ? (availability?.message ?? null) : null,
        meshState: rendered ? (availability?.meshState ?? null) : null,
    };
}
export function surfaceTriangleIndex(mesh) {
    const w = Number(mesh?.gridWidth) || 0;
    const h = Number(mesh?.gridHeight) || 0;
    const hidden = mesh?.hidden ?? null;
    const out = [];
    const shown = (i) => !hidden || !hidden[i];
    for (let iy = 0; iy < h - 1; iy += 1) {
        for (let ix = 0; ix < w - 1; ix += 1) {
            const a = ix + w * iy;
            const b = ix + w * (iy + 1);
            const c = ix + 1 + w * (iy + 1);
            const d = ix + 1 + w * iy;
            if (shown(a) && shown(b) && shown(d))
                out.push(a, b, d);
            if (shown(b) && shown(c) && shown(d))
                out.push(b, c, d);
        }
    }
    return out;
}
