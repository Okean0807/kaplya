import * as THREE from "three";
import { paintThisFrame } from "../sim/perf/lod.ts";
import { fieldVolume, type FieldVolume } from "../sim/world/views.ts";
import type { World } from "../sim/world.ts";
import { CameraRig, type ViewPreset } from "./camera.ts";
import {
  damp,
  magnification3D,
  MICROSCOPE_DISTANCE_3D,
  lensDistance,
  umPerPixel3D,
  type CameraPreset3D,
} from "../ui/camera-math.ts";
import {
  addGhost,
  collectLight,
  collectOrganisms,
  collectParticles,
  createOrgFrame,
  createParticleFrame,
  isDeadAt,
  FLAG_LINEAGE,
  FLAG_SELECTED,
  ORG_CAPACITY,
  recordPoses,
  skyColors,
  type LightFrame,
} from "./data.ts";
import { DropletMesh } from "./droplet.ts";
import { FieldSlice } from "./fields.ts";
import { Capture } from "./capture.ts";
import { Glide } from "./glide.ts";
import { keepInCap } from "./edge.ts";
import { PoseBuffer } from "./interp.ts";
import { effectActive, effectAvailable, EFFECTS, loadSettings, saveSettings, TRACERS, VOLUME_STEPS, type CellScale, type EffectId, type Settings } from "./effects.ts";
import { isMode, MODES, opticsOf, type MicroscopeMode } from "./microscope.ts";
import { createTracers, stepTracers } from "./tracers.ts";
import { TracerLayer } from "./tracers-layer.ts";
import type { LensFx } from "./fx/lens.ts";
import type { VolumeFx } from "./fx/volume.ts";
import type { PostFx } from "./fx/post.ts";
import { OrganismLayer } from "./organisms.ts";
import { ParticleLayer } from "./particles.ts";
import { readCellDetails } from "../ui/inspect.ts";
import { xrayDistance } from "../ui/xray.ts";
import type { XrayLayer, XrayPose } from "./xray/layer.ts";
import type { PartHit } from "./xray/parts.ts";
import { planOf } from "./xray/plan.ts";
import { kindOf, type CellKind } from "../ui/xray-kind.ts";
import { visualOf } from "./xray/visual.ts";
import { readXrayState } from "../ui/xray-state.ts";
import { readBloodLook } from "../ui/blood-look.ts";
import { pixelWorldSize } from "./picking.ts";
import { isPresent, type Thing } from "../ui/xray-target.ts";
import { readBody } from "../ui/xray-rest.ts";
import { readThingFacts } from "../ui/xray-things.ts";
import { cellUnder } from "../ui/cell-hand.ts";
import type { Hit } from "../ui/hit-list.ts";
import { hitsAlong, placeThing, THING_RADIUS } from "./things.ts";
import { thingPlanOf, thingVisualOf } from "./xray/thing-plan.ts";
import type { PartId } from "../ui/xray-parts.ts";
import { AutoQuality, QUALITY, type QualityChoice, type QualityLevel } from "./quality.ts";
import { DosePreviewLayer, type DosePreview3D } from "./dose-preview.ts";
import { dropFx, NO_WEATHER } from "../ui/drop-fx.ts";
import { showMedium } from "./water.ts";
import { DropFxLayer } from "./drop-fx-layer.ts";
import { TearLayer } from "./tear-layer.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { rayDropHit, SCENE_PER_UM, sceneToWorld, worldToScene } from "./units.ts";
import { cellHand } from "../ui/cell-hand.ts";
import { fpsMeter } from "../ui/fps-meter.ts";
import { crowdStride, FramePace } from "../ui/frame-pace.ts";
import { LiveClock } from "../ui/live-clock.ts";
import { ACT_MS, CellActs } from "../ui/cell-acts.ts";
import { ghostOf, SWALLOWED } from "../ui/live-scenes.ts";
import { GlowLayer } from "./glow-layer.ts";
import { softSave } from "../ui/soft-save.ts";

export type View3DOptions = {
  /** Current tool id of the host ("watch", "light", "nutrient", "toxin", "seed", "favor", "cross"). */
  getTool: () => string;
  /** A point in world coordinates for the tool, same contract as the 2D view's pointer handler. */
  onPoint: (p: { x: number; y: number }, fromMove: boolean) => void;
  /** Dosing zone to draw under the cursor, or null. Asked once per rendered frame. */
  getDosePreview?: () => DosePreview3D | null;
  /** A tap or a double click with an empty hand: the objects near it, the best first. */
  onTap?: (hits: Hit[], twice: boolean) => void;
  /** A tap in the X-ray: the part under it, or null beside all parts. */
  onPickPart?: (part: PartId | null, piece: number | null) => void;
  /** May a cell be picked up now? */
  mayGrab?: () => boolean;
  /** A cell is carried to a place of the drop; the first call picks it up. */
  onGrab?: (id: number, x: number, y: number, zUm: number) => void;
  onRelease?: () => void;
  /** Free pixels taken by the host's top and bottom panels. */
  getInsets: () => { top: number; bottom: number; tight?: boolean };
  quality: QualityChoice;
  /** Called once per rendered frame with the real frame time in ms (the benchmark uses it). */
  onFrame?: (dtMs: number) => void;
  /** Processor time of one frame, ms: steps of the model and preparing the picture (the benchmark uses it). */
  onWork?: (stepMs: number, drawMs: number) => void;
  /** Initial effect settings; defaults to the user's saved ones. */
  settings?: Settings;
  /** Remember setting changes in localStorage (off for the benchmark). Default true. */
  persist?: boolean;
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
  homeDistance: number;
  magnification: number;
  umPerPixel: number;
  cellScale: CellScale;
  grid: boolean;
  microscope: MicroscopeMode;
  fieldMode: "slice" | "volume";
  /** The field on show: whether it is two-dimensional in the model, and whether it is drawn as a volume. */
  field: { kind: string; planar: boolean; drawnAs: "slice" | "volume" } | null;
  effects: Record<EffectId, { on: boolean; available: boolean; active: boolean }>;
  recording: boolean;
  recordSeconds: number;
  canRecord: boolean;
  nearCells: number;
  flagella: number;
  tracers: number;
  xray: boolean;
  /** Parts of the opened section that can be picked. */
  xrayParts: PartId[];
  /** Parts that lie in the cell as several pieces, and how many of them a whole cell has. */
  xrayPieces: Partial<Record<PartId, number>>;
  /** Look of the opened cell. */
  xrayKind: CellKind;
};

export type View3D = {
  setPreset(p: CameraPreset3D): void;
  home(): void;
  zoomBy(f: number): void;
  panByScreen(dxPx: number, dyPx: number): void;
  setPanModifier(opts: { space?: boolean; shift?: boolean }): void;
  focusSelected(closeUp?: boolean): void;
  setFollow(on: boolean): void;
  setCut(on: boolean): void;
  setQuality(c: QualityChoice): void;
  setFieldLayer(layer: number): void;
  setCellScale(n: CellScale): void;
  /** Measuring grid under the drop; never shown on the playful screen. */
  setGrid(on: boolean): void;
  setEffect(id: EffectId, on: boolean): void;
  setMicroscope(m: MicroscopeMode): void;
  setFieldMode(m: "slice" | "volume"): void;
  /** Section of the selected cell: the camera comes to it and follows; the model keeps running. */
  setXray(on: boolean, thing?: Thing | null): void;
  /** The opened thing is gone: play the sting of the virus, or let the picture fade. */
  endXrayThing(how: "sting" | "fade"): void;
  /** Light one part of the section, or none. */
  setXrayPart(part: PartId | null, piece?: number | null): void;
  photo(): void;
  startClip(seconds: number): boolean;
  stopClip(): void;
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

const NIGHT = new THREE.Color(0x6a62d8);
/** The lamp lights no material by itself except the slide, so it needs no shadow map. */
const LAMP_SIZE = 1.5;

/** Stands for «a thing is open» where the number of the opened cell is kept. */
const THING_SLOT = -1;

export function mountView3D(host: HTMLElement, world: World, opts: View3DOptions): View3D {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // a frame may be drawn in several passes: the report must count them all
  renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.className = "absolute inset-0 h-full w-full touch-none";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const rig = new CameraRig(canvas);
  const droplet = new DropletMesh(world.droplet);
  const organisms = new OrganismLayer(ORG_CAPACITY, 48, false);
  const particles = new ParticleLayer();
  const glows = new GlowLayer();
  const acts = new CellActs();
  const slice = new FieldSlice();
  const tracerLayer = new TracerLayer();
  const tracerState = createTracers();
  const dosePreview = new DosePreviewLayer(droplet);
  const fxLayer = new DropFxLayer();
  const tearLayer = new TearLayer();
  scene.add(droplet.group, organisms.group, glows.mesh, particles.group, slice.mesh, tracerLayer.lines, dosePreview.group, fxLayer.group, tearLayer.group);
  const settings: Settings = opts.settings ?? loadSettings();
  const persist = opts.persist !== false;
  const remember = () => {
    if (persist) saveSettings(settings);
  };
  let mode: MicroscopeMode = isMode(settings.microscope) ? settings.microscope : "sky";
  const capture = new Capture(canvas);

  // Sky and microscope background: a gradient texture, so the canvas is opaque (needed for bloom and capture).
  let bgTex: THREE.CanvasTexture | null = null;
  const setBackground = (near: string, far: string, night = 0, sun = 0) => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(128, 108, 4, 128, 128, 290);
    grad.addColorStop(0, near);
    grad.addColorStop(1, far);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    if (night > 0) {
      g.fillStyle = `rgba(30, 20, 118, ${night * 0.72})`;
      g.fillRect(0, 0, 256, 256);
    }
    if (sun > 0) {
      const warm = g.createRadialGradient(128, 40, 0, 128, 40, 170);
      warm.addColorStop(0, `rgba(255, 224, 140, ${sun * 0.42})`);
      warm.addColorStop(1, "rgba(255, 224, 140, 0)");
      g.fillStyle = warm;
      g.fillRect(0, 0, 256, 256);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t;
    bgTex?.dispose();
    bgTex = t;
  };

  // Effects with their own shaders live in lazy chunks and are loaded the first time they are needed.
  let lens: LensFx | null = null;
  let volumeFx: VolumeFx | null = null;
  let post: PostFx | null = null;
  let xray: XrayLayer | null = null;
  let xrayOn = false;
  let disposed = false;
  let xrayCell: number | null = null;
  let xrayPlanAt = -1;
  /** Parts that the shown plan lacks. */
  let xrayCuts = "";
  let xrayStateAt = -1;
  let xrayDead = false;
  let xrayThing: Thing | null = null;
  /** Chosen when the cell is opened; it stays even if the genes change under the eyes of the reader. */
  let xrayKind: CellKind | null = null;
  /** Detail of the open section; the automatic quality must not rebuild it under the eyes of the reader. */
  let xrayLevel: QualityLevel = "medium";
  let xrayPart: PartId | null = null;
  let xrayPiece: number | null = null;
  const xrayPose: XrayPose = { x: 0, y: 0, z: 0, yaw: 0, radius: 0 };
  const thingAt = { x: 0, y: 0, z: 0 };
  let thingSeed = 0;
  /** Shift of the look from the middle of the thing, for the sting. */
  let xrayAimZ = 0;
  const loading = new Set<string>();

  const hemi = new THREE.HemisphereLight(0xbfe9ff, 0x0a1a24, 0.7);
  const lamp = new THREE.PointLight(0xfff1d0, 3.5, 0, 1);
  const glowTex = glowTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(LAMP_SIZE, LAMP_SIZE, 1);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true }));
  scene.add(hemi, lamp, glow, bulb);

  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  let cut = false;

  const poses = new PoseBuffer();
  const glide = new Glide();
  const shownAt = { x: 0, y: 0, z: 0 };
  const orgFrame = createOrgFrame();
  const partFrame = createParticleFrame();
  const lightFrame: LightFrame = { x: 0, y: 0, z: 0, power: 1, weather: "clear", season: "spring" };

  let choice: QualityChoice = opts.quality;
  const auto = new AutoQuality(choice === "auto" ? "medium" : choice);
  let level: QualityLevel = choice === "auto" ? auto.level : choice;

  let width = 1;
  let height = 1;
  const applyQuality = () => {
    const q = QUALITY[level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    renderer.setSize(width, height, false);
    organisms.setShadows(q.shadows);
    droplet.setSegments(q.segments);
    organisms.setClear(q.clearCells);
    droplet.specks.points.visible = q.clearCells;
    post?.setSize(width, height, renderer.getPixelRatio());
    applyEffects();
  };

  const on = (e: EffectId) => effectActive(e, level, settings.toggles);

  let substrateKey = "";
  const applySubstrateVisuals = (force = false) => {
    const nextKey = `${world.substrate}|${mode}|${on("caustics") ? 1 : 0}|${lens ? 1 : 0}|${world.blood ? 1 : 0}`;
    if (!force && nextKey === substrateKey) return;
    substrateKey = nextKey;
    droplet.setSubstrate(world.substrate, mode);
    droplet.setPlasma(world.blood !== null && !MODES[mode].bg);
    if (lens) {
      lens.setSubstrate(world.substrate, mode, on("caustics"));
      if (world.blood && !MODES[mode].bg) lens.setPlasma();
    }
  };

  /** Start loading the chunks the active effects need; swap materials and visibility to match. */
  const applyEffects = () => {
    if ((on("lens") || on("caustics")) && !lens && !loading.has("lens")) {
      loading.add("lens");
      void import("./fx/lens.ts").then((m) => {
        lens = new m.LensFx(droplet.water);
        scene.add(lens.substrate);
        applyEffects();
      });
    }
    if (on("volume") && !volumeFx && !loading.has("volume")) {
      loading.add("volume");
      void import("./fx/volume.ts").then((m) => {
        volumeFx = new m.VolumeFx();
        scene.add(volumeFx.mesh);
        volumeAt = -1;
      });
    }
    if (on("dof") && !post && !loading.has("post")) {
      loading.add("post");
      void import("./fx/post.ts").then((m) => {
        post = new m.PostFx(renderer, scene, rig.camera, width, height);
        post.setSize(width, height, renderer.getPixelRatio());
      });
    }
    if (lens) {
      lens.substrate.visible = true;
    }
    droplet.water.uLens.value = on("lens") ? 1 : 0;
    organisms.setFlagella(on("flagella"));
    organisms.setGlow(on("bloom") ? 1 : 0.5);
    tracerLayer.lines.visible = on("tracers");
    applySubstrateVisuals(true);
  };

  const applyMode = () => {
    const m = opticsOf(mode, world.blood !== null);
    renderer.toneMappingExposure = m.exposure;
    canvas.style.filter = m.filter === "none" ? "" : m.filter;
    skyKey = "";
    droplet.water.uRim.value = Math.sqrt(m.rim);
    // the microscope modes have a light field of their own behind the cells
    droplet.body.visible = !m.bg;
    organisms.uniforms.uExposure.value = m.exposure * (m.bg ? Math.min(1.1, 0.75 + m.hemi * 0.25) : 1);
    applySubstrateVisuals(true);
  };

  const sectionDistance = () => xrayPose.radius * xrayDistance((rig.camera.fov * Math.PI) / 180, width, height, opts.getInsets());
  let insetKey = "";
  /** Shift of the picture into the free part of the screen, px; it moves smoothly when a panel opens. */
  let shift = 0;
  const freeShare = () => {
    const ins = opts.getInsets();
    return Math.max(0.2, (height - ins.top - ins.bottom) / Math.max(1, height));
  };
  /** Radius that the overview has to hold; the playful screen lets the drop come closer to the edges. */
  const reach = () => droplet.cap.a * SCENE_PER_UM * (opts.getInsets().tight ? 0.88 : 1);
  const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let laidOut = false;
  const resize = () => {
    const r = host.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    renderer.setSize(width, height, false);
    rig.resize(width, height);
    applyQuality();
    insetKey = "";
    // the host is hidden while the scene is built: its first real size is the one to fit the drop into
    rig.keepFramed(reach(), width / height, freeShare(), !laidOut);
    if (width > 1 && height > 1) laidOut = true;
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  rig.fit(reach(), width / height, freeShare());
  rig.home(true);

  const applyInsets = () => {
    const ins = opts.getInsets();
    const want = (ins.top - ins.bottom) / 2;
    const key = `${width}x${height}:${ins.top}:${ins.bottom}`;
    if (key === insetKey && shift === want) return;
    // a card opened or closed over the section: fit it into the free part again
    if (key !== insetKey && xrayOn && xrayCell != null) rig.refit(sectionDistance());
    const first = insetKey === "";
    insetKey = key;
    shift = first || still || Math.abs(want - shift) < 0.5 ? want : damp(shift, want, 10, lastDt);
    rig.camera.setViewOffset(width, height, 0, -shift, width, height);
  };

  // --- pointer handling for tools and selection ---------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pointers = new Set<number>();
  let tap: { x: number; y: number; t: number } | null = null;
  let dragging = false;
  let panSpace = false;
  let hover: { x: number; y: number } | null = null;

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

  /** Objects near a point of the screen, the one under the finger first. */
  const hitsUnder = (clientX: number, clientY: number): Hit[] => {
    const ray = rayAt(clientX, clientY);
    return hitsAlong(world, orgFrame, ray.origin, ray.direction, pixelWorldSize(1, (rig.camera.fov * Math.PI) / 180, height));
  };

  /** The picture may lag behind the model for a moment, so the tool gets the place that the model knows. */
  const pickCell = (clientX: number, clientY: number): { x: number; y: number } | null => {
    for (const h of hitsUnder(clientX, clientY)) {
      const cell = h.target.type === "cell" ? world.find(h.target.id) : null;
      if (cell) return { x: cell.x, y: cell.y };
    }
    return null;
  };

  /** The cell under the finger, a tap until it moves; then it goes in the plane that faces the look. */
  let grab: { id: number; x: number; y: number; moved: boolean } | null = null;
  const grabPlane = new THREE.Plane();
  const grabAt = new THREE.Vector3();
  const grabShift = new THREE.Vector3();
  const grabSpot = { x: 0, y: 0, z: 0 };
  const startGrab = (e: PointerEvent) => {
    if (e.button !== 0 || xrayOn || !opts.mayGrab?.()) return;
    const cell = world.find(cellUnder(hitsUnder(e.clientX, e.clientY)));
    if (!cell) return;
    worldToScene(cell.x, cell.y, cell.z, grabSpot);
    grabAt.set(grabSpot.x, grabSpot.y, grabSpot.z);
    grabPlane.setFromNormalAndCoplanarPoint(rig.camera.getWorldDirection(new THREE.Vector3()), grabAt);
    if (!rayAt(e.clientX, e.clientY).intersectPlane(grabPlane, grabShift)) return;
    grabShift.sub(grabAt);
    grab = { id: cell.id, x: e.clientX, y: e.clientY, moved: false };
    rig.controls.enabled = false;
  };
  const moveGrab = (e: PointerEvent): boolean => {
    if (!grab) return false;
    if (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6) return true;
    grab.moved = true;
    if (!rayAt(e.clientX, e.clientY).intersectPlane(grabPlane, grabAt)) return true;
    grabAt.sub(grabShift);
    const p = sceneToWorld(grabAt.x, grabAt.y, grabAt.z);
    opts.onGrab?.(grab.id, p.x, p.y, Math.max(0, p.zUm));
    return true;
  };
  const endGrab = () => {
    if (!grab) return;
    if (grab.moved) opts.onRelease?.();
    grab = null;
    rig.controls.enabled = true;
  };
  /** The second finger lets the cell go; it comes before the camera hears about it, so that a pinch works at once. */
  const onSecond = () => {
    if (pointers.size > 0) endGrab();
  };

  const pickPart = (clientX: number, clientY: number, touchPx: number): PartHit | null => {
    rayAt(clientX, clientY);
    return xray && xrayCell != null ? xray.pick(ndc, touchPx / height) : null;
  };

  const onDown = (e: PointerEvent) => {
    pointers.add(e.pointerId);
    if (pointers.size >= 2) {
      tap = null;
      dragging = false;
      return;
    }
    if (panSpace) return;
    const tool = opts.getTool();
    if (tool === "watch") {
      if (e.button === 0) tap = { x: e.clientX, y: e.clientY, t: performance.now() };
      startGrab(e);
      return;
    }
    if (e.button !== 0) return;
    const p = tool === "favor" || tool === "cross" ? (pickCell(e.clientX, e.clientY) ?? worldFromRay(e.clientX, e.clientY)) : worldFromRay(e.clientX, e.clientY);
    if (!p) return;
    dragging = true;
    opts.onPoint(p, false);
  };
  const onLeave = () => {
    hover = null;
  };
  const onMove = (e: PointerEvent) => {
    hover = e.pointerType === "touch" ? null : { x: e.clientX, y: e.clientY };
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (moveGrab(e)) return;
    if (!dragging || pointers.size >= 2 || panSpace) return;
    const p = worldFromRay(e.clientX, e.clientY);
    if (p) opts.onPoint(p, true);
  };
  const onUp = (e: PointerEvent) => {
    const was = grab?.moved ? null : tap;
    endGrab();
    const count = pointers.size;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) dragging = false;
    tap = null;
    if (was && count === 1 && !panSpace && xrayOn && performance.now() - was.t < 600) {
      const part = pickPart(e.clientX, e.clientY, e.pointerType === "touch" ? 14 : 6);
      opts.onPickPart?.(part?.part ?? null, part?.piece ?? null);
      // past every part: the tap may mean another object of the drop
      if (!part) opts.onTap?.(hitsUnder(e.clientX, e.clientY).filter((h) => !(h.target.type === "cell" && h.target.id === xrayCell)), false);
    } else if (was && count === 1 && !panSpace && !xrayOn && performance.now() - was.t < 600) {
      opts.onTap?.(hitsUnder(e.clientX, e.clientY), false);
    }
  };
  const onCancel = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    endGrab();
    tap = null;
    dragging = false;
  };
  const onDoubleClick = (e: MouseEvent) => {
    // over a section a single tap has already done everything
    if (opts.getTool() !== "watch" || xrayOn) return;
    opts.onTap?.(hitsUnder(e.clientX, e.clientY), true);
  };
  const onContextMenu = (e: MouseEvent) => e.preventDefault();
  canvas.addEventListener("pointerdown", onSecond, true);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("contextmenu", onContextMenu);

  // --- frame loop ------------------------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  /** Seconds that the living picture has moved; it stands while the drop stands. */
  let alive = 0;
  const ghostSpot = { x: 0, y: 0, z: 0 };
  const slotOf = (id: number) => orgFrame.id.subarray(0, orgFrame.count).indexOf(id);
  /** Place of a drawn cell in the units of the model. */
  const worldAt = (i: number) => sceneToWorld(orgFrame.x[i]!, 0, orgFrame.z[i]!);
  let lastDt = 1 / 60;
  let calm = 1;
  const clock = new LiveClock();
  const pace = new FramePace();
  let frameN = 0;
  let fps = 60;
  let skyKey = "";
  let volume: FieldVolume | null = null;
  let volumeAt = -1;
  let fieldLayer = 2;
  let sliceKey = "";
  let tool = opts.getTool();

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!pace.ready(now)) return;
    opts.onFrame?.(now - last);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    lastDt = dt;
    const hold = softSave.waits;
    softSave.piece(world);
    // the poses are drawn between the last two steps, so a crowd does not need a step on every frame
    calm = crowdStride(world.orgs.length, calm);
    clock.frame(world, dt, calm, hold);
    const stepped = performance.now();
    frameN++;
    world.noteFrame(dt * 1000, clock.steps);
    fpsMeter.frame(now, world.paused || world.experimentHold);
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
    if (paintThisFrame(world.performanceMode, frameN)) clock.show(world, cellHand.id, () => render(now / 1000));
    const drawn = performance.now() - stepped;
    fpsMeter.work(clock.cost, drawn, clock.given);
    opts.onWork?.(clock.ms, drawn);
  };

  /** Take the pose of the selected cell and hide its plain body; the last pose stays when the cell is gone. */
  const trackSection = (t: number) => {
    let slot = -1;
    for (let i = 0; i < orgFrame.count; i++) {
      if (orgFrame.flags[i]! & FLAG_SELECTED) {
        slot = i;
        break;
      }
    }
    xrayDead = slot < 0 || isDeadAt(orgFrame, slot);
    if (xrayDead || !xray) {
      if (slot >= 0 && xray && xrayCell === orgFrame.id[slot]) orgFrame.radius[slot] = 0;
      return;
    }
    xrayPose.x = orgFrame.x[slot]!;
    xrayPose.y = orgFrame.y[slot]!;
    xrayPose.z = orgFrame.z[slot]!;
    xrayPose.yaw = orgFrame.yaw[slot]!;
    xrayPose.radius = orgFrame.radius[slot]!;
    orgFrame.radius[slot] = 0;
    const id = orgFrame.id[slot]!;
    if (id !== xrayCell) {
      xrayCell = id;
      xrayPart = null;
      xrayPiece = null;
      xrayPlanAt = -1;
      xrayKind = null;
      xrayLevel = level;
      xrayStateAt = -1;
      xray.reset();
      rig.focusSection(xrayPose, sectionDistance());
    }
    if (xrayStateAt < 0 || t - xrayStateAt > 0.2) {
      xrayStateAt = t;
      const details = readCellDetails(world, id);
      const state = details ? readXrayState(world, details) : null;
      const blood = details ? readBloodLook(world, id) : null;
      const cuts = JSON.stringify([details?.lost, details?.cuts, blood?.brood, blood?.stage]);
      if (details && (xrayPlanAt < 0 || t - xrayPlanAt > 1 || cuts !== xrayCuts)) {
        xrayCuts = cuts;
        xrayPlanAt = t;
        xrayKind ??= kindOf(details);
        xray.setPlan(planOf(details, xrayLevel, xrayKind, blood));
      }
      if (state) {
        const visual = visualOf(state);
        // a salt lover in fresh water swells: the picture of a body shrunk by salt is not for it
        if (details!.form === "halo") visual.signs.squeeze = 0;
        xray.setVisual(visual, readBody(world.find(id)!, details!.position.neighbors42), blood, details!);
      }
    }
  };

  /** The same for a thing: its dot moves in steps, so the drawing glides after it. */
  const trackThing = (t: number, thing: Thing) => {
    if (!xray) return;
    if (xrayCell !== THING_SLOT) {
      xrayCell = THING_SLOT;
      xrayPart = null;
      xrayPiece = null;
      xrayStateAt = -1;
      xrayLevel = level;
      xrayDead = false;
      xray.reset();
      placeThing(world, thing, xrayPose);
      xrayPose.yaw = 0;
      xrayPose.radius = THING_RADIUS;
      rig.focusSection(xrayPose, sectionDistance());
    } else if (!isPresent(world, thing)) return;
    placeThing(world, thing, thingAt);
    const k = 1 - Math.exp(-lastDt * 7);
    xrayPose.x += (thingAt.x - xrayPose.x) * k;
    xrayPose.y += (thingAt.y - xrayPose.y) * k;
    xrayPose.z += (thingAt.z - xrayPose.z) * k;
    if (xrayStateAt < 0 || t - xrayStateAt > 0.2) {
      xrayStateAt = t;
      const facts = readThingFacts(world, thing);
      xray.setThing(thingPlanOf(thing, thingSeed, xrayLevel, facts), thingVisualOf(facts));
    }
  };

  /** Scene units under one pixel at the distance of one unit. */
  const unitsPerPixelAtOne = () => (2 * Math.tan((rig.camera.fov * Math.PI) / 360)) / Math.max(1, height);

  const render = (t: number) => {
    applyInsets();
    droplet.update(world.droplet);
    applySubstrateVisuals();
    recordPoses(world, poses, t);
    collectOrganisms(world, poses, t, orgFrame, settings.cellScale);
    glide.begin(world.time, lastDt);
    for (let i = 0; i < orgFrame.count; i++) {
      if (orgFrame.id[i] === cellHand.id) {
        // the cell in the hand is where the finger is, without the softening of sudden moves
        glide.forget(cellHand.id);
        const held = worldToScene(cellHand.x, cellHand.y, cellHand.zUm ?? 0);
        orgFrame.x[i] = held.x;
        if (cellHand.zUm !== undefined) orgFrame.y[i] = held.y;
        orgFrame.z[i] = held.z;
        continue;
      }
      glide.show(orgFrame.id[i]!, orgFrame.x[i]!, orgFrame.y[i]!, orgFrame.z[i]!, orgFrame.radius[i]!, shownAt);
      orgFrame.x[i] = shownAt.x;
      orgFrame.y[i] = shownAt.y;
      orgFrame.z[i] = shownAt.z;
    }
    keepInCap(world, orgFrame, settings.cellScale, organisms.flagellaOn, (id) => organisms.motion.stretchOf(id));
    rig.keepFramed(reach(), width / height, freeShare());
    collectParticles(world, QUALITY[level].particleScale, partFrame);
    collectLight(world, lightFrame);
    if (xrayOn && xrayThing) trackThing(t, xrayThing);
    else if (xrayOn) trackSection(t);
    if (on("tracers")) {
      stepTracers(tracerState, world, TRACERS[level]);
      tracerLayer.update(tracerState);
    }
    const dose = hover ? (opts.getDosePreview?.() ?? null) : null;
    dosePreview.update(dose, dose && hover ? worldFromRay(hover.x, hover.y) : null, t);
    const md = opticsOf(mode, world.blood !== null);

    lamp.position.set(lightFrame.x, lightFrame.y, lightFrame.z);
    glow.position.copy(lamp.position);
    bulb.position.copy(lamp.position);
    const p = lightFrame.power;
    // over the drop the lamp would only dazzle: it is seen from the side, or while the person moves it
    const aside = tool === "light" ? 1 : Math.min(1, Math.max(0, 1.25 - (2.2 * Math.max(0, rig.camera.position.y - rig.controls.target.y)) / Math.max(1e-3, rig.camera.position.distanceTo(rig.controls.target))));
    glow.material.opacity = 0.7 * aside * Math.min(1, p);
    bulb.material.opacity = aside;
    lamp.intensity = 3.5 * p * md.lamp;
    hemi.intensity = (0.35 + 0.45 * Math.min(1.3, p)) * md.hemi;
    // the microscope modes have light of their own, so the weather is shown only in the usual view
    const now = performance.now();
    dropFx.reduced = still;
    const blood = world.blood !== null;
    const amb = md.bg ? null : dropFx.ambience(world, now);
    if (amb) dropFx.env.update(world, now, still);
    glow.visible = bulb.visible = !blood && aside > 0.02;
    fxLayer.group.visible = false;
    if ((amb || world.bubbles || world.blood) && !xrayOn) fxLayer.update(orgFrame, droplet, amb ?? NO_WEATHER, now, rig.camera.position.length() * unitsPerPixelAtOne(), world, amb ? { at: rig.camera.position, unitsAtOne: unitsPerPixelAtOne(), clock: alive * 1000 } : undefined);
    tearLayer.update(xrayOn ? undefined : world.blood?.wound?.wounds, droplet.cap);
    const wobble = xrayOn ? null : dropFx.wobble(now);
    scene.scale.set(wobble?.sx ?? 1, wobble?.sy ?? 1, wobble?.sx ?? 1);
    const night = Math.round((amb?.night ?? 0) * 6) / 6;
    const sun = Math.round((amb?.sun ?? 0) * 6) / 6;
    hemi.color.set(blood ? 0xffc4c0 : 0xbfe9ff).lerp(NIGHT, night * 0.8);
    const key = `${lightFrame.weather}|${lightFrame.season}|${mode}|${blood}|${night}|${sun}`;
    if (key !== skyKey) {
      skyKey = key;
      const [near, far] = md.bg ?? skyColors(lightFrame.weather, lightFrame.season, blood);
      setBackground(near, far, night, sun);
    }
    const dark = amb?.night ?? 0;
    const running = !world.paused && !world.experimentHold && !still;
    if (running) alive += lastDt;
    const u = droplet.water;
    u.uLight.value.copy(lamp.position);
    u.uPower.value = blood ? 1 : p;
    u.uTime.value = alive;
    u.uNight.value = dark;
    u.uWarm.value = amb?.warm ?? 0;
    u.uFrost.value = amb?.frost ?? 0;
    u.uSalt.value = amb?.salt ?? 0;
    showMedium(u, amb ? dropFx.env : null);
    u.uGrid.value = settings.grid && !opts.getInsets().tight ? 1 : 0;
    // the steepest part of the wall in sight, for the glint at the edge
    const lookDown = Math.acos(Math.min(1, Math.max(-1, (rig.camera.position.y - rig.controls.target.y) / Math.max(1e-3, rig.camera.position.distanceTo(rig.controls.target)))));
    u.uSteep.value = Math.min(1.5, droplet.cap.alpha + lookDown + Math.atan((droplet.cap.a * SCENE_PER_UM) / Math.max(1, rig.camera.position.length())));

    // what the cells do to each other, and how each of them moves
    acts.look(world, now);
    const cells = orgFrame.count;
    for (const e of acts.acts) {
      const k = (now - e.at) / ACT_MS.swallow;
      if (e.kind !== "swallow" || !e.who || k < 0 || k >= SWALLOWED) continue;
      const eater = slotOf(e.a);
      if (eater < 0) continue;
      const here = worldAt(eater);
      const spot = ghostOf(e, { x: here.x, y: here.y, r: 1 }, k)!;
      worldToScene(spot.x, spot.y, 0, ghostSpot);
      ghostSpot.y = orgFrame.y[eater]! + orgFrame.radius[eater]! * 0.35;
      addGhost(orgFrame, e.who, ghostSpot, spot.r * settings.cellScale * UM_PER_WORLD * SCENE_PER_UM, now * 0.004 * k);
    }
    organisms.motion.update(orgFrame, acts.acts, acts.bonds, acts.ripe, running ? lastDt : 0, now);
    organisms.uniforms.uNight.value = dark;
    organisms.uniforms.uLamp.value.copy(lamp.position);
    organisms.update(orgFrame, alive, rig.camera.position);
    // a prey on its way in is no cell of the drop: a finger or the camera must not find it
    orgFrame.count = cells;
    glows.mesh.visible = false;
    if (!md.bg || mode === "dark") glows.update(orgFrame, acts.acts, acts.bonds, { now, time: alive, night: dark, gain: on("bloom") ? 1 : 0.55, halos: QUALITY[level].clearCells, scale: settings.cellScale });
    const pixels = (renderer.getPixelRatio() * height) / (2 * Math.tan((rig.camera.fov * Math.PI) / 360));
    particles.uniforms.uTime.value = droplet.specks.uniforms.uTime.value = alive;
    particles.uniforms.uNight.value = dark;
    particles.uniforms.uScale.value = droplet.specks.uniforms.uScale.value = pixels;
    particles.update(partFrame);

    // Field slice or volume: refresh the model's field copy ~4 times a second, not every frame.
    const asVolume = on("volume") && settings.fieldMode === "volume" && volumeFx != null;
    if (world.fieldView && world.fieldView !== "flow") {
      if (volumeAt < 0 || t - volumeAt > 0.25 || volume?.kind !== world.fieldView) {
        volume = fieldVolume(world);
        volumeAt = t;
        sliceKey = "";
        if (volume && volumeFx) volumeFx.upload(volume);
      }
      if (asVolume) {
        slice.hide();
        volumeFx!.update(droplet.cap, VOLUME_STEPS[level], t, cut);
      } else {
        volumeFx?.hide();
        const k = `${volumeAt}|${fieldLayer}`;
        if (k !== sliceKey) {
          slice.update(volume, fieldLayer, droplet.cap);
          sliceKey = k;
        }
      }
    } else if (volume || slice.mesh.visible) {
      volume = null;
      volumeAt = -1;
      slice.hide();
      volumeFx?.hide();
    }

    // Camera: follow the selected cell, or the centroid of the highlighted lineage.
    let fx = 0;
    let fy = 0;
    let fz = 0;
    let fn = 0;
    let selected = false;
    for (let i = 0; i < orgFrame.count; i++) {
      const f = orgFrame.flags[i]!;
      if (f & FLAG_SELECTED) {
        selected = true;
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
    if (xrayOn && xrayCell != null) rig.setFollowTarget({ x: xrayPose.x, y: xrayPose.y, z: xrayPose.z + xrayAimZ }, `x${xrayCell}`);
    else if (selected) rig.setFollowTarget({ x: fx, y: fy, z: fz }, `c${world.selectedId}`);
    // a chosen cell that is gone leaves the camera where it is; a species has a new middle with every birth and death
    else rig.setFollowTarget(fn > 0 && world.selectedId == null ? { x: fx / fn, y: fy / fn, z: fz / fn } : null, `l${world.highlightLineage}:${fn}`);
    rig.update(lastDt);
    renderer.clippingPlanes = cut ? [cutPlane] : [];
    renderer.info.reset();
    const focusOn = on("dof") && selected;
    if (xrayOn && xray && xrayCell != null && xray.drawBehind(renderer, scene, rig.camera)) {
      // the drop is only a dark background now
    } else if (post && focusOn) {
      post.setFocus(focusOn ? Math.max(0.3, rig.camera.position.distanceTo(new THREE.Vector3(fx / fn, fy / fn, fz / fn))) : null);
      post.render(0.016);
    } else {
      renderer.render(scene, rig.camera);
    }
    if (xrayOn && xray && xrayCell != null) {
      renderer.clippingPlanes = [];
      xray.part = xrayPart;
      xray.piece = xrayPiece;
      xray.render(renderer, rig.camera, xrayPose, lastDt, xrayDead, world.paused);
    }
    capture.afterRender(t, canvas.style.filter || "none");
  };

  applyMode();
  applyEffects();
  raf = requestAnimationFrame(frame);

  return {
    setPreset(p) {
      rig.setPreset(p);
    },
    home() {
      droplet.update(world.droplet);
      applySubstrateVisuals(true);
      rig.fit(reach(), width / height, freeShare());
      rig.home();
    },
    zoomBy(f) {
      rig.zoomBy(f);
    },
    panByScreen(dxPx, dyPx) {
      rig.panByScreen(dxPx, dyPx, height);
    },
    setPanModifier(mods) {
      if (mods.space !== undefined) panSpace = mods.space;
      rig.setPanModifier(mods);
    },
    focusSelected(closeUp = true) {
      let fx = 0;
      let fy = 0;
      let fz = 0;
      let fn = 0;
      for (let i = 0; i < orgFrame.count; i++) {
        const f = orgFrame.flags[i]!;
        // by the id: a cell chosen a moment ago has no flag before the next frame
        if (orgFrame.id[i] === world.selectedId) {
          rig.focusPoint(
            { x: orgFrame.x[i]!, y: orgFrame.y[i]!, z: orgFrame.z[i]! },
            closeUp ? lensDistance(orgFrame.radius[i]!, (rig.camera.fov * Math.PI) / 180, rig.camera.aspect) : 3.2,
          );
          return;
        }
        if (f & FLAG_LINEAGE) {
          fx += orgFrame.x[i]!;
          fy += orgFrame.y[i]!;
          fz += orgFrame.z[i]!;
          fn++;
        }
      }
      if (fn > 0) {
        rig.focusPoint(
          { x: fx / fn, y: fy / fn, z: fz / fn },
          closeUp ? MICROSCOPE_DISTANCE_3D : 3.2,
        );
      }
    },
    setFollow(on) {
      if (on) rig.startFollow(4.5);
      else rig.follow = false;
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
    setCellScale(n) {
      settings.cellScale = n;
      remember();
    },
    setGrid(onNow) {
      settings.grid = onNow;
      remember();
    },
    setEffect(id, onNow) {
      settings.toggles[id] = onNow;
      remember();
      applyEffects();
    },
    setMicroscope(m) {
      mode = m;
      settings.microscope = m;
      remember();
      applyMode();
    },
    setFieldMode(m) {
      settings.fieldMode = m;
      remember();
      volumeAt = -1;
      sliceKey = "";
    },
    endXrayThing(how) {
      if (how === "fade") xrayDead = true;
      else {
        xray?.inject();
        // room for the piece of the cell under the virus
        xrayAimZ = xrayPose.radius * 0.35;
        rig.focusPoint({ x: xrayPose.x, y: xrayPose.y, z: xrayPose.z + xrayAimZ }, sectionDistance() * 1.3);
      }
    },
    setXray(on, thing = null) {
      xrayOn = on;
      xrayThing = on ? thing : null;
      xrayAimZ = 0;
      thingSeed++;
      xrayCell = null;
      if (!on) {
        rig.leaveSection();
        if (rig.follow && xrayPose.radius > 0) rig.focusPoint(xrayPose, 3.2);
        return;
      }
      if (!xray && !loading.has("xray")) {
        loading.add("xray");
        void import("./xray/layer.ts").then((m) => {
          if (!disposed) xray = new m.XrayLayer(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        });
      }
    },
    setXrayPart(part, piece = null) {
      xrayPart = part;
      xrayPiece = piece;
    },
    photo() {
      capture.photo();
    },
    startClip(seconds) {
      return capture.startClip(seconds, performance.now() / 1000);
    },
    stopClip() {
      capture.stopClip();
    },
    state() {
      const dist = rig.camera.position.distanceTo(rig.controls.target);
      const homeDist = rig.getHomeDistance();
      return {
        preset: rig.preset,
        follow: rig.follow,
        cut,
        choice,
        level,
        fps,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        distance: dist,
        homeDistance: homeDist,
        magnification: magnification3D(dist, homeDist),
        umPerPixel: umPerPixel3D(dist, rig.camera.fov, height, 100),
        cellScale: settings.cellScale,
        grid: settings.grid === true,
        microscope: mode,
        fieldMode: settings.fieldMode,
        field: volume ? { kind: volume.kind, planar: volume.planar, drawnAs: on("volume") && settings.fieldMode === "volume" && volumeFx ? "volume" : "slice" } : null,
        effects: Object.fromEntries(
          EFFECTS.map((e) => [e, { on: settings.toggles[e], available: effectAvailable(e, level), active: on(e) }]),
        ) as View3DState["effects"],
        recording: capture.recording,
        recordSeconds: capture.elapsed,
        canRecord: typeof MediaRecorder !== "undefined",
        nearCells: organisms.nearCount,
        flagella: organisms.flagellaCount,
        tracers: tracerState.count,
        xray: xrayOn,
        xrayKind: xrayKind ?? "rod",
        xrayParts: xrayOn && xray && xrayCell != null ? xray.parts() : [],
        xrayPieces: xrayOn && xray && xrayCell != null ? xray.pieces() : {},
      };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onSecond, true);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("dblclick", onDoubleClick);
      canvas.removeEventListener("contextmenu", onContextMenu);
      organisms.dispose();
      particles.dispose();
      glows.dispose();
      dosePreview.dispose();
      fxLayer.dispose();
      tearLayer.dispose();
      droplet.dispose();
      slice.dispose();
      tracerLayer.dispose();
      capture.dispose();
      lens?.dispose();
      volumeFx?.dispose();
      post?.dispose();
      xray?.dispose();
      bgTex?.dispose();
      scene.background = null;
      canvas.style.filter = "";
      glowTex.dispose();
      (glow.material as THREE.Material).dispose();
      bulb.geometry.dispose();
      (bulb.material as THREE.Material).dispose();
      rig.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
    debug: { renderer, rig, scene },
  };
}
