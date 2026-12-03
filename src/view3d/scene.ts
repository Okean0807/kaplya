import * as THREE from "three";
import { advancePond } from "../sim/perf/clock.ts";
import { paintThisFrame } from "../sim/perf/lod.ts";
import { fieldVolume, type FieldVolume } from "../sim/world/views.ts";
import type { World } from "../sim/world.ts";
import { CameraRig, type ViewPreset } from "./camera.ts";
import {
  collectLight,
  collectOrganisms,
  collectParticles,
  createOrgFrame,
  createParticleFrame,
  FLAG_LINEAGE,
  FLAG_SELECTED,
  ORG_CAPACITY,
  recordPoses,
  skyColors,
  type LightFrame,
} from "./data.ts";
import { DropletMesh } from "./droplet.ts";
import { FieldSlice } from "./fields.ts";
import { PoseBuffer } from "./interp.ts";
import { OrganismLayer } from "./organisms.ts";
import { ParticleLayer } from "./particles.ts";
import { pickOrganism, pixelWorldSize } from "./picking.ts";
import { AutoQuality, QUALITY, type QualityChoice, type QualityLevel } from "./quality.ts";
import { rayDropHit, SCENE_PER_UM, sceneToWorld } from "./units.ts";

export type View3DOptions = {
  /** Current tool id of the host ("watch", "light", "nutrient", "toxin", "seed", "favor", "cross"). */
  getTool: () => string;
  /** A point in world coordinates for the tool, same contract as the 2D view's pointer handler. */
  onPoint: (p: { x: number; y: number }, fromMove: boolean) => void;
  /** Free pixels taken by the host's top and bottom panels. */
  getInsets: () => { top: number; bottom: number };
  quality: QualityChoice;
};

export type View3DState = {
  preset: ViewPreset;
  follow: boolean;
  cut: boolean;
  choice: QualityChoice;
  level: QualityLevel;
  fps: number;
  drawCalls: number;
  triangles: number;
  distance: number;
};

export type View3D = {
  setPreset(p: "top" | "side"): void;
  home(): void;
  zoomBy(f: number): void;
  setFollow(on: boolean): void;
  setCut(on: boolean): void;
  setQuality(c: QualityChoice): void;
  setFieldLayer(layer: number): void;
  state(): View3DState;
  dispose(): void;
  /** For tests and screenshots: the three.js objects. */
  debug: { renderer: THREE.WebGLRenderer; rig: CameraRig; scene: THREE.Scene };
};

function glowTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, "rgba(255,244,214,1)");
  grad.addColorStop(0.25, "rgba(255,226,160,0.55)");
  grad.addColorStop(1, "rgba(255,226,160,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function mountView3D(host: HTMLElement, world: World, opts: View3DOptions): View3D {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.className = "absolute inset-0 h-full w-full touch-none";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const rig = new CameraRig(canvas);
  const droplet = new DropletMesh(world.droplet);
  const organisms = new OrganismLayer(ORG_CAPACITY, 48, false);
  const particles = new ParticleLayer();
  const slice = new FieldSlice();
  scene.add(droplet.group, organisms.group, particles.group, slice.mesh);

  const hemi = new THREE.HemisphereLight(0xbfe9ff, 0x0a1a24, 0.7);
  const lamp = new THREE.PointLight(0xfff1d0, 14, 0, 1);
  lamp.shadow.bias = -0.0008;
  lamp.shadow.camera.near = 0.5;
  lamp.shadow.camera.far = 60;
  const glowTex = glowTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(2.6, 2.6, 1);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1d0 }));
  scene.add(hemi, lamp, glow, bulb);

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  let cut = false;

  const poses = new PoseBuffer();
  const orgFrame = createOrgFrame();
  const partFrame = createParticleFrame();
  const lightFrame: LightFrame = { x: 0, y: 0, z: 0, power: 1, weather: "clear", season: "spring" };

  let choice: QualityChoice = opts.quality;
  const auto = new AutoQuality(choice === "auto" ? "medium" : choice);
  let level: QualityLevel = choice === "auto" ? auto.level : choice;
  let shadowsApplied: boolean | null = null;

  let width = 1;
  let height = 1;
  const applyQuality = () => {
    const q = QUALITY[level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    renderer.setSize(width, height, false);
    if (shadowsApplied !== q.shadows) {
      renderer.shadowMap.enabled = q.shadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      lamp.castShadow = q.shadows;
      organisms.setShadows(q.shadows);
      shadowsApplied = q.shadows;
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
        else if (m) m.needsUpdate = true;
      });
    }
    if (q.shadows && lamp.shadow.mapSize.x !== q.shadowMapSize) {
      lamp.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      lamp.shadow.map?.dispose();
      lamp.shadow.map = null;
    }
    droplet.setSegments(q.segments);
  };

  let insetKey = "";
  const resize = () => {
    const r = host.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    renderer.setSize(width, height, false);
    rig.resize(width, height);
    applyQuality();
    insetKey = "";
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  rig.fit(droplet.cap.a * SCENE_PER_UM, width / height);
  rig.home();

  const applyInsets = () => {
    const ins = opts.getInsets();
    const key = `${width}x${height}:${ins.top}:${ins.bottom}`;
    if (key === insetKey) return;
    insetKey = key;
    const shift = (ins.top - ins.bottom) / 2;
    rig.camera.setViewOffset(width, height, 0, -shift, width, height);
  };

  // --- pointer handling for tools and selection ---------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pointers = new Set<number>();
  let tap: { x: number; y: number; t: number } | null = null;
  let dragging = false;

  const rayAt = (clientX: number, clientY: number) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
    raycaster.setFromCamera(ndc, rig.camera);
    return raycaster.ray;
  };

  const worldFromRay = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const ray = rayAt(clientX, clientY);
    const o = { x: ray.origin.x / SCENE_PER_UM, y: ray.origin.y / SCENE_PER_UM, z: ray.origin.z / SCENE_PER_UM };
    const d = { x: ray.direction.x, y: ray.direction.y, z: ray.direction.z };
    const hit = rayDropHit(droplet.cap, o, d);
    let px: number;
    let pz: number;
    if (hit) {
      px = hit.x;
      pz = hit.z;
    } else if (d.y < -1e-9 && o.y > 0) {
      // Missed the drop: the point on the substrate plane, so a tool can still be used beside it.
      const t = -o.y / d.y;
      px = o.x + d.x * t;
      pz = o.z + d.z * t;
    } else return null;
    const w = sceneToWorld(px * SCENE_PER_UM, 0, pz * SCENE_PER_UM);
    return { x: w.x, y: w.y };
  };

  const pickCell = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const ray = rayAt(clientX, clientY);
    const dist = rig.camera.position.distanceTo(rig.controls.target);
    const minR = pixelWorldSize(dist, (rig.camera.fov * Math.PI) / 180, height) * 14;
    const slot = pickOrganism(orgFrame, ray.origin, ray.direction, minR);
    if (slot < 0) return null;
    const w = sceneToWorld(orgFrame.x[slot]!, orgFrame.y[slot]!, orgFrame.z[slot]!);
    return { x: w.x, y: w.y };
  };

  const FAR = { x: -1e5, y: -1e5 };

  const onDown = (e: PointerEvent) => {
    pointers.add(e.pointerId);
    if (pointers.size >= 2) {
      tap = null;
      dragging = false;
      return;
    }
    const tool = opts.getTool();
    if (tool === "watch") {
      if (e.button === 0) tap = { x: e.clientX, y: e.clientY, t: performance.now() };
      return;
    }
    if (e.button !== 0) return;
    const p = tool === "favor" || tool === "cross" ? (pickCell(e.clientX, e.clientY) ?? worldFromRay(e.clientX, e.clientY)) : worldFromRay(e.clientX, e.clientY);
    if (!p) return;
    dragging = true;
    opts.onPoint(p, false);
  };
  const onMove = (e: PointerEvent) => {
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (!dragging || pointers.size >= 2) return;
    const p = worldFromRay(e.clientX, e.clientY);
    if (p) opts.onPoint(p, true);
  };
  const onUp = (e: PointerEvent) => {
    const was = tap;
    const count = pointers.size;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) dragging = false;
    tap = null;
    if (was && count === 1 && performance.now() - was.t < 600) {
      const p = pickCell(e.clientX, e.clientY) ?? worldFromRay(e.clientX, e.clientY);
      opts.onPoint(p ?? FAR, false);
    }
  };
  const onCancel = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    tap = null;
    dragging = false;
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // --- frame loop ------------------------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let frameN = 0;
  let fps = 60;
  let skyKey = "";
  let volume: FieldVolume | null = null;
  let volumeAt = -1;
  let fieldLayer = 2;
  let sliceKey = "";
  let tool = opts.getTool();

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const tick = advancePond(world, dt, acc, world.performanceMode);
    acc = tick.acc;
    frameN++;
    world.noteFrame(dt * 1000, tick.steps);
    if (dt > 0) fps += (1 / dt - fps) * 0.08;
    const next = choice === "auto" ? auto.frame(dt) : null;
    if (next) {
      level = next;
      applyQuality();
    }
    const nowTool = opts.getTool();
    if (nowTool !== tool) {
      tool = nowTool;
      rig.setToolMode(tool === "watch");
    }
    if (paintThisFrame(world.performanceMode, frameN)) render(now / 1000);
    raf = requestAnimationFrame(frame);
  };

  const render = (t: number) => {
    applyInsets();
    droplet.update(world.droplet);
    recordPoses(world, poses, t);
    collectOrganisms(world, poses, t, orgFrame);
    collectParticles(world, QUALITY[level].particleScale, partFrame);
    collectLight(world, lightFrame);
    organisms.update(orgFrame, t);
    particles.update(partFrame);

    lamp.position.set(lightFrame.x, lightFrame.y, lightFrame.z);
    glow.position.copy(lamp.position);
    bulb.position.copy(lamp.position);
    const p = lightFrame.power;
    lamp.intensity = 14 * p;
    hemi.intensity = 0.35 + 0.45 * Math.min(1.3, p);
    const key = `${lightFrame.weather}|${lightFrame.season}`;
    if (key !== skyKey) {
      skyKey = key;
      const [near, far] = skyColors(lightFrame.weather, lightFrame.season);
      host.style.background = `radial-gradient(ellipse at 50% 42%, ${near} 0%, ${far} 78%)`;
    }

    // Field slice: refresh the model's field copy ~4 times a second, not every frame.
    if (world.fieldView && world.fieldView !== "flow") {
      if (volumeAt < 0 || t - volumeAt > 0.25 || volume?.kind !== world.fieldView) {
        volume = fieldVolume(world);
        volumeAt = t;
        sliceKey = "";
      }
      const k = `${volumeAt}|${fieldLayer}`;
      if (k !== sliceKey) {
        slice.update(volume, fieldLayer, droplet.cap);
        sliceKey = k;
      }
    } else if (volume) {
      volume = null;
      volumeAt = -1;
      slice.hide();
    }

    // Camera: follow the selected cell, or the centroid of the highlighted lineage.
    let fx = 0;
    let fy = 0;
    let fz = 0;
    let fn = 0;
    for (let i = 0; i < orgFrame.count; i++) {
      const f = orgFrame.flags[i]!;
      if (f & FLAG_SELECTED) {
        fx = orgFrame.x[i]!;
        fy = orgFrame.y[i]!;
        fz = orgFrame.z[i]!;
        fn = 1;
        break;
      }
      if (f & FLAG_LINEAGE) {
        fx += orgFrame.x[i]!;
        fy += orgFrame.y[i]!;
        fz += orgFrame.z[i]!;
        fn++;
      }
    }
    rig.setFollowTarget(fn > 0 ? { x: fx / fn, y: fy / fn, z: fz / fn } : null);
    rig.update();
    renderer.clippingPlanes = cut ? [cutPlane] : [];
    renderer.render(scene, rig.camera);
  };

  raf = requestAnimationFrame(frame);

  return {
    setPreset(p) {
      rig.setPreset(p);
      cut = p === "side";
    },
    home() {
      rig.fit(droplet.cap.a * SCENE_PER_UM, width / height);
      rig.home();
    },
    zoomBy(f) {
      rig.zoomBy(f);
    },
    setFollow(on) {
      rig.follow = on;
      if (on) rig.zoomBy(Math.max(1, rig.camera.position.distanceTo(rig.controls.target) / 3));
    },
    setCut(on) {
      cut = on;
    },
    setQuality(c) {
      choice = c;
      level = c === "auto" ? auto.level : c;
      applyQuality();
    },
    setFieldLayer(layer) {
      fieldLayer = layer;
      sliceKey = "";
    },
    state() {
      return {
        preset: rig.preset,
        follow: rig.follow,
        cut,
        choice,
        level,
        fps,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        distance: rig.camera.position.distanceTo(rig.controls.target),
      };
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      organisms.dispose();
      particles.dispose();
      droplet.dispose();
      slice.dispose();
      glowTex.dispose();
      (glow.material as THREE.Material).dispose();
      bulb.geometry.dispose();
      (bulb.material as THREE.Material).dispose();
      rig.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      host.style.background = "";
    },
    debug: { renderer, rig, scene },
  };
}
