// Vendored from Blomso-OS-Frontend src/elevation3d/elevationGroundObject.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import * as THREE from "three";
export function rasterFillTexture({ rgba, width, height }) {
    const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = true;
    tex.needsUpdate = true;
    return tex;
}
export function makeGroundMaterial(fillTexture) {
    return new THREE.MeshStandardMaterial({ map: fillTexture ?? null, side: THREE.DoubleSide, flatShading: false });
}
