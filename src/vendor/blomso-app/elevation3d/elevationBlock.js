// Vendored from Blomso-OS-Frontend src/elevation3d/elevationBlock.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import * as THREE from "three";
import { surfaceTriangleIndex } from "./elevationMesh";
const RIM_EASE_PASSES = 4;
const BLOCK_DEPTH_SHARE = 0.04;
export const BLOCK_SIDE_COLOUR = "#7a5c3e";
function rimEdges(index) {
    let span = 1;
    for (let k = 0; k < index.length; k += 1)
        if (index[k] >= span)
            span = index[k] + 1;
    const seen = new Map();
    for (let k = 0; k + 2 < index.length; k += 3) {
        for (let e = 0; e < 3; e += 1) {
            const a = index[k + e];
            const b = index[k + ((e + 1) % 3)];
            const key = a < b ? a * span + b : b * span + a;
            seen.set(key, seen.has(key) ? null : a * span + b);
        }
    }
    const out = [];
    for (const v of seen.values())
        if (v !== null)
            out.push([Math.floor(v / span), v % span]);
    return out;
}
function easeRim(pos, edges, halfCell) {
    const next = new Map();
    const prev = new Map();
    const fans = new Map();
    for (const [a, b] of edges) {
        fans.set(a, (fans.get(a) ?? 0) + 1);
        fans.set(b, (fans.get(b) ?? 0) + 1);
        next.set(a, b);
        prev.set(b, a);
    }
    const movable = [...fans].filter(([v, n]) => n === 2 && next.has(v) && prev.has(v)).map(([v]) => v);
    const home = new Map(movable.map((v) => [v, [pos.getX(v), pos.getY(v)]]));
    for (let pass = 0; pass < RIM_EASE_PASSES; pass += 1) {
        const xy = movable.map((v) => {
            const p = prev.get(v);
            const n = next.get(v);
            const [hx, hy] = home.get(v);
            let x = (pos.getX(p) + 2 * pos.getX(v) + pos.getX(n)) / 4;
            let y = (pos.getY(p) + 2 * pos.getY(v) + pos.getY(n)) / 4;
            const away = Math.hypot(x - hx, y - hy);
            if (away > halfCell) {
                x = hx + ((x - hx) * halfCell) / away;
                y = hy + ((y - hy) * halfCell) / away;
            }
            return [x, y];
        });
        movable.forEach((v, i) => pos.setXY(v, xy[i][0], xy[i][1]));
    }
}
function skirtOf(pos, edges, baseZ) {
    const out = new Float32Array(edges.length * 18);
    let o = 0;
    const put = (x, y, z) => {
        out[o] = x;
        out[o + 1] = y;
        out[o + 2] = z;
        o += 3;
    };
    for (const [a, b] of edges) {
        const [ax, ay, az, bx, by, bz] = [pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b)];
        put(ax, ay, az);
        put(ax, ay, baseZ);
        put(bx, by, baseZ);
        put(ax, ay, az);
        put(bx, by, baseZ);
        put(bx, by, bz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(out, 3));
    g.computeVertexNormals();
    return g;
}
export function buildGroundGeometry(mesh) {
    const g = new THREE.PlaneGeometry(mesh.widthM, mesh.heightM, Math.max(1, mesh.gridWidth - 1), Math.max(1, mesh.gridHeight - 1));
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count && i < mesh.z.length; i += 1)
        pos.setZ(i, mesh.z[i]);
    pos.needsUpdate = true;
    let skirt = null;
    const leftOut = Array.prototype.some.call(mesh.hidden ?? [], (hid) => hid);
    if (mesh.hidden && leftOut)
        g.setIndex(surfaceTriangleIndex(mesh));
    if (leftOut) {
        const edges = rimEdges(g.index.array);
        if (edges.length > 0) {
            easeRim(pos, edges, Math.min(mesh.widthM / Math.max(1, mesh.gridWidth - 1), mesh.heightM / Math.max(1, mesh.gridHeight - 1)) / 2);
            let lowest = Infinity;
            for (let i = 0; i < pos.count; i += 1)
                if (!mesh.hidden[i] && pos.getZ(i) < lowest)
                    lowest = pos.getZ(i);
            skirt = skirtOf(pos, edges, lowest - BLOCK_DEPTH_SHARE * Math.max(mesh.widthM, mesh.heightM));
        }
    }
    g.computeVertexNormals();
    return { surface: g, skirt };
}
