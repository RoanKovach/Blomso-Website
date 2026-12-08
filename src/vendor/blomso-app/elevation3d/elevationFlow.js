// Vendored from Blomso-OS-Frontend src/elevation3d/elevationFlow.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import { WATER_FLOOR_MM, seeded, surfaceZAt } from "./elevationRain";
import { decodeFlow } from "../rx/storm-excerpts";
import { TRAIL_STEP_SECONDS } from "./elevationTrail";
export const FLOW_DRAW_FLOOR_MM = WATER_FLOOR_MM;
const MM_PER_M = 1000;
const SUB_STEP_CELLS = 0.5;
const SUB_STEPS_MAX = 64;
const JITTER = 0.45;
export const FLOW_COAST_SECONDS = 2 * TRAIL_STEP_SECONDS;
function wetCellsOf(tracers, frame) {
    if (tracers.wetFor !== frame.depthMm) {
        const wet = [];
        const upTo = [];
        let total = 0;
        for (let i = 0; i < frame.depthMm.length; i += 1) {
            const weight = Math.hypot(decodeFlow(frame.flowX[i], frame.flowScale), decodeFlow(frame.flowY[i], frame.flowScale));
            if (frame.depthMm[i] < FLOW_DRAW_FLOOR_MM || !(weight > 0))
                continue;
            total += weight;
            wet.push(i);
            upTo.push(total);
        }
        tracers.wet = wet;
        tracers.upTo = upTo;
        tracers.wetFor = frame.depthMm;
    }
    return tracers.wet;
}
function placeOnWet(tracers, k, frame) {
    const wet = wetCellsOf(tracers, frame);
    const { upTo } = tracers;
    const pick = tracers.next() * upTo[upTo.length - 1];
    let lo = 0;
    let hi = upTo.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (upTo[mid] > pick)
            hi = mid;
        else
            lo = mid + 1;
    }
    const i = wet[lo];
    tracers.col[k] = (i % frame.width) + (tracers.next() * 2 - 1) * JITTER;
    tracers.row[k] = Math.floor(i / frame.width) + (tracers.next() * 2 - 1) * JITTER;
}
const cellAt = (frame, col, row) => {
    const c = Math.round(col);
    const r = Math.round(row);
    return c >= 0 && r >= 0 && c < frame.width && r < frame.height ? r * frame.width + c : -1;
};
export function seedFlowTracers({ count, frame, seed = 7 }) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    const tracers = {
        col: new Float64Array(n), row: new Float64Array(n), restarted: new Uint8Array(n), live: 0, next: seeded(seed), wet: [], upTo: [], wetFor: null,
        coast: new Float64Array(n), cu: new Float64Array(n), cv: new Float64Array(n), cz: new Float64Array(n),
    };
    if (!wetCellsOf(tracers, frame).length)
        return tracers;
    for (let k = 0; k < n; k += 1)
        placeOnWet(tracers, k, frame);
    tracers.live = n;
    return tracers;
}
export function stepFlowTracers(tracers, frame, stormSeconds, { hidden = null } = {}) {
    tracers.restarted.fill(0);
    const seconds = Number(stormSeconds);
    if (!(seconds > 0))
        return tracers;
    const wet = wetCellsOf(tracers, frame);
    if (!wet.length) {
        tracers.live = 0;
        return tracers;
    }
    tracers.live = tracers.col.length;
    const perCell = 1 / frame.cellM;
    const leaves = (i) => i < 0 || Boolean(hidden?.[i]);
    for (let k = 0; k < tracers.live; k += 1) {
        let left = seconds;
        for (let s = 0; s < SUB_STEPS_MAX && left > 0; s += 1) {
            if (tracers.coast[k] > 0) {
                const dt = Math.min(left, tracers.coast[k]);
                tracers.col[k] += tracers.cu[k] * dt;
                tracers.row[k] += tracers.cv[k] * dt;
                tracers.coast[k] -= dt;
                left -= dt;
                if (tracers.coast[k] <= 0) {
                    tracers.coast[k] = -1;
                    break;
                }
                continue;
            }
            const i = cellAt(frame, tracers.col[k], tracers.row[k]);
            if (i < 0 || frame.depthMm[i] < FLOW_DRAW_FLOOR_MM)
                break;
            const h = frame.depthMm[i] / MM_PER_M;
            const u = (decodeFlow(frame.flowX[i], frame.flowScale) * perCell) / h;
            const v = (decodeFlow(frame.flowY[i], frame.flowScale) * perCell) / h;
            const speed = Math.max(Math.abs(u), Math.abs(v));
            const dt = speed > 0 ? Math.min(left, SUB_STEP_CELLS / speed) : left;
            tracers.col[k] += u * dt;
            tracers.row[k] += v * dt;
            left -= dt;
            const next = cellAt(frame, tracers.col[k], tracers.row[k]);
            if (leaves(next) && speed > 0) {
                tracers.coast[k] = FLOW_COAST_SECONDS;
                tracers.cu[k] = u;
                tracers.cv[k] = v;
            }
        }
        if (tracers.coast[k] > 0)
            continue;
        const i = cellAt(frame, tracers.col[k], tracers.row[k]);
        if (tracers.coast[k] < 0 || i < 0 || frame.depthMm[i] < FLOW_DRAW_FLOOR_MM) {
            tracers.coast[k] = 0;
            placeOnWet(tracers, k, frame);
            tracers.restarted[k] = 1;
        }
    }
    return tracers;
}
export function flowTracerPositions(tracers, { mesh, frame, liftM, stretch = 1 }, into = new Float64Array(3 * tracers.col.length)) {
    const w = mesh.gridWidth;
    const h = mesh.gridHeight;
    const dx = mesh.widthM / Math.max(1, w - 1);
    const dy = mesh.heightM / Math.max(1, h - 1);
    const zAt = (c, r) => Number(mesh.z[r * w + c]) || 0;
    for (let k = 0; k < tracers.live; k += 1) {
        if (tracers.coast?.[k] > 0) {
            into[3 * k] = -mesh.widthM / 2 + tracers.col[k] * dx;
            into[3 * k + 1] = mesh.heightM / 2 - tracers.row[k] * dy;
            into[3 * k + 2] = tracers.cz[k];
            continue;
        }
        const col = Math.min(w - 1, Math.max(0, tracers.col[k]));
        const row = Math.min(h - 1, Math.max(0, tracers.row[k]));
        const c0 = Math.min(w - 2, Math.floor(col));
        const r0 = Math.min(h - 2, Math.floor(row));
        const fc = col - c0;
        const fr = row - r0;
        const ground = (zAt(c0, r0) * (1 - fc) + zAt(c0 + 1, r0) * fc) * (1 - fr) + (zAt(c0, r0 + 1) * (1 - fc) + zAt(c0 + 1, r0 + 1) * fc) * fr;
        const i = Math.round(row) * w + Math.round(col);
        into[3 * k] = -mesh.widthM / 2 + col * dx;
        into[3 * k + 1] = mesh.heightM / 2 - row * dy;
        into[3 * k + 2] = surfaceZAt(ground, frame.depthMm[i] || 0, stretch) + liftM;
        if (tracers.cz)
            tracers.cz[k] = into[3 * k + 2];
    }
    return into;
}
