// Vendored from Blomso-OS-Frontend src/elevation3d/elevationOrbit.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
export const ORBIT_LIMITS = Object.freeze({
    minPhi: 0.12,
    maxPhi: Math.PI / 2 - 0.02,
    minRadiusFactor: 0.25,
    maxRadiusFactor: 3.5,
    dragTurnsPerViewport: Math.PI * 1.5,
    zoomPerNotch: 0.88,
});
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
export function sphericalFromPosition(position, target = { x: 0, y: 0, z: 0 }) {
    const dx = num(position?.x) - num(target?.x);
    const dy = num(position?.y) - num(target?.y);
    const dz = num(position?.z) - num(target?.z);
    const radius = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    return {
        radius,
        theta: Math.atan2(dy, dx),
        phi: Math.asin(clamp(dz / radius, -1, 1)),
    };
}
export function positionFromSpherical(spherical, target = { x: 0, y: 0, z: 0 }) {
    const r = num(spherical?.radius, 1);
    const theta = num(spherical?.theta);
    const phi = num(spherical?.phi);
    const horizontal = Math.cos(phi) * r;
    return {
        x: num(target?.x) + Math.cos(theta) * horizontal,
        y: num(target?.y) + Math.sin(theta) * horizontal,
        z: num(target?.z) + Math.sin(phi) * r,
    };
}
export function applyOrbitDrag({ spherical, dxPx = 0, dyPx = 0, viewportPx = 1 }) {
    const span = Math.max(1, num(viewportPx, 1));
    const perPx = ORBIT_LIMITS.dragTurnsPerViewport / span;
    const theta = num(spherical?.theta) - num(dxPx) * perPx;
    const phi = num(spherical?.phi) + num(dyPx) * perPx;
    const TWO_PI = Math.PI * 2;
    return {
        radius: num(spherical?.radius, 1),
        theta: theta % TWO_PI,
        phi: clamp(phi, ORBIT_LIMITS.minPhi, ORBIT_LIMITS.maxPhi),
    };
}
export function applyOrbitZoom({ spherical, deltaY = 0, span = 1 }) {
    const extent = Math.max(1, num(span, 1));
    const notches = num(deltaY) / 100;
    const factor = Math.pow(ORBIT_LIMITS.zoomPerNotch, -notches);
    const radius = clamp(num(spherical?.radius, 1) * factor, extent * ORBIT_LIMITS.minRadiusFactor, extent * ORBIT_LIMITS.maxRadiusFactor);
    return { radius, theta: num(spherical?.theta), phi: num(spherical?.phi) };
}
export function applyOrbitPan({ target, theta = 0, radius = 1, dxPx = 0, dyPx = 0, viewportPx = 1, span = 1 }) {
    const perPx = Math.max(0, num(radius, 1)) / Math.max(1, num(viewportPx, 1));
    const t = num(theta);
    const [rightX, rightY] = [-Math.sin(t), Math.cos(t)];
    const [sideX, sideY] = [Math.cos(t), Math.sin(t)];
    const dx = num(dxPx);
    const dy = num(dyPx);
    const half = Math.max(0.5, num(span, 1)) / 2;
    return {
        x: clamp(num(target?.x) + (-rightX * dx + sideX * dy) * perPx, -half, half),
        y: clamp(num(target?.y) + (-rightY * dx + sideY * dy) * perPx, -half, half),
        z: num(target?.z),
    };
}
