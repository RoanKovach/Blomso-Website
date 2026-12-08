// Vendored from Blomso-OS-Frontend src/elevation3d/elevationExaggeration.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
const ELEVATION_EXAGGERATION_MIN = 1;
const ELEVATION_EXAGGERATION_MAX = 10;
export const ELEVATION_EXAGGERATION_STEP = 1;
const ELEVATION_EXAGGERATION_TOP_TIMES_AUTO = 3;
export function resolveElevationExaggerationRange({ auto = null } = {}) {
    const autoFactor = Number(auto);
    const reach = Number.isFinite(autoFactor) && autoFactor > 0 ? Math.ceil(ELEVATION_EXAGGERATION_TOP_TIMES_AUTO * autoFactor) : ELEVATION_EXAGGERATION_MIN;
    const max = Math.max(ELEVATION_EXAGGERATION_MAX, reach);
    const steps = [];
    for (let v = ELEVATION_EXAGGERATION_MIN; v <= max; v += ELEVATION_EXAGGERATION_STEP)
        steps.push(v);
    return { min: ELEVATION_EXAGGERATION_MIN, max, steps };
}
export function resolveElevationFramingFactor({ auto = null } = {}) {
    const autoFactor = Number(auto);
    const base = Number.isFinite(autoFactor) && autoFactor > 0 ? autoFactor : ELEVATION_EXAGGERATION_MIN;
    return ELEVATION_EXAGGERATION_TOP_TIMES_AUTO * base;
}
export function resolveElevationExaggeration({ chosen = null, auto = null } = {}) {
    const autoFactor = Number(auto);
    const fallback = Number.isFinite(autoFactor) && autoFactor > 0 ? autoFactor : ELEVATION_EXAGGERATION_MIN;
    if (chosen == null)
        return fallback;
    const numeric = typeof chosen === "number" || (typeof chosen === "string" && chosen.trim() !== "");
    const picked = numeric ? Number(chosen) : NaN;
    if (!Number.isFinite(picked))
        return fallback;
    const stepped = Math.round(picked / ELEVATION_EXAGGERATION_STEP) * ELEVATION_EXAGGERATION_STEP;
    const { min, max } = resolveElevationExaggerationRange({ auto });
    return Math.min(max, Math.max(min, stepped));
}
export function resolveElevationExaggerationControlValue({ chosen = null, auto = null } = {}) {
    return resolveElevationExaggeration({ chosen: chosen ?? auto, auto });
}
