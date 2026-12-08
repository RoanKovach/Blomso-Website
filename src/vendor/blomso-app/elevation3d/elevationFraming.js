// Vendored from Blomso-OS-Frontend src/elevation3d/elevationFraming.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import { resolveElevationFramingFactor } from "./elevationExaggeration";
const FOV_DEG = 45;
const MARGIN = 0.08;
const DIRECTION = (() => {
    const v = [0, -0.9, 0.6];
    const n = Math.hypot(...v);
    return v.map((c) => c / n);
})();
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
    const n = Math.hypot(...a) || 1;
    return a.map((c) => c / n);
};
function worstAt(distance, corners, tanHalf, aspect) {
    const pos = DIRECTION.map((c) => c * distance);
    const forward = unit(sub([0, 0, 0], pos));
    const right = unit(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    let worst = 0;
    for (const p of corners) {
        const v = sub(p, pos);
        const depth = dot(v, forward);
        if (depth <= 0)
            return Infinity;
        const x = dot(v, right) / depth / (tanHalf * aspect);
        const y = dot(v, up) / depth / tanHalf;
        worst = Math.max(worst, Math.abs(x), Math.abs(y));
    }
    return worst;
}
export function framingFor({ widthM, heightM, topM = 0, bottomM = 0, aspect = 1, fovDeg = FOV_DEG, margin = MARGIN } = {}) {
    const w = Math.max(Number(widthM) || 0, 1);
    const h = Math.max(Number(heightM) || 0, 1);
    const top = Number.isFinite(Number(topM)) ? Number(topM) : 0;
    const bottom = Number.isFinite(Number(bottomM)) ? Number(bottomM) : 0;
    const a = Number(aspect) > 0 ? Number(aspect) : 1;
    const tanHalf = Math.tan(((Number(fovDeg) || FOV_DEG) * Math.PI) / 360);
    const target = 1 - (Number.isFinite(margin) ? margin : MARGIN);
    const corners = [];
    for (const x of [-w / 2, w / 2])
        for (const y of [-h / 2, h / 2])
            for (const z of [bottom, top])
                corners.push([x, y, z]);
    let lo = 0.01;
    let hi = Math.max(w, h, Math.abs(top), Math.abs(bottom), 1) * 4;
    while (worstAt(hi, corners, tanHalf, a) > target)
        hi *= 2;
    for (let k = 0; k < 60; k += 1) {
        const mid = (lo + hi) / 2;
        if (worstAt(mid, corners, tanHalf, a) > target)
            lo = mid;
        else
            hi = mid;
    }
    const span = Math.max(w, h, 1);
    return {
        position: DIRECTION.map((c) => c * hi),
        fov: Number(fovDeg) || FOV_DEG,
        near: 0.1,
        far: Math.max(span * 20, hi * 4),
        distance: hi,
    };
}
export function framingForMesh({ mesh, aspect = 1 } = {}) {
    let top = 0;
    let bottom = 0;
    const z = mesh?.z ?? [];
    for (let i = 0; i < z.length; i += 1) {
        if (mesh.hidden && mesh.hidden[i])
            continue;
        if (z[i] > top)
            top = z[i];
        if (z[i] < bottom)
            bottom = z[i];
    }
    const drawn = Number(mesh?.verticalExaggeration) > 0 ? Number(mesh.verticalExaggeration) : 1;
    const frameFactor = resolveElevationFramingFactor({ auto: mesh?.autoVerticalExaggeration ?? null });
    const scale = frameFactor / drawn;
    return framingFor({ widthM: mesh?.widthM, heightM: mesh?.heightM, topM: top * scale, bottomM: bottom * scale, aspect });
}
