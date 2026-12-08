/**
 * The demo page's 3D storm view, in plain `three` (no React renderer).
 *
 * It mirrors the app's `src/elevation3d/ElevationCanvas.jsx` at 5f0c1dd97: the same mesh (`buildElevationMesh`), ground and skirt
 * (`buildGroundGeometry`), picture, water texture and wet triangles, rain drops, lights, framing and orbit arithmetic, all from the
 * vendored modules, and the flow trails as its `FlowTrails` draws them (`elevationFlow`, `elevationTrail`, `elevationTrailObject`).
 * What is the site's own: the plain-`three` wiring, the field edge traced from the mesh's field cells (the app draws it from a boundary
 * file the site does not carry), a two-finger pinch (the app has none) that feeds the same `applyOrbitZoom`, and a frame-time guard
 * that turns the trails off on a device that cannot keep up.
 *
 * The view computes no storm. It draws frames the app's model made.
 */
import * as THREE from "three";
import { buildElevationMesh, elevationColourInputs } from "@/vendor/blomso-app/elevation3d/elevationMesh";
import { BLOCK_SIDE_COLOUR, buildGroundGeometry } from "@/vendor/blomso-app/elevation3d/elevationBlock";
import { framingForMesh } from "@/vendor/blomso-app/elevation3d/elevationFraming";
import {
  applyOrbitDrag,
  applyOrbitPan,
  applyOrbitZoom,
  positionFromSpherical,
  sphericalFromPosition,
} from "@/vendor/blomso-app/elevation3d/elevationOrbit";
import { rainDropZ, rainField, wetTriangles } from "@/vendor/blomso-app/elevation3d/elevationRain";
import { makeRainDrops } from "@/vendor/blomso-app/elevation3d/elevationRainObject";
import { makeWaterTexture } from "@/vendor/blomso-app/elevation3d/elevationWaterObject";
import { makeGroundMaterial } from "@/vendor/blomso-app/elevation3d/elevationGroundObject";
import { resolveElevationExaggerationRange } from "@/vendor/blomso-app/elevation3d/elevationExaggeration";
import { flowTracerPositions, seedFlowTracers, stepFlowTracers } from "@/vendor/blomso-app/elevation3d/elevationFlow";
import { TRAIL_COUNT, TRAIL_SLOTS, advanceTrailClock, createTrailRing, pushTrailHeads } from "@/vendor/blomso-app/elevation3d/elevationTrail";
import { makeTrails, writeTrails } from "@/vendor/blomso-app/elevation3d/elevationTrailObject";

const RAIN_COLOUR = "#dbe9f6"; // ElevationCanvas.jsx
const EDGE_COLOUR = 0xffffff;
const FLOW_WALL_SECONDS_MAX = 0.1; // ElevationCanvas.jsx
// the site's guard: trails off when frames average slower than this over the first 90 frames they draw
const TRAIL_GUARD_FRAMES = 90;
const TRAIL_GUARD_SECONDS = 1 / 24;
const TERRAIN_MEANING = Object.freeze({ "-1": "outside", 0: "field", 1: "ring" });

/** One pinch step as wheel notches, so a pinch and a wheel zoom by the same rule: radius x (start / now). */
function pinchDeltaY(fromPx, toPx) {
  if (!(fromPx > 0) || !(toPx > 0)) return 0;
  return (100 * Math.log(fromPx / toPx)) / Math.log(1 / 0.88);
}

/** The field's edge as line segments over the drawn mesh (marching squares on the field cells, half a cell in). */
function fieldEdgePositions(mesh, zoneIndex) {
  const w = mesh.gridWidth;
  const h = mesh.gridHeight;
  const cell = mesh.widthM / Math.max(1, w - 1);
  const lift = 0.002 * Math.max(mesh.widthM, mesh.heightM, 1);
  const inField = (c, r) => zoneIndex[r * w + c] === 0;
  const x = (c) => -mesh.widthM / 2 + c * cell;
  const y = (r) => mesh.heightM / 2 - r * cell;
  const zAt = (c0, r0, c1, r1) => {
    const a = r0 * w + c0;
    const b = r1 * w + c1;
    const za = inField(c0, r0) ? mesh.z[a] : null;
    const zb = inField(c1, r1) ? mesh.z[b] : null;
    return (za ?? zb ?? 0) + lift;
  };
  const out = [];
  for (let r = 0; r < h - 1; r += 1) {
    for (let c = 0; c < w - 1; c += 1) {
      const tl = inField(c, r);
      const tr = inField(c + 1, r);
      const br = inField(c + 1, r + 1);
      const bl = inField(c, r + 1);
      const pts = [];
      if (tl !== tr) pts.push([x(c + 0.5), y(r), zAt(c, r, c + 1, r)]);
      if (tr !== br) pts.push([x(c + 1), y(r + 0.5), zAt(c + 1, r, c + 1, r + 1)]);
      if (bl !== br) pts.push([x(c + 0.5), y(r + 1), zAt(c, r + 1, c + 1, r + 1)]);
      if (tl !== bl) pts.push([x(c), y(r + 0.5), zAt(c, r, c, r + 1)]);
      for (let k = 0; k + 1 < pts.length; k += 2) out.push(...pts[k], ...pts[k + 1]);
    }
  }
  return new Float32Array(out);
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ mesh: { gridWidth: number, gridHeight: number, cellSizeM: number, zoneIndex: number[], picture?: { repeat: number[], offset: number[] } },
 *           z: Float32Array, pictureUrl?: string|null, onChange?: () => void }} field
 */
export function createStormView(canvas, field) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // react-three-fiber's default, which the app renders with
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  scene.add(sun);

  const sidecar = { ...field.mesh, z: Array.from(field.z), zoneIndexMeaning: TERRAIN_MEANING };
  const { zones, zoneAt, leaveOut } = elevationColourInputs({ sidecar });
  const zoneIndex = field.mesh.zoneIndex;

  let picture = null;
  if (field.pictureUrl && field.mesh.picture) {
    picture = new THREE.TextureLoader().load(field.pictureUrl, () => requestRender());
    picture.colorSpace = THREE.SRGBColorSpace; // as the app's picture reaches its ground: through `rasterFillTexture`, sRGB
    picture.repeat.set(field.mesh.picture.repeat[0], field.mesh.picture.repeat[1]);
    picture.offset.set(field.mesh.picture.offset[0], field.mesh.picture.offset[1]);
  }
  const groundMaterial = makeGroundMaterial(picture);
  const skirtMaterial = new THREE.MeshLambertMaterial({ color: BLOCK_SIDE_COLOUR, side: THREE.DoubleSide });
  const waterTexture = makeWaterTexture({ width: field.mesh.gridWidth, height: field.mesh.gridHeight });
  const waterMaterial = new THREE.MeshBasicMaterial({
    map: waterTexture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const edgeMaterial = new THREE.LineBasicMaterial({ color: EDGE_COLOUR });

  let mesh = null;
  let objects = [];
  let waterGeometry = null;
  let waterRgba = null;
  let rain = null;
  let rainCount = 0;
  let rainFalling = false;
  let rainClock = 0;
  let flow = null; // { frame, rate }, RxCanvas.jsx's `flow`
  let trails = null;
  let trailsOff = false;
  let guardFrames = 0;
  let guardSeconds = 0;

  const target = { x: 0, y: 0, z: 0 };
  let spherical = null;
  let moved = false;
  let span = 1;

  function dropObjects() {
    for (const o of objects) {
      scene.remove(o);
      o.geometry?.dispose();
    }
    objects = [];
    waterGeometry = null;
  }

  function buildMesh(chosen) {
    dropObjects();
    mesh = {
      ...buildElevationMesh({
        verticalExaggeration: chosen,
        gridWidth: field.mesh.gridWidth,
        gridHeight: field.mesh.gridHeight,
        cellSizeM: field.mesh.cellSizeM,
        z: sidecar.z,
        zones,
        zoneAt,
        leaveOutOutside: leaveOut,
      }),
      gridWidth: field.mesh.gridWidth,
      gridHeight: field.mesh.gridHeight,
    };
    const built = buildGroundGeometry(mesh);
    const ground = new THREE.Mesh(built.surface, groundMaterial);
    objects.push(ground);
    if (built.skirt) objects.push(new THREE.Mesh(built.skirt, skirtMaterial));

    waterGeometry = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv"]) waterGeometry.setAttribute(name, built.surface.getAttribute(name));
    const surface = built.surface.index ? built.surface.index.array : null;
    waterGeometry.userData.surface = surface;
    waterGeometry.setIndex(new THREE.BufferAttribute(new Uint32Array(surface ? surface.length : 0), 1));
    waterGeometry.setDrawRange(0, 0);
    const water = new THREE.Mesh(waterGeometry, waterMaterial);
    water.renderOrder = 1;
    objects.push(water);

    const edge = new THREE.BufferGeometry();
    edge.setAttribute("position", new THREE.BufferAttribute(fieldEdgePositions(mesh, zoneIndex), 3));
    objects.push(new THREE.LineSegments(edge, edgeMaterial));

    for (const o of objects) scene.add(o);
    sun.position.set(mesh.widthM, -mesh.heightM, mesh.widthM);
    span = Math.max(mesh.widthM, mesh.heightM, 1);
    if (waterRgba) paintWet();
    buildRain();
    dropTrails();
  }

  function dropTrails() {
    if (!trails) return;
    scene.remove(trails.lines);
    trails.lines.geometry.dispose();
    trails.lines.material.uniforms?.born?.value?.dispose?.();
    trails.lines.material.dispose();
    trails = null;
  }

  // ElevationCanvas.jsx's FlowTrails: seeded from the first frame on this mesh, then moved by each frame's own flow
  function stepTrails(delta) {
    if (trailsOff || !flow) return false;
    if (!trails) {
      trails = {
        tracers: seedFlowTracers({ count: TRAIL_COUNT, frame: flow.frame }),
        ring: createTrailRing({ count: TRAIL_COUNT, slots: TRAIL_SLOTS }),
        lines: makeTrails({ count: TRAIL_COUNT, slots: TRAIL_SLOTS }),
        heads: new Float32Array(3 * TRAIL_COUNT),
      };
      scene.add(trails.lines);
    }
    const seconds = Math.min(delta, FLOW_WALL_SECONDS_MAX) * flow.rate;
    if (!(seconds > 0)) return false;
    const { tracers, ring, lines, heads } = trails;
    stepFlowTracers(tracers, flow.frame, seconds, { hidden: mesh.hidden });
    if (!tracers.live) {
      lines.visible = false;
      return true;
    }
    const liftM = 0.003 * Math.max(mesh.widthM, mesh.heightM, 1);
    const stretch = Number(mesh.verticalExaggeration) || 1;
    flowTracerPositions(tracers, { mesh, frame: flow.frame, liftM, stretch }, heads);
    writeTrails(lines, ring, pushTrailHeads(ring, heads, tracers.restarted, advanceTrailClock(ring, seconds)));
    lines.visible = true;
    return true;
  }

  function guardTrails(delta) {
    if (trailsOff || guardFrames >= TRAIL_GUARD_FRAMES || !(delta > 0)) return;
    guardFrames += 1;
    guardSeconds += delta;
    if (guardFrames === TRAIL_GUARD_FRAMES && guardSeconds / guardFrames > TRAIL_GUARD_SECONDS) {
      trailsOff = true;
      dropTrails();
    }
  }

  function paintWet() {
    if (!waterGeometry || !waterRgba || !waterGeometry.userData.surface) return;
    const out = wetTriangles(waterGeometry.userData.surface, waterRgba, waterGeometry.index.array);
    waterGeometry.setDrawRange(0, out.count);
    waterGeometry.index.needsUpdate = true;
  }

  function zRange() {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < mesh.z.length; i += 1) {
      if (mesh.hidden[i]) continue;
      if (mesh.z[i] < lo) lo = mesh.z[i];
      if (mesh.z[i] > hi) hi = mesh.z[i];
    }
    return Number.isFinite(lo) ? { minZ: lo, maxZ: hi } : null;
  }

  function buildRain() {
    if (rain) {
      scene.remove(rain.points);
      rain.points.geometry.dispose();
      rain.points.material.dispose();
      rain = null;
    }
    const range = zRange();
    if (!(rainCount > 0) || !range) return;
    const zLow = range.minZ;
    const zHigh = range.maxZ + 0.15 * Math.max(mesh.widthM, mesh.heightM, 1);
    const rf = rainField({ count: rainCount, widthM: mesh.widthM, heightM: mesh.heightM });
    const points = makeRainDrops({ field: rf, zLow, zHigh, colour: RAIN_COLOUR });
    points.visible = rainFalling;
    rain = { points, field: rf, zLow, zHigh };
    scene.add(points);
  }

  function applyCamera() {
    const p = positionFromSpherical(spherical, target);
    camera.position.set(p.x, p.y, p.z);
    camera.lookAt(target.x, target.y, target.z);
    camera.updateProjectionMatrix();
    requestRender();
  }

  function frame() {
    const rect = canvas.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1;
    const f = framingForMesh({ mesh, aspect });
    camera.fov = f.fov;
    camera.near = f.near;
    camera.far = f.far;
    target.x = 0;
    target.y = 0;
    target.z = 0;
    spherical = sphericalFromPosition({ x: f.position[0], y: f.position[1], z: f.position[2] }, target);
    applyCamera();
  }

  // ---- orbit, as ElevationCanvas.jsx's OrbitControls, plus a two-finger pinch ----
  const pointers = new Map();
  let dragging = false;
  let panning = false;
  let lastX = 0;
  let lastY = 0;
  let pinchFrom = 0;
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onPointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 2) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    if (pointers.size === 2) {
      dragging = false;
      pinchFrom = pinchDistance();
      return;
    }
    dragging = true;
    panning = e.button === 2;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onPointerMove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const now = pinchDistance();
      spherical = applyOrbitZoom({ spherical, deltaY: pinchDeltaY(pinchFrom, now), span });
      pinchFrom = now;
      moved = true;
      applyCamera();
      return;
    }
    if (!dragging) return;
    if (e.clientX !== lastX || e.clientY !== lastY) moved = true;
    const rect = canvas.getBoundingClientRect();
    const viewportPx = Math.max(1, rect.width || canvas.clientWidth || 1);
    if (panning) {
      const next = applyOrbitPan({ target, theta: spherical.theta, radius: spherical.radius, dxPx: e.clientX - lastX, dyPx: e.clientY - lastY, viewportPx, span });
      target.x = next.x;
      target.y = next.y;
      target.z = next.z;
    } else {
      spherical = applyOrbitDrag({ spherical, dxPx: e.clientX - lastX, dyPx: e.clientY - lastY, viewportPx });
    }
    lastX = e.clientX;
    lastY = e.clientY;
    applyCamera();
  };
  const onPointerUp = (e) => {
    pointers.delete(e.pointerId);
    try {
      canvas.releasePointerCapture?.(e.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    if (pointers.size === 1) {
      const [rest] = [...pointers.values()];
      dragging = true;
      panning = false;
      lastX = rest.x;
      lastY = rest.y;
    } else {
      dragging = false;
    }
  };
  // r1763: set inside a page, the plain wheel scrolls the page and Ctrl + the wheel zooms. A trackpad pinch arrives as a
  // wheel with ctrlKey set (Chrome, Edge, Firefox), so it still zooms.
  const onWheel = (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    moved = true;
    spherical = applyOrbitZoom({ spherical, deltaY: e.deltaY, span });
    applyCamera();
  };
  const onContextMenu = (e) => e.preventDefault();
  canvas.style.touchAction = "none";
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  // ---- size: a resize re-frames while the camera is untouched, as the app does ----
  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return;
    renderer.setSize(rect.width, rect.height, false);
    camera.aspect = rect.width / rect.height;
    if (!moved || !spherical) frame();
    else applyCamera();
  }
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  observer?.observe(canvas);

  // ---- drawing ----
  let raf = 0;
  let dirty = true;
  let last = 0;
  function requestRender() {
    dirty = true;
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const delta = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (rain && rainFalling) {
      rainClock += delta;
      const pos = rain.points.geometry.attributes.position;
      for (let i = 0; i < rain.field.phase.length; i += 1) pos.array[3 * i + 2] = rainDropZ(rain.field.phase[i], rainClock, rain.zLow, rain.zHigh);
      pos.needsUpdate = true;
      dirty = true;
    }
    if (stepTrails(delta)) {
      guardTrails(delta);
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
  }

  buildMesh(null);
  resize();
  raf = requestAnimationFrame(loop);

  return {
    /** the field's own factor, the drawn factor and the control's range (`resolveElevationExaggerationRange`) */
    stretch() {
      const range = resolveElevationExaggerationRange({ auto: mesh.autoVerticalExaggeration });
      return { auto: mesh.autoVerticalExaggeration, factor: mesh.verticalExaggeration, min: range.min, max: range.max };
    },
    setStretch(chosen) {
      buildMesh(chosen);
      requestRender();
    },
    /** one RGBA per cell, from `paintWater` */
    setWater(rgba) {
      if (!waterTexture || !rgba || rgba.length !== waterTexture.image.data.length) return;
      waterTexture.image.data.set(rgba);
      waterTexture.needsUpdate = true;
      waterRgba = rgba;
      paintWet();
      requestRender();
    },
    setRain({ count, falling }) {
      const n = Math.max(0, Math.floor(Number(count) || 0));
      rainFalling = falling === true;
      if (n !== rainCount) {
        rainCount = n;
        buildRain();
      }
      if (rain) rain.points.visible = rainFalling;
      requestRender();
    },
    /** RxCanvas.jsx's `flow`: `{ frame: { width, height, cellM, depthMm, flowX, flowY, flowScale }, rate }`, or null to take the trails away */
    setFlow(next) {
      // ElevationCanvas.jsx's `flowOnThisMesh`: trails only when the frame's grid is this mesh's
      flow = next && next.frame && next.frame.width === mesh.gridWidth && next.frame.height === mesh.gridHeight ? next : null;
      if (!flow) dropTrails();
      requestRender();
    },
    fit() {
      moved = false;
      frame();
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      dropObjects();
      rainCount = 0;
      buildRain();
      dropTrails();
      for (const m of [groundMaterial, skirtMaterial, waterMaterial, edgeMaterial]) m.dispose();
      waterTexture?.dispose();
      picture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
    },
  };
}
