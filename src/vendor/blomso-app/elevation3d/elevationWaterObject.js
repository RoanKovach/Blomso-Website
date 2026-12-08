// Vendored from Blomso-OS-Frontend src/elevation3d/elevationWaterObject.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import * as THREE from "three";
import { waterOnVertices } from "./elevationRain";
export function makeWaterTexture({ width, height }) {
    const fit = waterOnVertices(width, height);
    if (!fit)
        return null;
    const tex = new THREE.DataTexture(new Uint8ClampedArray(4 * width * height), width, height, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = true;
    tex.repeat.set(fit.repeat[0], fit.repeat[1]);
    tex.offset.set(fit.offset[0], fit.offset[1]);
    tex.needsUpdate = true;
    return tex;
}
