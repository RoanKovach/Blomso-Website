// Vendored from Blomso-OS-Frontend src/elevation3d/elevationRain.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
export const RAIN_DROPS_PER_IN_H = 1000;
export const RAIN_DROPS_MAX = 4000;
export const RAIN_FALL_SECONDS = 1.2;
export function waterOnVertices(width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2)
        return null;
    return { repeat: [(width - 1) / width, (height - 1) / height], offset: [0.5 / width, 0.5 / height] };
}
export function rainDropCount(inPerHour) {
    if (inPerHour === "" || inPerHour == null)
        return 0;
    const rate = Number(inPerHour);
    if (!Number.isFinite(rate) || rate <= 0)
        return 0;
    return Math.min(RAIN_DROPS_MAX, Math.round(rate * RAIN_DROPS_PER_IN_H));
}
export const WATER_FLOOR_MM = 1;
const MM_PER_M = 1000;
export function surfaceZAt(groundZ, depthMm, stretch) {
    return depthMm >= WATER_FLOOR_MM ? groundZ + (depthMm / MM_PER_M) * stretch : groundZ;
}
export function waterSurfaceZ({ groundZ, depthMm, stretch, into = new Float32Array(groundZ.length) }) {
    for (let i = 0; i < groundZ.length; i += 1)
        into[i] = surfaceZAt(groundZ[i], depthMm[i], stretch);
    return into;
}
export function seeded(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export function rainField({ count, widthM, heightM, seed = 1 }) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const phase = new Float32Array(n);
    const next = seeded(seed);
    for (let i = 0; i < n; i += 1) {
        x[i] = (next() - 0.5) * widthM;
        y[i] = (next() - 0.5) * heightM;
        phase[i] = Math.min(next(), 0.999999);
    }
    return { x, y, phase };
}
export function rainDropZ(phase, seconds, zLow, zHigh) {
    const through = (((phase + seconds / RAIN_FALL_SECONDS) % 1) + 1) % 1;
    return zHigh - through * (zHigh - zLow);
}
export function wetTriangles(surface, rgba, into = undefined) {
    const index = into && into.length >= surface.length ? into : new Uint32Array(surface.length);
    const wet = (v) => rgba[4 * v + 3] > 0;
    let count = 0;
    for (let k = 0; k + 2 < surface.length; k += 3) {
        const a = surface[k];
        const b = surface[k + 1];
        const c = surface[k + 2];
        if (wet(a) || wet(b) || wet(c)) {
            index[count] = a;
            index[count + 1] = b;
            index[count + 2] = c;
            count += 3;
        }
    }
    return { index, count };
}
