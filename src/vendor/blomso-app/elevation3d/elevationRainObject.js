// Vendored from Blomso-OS-Frontend src/elevation3d/elevationRainObject.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import * as THREE from "three";
import { rainDropZ } from "./elevationRain";
export function makeRainDrops({ field, zLow, zHigh, colour }) {
    const positions = new Float32Array(3 * field.x.length);
    for (let i = 0; i < field.x.length; i += 1) {
        positions[3 * i] = field.x[i];
        positions[3 * i + 1] = field.y[i];
        positions[3 * i + 2] = rainDropZ(field.phase[i], 0, zLow, zHigh);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({ color: colour, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false });
    return new THREE.Points(geometry, material);
}
