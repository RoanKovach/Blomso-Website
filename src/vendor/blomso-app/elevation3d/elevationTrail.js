// Vendored from Blomso-OS-Frontend src/elevation3d/elevationTrail.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import { WATER_MOVING } from "../rx/storm-excerpts";
export const TRAIL_COUNT = 8000;
export const TRAIL_SLOTS = 16;
export const TRAIL_STEP_SECONDS = 20;
export function createTrailRing({ count, slots }) {
    return {
        count,
        slots,
        head: -1,
        tick: 0,
        carry: 0,
        born: new Float32Array(count).fill(1),
        positions: new Float32Array(2 * slots * count * 3),
    };
}
export function advanceTrailClock(ring, stormSeconds, step = TRAIL_STEP_SECONDS) {
    const seconds = Number(stormSeconds);
    if (!(seconds > 0))
        return false;
    ring.carry += seconds;
    if (ring.carry < step)
        return false;
    ring.carry %= step;
    return true;
}
export function pushTrailHeads(ring, xyz, restarted, advance = true) {
    if (advance || ring.head < 0) {
        ring.head = (ring.head + 1) % ring.slots;
        ring.tick += 1;
    }
    for (let t = 0; t < ring.count; t += 1)
        if (restarted[t])
            ring.born[t] = ring.tick;
    const block = ring.count * 3;
    const a = ring.head * block;
    const b = ring.slots * block + a;
    ring.positions.set(xyz.subarray(0, block), a);
    ring.positions.set(xyz.subarray(0, block), b);
    return [
        { start: a, count: block },
        { start: b, count: block },
    ];
}
export const trailAge = (ring, slot) => (((ring.head - slot) % ring.slots) + ring.slots) % ring.slots;
export function trailSegmentDrawn(ring, t, s) {
    const older = trailAge(ring, s);
    const newer = trailAge(ring, (s + 1) % ring.slots);
    return older === newer + 1 && older <= ring.tick - ring.born[t];
}
export function trailFade(age, slots) {
    const k = age / (slots - 1);
    const [r, g, b] = WATER_MOVING.map((v) => v / 255);
    return [1 + (r - 1) * k, 1 + (g - 1) * k, 1 + (b - 1) * k, 1 - k];
}
export function trailWitness({ ring, live, frame }) {
    const tails = [];
    let drawnSegments = 0;
    for (let t = 0; t < live; t += 1) {
        let length = 0;
        for (let s = 0; s < ring.slots; s += 1) {
            if (!trailSegmentDrawn(ring, t, s))
                continue;
            drawnSegments += 1;
            const a = 3 * (s * ring.count + t);
            const b = 3 * (((s + 1) % ring.slots) * ring.count + t);
            const p = ring.positions;
            length += Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
        }
        tails.push(length);
    }
    tails.sort((x, y) => x - y);
    let wetCells = 0;
    let still = 0;
    for (let i = 0; i < frame.depthMm.length; i += 1) {
        if (frame.depthMm[i] < 1)
            continue;
        wetCells += 1;
        if (frame.flowX[i] === 0 && frame.flowY[i] === 0)
            still += 1;
    }
    return {
        live,
        drawnSegments,
        medianTailM: tails.length ? tails[Math.floor((tails.length - 1) / 2)] : 0,
        wetCells,
        zeroFlowShare: wetCells ? still / wetCells : null,
    };
}
export function exposeTrailWitness(read, allowed) {
    if (!allowed || typeof window === "undefined")
        return () => { };
    window.__rxTrails = { read };
    return () => {
        if (window.__rxTrails?.read === read)
            delete window.__rxTrails;
    };
}
