// Vendored from Blomso-OS-Frontend src/elevation3d/elevationTrailObject.js at 5f0c1dd97.
// Changes: comments removed; import paths made relative. The code is otherwise the app's, unchanged.
import * as THREE from "three";
import { WATER_MOVING } from "../rx/storm-excerpts";
const BORN_WIDTH = 1024;
const VERTEX = `
uniform float head;
uniform float tick;
uniform float slots;
uniform float count;
uniform sampler2D born;
uniform vec3 tail;
out vec4 vColour;
void main() {
    float id = float(gl_VertexID);
    float perCopy = slots * count;
    bool isEnd = id >= perCopy;
    float local = isEnd ? id - perCopy : id;
    float slot = floor(local / count);
    float trail = local - slot * count;
    // segment s joins slot s (its start) to slot s + 1 (its end)
    float start = isEnd ? mod(slot - 1.0 + slots, slots) : slot;
    float end = mod(start + 1.0, slots);
    float older = mod(head - start + slots, slots);
    float newer = mod(head - end + slots, slots);
    int t = int(trail + 0.5);
    float life = tick - texelFetch(born, ivec2(t % ${BORN_WIDTH}, t / ${BORN_WIDTH}), 0).r;
    bool drawn = abs(older - (newer + 1.0)) < 0.5 && older <= life + 0.5;
    float k = (isEnd ? newer : older) / (slots - 1.0);
    vColour = drawn ? vec4(mix(vec3(1.0), tail, k), 1.0 - k) : vec4(0.0);
    gl_Position = drawn ? projectionMatrix * modelViewMatrix * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const FRAGMENT = `
in vec4 vColour;
out vec4 trailColour; // GLSL 3: three declares no gl_FragColor, so the output is the shader's own
void main() {
    if (vColour.a <= 0.0) discard;
    trailColour = vColour;
}`;
export function makeTrails({ count, slots }) {
    const perCopy = slots * count;
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(2 * perCopy * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", position);
    const index = new Uint32Array(2 * perCopy);
    for (let s = 0; s < slots; s += 1) {
        for (let t = 0; t < count; t += 1) {
            const k = 2 * (s * count + t);
            index[k] = s * count + t;
            index[k + 1] = perCopy + ((s + 1) % slots) * count + t;
        }
    }
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const rows = Math.ceil(count / BORN_WIDTH);
    const born = new THREE.DataTexture(new Float32Array(BORN_WIDTH * rows), BORN_WIDTH, rows, THREE.RedFormat, THREE.FloatType);
    born.needsUpdate = true;
    const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
            head: { value: 0 },
            tick: { value: 0 },
            slots: { value: slots },
            count: { value: count },
            born: { value: born },
            tail: { value: new THREE.Color(...WATER_MOVING.map((v) => v / 255)) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    return lines;
}
export function writeTrails(lines, ring, ranges) {
    const position = lines.geometry.getAttribute("position");
    position.clearUpdateRanges();
    for (const { start, count } of ranges) {
        position.array.set(ring.positions.subarray(start, start + count), start);
        position.addUpdateRange(start, count);
    }
    position.needsUpdate = true;
    const { uniforms } = lines.material;
    uniforms.head.value = ring.head;
    uniforms.tick.value = ring.tick;
    uniforms.born.value.image.data.set(ring.born);
    uniforms.born.value.needsUpdate = true;
}
