import { CX, CY, roleOf, WORLD, type Organism, type World } from "@/sim/world";
import { isBloodForm, type BloodForm } from "@/sim/world/species22";
import { rampRgb, substanceByView } from "@/sim/chemistry/substances";
import { paintThisFrame, visualLod } from "@/sim/perf/lod";
import { UM_PER_WORLD } from "@/sim/physics/units";
import {
  clampFocus2D,
  clampZoom2D,
  damp,
  MIN_ZOOM_2D,
  umPerPixel2D,
} from "@/ui/camera-math";
import { Glide, type Shown } from "@/view3d/glide";
import { opticsOf, type MicroscopeMode } from "@/view3d/microscope";
import {
  resolve2DSubstrateStyle,
  type SubstratePattern2D,
} from "@/view3d/substrate-visuals";
import { HAZE_SIDE } from "@/ui/drop-env";
import { dropFx, type Ambience, type FxShape, type Rgb } from "@/ui/drop-fx";
import { lightLevelAt } from "@/sim/world/views";
import { paintFx } from "@/ui/fx-paint";
import { addFibre, depthAlpha, depthOf01, FIBRE_TONE, fibresOf, focusOf, hash01, isSoftShape, lookOfRed, breathAlpha, paintClumpCoat, paintClumpShade, paintCurrent, paintRedCell, paintTear, paintSoft, redCells, SEEDLING_LOOKS, DISC, type SoftShape } from "@/ui/blood-2d";
import { PLUG } from "@/sim/blood/vessel";
import { pulseNow } from "@/ui/blood-rhythm";
import { BODY_EXTENT, bodyOf, paintBeing } from "@/ui/bodies";
import { ACT_MS, cellActs } from "@/ui/cell-acts";
import { paintOver, paintUnder, type Spot } from "@/ui/acts-paint";
import { cellSprites, isCrowd, MOST_BUSY, SPRITE_MAX_PX } from "@/ui/cell-sprites";
import { crowdStride, FramePace, StillWatch } from "@/ui/frame-pace";
import { LiveClock } from "@/ui/live-clock";
import { softSave } from "@/ui/soft-save";
import { cellHand } from "@/ui/cell-hand";
import { depthOf, FREE, insideEdge, RIM_STEPS, speckInside, type Placed, type Speck } from "@/ui/drop-edge";
import { reachOf } from "@/ui/body-reach";
import { clampTarget, easeLens, wholeDrop } from "@/ui/lens-2d";
import { paintLive, traceLive } from "@/ui/live-body";
import { lifeFlows, type PutFlow } from "@/ui/life-flows";
import { heldAt, HELD_SIZE, liveScenes, liveShare, paintScenes, type LiveCell, type Mood } from "@/ui/live-scenes";
import { fpsMeter } from "@/ui/fps-meter";
import type { CursorPreview2D } from "@/ui/tool-preview";

/** `tight`: the drop fills the free part of the screen, without the wide margin of the science view. */
export type Insets = { top: number; bottom: number; tight?: boolean };

type View = { scale: number; ox: number; oy: number; dpr: number; padTop: number; padBottom: number };

const view: View = { scale: 1, ox: 0, oy: 0, dpr: 1, padTop: 0, padBottom: 0 };
const lens = {
  zoom: 1,
  targetZoom: 1,
  focusX: CX,
  focusY: CY,
  targetX: CX,
  targetY: CY,
  follow: false,
  /** What is followed, and how far the look still is from it: only the way to a new target takes time. */
  followKey: null as string | null,
  leadX: 0,
  leadY: 0,
  /** The followed cell is gone: the look stays where it is until the person moves it. */
  hold: false,
  /** Free part of the screen, moved smoothly when a panel opens. */
  top: -1,
  bottom: -1,
  insetKey: "",
  span: WORLD,
  tight: false,
  mode: "sky" as MicroscopeMode,
  reticle: false,
  umPerPixel: 0,
  cursor: null as CursorPreview2D | null,
  /** Frames of one model step, by the size of the crowd: 1, 2 or 3. */
  stride: 1,
  /** The same steps for the cells on the screen alone: they decide how the picture is painted. */
  shownStride: 1,
  /** So many living bodies on the screen that they are copied from ready pictures. */
  crowd: false,
  /** Clock of the bonds between cells; it stands with the drop. */
  clock: 0,
  /** How alive the cells are painted, 0..1: one number for all of them. */
  alive: 0,
};

const order: Organism[] = [];
const glide = new Glide();
const shown = new Map<number, Shown & Placed & { depth: number }>();

/** Shown place of a cell: the picture softens the sudden pushes of the model. */
export const placeOf = (o: Organism): { x: number; y: number } => shown.get(o.id) ?? o;

/** Shown place of a spore, a grain or a crumb; the same object is given back until the next call. */
export const placeOfSpeck = (world: World, m: Speck): Speck => {
  rimOf = world;
  return speckInside(m, rimHere, speckAt);
};
/** One function for all of them, so that a frame makes no objects. */
let rimOf: World | null = null;
const rimHere = (a: number) => rimOf!.membraneRadius(a);
const speckAt: Speck = { x: 0, y: 0 };
/** Two new halves come out of one place, so a young cell finds its own depth at the edge only later, model seconds. */
const YOUNG = 2;

/** `ahead`: model time that the picture is ahead of the last step, see `crowdStride`. */
function recordShown(world: World, dt: number, ahead: number, now: number) {
  glide.begin(world.time + ahead, dt);
  if (shown.size > world.orgs.length * 2 + 64) shown.clear();
  for (const o of world.orgs) {
    if (o.dead) continue;
    let p = shown.get(o.id);
    if (!p) shown.set(o.id, (p = { x: 0, y: 0, z: 0, free: FREE, depth: o.age < YOUNG ? 0 : 1 }));
    if (cellHand.id === o.id) {
      // the finger is the place: a softened move would lag behind it
      glide.forget(o.id);
      p.x = o.x;
      p.y = o.y;
    } else glide.show(o.id, o.x + o.vx * ahead, o.y + o.vy * ahead, 0, o.radius, p);
  }
  if (!reduceMotion) partHalves(now);
  const rimAt = (a: number) => world.membraneRadius(a);
  const big = bodyScale();
  // a thin line keeps its thickness on the screen, so on a small drop it is wide against a cell
  const line = Math.min(6, 2 / Math.max(1e-3, view.scale / view.dpr));
  for (const o of world.orgs) {
    const p = o.dead ? undefined : shown.get(o.id);
    if (!p) continue;
    // the finger holds the cell where it is, so there it has no depth of its own
    const goal = o.age < YOUNG || cellHand.id === o.id ? 0 : 1;
    p.depth += (goal - p.depth) * Math.min(1, dt * 3);
    const angle = o.angle + (liveScenes.moods.get(o.id)?.turn ?? 0);
    insideEdge(p, { radius: o.radius, angle, reach: reachOf(o), rest: o.dormant, split: cellActs.ripe.get(o.id), depth: p.depth * depthOf(o.id, o.radius * big, world.membraneRadius(0)) }, big, line, rimAt);
  }
}

/** Two new halves come out of one place and part softly. */
function partHalves(now: number) {
  for (const e of cellActs.acts) {
    if (e.kind !== "birth") continue;
    const k = (now - e.at) / (ACT_MS.birth * 0.6);
    const a = shown.get(e.a);
    const b = shown.get(e.b);
    if (k >= 1 || !a || !b) continue;
    const pull = 0.72 * (1 - Math.max(0, k)) ** 2;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    for (const p of [a, b]) {
      p.x += (mx - p.x) * pull;
      p.y += (my - p.y) * pull;
    }
  }
}
const bubbles: { a: number; s: number; p: number; r: number }[] = Array.from({ length: 7 }, (_, i) => ({
  a: (i / 7) * Math.PI * 2,
  s: 0.25 + (i % 3) * 0.12,
  p: i * 1.7,
  r: 3 + (i % 4) * 1.6,
}));

let reduceMotion = false;

function hsl(h: number, s: number, l: number, a = 1) {
  const hue = ((h % 360) + 360) % 360;
  return a === 1 ? `hsl(${hue} ${s}% ${l}%)` : `hsl(${hue} ${s}% ${l}% / ${a})`;
}

export function clientToWorld(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) / rect.width) * canvas.width;
  const py = ((clientY - rect.top) / rect.height) * canvas.height;
  return { x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale };
}

export function getCamera() {
  return {
    zoom: lens.zoom,
    targetZoom: lens.targetZoom,
    follow: lens.follow,
    umPerPixel: lens.umPerPixel,
    mode: lens.mode,
    reticle: lens.reticle,
  };
}

export function setFollowEnabled(on: boolean) {
  lens.follow = on;
  lens.followKey = null;
  if (on && lens.targetZoom < 2.2) {
    lens.targetZoom = 2.6;
    if (reduceMotion) lens.zoom = lens.targetZoom;
  }
}

/** «Вся капля». The chosen cell stays chosen, the look just lets it go. */
export function resetCamera() {
  wholeDrop(lens, reduceMotion);
}

export function focusOnWorld(
  x: number,
  y: number,
  targetZoom = Math.max(lens.targetZoom, 5),
  follow = true,
) {
  const z = clampZoom2D(targetZoom);
  const clamped = clampFocus2D(x, y, CX, CY, lens.span, z);
  lens.targetZoom = z;
  lens.targetX = clamped.x;
  lens.targetY = clamped.y;
  lens.follow = follow;
  lens.followKey = null;
  lens.hold = false;
  if (reduceMotion) {
    lens.zoom = z;
    lens.focusX = clamped.x;
    lens.focusY = clamped.y;
  }
}

export function setMicroscope2D(mode: MicroscopeMode) {
  lens.mode = mode;
}

export function setReticle2D(on: boolean) {
  lens.reticle = on;
}

export function setCursorPreview2D(preview: CursorPreview2D | null) {
  lens.cursor = preview;
}

function easeInsets(canvas: HTMLCanvasElement, insets: Insets, dt: number) {
  const key = `${canvas.clientWidth}x${canvas.clientHeight}`;
  const at = (now: number, want: number) => (reduceMotion || Math.abs(want - now) < 0.5 ? want : damp(now, want, 10, dt));
  const first = key !== lens.insetKey;
  lens.insetKey = key;
  lens.top = first ? insets.top : at(lens.top, insets.top);
  lens.bottom = first ? insets.bottom : at(lens.bottom, insets.bottom);
}

function layout(canvas: HTMLCanvasElement, wanted: Insets) {
  const insets = lens.insetKey === "" ? wanted : lens;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW < 2 || cssH < 2) return null;
  // many small cells on a small screen: a slightly softer picture instead of heat
  const most = lens.shownStride >= 3 && cssW < 900 ? 1.5 : 2;
  const dpr = Math.min(most, window.devicePixelRatio || 1);
  const availH = Math.max(120, cssH - insets.top - insets.bottom);
  const fit = (Math.min(cssW, availH) / lens.span) * 0.98;
  const scaleCss = fit * lens.zoom;
  view.dpr = dpr;
  view.scale = scaleCss * dpr;
  view.padTop = insets.top * dpr;
  view.padBottom = insets.bottom * dpr;
  view.ox = (cssW / 2 - lens.focusX * scaleCss) * dpr;
  view.oy = (insets.top + availH / 2 - lens.focusY * scaleCss) * dpr;
  return {
    cssW,
    cssH,
    dpr,
    availH,
    fit,
    bw: Math.round(cssW * dpr),
    bh: Math.round(cssH * dpr),
  };
}

export function zoomAt(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  factor: number,
  insets: Insets,
) {
  const box = layout(canvas, insets);
  if (!box || view.scale <= 0) return;
  const rect = canvas.getBoundingClientRect();
  const relX = clientX - rect.left;
  const relY = clientY - rect.top;

  const beforeScale = box.fit * lens.targetZoom;
  const beforeOx = box.cssW / 2 - lens.targetX * beforeScale;
  const top = lens.insetKey === "" ? insets.top : lens.top;
  const beforeOy = top + box.availH / 2 - lens.targetY * beforeScale;
  const beforeX = (relX - beforeOx) / beforeScale;
  const beforeY = (relY - beforeOy) / beforeScale;

  const next = clampZoom2D(lens.targetZoom * factor);
  lens.hold = false;
  if (next <= 1.002) {
    lens.targetZoom = MIN_ZOOM_2D;
    lens.targetX = CX;
    lens.targetY = CY;
    lens.follow = false;
  } else {
    lens.targetZoom = next;
    if (!lens.follow) {
      const nextScale = box.fit * next;
      const nextOx = box.cssW / 2 - lens.targetX * nextScale;
      const nextOy = top + box.availH / 2 - lens.targetY * nextScale;
      const afterX = (relX - nextOx) / nextScale;
      const afterY = (relY - nextOy) / nextScale;
      const clamped = clampFocus2D(
        lens.targetX + (beforeX - afterX),
        lens.targetY + (beforeY - afterY),
        CX,
        CY,
        lens.span,
        next,
      );
      lens.targetX = clamped.x;
      lens.targetY = clamped.y;
    }
  }
  if (reduceMotion) {
    lens.zoom = lens.targetZoom;
    lens.focusX = lens.targetX;
    lens.focusY = lens.targetY;
  }
}

export function zoomCenter(canvas: HTMLCanvasElement, factor: number, insets: Insets) {
  const rect = canvas.getBoundingClientRect();
  const avail = Math.max(120, rect.height - insets.top - insets.bottom);
  zoomAt(canvas, rect.left + rect.width / 2, rect.top + insets.top + avail / 2, factor, insets);
}

export function panByScreen(canvas: HTMLCanvasElement, dxClient: number, dyClient: number) {
  if ((lens.zoom <= 1.005 && lens.targetZoom <= 1.005) || view.scale <= 0) return;
  lens.follow = false;
  lens.hold = false;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const dxWorld = ((dxClient / rect.width) * canvas.width) / view.scale;
  const dyWorld = ((dyClient / rect.height) * canvas.height) / view.scale;
  lens.focusX -= dxWorld;
  lens.focusY -= dyWorld;
  lens.targetX = lens.focusX;
  lens.targetY = lens.focusY;
  clampTarget(lens);
}

export function panByScreenSmooth(canvas: HTMLCanvasElement, dxClient: number, dyClient: number) {
  if ((lens.zoom <= 1.005 && lens.targetZoom <= 1.005) || view.scale <= 0) return;
  lens.follow = false;
  lens.hold = false;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const dxWorld = ((dxClient / rect.width) * canvas.width) / view.scale;
  const dyWorld = ((dyClient / rect.height) * canvas.height) / view.scale;
  const clamped = clampFocus2D(
    lens.targetX - dxWorld,
    lens.targetY - dyWorld,
    CX,
    CY,
    lens.span,
    lens.targetZoom,
  );
  lens.targetX = clamped.x;
  lens.targetY = clamped.y;
  if (reduceMotion) {
    lens.focusX = clamped.x;
    lens.focusY = clamped.y;
  }
}

function followTarget(world: World): { x: number; y: number; key: string } | null {
  if (world.selectedId != null) {
    for (const o of world.orgs) {
      if (o.id === world.selectedId && !o.dead) return { ...placeOf(o), key: `c${o.id}` };
    }
    return null;
  }
  if (world.highlightLineage != null) {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const o of world.orgs) {
      if (o.dead || o.lineage !== world.highlightLineage) continue;
      x += placeOf(o).x;
      y += placeOf(o).y;
      n++;
    }
    // every birth and death moves the middle of a species: a new middle is a new target
    if (n > 0) return { x: x / n, y: y / n, key: `l${world.highlightLineage}:${n}` };
  }
  return null;
}

function tightSpan(world: World): number {
  let most = 0;
  for (let i = 0; i < 16; i++) most = Math.max(most, world.membraneRadius((i / 16) * Math.PI * 2));
  return most * 2.08 + 20;
}

function easeCamera(world: World, dt: number) {
  const targetSpan = lens.tight ? tightSpan(world) : Math.max(WORLD, world.membraneRadius(0) * 2.22 + 70);
  lens.span = reduceMotion ? targetSpan : damp(lens.span, targetSpan, 2.5, dt);

  easeLens(lens, () => followTarget(world), dt, reduceMotion);
}

export function bindCanvas(
  canvas: HTMLCanvasElement,
  world: World,
  getInsets: () => Insets,
): () => void {
  const motionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  reduceMotion = motionQuery?.matches ?? false;
  const onMotionChange = (ev: MediaQueryListEvent) => {
    reduceMotion = ev.matches;
  };
  motionQuery?.addEventListener?.("change", onMotionChange);

  // the model went on without this picture: nothing glides from the old places
  glide.reset();
  shown.clear();

  cellActs.clear();
  liveScenes.clear();

  let raf = 0;
  let last = performance.now();
  let frameN = 0;
  const clock = new LiveClock();
  const pace = new FramePace();
  const rest = new StillWatch();

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!pace.ready(now)) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const still = world.paused || world.experimentHold;
    lens.stride = crowdStride(world.orgs.length, lens.stride);
    const hold = softSave.waits;
    softSave.piece(world);
    clock.frame(world, dt, lens.stride, hold);
    if (!still) world.noteFrame(dt * 1000, clock.steps);
    frameN++;
    fpsMeter.frame(now, still);
    if (!paintThisFrame(world.performanceMode, frameN)) return fpsMeter.work(clock.cost, 0, clock.given);
    const began = performance.now();
    const insets = getInsets();
    dropFx.still = still;
    easeView(canvas, world, insets, dt);
    if (still && !rest.needs(stillKey(canvas, world), now, dropFx.busy(now) || cellActs.busy(now) || liveScenes.busy(now) || cellHand.id !== null)) return;
    clock.show(world, cellHand.id, () => paint(canvas, world, insets, dt, clock.ahead));
    fpsMeter.work(clock.cost, performance.now() - began, clock.given);
  };

  easeView(canvas, world, getInsets(), 1 / 60);
  paint(canvas, world, getInsets(), 1 / 60, 0);
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    motionQuery?.removeEventListener?.("change", onMotionChange);
    canvas.style.filter = "";
    dropFx.still = false;
    cellActs.clear();
    liveScenes.clear();
    lifeFlows.clear();
  };
}

/** Everything that a still picture depends on: the look, the choice of the person and the weather that they can change. */
function stillKey(canvas: HTMLCanvasElement, w: World): string {
  const r = (v: number) => Math.round(v * 100);
  const chosen = w.selectedId === null ? null : w.find(w.selectedId);
  return [
    r(lens.zoom * 10), Math.round(lens.focusX * 5), Math.round(lens.focusY * 5), Math.round(lens.span), Math.round(lens.top), Math.round(lens.bottom), canvas.clientWidth, canvas.clientHeight, lens.mode, lens.reticle,
    lens.cursor ? JSON.stringify(lens.cursor) : "", w.selectedId, w.highlightLineage, w.mateId, w.fieldView, w.substrate, w.weather, w.season, lifeFlows.on,
    w.orgs.length, w.motes.length, w.nectar.length, w.spores.length, w.toxins.length, w.sparks.length, w.parcels.length, w.microbes.phages.length, w.bubbles?.map((b) => `${r(b.x)},${r(b.y)}`).join(";"), r(w.time),
    r(w.temp), r(w.lightPower), r(w.light.x), r(w.light.y), r(w.salt), r(w.organic), r(w.silt), r(w.volume),
    chosen ? [r(chosen.x), r(chosen.y), r(chosen.radius), chosen.favored, chosen.dormant, chosen.lost?.join("+")].join() : "",
  ].join("|");
}

function drawCursorPreview(ctx: CanvasRenderingContext2D, world: World) {
  const c = lens.cursor;
  if (!c) return;
  const inv = 1 / Math.max(1, lens.zoom);
  ctx.save();
  ctx.strokeStyle = c.tone;
  ctx.fillStyle = c.tone;
  ctx.lineWidth = Math.max(0.7, 1.5 * inv);

  if (c.kind === "pipette" && (c.mode === "uniform" || c.mode === "surface")) {
    const rim = Math.max(40, c.uniformRadius ?? world.membraneRadius(0));
    ctx.beginPath();
    ctx.arc(CX, CY, rim, 0, Math.PI * 2);
    if (c.mode === "surface") {
      // a film: denser toward the rim, unlike the even tint of a mixed dose
      const film = ctx.createRadialGradient(CX, CY, rim * 0.35, CX, CY, rim);
      film.addColorStop(0, "transparent");
      film.addColorStop(1, c.tone);
      ctx.fillStyle = film;
      ctx.globalAlpha = 0.45;
    } else ctx.globalAlpha = 0.06;
    ctx.fill();
    ctx.fillStyle = c.tone;
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([6 * inv, 4 * inv]);
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.setLineDash([4 * inv, 3 * inv]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(4, c.radius), 0, Math.PI * 2);
    ctx.stroke();
  } else if (c.kind === "pipette") {
    const r = Math.max(6, c.radius);
    const cloud = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
    cloud.addColorStop(0, c.tone);
    cloud.addColorStop(1, "transparent");
    ctx.fillStyle = cloud;
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.tone;
    ctx.globalAlpha = 0.88;
    ctx.setLineDash([4 * inv, 3 * inv]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(1.2, 2.2 * inv), 0, Math.PI * 2);
    ctx.fill();
  } else if (c.kind === "seed") {
    const bodyR = Math.max(4.6, c.radius - 4);
    ctx.fillStyle = hsl(c.hue ?? 150, 72, 60, 0.28);
    ctx.beginPath();
    ctx.arc(c.x, c.y, bodyR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.setLineDash([3.5 * inv, 2.5 * inv]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(6, c.radius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = c.tone;
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(1.2, 2 * inv), 0, Math.PI * 2);
    ctx.fill();
  } else if (c.kind === "cross") {
    const liveMate = world.mateId != null ? world.find(world.mateId) : null;
    const fromX = liveMate && !liveMate.dead ? liveMate.x : c.fromX;
    const fromY = liveMate && !liveMate.dead ? liveMate.y : c.fromY;
    if (fromX != null && fromY != null) {
      ctx.globalAlpha = 0.78;
      ctx.setLineDash([5 * inv, 4 * inv]);
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(fromX, fromY, (liveMate?.radius ?? 10) + 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.92;
    ctx.setLineDash([4 * inv, 3 * inv]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(6, c.radius), 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(4, c.radius), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.setLineDash([4 * inv, 3 * inv]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(4, c.radius), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCursorLabel(ctx: CanvasRenderingContext2D, bw: number, bh: number) {
  const c = lens.cursor;
  if (!c || !c.label) return;
  const dpr = view.dpr;
  const text = c.sublabel ? `${c.label} · ${c.sublabel}` : c.label;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.font = `600 ${11.5 * dpr}px Outfit, system-ui, sans-serif`;
  const padX = 9 * dpr;
  const pillH = 22 * dpr;
  const pillW = ctx.measureText(text).width + padX * 2;
  const sx = c.x * view.scale + view.ox;
  const sy = c.y * view.scale + view.oy;
  const minY = view.padTop + 8 * dpr;
  const maxY = Math.max(minY, bh - view.padBottom - pillH - 8 * dpr);
  const px = Math.min(Math.max(8 * dpr, sx + 14 * dpr), Math.max(8 * dpr, bw - pillW - 8 * dpr));
  const py = Math.min(maxY, Math.max(minY, sy - pillH - 12 * dpr));

  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, pillH / 2);
  ctx.fillStyle = "rgba(7, 20, 28, 0.92)";
  ctx.fill();
  ctx.lineWidth = Math.max(1, dpr);
  ctx.strokeStyle = c.tone;
  ctx.stroke();

  ctx.fillStyle = "#d7f4ff";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(text, px + pillW / 2, py + pillH / 2);
  ctx.restore();
}

function drawReticle(ctx: CanvasRenderingContext2D, bw: number, bh: number) {
  if (!lens.reticle) return;
  const dpr = view.dpr;
  const cx = bw / 2;
  const availH = Math.max(120 * dpr, bh - view.padTop - view.padBottom);
  const cy = view.padTop + availH / 2;
  const r = Math.min(bw, availH) * 0.16;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.strokeStyle =
    lens.mode === "bright" ? "rgba(18, 42, 54, 0.28)" : "rgba(215, 244, 255, 0.24)";
  ctx.lineWidth = Math.max(1, dpr * 0.9);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.moveTo(cx - r * 1.4, cy);
  ctx.lineTo(cx - r * 0.35, cy);
  ctx.moveTo(cx + r * 0.35, cy);
  ctx.lineTo(cx + r * 1.4, cy);
  ctx.moveTo(cx, cy - r * 1.4);
  ctx.lineTo(cx, cy - r * 0.35);
  ctx.moveTo(cx, cy + r * 0.35);
  ctx.lineTo(cx, cy + r * 1.4);
  ctx.stroke();
  ctx.restore();
}

function easeView(canvas: HTMLCanvasElement, world: World, insets: Insets, dt: number) {
  lens.tight = insets.tight === true;
  easeInsets(canvas, insets, dt);
  easeCamera(world, dt);
}

function paint(canvas: HTMLCanvasElement, world: World, insets: Insets, dt: number, ahead: number) {
  const now = performance.now();
  cellActs.look(world, now);
  recordShown(world, dt, ahead, now);
  const box = layout(canvas, insets);
  if (!box) return;
  lens.umPerPixel = umPerPixel2D(view.scale / view.dpr, UM_PER_WORLD);
  const { bw, bh } = box;
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  // the sky covers the whole canvas, so the browser does not have to blend it with the page
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;

  const md = opticsOf(lens.mode, world.blood !== null);
  const subStyle = resolve2DSubstrateStyle(world.substrate, lens.mode);
  const nextFilter = md.filter === "none" ? "" : md.filter;
  if (canvas.style.filter !== nextFilter) canvas.style.filter = nextFilter;

  // the microscope modes have light of their own, so the weather is painted only in the usual view
  dropFx.reduced = reduceMotion;
  const amb = md.bg ? null : dropFx.ambience(world, now);
  if (amb) dropFx.env.update(world, now, reduceMotion);
  const [skyNear, skyFar] = md.bg ?? skyColors(world);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(skyLayer(skyNear, skyFar, subStyle.stageFill, amb, bw, bh), 0, 0, bw, bh);

  ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  const wobble = dropFx.wobble(now);
  if (wobble) {
    ctx.translate(CX, CY);
    ctx.scale(wobble.sx, wobble.sy);
    ctx.translate(-CX, -CY);
  }
  drawRings(ctx, world);
  drawDroplet(ctx, world, visualLod(cellsInView(ctx, world), world.performanceMode) === "density", amb, now);
  drawTears(ctx, world);
  if (amb) {
    drawRimMood(ctx, world, amb);
    drawFx(ctx, world, amb, now);
  }
  if (world.bubbles) drawBubbles(ctx, world.bubbles, now);
  if ((world.crystals || world.oil) && lakeLayer.paint) lakeLayer.paint(ctx, world, now);
  drawCursorPreview(ctx, world);
  drawOutside(ctx, world);
  drawReticle(ctx, bw, bh);
  drawCursorLabel(ctx, bw, bh);
}

/** The picture of the crystals and of the oil film is drawn by the screen layer, which puts its painter here. */
export const lakeLayer: { paint: ((ctx: CanvasRenderingContext2D, world: World, now: number) => void) | null } = { paint: null };

function drawField(ctx: CanvasRenderingContext2D, world: World) {
  if (world.fieldView === "flow") {
    ctx.save();
    ctx.strokeStyle = "rgba(190, 255, 246, 0.45)";
    ctx.lineWidth = 1.2;
    const r = world.membraneRadius(0) * 0.8;
    for (let j = -3; j <= 3; j++) {
      for (let i = -3; i <= 3; i++) {
        const x = CX + i * r * 0.28;
        const y = CY + j * r * 0.28;
        if (!world.contains(x, y, 8)) continue;
        const f = world.sampleFlow(x, y);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + f.x * 1.6, y + f.y * 1.6);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }
  const grid = world.fieldRaster();
  if (!grid) return;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of grid.values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = Math.max(1e-4, hi - lo);
  const radius = world.membraneRadius(0);
  const cell = (radius * 2) / grid.nx;
  ctx.save();
  for (let j = 0; j < grid.ny; j++) {
    for (let i = 0; i < grid.nx; i++) {
      const t = ((grid.values[i + grid.nx * j] ?? lo) - lo) / span;
      const x = CX - radius + i * cell;
      const y = CY - radius + j * cell;
      ctx.fillStyle = fieldColor(grid.kind, t);
      ctx.fillRect(x, y, cell + 0.5, cell + 0.5);
    }
  }
  ctx.restore();
}

function fieldColor(kind: string, t: number) {
  const a = 0.28 + t * 0.28;
  const sub = substanceByView(kind);
  if (sub) {
    const [r, g, b] = rampRgb(sub.display.palette, t);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  if (kind === "ph") return `rgba(${Math.round(210 - 120 * t)}, ${Math.round(90 + 110 * (1 - Math.abs(t - 0.5) * 2))}, ${Math.round(40 + 160 * t)}, ${a})`;
  if (kind === "phage") return `rgba(${Math.round(210)}, ${Math.round(70 + 40 * t)}, ${Math.round(120)}, ${a})`;
  if (kind === "temp") return `rgba(${Math.round(40 + 200 * t)}, ${Math.round(120 - 40 * t)}, ${Math.round(200 - 150 * t)}, ${a})`;
  if (kind === "evap") return `rgba(${Math.round(180 + 40 * t)}, ${Math.round(210)}, ${Math.round(230)}, ${a})`;
  if (kind === "tension") return `rgba(${Math.round(150 + 40 * t)}, ${Math.round(170 + 30 * t)}, ${Math.round(190)}, ${a})`;
  if (kind === "deposit") return `rgba(${Math.round(180 + 50 * t)}, ${Math.round(140)}, ${Math.round(60)}, ${a})`;
  return `rgba(${Math.round(180 + 40 * t)}, ${Math.round(120 + 80 * t)}, ${Math.round(40)}, ${a})`;
}

/** Night, bright sun, heat and frost behind the drop. */
function drawSkyMood(ctx: CanvasRenderingContext2D, amb: Ambience, bw: number, bh: number) {
  if (amb.night > 0) {
    ctx.fillStyle = `rgba(19, 13, 80, ${amb.night * 0.76})`;
    ctx.fillRect(0, 0, bw, bh);
  }
  if (amb.sun > 0) {
    const sun = ctx.createRadialGradient(bw * 0.5, bh * 0.16, 0, bw * 0.5, bh * 0.16, Math.max(bw, bh) * 0.62);
    sun.addColorStop(0, `rgba(255, 224, 140, ${amb.sun * 0.42})`);
    sun.addColorStop(1, "rgba(255, 224, 140, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, bw, bh);
  }
}

type Baked = { canvas: HTMLCanvasElement; key: string };
const bakedSky: Baked = { canvas: null as unknown as HTMLCanvasElement, key: "" };
const bakedWater: Baked = { canvas: null as unknown as HTMLCanvasElement, key: "" };
const bakedRim: Baked = { canvas: null as unknown as HTMLCanvasElement, key: "" };

/** Soft wide gradients are painted once into a small picture and then copied: they cost the most of a frame. */
function baked(into: Baked, key: string, width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  if (into.key === key && into.canvas) return into.canvas;
  into.canvas ??= document.createElement("canvas");
  into.canvas.width = width;
  into.canvas.height = height;
  into.key = key;
  draw(into.canvas.getContext("2d")!);
  return into.canvas;
}
/** Small steps of a slow value, so that the picture is not repainted for a change that nobody sees. */
const stepped = (v: number, size = 0.02) => Math.round(v / size) * size;

function skyLayer(near: string, far: string, stage: string | null, amb: Ambience | null, bw: number, bh: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(bw / 3));
  const h = Math.max(1, Math.round(bh / 3));
  const mood = amb ? { ...amb, night: stepped(amb.night, 0.01), sun: stepped(amb.sun, 0.01) } : null;
  return baked(bakedSky, [w, h, near, far, stage, mood?.night, mood?.sun].join(), w, h, (g) => {
    const bg = g.createRadialGradient(w * 0.5, h * 0.42, w * 0.08, w * 0.5, h * 0.55, w * 0.78);
    bg.addColorStop(0, near);
    bg.addColorStop(1, far);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    if (stage) {
      g.fillStyle = stage;
      g.fillRect(0, 0, w, h);
    }
    if (mood) drawSkyMood(g, mood, w, h);
  });
}

type Strokes = readonly (readonly [width: number, alpha: number])[];
const GLOW_STROKES: Strokes = [[64, 0.07], [46, 0.09], [30, 0.12], [18, 0.14], [9, 0.18], [4, 0.3]];
/** The edge itself: the shade of the water before it, and the glass. The inner half of each stroke is seen. */
const SHADE_STROKES: Strokes = [[76, 0.05], [58, 0.06], [42, 0.07], [28, 0.08]];
const GLASS_STROKES: Strokes = [[18, 0.07], [12, 0.09], [6, 0.12]];
/** World units of these widths. Close up they grow slower than the drop, so that the edge never turns into a broad band. */
const rimUnit = () => Math.min(1, (1.1 * view.dpr) / view.scale);
function strokeSoft(ctx: CanvasRenderingContext2D, strokes: Strokes, tone: string, unit: number, share = 1) {
  for (const [width, alpha] of strokes) {
    ctx.strokeStyle = `rgba(${tone}, ${alpha * share})`;
    ctx.lineWidth = width * unit;
    ctx.stroke();
  }
}
/** The light of heat, the rime of frost and the pale crust of salt along the edge. Wide pale strokes stand for a blur, which is slow on a phone. */
function drawRimMood(ctx: CanvasRenderingContext2D, world: World, amb: Ambience) {
  const salt = amb.salt * 0.6;
  const glow = Math.max(amb.warm, amb.frost, salt);
  if (glow <= 0.02) return;
  const tone = glow === amb.warm ? "255, 160, 60" : glow === amb.frost ? "176, 228, 255" : "255, 252, 240";
  ctx.save();
  ctx.lineJoin = "round";
  traceMembrane(ctx, world);
  // the crust of salt is only a light one
  const strokes = glow === amb.warm || glow === amb.frost ? GLOW_STROKES : GLOW_STROKES.slice(3);
  strokeSoft(ctx, strokes, tone, rimUnit(), glow);
  ctx.restore();
}

let hazeCanvas: HTMLCanvasElement | null = null;
let hazeStamp = -1;
/** Poison, drugs and cytokines over the plane: one tiny picture of the grid, stretched softly over the drop. */
function drawHaze(ctx: CanvasRenderingContext2D, world: World) {
  const env = dropFx.env;
  if (!env.hazy) return;
  if (!hazeCanvas) {
    hazeCanvas = document.createElement("canvas");
    hazeCanvas.width = hazeCanvas.height = HAZE_SIDE;
  }
  if (hazeStamp !== env.stamp) {
    hazeStamp = env.stamp;
    hazeCanvas.getContext("2d")!.putImageData(new ImageData(env.haze, HAZE_SIDE, HAZE_SIDE), 0, 0);
  }
  const reach = world.geometry.footprintRadiusWorld;
  ctx.drawImage(hazeCanvas, CX - reach, CY - reach, reach * 2, reach * 2);
}

const clouds = new Map<string, HTMLCanvasElement>();
/** A cloud is made of gradients, so each colour is painted once and then copied. */
function cloudOf(tone: readonly [number, number, number], shape: FxShape = "cloud"): HTMLCanvasElement {
  const key = `${shape}${tone.join()}`;
  const ready = clouds.get(key);
  if (ready) return ready;
  const c = document.createElement("canvas");
  // letters need more points than spots
  const side = shape.startsWith("f-") ? 288 : 128;
  c.width = c.height = side;
  const g = c.getContext("2d")!;
  g.translate(side / 2, side / 2);
  g.scale(side, side);
  paintFx(g, shape, tone);
  clouds.set(key, c);
  return c;
}

/** Shapes that are many at once and keep their colours: drawn once and then copied. */
const READY: ReadonlySet<FxShape> = new Set(["cloud", "antibody", "fibrin", "hypha", "phage", "spiky", "worm", "seedling", "star", "grain"]);

/** Air bubbles that the person has put into the drop. */
function drawBubbles(ctx: CanvasRenderingContext2D, bubbles: NonNullable<World["bubbles"]>, now: number) {
  for (const b of bubbles) {
    const breath = reduceMotion || dropFx.still ? 0 : Math.sin(now * 0.0022 + b.x) * 0.018;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(b.r * 2.13 * (1 + breath), b.r * 2.13 * (1 - breath));
    paintFx(ctx, "air", [178, 236, 255]);
    ctx.restore();
  }
}

/**
 * All threads of the clots are one path: a soft glow is one stroke of it and the fibres are one fill, so a dense clot
 * costs as much as a loose one, and crossings do not pile up.
 */
function drawFibrin(ctx: CanvasRenderingContext2D, sprites: ReturnType<typeof dropFx.sprites>) {
  const threads = sprites.filter((s) => s.shape === "fibrin");
  if (threads.length === 0) return;
  // the bars between coated germs share the shape of a thread, but keep the colour of their antibodies when alone
  const tone = threads.some((s) => s.seed !== undefined) ? FIBRE_TONE : threads[0]!.tone;
  const px = view.dpr / view.scale;
  ctx.beginPath();
  for (const fibre of fibresOf(threads)) addFibre(ctx, fibre, 0.3 * px);
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2.6, 3.5 * px);
  ctx.strokeStyle = `rgba(${tone.join()}, 0.12)`;
  ctx.stroke();
  ctx.fillStyle = `rgba(${tone.join()}, 0.6)`;
  ctx.fill();
}

/** Ready pictures of the soft bodies of the plasma, by their colour, shape and look. */
const softStamps = new Map<string, HTMLCanvasElement>();
function softStamp(shape: SoftShape, tone: Rgb, look: number): HTMLCanvasElement {
  const key = `${shape}${tone.join()}|${look}`;
  let c = softStamps.get(key);
  if (c) return c;
  if (softStamps.size > 24) softStamps.clear();
  c = document.createElement("canvas");
  c.width = c.height = 96;
  const g = c.getContext("2d")!;
  g.setTransform(96, 0, 0, 96, 48, 48);
  paintSoft(g, shape, tone, look);
  softStamps.set(key, c);
  return c;
}

/** A young parasite, a particle of the «storm» or a thread of the fungus, at the place of its sprite. */
function drawSoft(ctx: CanvasRenderingContext2D, s: ReturnType<typeof dropFx.sprites>[number], shape: SoftShape) {
  const seed = s.seed ?? 0;
  const young = shape === "seedling";
  // the young ones of a swarm lie as they fell, not in a flower
  const x = s.x + (young ? (hash01(seed, 1) - 0.5) * 11 : 0);
  const y = s.y + (young ? (hash01(seed, 2) - 0.5) * 11 : 0);
  const size = s.size * (young ? 0.8 + 0.4 * hash01(seed, 3) : 1.05);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(young ? hash01(seed, 4) * Math.PI * 2 + s.turn * 0.25 : s.turn);
  ctx.globalAlpha = s.alpha;
  ctx.drawImage(softStamp(shape, s.tone, young ? seed % SEEDLING_LOOKS : 0), -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** The tears of the vessel wall (A068). */
function drawTears(ctx: CanvasRenderingContext2D, world: World) {
  for (const t of world.blood?.wound?.wounds ?? []) paintTear(ctx, CX, CY, (a) => world.membraneRadius(a), t.a, t.seal, Math.min(1, t.healed / PLUG.fade));
}

/** Splashes, ripples, crystals and the signs over cells. */
function drawFx(ctx: CanvasRenderingContext2D, world: World, amb: Ambience, now: number) {
  ctx.save();
  const screen = planeInView(ctx);
  const sprites = dropFx.sprites(amb, now, world.membraneRadius(0), world, placeOf, (x, y) => inView(screen, x, y, 12));
  // what is dissolved stays inside the edge of the drop
  if (sprites.length > 0) {
    traceMembrane(ctx, world);
    ctx.clip();
  }
  drawFibrin(ctx, sprites);
  for (const s of sprites) {
    // the waves of the pulse are the breath of the plasma, painted with the water
    if (s.shape === "fibrin" || s.pulse || !inView(screen, s.x, s.y, s.size * 0.25)) continue;
    if (world.blood && isSoftShape(s.shape)) {
      drawSoft(ctx, s, s.shape);
      continue;
    }
    const edge = s.rim === null ? 1 : world.membraneRadius(s.rim) / world.membraneRadius(0);
    ctx.save();
    ctx.translate(CX + (s.x - CX) * edge, CY + (s.y - CY) * edge);
    ctx.rotate(s.turn);
    ctx.scale(s.size, s.size);
    ctx.globalAlpha = s.alpha;
    if (READY.has(s.shape)) ctx.drawImage(cloudOf(s.tone, s.shape), -0.5, -0.5, 1, 1);
    else paintFx(ctx, s.shape, s.tone);
    ctx.restore();
  }
  ctx.restore();
  ctx.save();
  const pixel = view.dpr / view.scale;
  for (const e of dropFx.shownEmotes(now)) {
    const o = world.find(e.cell);
    if (!o || o.dead) continue;
    const at = placeOf(o);
    const body = o.radius * bodyScale();
    const size = Math.max(26 * pixel, body * 1.4) * e.pop;
    ctx.save();
    ctx.translate(at.x, at.y - body - size * (0.45 + e.rise * 0.5));
    ctx.scale(size, size);
    ctx.globalAlpha = e.alpha;
    paintFx(ctx, e.kind, [255, 255, 255]);
    ctx.restore();
  }
  ctx.restore();
}

function waterColors(world: World): [string, string, string] {
  if (world.blood) return ["#ac2f46", "#6e162b", "#320b18"];
  if (world.weather === "snow" || world.weather === "frost") return ["#b7e4f4", "#3f86a4", "#16384c"];
  if (world.weather === "dust" || world.silt > 0.55) return ["#a88858", "#5a4030", "#24180e"];
  if (world.weather === "rain" || world.flood > 0.45) return ["#7ec8dc", "#1d7490", "#083246"];
  if (world.organic > 0.55) return ["#3f9a62", "#146048", "#0a2c24"];
  return ["#127a86", "#0a4e5c", "#06313a"];
}

function skyColors(world: World): [string, string] {
  if (world.blood) return ["#34131f", "#0e0509"];
  switch (world.weather) {
    case "rain":
      return ["#123044", "#050c14"];
    case "drought":
      return ["#3a2814", "#110e0a"];
    case "frost":
      return ["#1c3a52", "#070e16"];
    case "bloom":
      return ["#163828", "#06120e"];
    case "haze":
      return ["#2e2a16", "#0c0e0a"];
    case "snow":
      return ["#243e52", "#070d14"];
    case "dust":
      return ["#3a2c16", "#120e08"];
    default:
      return world.season === "summer" ? ["#1c3c42", "#08141a"] : ["#0c2230", "#050d12"];
  }
}

function drawOutside(ctx: CanvasRenderingContext2D, world: World) {
  const t = reduceMotion ? 0 : world.time;
  ctx.save();
  if (world.weather === "rain") {
    ctx.strokeStyle = "rgba(186, 220, 255, 0.45)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + t * 0.2;
      const rim = world.membraneRadius(a) + 14;
      const x = CX + Math.cos(a) * rim;
      const y = CY + Math.sin(a) * rim * 0.92;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 7, y + 14);
      ctx.stroke();
    }
  } else if (world.weather === "drought") {
    ctx.fillStyle = "rgba(255, 186, 96, 0.45)";
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + t * 0.05;
      const rim = world.membraneRadius(a) + 10 + (i % 3) * 6;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * rim, CY + Math.sin(a) * rim, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (world.weather === "frost") {
    ctx.strokeStyle = "rgba(220, 244, 255, 0.4)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rim = world.membraneRadius(a) + 8;
      const x = CX + Math.cos(a) * rim;
      const y = CY + Math.sin(a) * rim;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10);
      ctx.stroke();
    }
  } else if (world.weather === "bloom") {
    ctx.fillStyle = "rgba(170, 230, 110, 0.55)";
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + t * 0.12;
      const rim = world.membraneRadius(a) + 12;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * rim, CY + Math.sin(a) * rim, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (world.weather === "haze") {
    ctx.strokeStyle = "rgba(196, 164, 90, 0.28)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(CX, CY, world.membraneRadius(0) + 16, t * 0.1, t * 0.1 + Math.PI * 1.3);
    ctx.stroke();
  } else if (world.weather === "snow") {
    ctx.fillStyle = "rgba(236, 248, 255, 0.85)";
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + t * 0.08;
      const rim = world.membraneRadius(a) + 10 + ((i * 17) % 24);
      const x = CX + Math.cos(a) * rim;
      const y = CY + Math.sin(a) * rim + Math.sin(t * 1.4 + i) * 6;
      ctx.fillRect(x, y, 1.6, 1.6);
      ctx.fillRect(x - 3, y, 7.6, 1);
      ctx.fillRect(x + 2.2, y - 3, 1, 7);
    }
  } else if (world.weather === "dust") {
    ctx.fillStyle = "rgba(214, 170, 96, 0.7)";
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + t * 0.35;
      const rim = world.membraneRadius(a) + 8 + (i % 5) * 7;
      ctx.beginPath();
      ctx.arc(CX + Math.cos(a) * rim, CY + Math.sin(a) * rim * 0.96, i % 3 === 0 ? 2.1 : 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSubstratePattern(
  ctx: CanvasRenderingContext2D,
  rim: number,
  pattern: SubstratePattern2D,
  stroke: string,
  alpha: number,
) {
  if (pattern === "none" || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;
  if (pattern === "micro-dots") {
    for (const [k, count, rDot] of [
      [1.09, 24, 1.8],
      [1.24, 32, 1.4],
    ] as const) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (k > 1.15 ? Math.PI / count : 0);
        ctx.beginPath();
        ctx.arc(CX + Math.cos(a) * rim * k, CY + Math.sin(a) * rim * k, rDot, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === "brushed") {
    ctx.beginPath();
    ctx.arc(CX, CY, rim * 1.56, 0, Math.PI * 2);
    ctx.arc(CX, CY, rim * 1.03, 0, Math.PI * 2, true);
    ctx.clip();
    ctx.lineWidth = 0.9;
    const span = rim * 1.6;
    const step = Math.max(12, rim * 0.08);
    for (let y = CY - span; y <= CY + span; y += step) {
      ctx.beginPath();
      ctx.moveTo(CX - span, y);
      ctx.lineTo(CX + span, y - step * 0.35);
      ctx.stroke();
    }
  } else if (pattern === "mineral-grain") {
    for (let i = 0; i < 48; i++) {
      const a = i * 2.399963229728653;
      const frac = ((i * 37) % 100) / 100;
      const rr = rim * (1.05 + frac * 0.5);
      const size = 1.2 + (i % 3) * 0.85;
      ctx.beginPath();
      ctx.ellipse(
        CX + Math.cos(a) * rr,
        CY + Math.sin(a) * rr,
        size * 1.35,
        size * 0.85,
        a,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  } else if (pattern === "leaf-veins") {
    ctx.lineWidth = 1.05;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r0 = rim * 1.03;
      const r1 = rim * 1.54;
      const mx = CX + Math.cos(a + 0.14) * rim * 1.28;
      const my = CY + Math.sin(a + 0.14) * rim * 1.28;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0);
      ctx.quadraticCurveTo(mx, my, CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
      ctx.stroke();
    }
  } else if (pattern === "biofilm-mesh") {
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 18; i++) {
      const a0 = (i / 18) * Math.PI * 2;
      const rr = rim * (1.06 + (i % 3) * 0.12);
      ctx.beginPath();
      ctx.arc(CX, CY, rr, a0, a0 + 0.24);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawRings(ctx: CanvasRenderingContext2D, world: World) {
  const subStyle = resolve2DSubstrateStyle(world.substrate, lens.mode);
  const rim = world.membraneRadius(0);
  drawSubstratePattern(ctx, rim, subStyle.pattern, subStyle.patternStroke, subStyle.patternAlpha);
  ctx.save();
  ctx.strokeStyle = subStyle.ringStroke;
  ctx.lineWidth = 1;
  for (const k of [1.12, 1.28, 1.48]) {
    ctx.beginPath();
    ctx.arc(CX, CY, rim * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(CX - 24, CY);
  ctx.lineTo(CX + 24, CY);
  ctx.moveTo(CX, CY - 24);
  ctx.lineTo(CX, CY + 24);
  ctx.stroke();
  ctx.restore();
}

function traceMembrane(ctx: CanvasRenderingContext2D, world: World) {
  ctx.beginPath();
  for (let i = 0; i <= RIM_STEPS; i++) {
    const a = (i / RIM_STEPS) * Math.PI * 2;
    const r = world.membraneRadius(a);
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Water, its tints and the beam of the lamp in one picture of the square around the drop. */
function waterLayer(world: World, underlay: string | null, amb: Ambience | null, reach: number): HTMLCanvasElement {
  const env = dropFx.env;
  const lightX = stepped(world.light.x, 3);
  const lightY = stepped(world.light.y, 3);
  const key = [reach, world.blood !== null, world.weather, underlay, stepped(world.silt), stepped(world.organic), stepped(world.salt), stepped(world.sediment, 0.01), stepped(world.volume, 0.01), stepped(world.lightPower), lightX, lightY, stepped(amb?.night ?? 0), stepped(amb?.warm ?? 0), stepped(amb?.frost ?? 0), amb && [stepped(env.acid, 0.05), stepped(env.base, 0.05), stepped(env.dim, 0.05)]].join();
  const side = 512;
  return baked(bakedWater, key, side, side, (ctx) => {
    ctx.setTransform(side / (reach * 2), 0, 0, side / (reach * 2), side / 2 - (CX * side) / (reach * 2), side / 2 - (CY * side) / (reach * 2));
    const cover = () => ctx.fillRect(CX - reach, CY - reach, reach * 2, reach * 2);
    const [c0, c1, c2] = waterColors(world);
    const water = ctx.createRadialGradient(CX - 40, CY - 80, 40, CX, CY, reach);
    water.addColorStop(0, c0);
    water.addColorStop(0.55, c1);
    water.addColorStop(1, c2);
    ctx.fillStyle = water;
    cover();
    if (underlay) {
      ctx.fillStyle = underlay;
      cover();
    }
    if (world.silt > 0.18) {
      ctx.fillStyle = `rgba(150, 108, 52, ${world.silt * 0.24})`;
      cover();
    }
    if (world.organic > 0.4) {
      ctx.fillStyle = `rgba(90, 180, 80, ${(world.organic - 0.35) * 0.2})`;
      cover();
    }
    if (world.salt > 0.45) {
      ctx.fillStyle = `rgba(220, 236, 244, ${(world.salt - 0.4) * 0.14})`;
      cover();
    }
    const wash =
      world.weather === "rain"
        ? "rgba(70, 150, 200, 0.1)"
        : world.weather === "drought"
          ? "rgba(176, 104, 36, 0.1)"
          : world.weather === "frost" || world.weather === "snow"
            ? "rgba(186, 226, 255, 0.12)"
            : world.weather === "bloom"
              ? "rgba(120, 190, 70, 0.07)"
              : world.weather === "haze" || world.weather === "dust"
                ? "rgba(150, 126, 60, 0.14)"
                : null;
    if (wash) {
      ctx.fillStyle = wash;
      cover();
    }
    // seen from above the sediment lies on the glass under the whole drop, so it is a tint and has no outline
    if (world.sediment > 0.15) {
      ctx.fillStyle = `rgba(96, 68, 40, ${(world.sediment - 0.15) * 0.25})`;
      cover();
    }
    if (amb && amb.night > 0) {
      ctx.fillStyle = `rgba(18, 12, 88, ${amb.night * 0.58})`;
      cover();
    }
    if (amb && amb.warm > 0) {
      ctx.fillStyle = `rgba(226, 118, 30, ${amb.warm * 0.17})`;
      cover();
    }
    if (amb && amb.frost > 0) {
      ctx.fillStyle = `rgba(150, 214, 255, ${amb.frost * 0.2})`;
      cover();
    }
    if (amb && env.acid > 0) {
      ctx.fillStyle = `rgba(240, 212, 36, ${env.acid * 0.32})`;
      cover();
    }
    if (amb && env.base > 0) {
      ctx.fillStyle = `rgba(142, 98, 222, ${env.base * 0.42})`;
      cover();
    }
    if (amb && env.dim > 0) {
      ctx.fillStyle = `rgba(6, 12, 20, ${env.dim * 0.36})`;
      cover();
    }
    const beamR = (280 + world.lightPower * 40) * (0.75 + 0.18 * Math.min(world.volume, 2.6));
    const beam = ctx.createRadialGradient(lightX, lightY, 8, lightX, lightY, beamR);
    const glow = 0.16 + world.lightPower * 0.22;
    beam.addColorStop(0, `rgba(255, 236, 196, ${glow})`);
    // teal light over the plasma would turn its ruby into a pale olive
    const far = world.blood ? "255, 132, 120" : "120, 220, 210";
    beam.addColorStop(0.45, `rgba(${far}, ${glow * 0.35})`);
    beam.addColorStop(1, `rgba(${far}, 0)`);
    ctx.fillStyle = beam;
    cover();

  });
}

/**
 * The water with the soft glass of its edge: it grows darker towards the edge, with a pale shine before the line. Wide
 * strokes are slow, so they go into the picture of the water, which is painted again only when the wave of the edge has
 * moved by about a unit. The outer half of the strokes is cut off by the outline of the drop.
 */
function edgedWater(world: World, water: HTMLCanvasElement, reach: number): HTMLCanvasElement {
  const unit = stepped(rimUnit(), 0.1);
  const side = 512;
  return baked(bakedRim, [bakedWater.key, unit, stepped(world.time, 0.12), stepped(world.volume, 0.004)].join(), side, side, (ctx) => {
    ctx.drawImage(water, 0, 0);
    const k = side / (reach * 2);
    ctx.setTransform(k, 0, 0, k, side / 2 - CX * k, side / 2 - CY * k);
    ctx.lineJoin = "round";
    traceMembrane(ctx, world);
    strokeSoft(ctx, SHADE_STROKES, world.blood ? "34, 4, 14" : "3, 26, 38", unit);
    strokeSoft(ctx, GLASS_STROKES, "214, 248, 255", unit);
  });
}

/** Part of the plane that is on the screen. */
function planeInView(ctx: CanvasRenderingContext2D) {
  return { x0: -view.ox / view.scale, y0: -view.oy / view.scale, x1: (ctx.canvas.width - view.ox) / view.scale, y1: (ctx.canvas.height - view.oy) / view.scale };
}

/** Is a cell on the screen, with its hairs, whips, rings and tentacles? */
function inView(at: ReturnType<typeof planeInView>, x: number, y: number, r: number): boolean {
  const reach = r * 3.2 + 10;
  return x >= at.x0 - reach && x <= at.x1 + reach && y >= at.y0 - reach && y <= at.y1 + reach;
}

/** Living cells on the screen: only they cost anything, so only they decide how much is drawn. */
function cellsInView(ctx: CanvasRenderingContext2D, world: World): number {
  const at = planeInView(ctx);
  const big = bodyScale();
  let n = 0;
  for (const o of world.orgs) if (!o.dead && inView(at, placeOf(o).x, placeOf(o).y, o.radius * big)) n++;
  return n;
}

function drawDroplet(ctx: CanvasRenderingContext2D, world: World, density: boolean, amb: Ambience | null, now: number) {
  const t = reduceMotion ? 0 : world.time;
  const subStyle = resolve2DSubstrateStyle(world.substrate, lens.mode);

  // the drop is seen from above: it throws no shadow to one side
  ctx.save();
  traceMembrane(ctx, world);
  ctx.clip();

  // the wave of the edge may stand a tenth farther out than its place at zero
  const reach = stepped(world.membraneRadius(0) * 1.14 + 8, 4);
  // the plasma of the blood breathes with the pulse; in a calm picture it neither breathes nor flows
  const pulse = world.blood ? pulseNow() : null;
  const phase = pulse === null || reduceMotion ? 0.125 : pulse.phase;
  if (pulse) ctx.globalAlpha = breathAlpha(phase, pulse.strength);
  ctx.drawImage(edgedWater(world, waterLayer(world, subStyle.underlayTint, amb, reach), reach), CX - reach, CY - reach, reach * 2, reach * 2);
  ctx.globalAlpha = 1;
  if (amb) drawHaze(ctx, world);
  drawField(ctx, world);

  if (pulse) paintCurrent(ctx, CX, CY, world.membraneRadius(0), pulse.tone, pulse.strength, phase, lens.zoom, view.dpr / view.scale);

  ctx.strokeStyle = "rgba(190, 255, 246, 0.07)";
  ctx.lineWidth = 1.4;
  const half = world.membraneRadius(0) * 0.9;
  const left = CX - half;
  const right = CX + half;
  const step = Math.max(16, half / 26);
  for (let i = 0; i < (world.blood ? 0 : 5); i++) {
    ctx.beginPath();
    for (let x = left; x <= right; x += step) {
      const y = CY + Math.sin(x * 0.02 + t * 0.8 + i) * 16 + (i - 2) * 42 * Math.min(1.4, world.volume) + Math.sin(t * 0.3 + i) * 8;
      if (x === left) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  for (const tox of world.toxins) drawCloud(ctx, tox, "255, 90, 70");
  for (const tox of world.puffs) drawCloud(ctx, tox, "140, 255, 186");

  for (const item of world.detritus) {
    const m = placeOfSpeck(world, item);
    ctx.fillStyle = "rgba(92, 62, 48, 0.85)";
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, 3.2, 2.2, item.x, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const item of world.plankton) {
    const m = placeOfSpeck(world, item);
    ctx.fillStyle = "rgba(130, 236, 255, 0.9)";
    ctx.beginPath();
    ctx.arc(m.x, m.y, 1.55, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const item of world.nectar) {
    const m = placeOfSpeck(world, item);
    ctx.fillStyle = "rgba(255, 150, 198, 0.88)";
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 220, 236, 0.9)";
    ctx.beginPath();
    ctx.arc(m.x - 0.5, m.y - 0.5, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const item of world.motes) {
    const m = placeOfSpeck(world, item);
    ctx.fillStyle = "rgba(255, 226, 150, 0.35)";
    ctx.beginPath();
    ctx.arc(m.x, m.y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 248, 220, 0.95)";
    ctx.beginPath();
    ctx.arc(m.x, m.y, 1.35, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of world.spores) {
    const m = placeOfSpeck(world, s);
    ctx.strokeStyle = hsl(s.genome.hue, 75, 74, 0.85);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(m.x, m.y, 2.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = hsl(s.genome.hue, 70, 70, 0.45);
    ctx.beginPath();
    ctx.arc(m.x, m.y, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const parcel of world.parcels) drawParcel(ctx, parcel, t);
  if (world.fieldView === "phage" || world.microbes.phages.length < 80) {
    for (const phage of world.microbes.phages) {
      ctx.fillStyle = world.fieldView === "phage" ? "rgba(255, 120, 170, 0.9)" : "rgba(255, 140, 180, 0.35)";
      ctx.beginPath();
      ctx.arc(phage.x, phage.y, world.fieldView === "phage" ? 1.7 : 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  ctx.save();
  // one thin light line; the soft glass before it is a part of the water
  traceMembrane(ctx, world);
  ctx.lineJoin = "round";
  const px = view.dpr / view.scale;
  ctx.strokeStyle = subStyle.rimAccent;
  ctx.lineWidth = 2 * px;
  ctx.stroke();
  ctx.strokeStyle = "rgba(222, 249, 255, 0.6)";
  ctx.lineWidth = 1.2 * px;
  ctx.stroke();
  ctx.restore();

  // only the water ends at the edge: a cell there is drawn whole, `insideEdge` has left room for its skin, hairs and whips
  ctx.save();
  order.length = 0;
  if (density) {
    drawDensity(ctx, world);
  } else {
    for (const o of world.orgs) if (!o.dead) order.push(o);
    order.sort((a, b) => a.radius - b.radius);
    drawCrowd(ctx, world, t, now);
  }

  ctx.restore();

  ctx.save();
  traceMembrane(ctx, world);
  ctx.clip();
  // close up the scenes themselves are seen, and the rings of the overview would only hide them
  const rings = 1 - Math.min(1, Math.max(0, (lens.zoom - 1.6) / 1.2));
  for (const s of rings > 0 ? world.sparks : []) {
    const k = s.life / s.max;
    ctx.strokeStyle = hsl(s.hue, 80, 72, (0.35 + k * 0.5) * rings);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(s.x, s.y, (1 - k) * 16 + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  // in the usual view bubbles tell of oxygen and come with the other sprites
  for (const b of amb ? [] : bubbles) {
    const rise = reduceMotion ? 0.4 : (t * b.s + b.p) % 1;
    const a = b.a + t * 0.05;
    const rr = world.membraneRadius(a) * (0.25 + rise * 0.6);
    const x = CX + Math.cos(a) * rr * 0.45;
    const y = CY + world.membraneRadius(Math.PI / 2) * 0.7 - rise * world.membraneRadius(0) * 1.3;
    if (!world.contains(x, y, 4)) continue;
    ctx.strokeStyle = "rgba(230, 250, 255, 0.35)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(x, y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const spec = ctx.createRadialGradient(CX - 120, CY - 160, 10, CX - 80, CY - 120, 220);
  spec.addColorStop(0, "rgba(255, 255, 255, 0.2)");
  spec.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = spec;
  // the whole circle of the highlight, so that it has no straight edge
  ctx.fillRect(CX - 300, CY - 340, 440, 440);
  ctx.restore();

  // plasma is kept in the dark by the model, so it has no lamp
  if (!world.blood) drawLight(ctx, world);
}

function drawDensity(ctx: CanvasRenderingContext2D, world: World) {
  const bins = 18;
  const counts = new Float64Array(bins * bins);
  const origin = 80;
  const span = 840;
  for (const o of world.orgs) {
    if (o.dead) continue;
    const ix = Math.max(0, Math.min(bins - 1, Math.floor(((o.x - origin) / span) * bins)));
    const iy = Math.max(0, Math.min(bins - 1, Math.floor(((o.y - origin) / span) * bins)));
    counts[ix + iy * bins] = (counts[ix + iy * bins] ?? 0) + 1;
  }
  const cell = span / bins;
  for (let iy = 0; iy < bins; iy++) {
    for (let ix = 0; ix < bins; ix++) {
      const n = counts[ix + iy * bins] ?? 0;
      if (n <= 0) continue;
      ctx.fillStyle = `rgba(120, 220, 190, ${Math.min(0.75, 0.08 + n / 40)})`;
      const dx = origin + (ix + 0.5) * cell - CX;
      const dy = origin + (iy + 0.5) * cell - CY;
      // a spot of the crowd ends with the water as well
      const k = Math.min(1, (world.membraneRadius(Math.atan2(dy, dx)) * 0.97 - cell * 0.42) / Math.max(1, Math.hypot(dx, dy)));
      ctx.beginPath();
      ctx.arc(CX + dx * k, CY + dy * k, cell * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawParcel(
  ctx: CanvasRenderingContext2D,
  parcel: { x: number; y: number; kind: "dna" | "phage" | "vesicle"; hue: number; life: number; max: number },
  t: number,
) {
  const fade = Math.max(0.25, Math.min(1, parcel.life / parcel.max));
  if (parcel.kind === "dna") {
    ctx.save();
    ctx.translate(parcel.x, parcel.y);
    ctx.rotate(t * 1.4 + parcel.x * 0.02);
    ctx.strokeStyle = `rgba(214, 248, 255, ${0.85 * fade})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const y = (i - 2.5) * 1.35;
      const x = Math.sin(i * 1.15) * 1.55;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const y = (i - 2.5) * 1.35;
      const x = Math.sin(i * 1.15 + Math.PI) * 1.55;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (parcel.kind === "phage") {
    ctx.save();
    ctx.translate(parcel.x, parcel.y);
    ctx.rotate(t * 0.8 + parcel.y * 0.01);
    ctx.fillStyle = hsl(parcel.hue, 70, 68, 0.9 * fade);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * 2.3;
      const y = Math.sin(a) * 2.3;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hsl(parcel.hue, 40, 88, 0.8 * fade);
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, 2.1);
    ctx.lineTo(0, 4.2);
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.strokeStyle = hsl(parcel.hue, 55, 76, 0.75 * fade);
  ctx.fillStyle = hsl(parcel.hue, 60, 70, 0.22 * fade);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(parcel.x, parcel.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawCloud(ctx: CanvasRenderingContext2D, tox: { x: number; y: number; r: number; life: number; max: number }, rgb: string) {
  const a = Math.max(0, tox.life / tox.max);
  const g = ctx.createRadialGradient(tox.x, tox.y, 4, tox.x, tox.y, tox.r);
  g.addColorStop(0, `rgba(${rgb}, ${0.28 * a})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(tox.x, tox.y, tox.r, 0, Math.PI * 2);
  ctx.fill();
}

function drawLight(ctx: CanvasRenderingContext2D, world: World) {
  const { x, y } = world.light;
  const g = ctx.createRadialGradient(x, y, 2, x, y, 22);
  g.addColorStop(0, "rgba(255, 248, 220, 0.95)");
  g.addColorStop(1, "rgba(255, 214, 140, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 236, 190, 0.45)";
  ctx.lineWidth = 1;
  const spin = reduceMotion ? 0 : world.time;
  for (let i = 0; i < 6; i++) {
    const a = spin * 0.4 + (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8);
    ctx.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18);
    ctx.stroke();
  }
}

/** The playful overview draws cells larger than life, so that a phone shows a body and not a dot; close up they have their own size. */
function bodyScale(): number {
  return lens.tight ? 1 + 0.75 * Math.min(1, Math.max(0, (3 - lens.zoom) / 2)) : 1;
}

type Shape = Pick<Organism, "id" | "radius" | "hue" | "dormant" | "form" | "spore" | "school">;
type Body = ReturnType<typeof bodyOf>;

/** Halo and rings around a cell, in its own scale but not turned with it. */
function drawMarks(ctx: CanvasRenderingContext2D, world: World, o: Organism, halo: number, alive: boolean) {
  // at the edge of the drop a halo or a ring is only as wide as the water around the cell
  const room = (shown.get(o.id)?.free ?? FREE) * o.radius - 0.8;
  const within = (r: number) => Math.max(o.radius * 0.5, Math.min(r, room));
  // plasma cells are told apart by their outline, so they have no halo
  if (halo > 0.02 && !isBloodForm(o.form)) {
    ctx.fillStyle = hsl(o.hue, 75, 62, (o.dormant ? 0.08 : 0.16) * halo);
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius * 2.15), 0, Math.PI * 2);
    ctx.fill();
  }

  // a glass house shines in the light
  if (!alive && !o.dormant && o.photo > 0.6 && bodyOf(o) === "diatom") {
    const lit = Math.min(1, lightLevelAt(world, o.x, o.y));
    ctx.fillStyle = `rgba(190, 255, 226, ${0.36 * lit})`;
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius * 1.9), 0, Math.PI * 2);
    ctx.fill();
  }
  // close up the line follows the body itself, see `drawOutline`
  if (!alive && (o.lineage === world.highlightLineage || o.favored || o.id === world.selectedId || o.id === world.mateId)) {
    ctx.strokeStyle =
      o.id === world.mateId
        ? "rgba(255, 142, 199, 0.95)"
        : o.id === world.selectedId
          ? "rgba(215, 244, 255, 0.95)"
          : o.favored
            ? "rgba(214, 242, 90, 0.9)"
            : hsl(o.hue, 70, 75, 0.7);
    ctx.lineWidth = o.id === world.selectedId || o.id === world.mateId ? 1.4 : 1;
    ctx.setLineDash(o.id === world.selectedId || o.id === world.mateId ? [3, 3] : []);
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius + (o.id === world.selectedId || o.id === world.mateId ? 8 : 5)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (halo > 0.02 && o.attached) {
    ctx.fillStyle = `rgba(120, 210, 170, ${0.14 * halo})`;
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius * 2.6), 0, Math.PI * 2);
    ctx.fill();
  }
  if (o.infection && !o.lysogenic) {
    ctx.strokeStyle = "rgba(255, 96, 140, 0.85)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius * 1.55), 0, Math.PI * 2);
    ctx.stroke();
  } else if (o.lysogenic) {
    ctx.strokeStyle = "rgba(255, 180, 210, 0.45)";
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius * 1.45), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (o.id === cellHand.id) {
    ctx.strokeStyle = "rgba(255, 246, 190, 0.98)";
    ctx.lineWidth = 1.6;
    ctx.fillStyle = "rgba(255, 246, 190, 0.16)";
    ctx.beginPath();
    ctx.arc(0, 0, within(o.radius * 1.7 + 4), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (o.dash > 0 && !alive && room > o.radius * 2.4) {
    ctx.save();
    ctx.rotate(o.angle);
    ctx.strokeStyle = hsl(o.hue, 80, 76, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-o.radius * 2.4, 0);
    ctx.lineTo(-o.radius * 0.3, 0);
    ctx.stroke();
    ctx.restore();
  }
}

/** A thin even line around the living body of a chosen cell. `px`: one CSS pixel in the units of the drawing. */
function drawOutline(ctx: CanvasRenderingContext2D, world: World, o: Organism, m: Mood, px: number) {
  const tone = o.id === world.mateId ? "rgba(255, 142, 199, 0.95)" : o.id === world.selectedId ? "rgba(233, 250, 255, 0.98)" : o.favored ? "rgba(214, 242, 90, 0.9)" : o.lineage === world.highlightLineage ? hsl(o.hue, 70, 75, 0.7) : null;
  if (!tone) return;
  // the line runs 7 px outside the skin, closer where the water ends
  traceLive(ctx, m.kind, o, m, Math.min(7 * px, Math.max(1.5 * px, ((m.free ?? FREE) - reachOf(o).core) * o.radius)));
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(3, 22, 32, 0.55)";
  ctx.lineWidth = 4 * px;
  ctx.stroke();
  ctx.strokeStyle = tone;
  ctx.lineWidth = 1.8 * px;
  ctx.stroke();
}

/** A cell that is about to divide gets a waist; a yeast grows a bud on its side. `k` runs 0..1, `draw` paints one body. */
function drawDividing(ctx: CanvasRenderingContext2D, o: Organism, k: number, draw: () => void) {
  if (k <= 0) return draw();
  const part = (x: number, y: number, scale: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    draw();
    ctx.restore();
  };
  if (o.form === "yeast") {
    const side = o.id * 1.7;
    const far = o.radius * (0.9 + 0.35 * k);
    draw();
    part(Math.cos(side) * far, Math.sin(side) * far, 0.28 + 0.36 * k);
    return;
  }
  const far = o.radius * 0.62 * k;
  part(-far, 0, 1 - 0.2 * k);
  part(far, 0, 1 - 0.2 * k);
}

const stageOf = (world: World, o: Organism): number | null => (o.form === "erythrocyte" ? (world.blood?.disease.parasites.get(o.id)?.stage ?? null) : null);

/** The body itself around the origin, looking along x. `stage`: the parasite inside an erythrocyte. */
function drawBody(ctx: CanvasRenderingContext2D, o: Shape, role: ReturnType<typeof roleOf>, stage: number | null, t: number, body: Body = null) {
  const pulse = 1 + Math.sin(t * 3 + o.id) * (o.dormant ? 0.012 : 0.035);
  if (o.dormant) {
    ctx.strokeStyle = hsl(o.hue, 25, 82, 0.55);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, o.radius * 1.35, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (o.dormant) ctx.scale(0.78, 0.78);
  ctx.fillStyle = hsl(o.hue, 72, 58, 0.94);
  ctx.strokeStyle = hsl(o.hue, 40, 18, 0.35);
  ctx.lineWidth = 0.7;

  if (isBloodForm(o.form) && o.form !== "bacterium" && o.form !== "candida") {
    drawBloodCell(ctx, o, o.form, stage, t);
  } else if (body) {
    paintBeing(ctx, body, o, t);
  } else if (role === "venom") {
    ctx.beginPath();
    ctx.ellipse(o.radius * 0.15, 0, o.radius * 0.95 * pulse, o.radius * 0.7 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = hsl(o.hue, 70, 78, 0.75);
    ctx.lineWidth = 0.8;
    for (let i = -2; i <= 2; i++) {
      const y0 = i * o.radius * 0.22;
      const wave = Math.sin(t * 5 + i + o.id) * o.radius * 0.32;
      ctx.beginPath();
      ctx.moveTo(-o.radius * 0.35, y0);
      ctx.quadraticCurveTo(-o.radius * 1.05, y0 + wave, -o.radius * 1.75, y0 - wave * 0.6);
      ctx.stroke();
    }
  } else if (role === "latch") {
    ctx.lineWidth = Math.max(1.5, o.radius * 0.42);
    ctx.strokeStyle = hsl(o.hue, 68, 56, 0.95);
    ctx.beginPath();
    ctx.arc(0, 0, o.radius * 0.72, 0.5, Math.PI * 1.75);
    ctx.stroke();
    ctx.fillStyle = hsl(o.hue, 70, 62, 0.95);
    ctx.beginPath();
    ctx.arc(o.radius * 0.15, -o.radius * 0.05, o.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  } else if (role === "filter") {
    ctx.beginPath();
    ctx.moveTo(o.radius * 1.25, 0);
    ctx.quadraticCurveTo(0, o.radius * 1.05, -o.radius * 0.85, o.radius * 0.2);
    ctx.lineTo(-o.radius * 0.85, -o.radius * 0.2);
    ctx.quadraticCurveTo(0, -o.radius * 1.05, o.radius * 1.25, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = hsl(o.hue, 45, 22, 0.4);
    ctx.lineWidth = 0.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-o.radius * 0.35, 0);
      ctx.lineTo(o.radius * 0.75, i * o.radius * 0.26);
      ctx.stroke();
    }
  } else if (role === "sip") {
    ctx.beginPath();
    ctx.ellipse(-o.radius * 0.2, 0, o.radius * 0.78 * pulse, o.radius * 0.36 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = hsl(o.hue, 65, 72, 0.9);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(o.radius * 0.55, 0);
    ctx.lineTo(o.radius * 1.9, 0);
    ctx.stroke();
  } else if (role === "hunt") {
    ctx.beginPath();
    ctx.moveTo(o.radius * 1.55, 0);
    ctx.quadraticCurveTo(o.radius * 0.1, o.radius * 0.78, -o.radius * 0.95, 0);
    ctx.quadraticCurveTo(o.radius * 0.1, -o.radius * 0.78, o.radius * 1.55, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(o.radius * 0.55, 0, Math.max(1.2, o.radius * 0.18), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#102018";
    ctx.beginPath();
    ctx.arc(o.radius * 0.62, 0, Math.max(0.6, o.radius * 0.08), 0, Math.PI * 2);
    ctx.fill();
  } else if (role === "graze" && o.school > 0.55) {
    ctx.beginPath();
    // a drop with a tail, the same shape as close up
    ctx.moveTo(-o.radius * 0.7, 0);
    ctx.quadraticCurveTo(-o.radius * 1.05, o.radius * 0.3, -o.radius * 1.5, 0);
    ctx.lineWidth = o.radius * 0.16;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.stroke();
    ctx.strokeStyle = hsl(o.hue, 40, 18, 0.35);
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-o.radius * 0.95, 0);
    ctx.bezierCurveTo(-o.radius * 0.2, o.radius * 0.7, o.radius * 1.15, o.radius * 0.85, o.radius * 1.15, 0);
    ctx.bezierCurveTo(o.radius * 1.15, -o.radius * 0.85, -o.radius * 0.2, -o.radius * 0.7, -o.radius * 0.95, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (role === "graze") {
    ctx.beginPath();
    ctx.ellipse(0, 0, o.radius * 1.2 * pulse, o.radius * 0.74 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = hsl(o.hue, 70, 82, 0.75);
    ctx.lineWidth = 0.8;
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const wiggle = Math.sin(t * 7 + i + o.id) * 1.6;
      const rx = Math.cos(a) * o.radius * 1.15;
      const ry = Math.sin(a) * o.radius * 0.72;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(Math.cos(a) * (o.radius * 1.15 + 3.5 + wiggle), Math.sin(a) * (o.radius * 0.72 + 2.4));
      ctx.stroke();
    }
  } else if (role === "scavenge") {
    ctx.beginPath();
    const lobes = 8;
    for (let i = 0; i <= lobes; i++) {
      const a = (i / lobes) * Math.PI * 2;
      const wob = 0.72 + 0.32 * Math.sin(a * 3 + o.id * 0.7 + t * 0.6);
      const x = Math.cos(a) * o.radius * wob * 1.25;
      const y = Math.sin(a) * o.radius * wob;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hsl(o.hue, 30, 30, 0.45);
    ctx.beginPath();
    ctx.arc(-o.radius * 0.2, o.radius * 0.1, o.radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, o.radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hsl(o.hue + 18, 65, 36, 0.55);
    ctx.beginPath();
    ctx.ellipse(-o.radius * 0.18, -o.radius * 0.05, o.radius * 0.36, o.radius * 0.22, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(o.radius * 0.22, o.radius * 0.16, o.radius * 0.2, o.radius * 0.16, -0.4, 0, Math.PI * 2);
    ctx.fill();
    if (o.spore > 0.55) {
      ctx.fillStyle = hsl(o.hue, 60, 70, 0.8);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + o.id;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * o.radius * 0.85, Math.sin(a) * o.radius * 0.85, o.radius * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Ready pictures of bodies for a crowd: one for each kind, colour and size step. */
const stamps = new Map<string, HTMLCanvasElement>();
const STAMP_LIMIT = 256;
/** Half width and half height of a body in its radii. A tight picture matters: every empty pixel of it is paid for as well. */
const EXTENT: Partial<Record<string, readonly [number, number]>> = {
  venom: [1.9, 1.05], filter: [1.36, 0.92], sip: [2, 0.5], hunt: [1.64, 0.6], graze: [1.65, 1.05], scavenge: [1.45, 1.2], latch: [1, 1],
  erythrocyte: [1.32, 1.32], macrophage: [2.45, 2.45], neutrophil: [1.12, 1.12], blast: [1.52, 1.52], bcell: [1.78, 1.08], platelet: [1.72, 1.72], mast: [1.4, 1.4], plasmocyte: [1.55, 1.3],
};
function extentOf(o: Organism, role: string): readonly [number, number] {
  const body = bodyOf(o);
  const [w, h] = (body && BODY_EXTENT[body]) ?? EXTENT[o.form ?? ""] ?? EXTENT[role] ?? [1.22, 1.22];
  // a resting cell is drawn smaller, inside a ring
  return o.dormant ? [Math.max(1.42, w * 0.8), Math.max(1.42, h * 0.8)] : [w, h];
}
const STAMP_R = 12;

function stampOf(world: World, o: Organism, px: number, half: readonly [number, number]): HTMLCanvasElement {
  const role = roleOf(o);
  const stage = stageOf(world, o);
  const hue = Math.round((((o.hue % 360) + 360) % 360) / 10) * 10;
  const size = px <= 14 ? 14 : px <= 24 ? 24 : 40;
  const form = o.form ?? "";
  const body = bodyOf(o);
  // shapes that differ from cell to cell come in three variants
  const variant = body === "amoeba" || role === "venom" || role === "scavenge" || role === "graze" || o.spore > 0.55 || form === "macrophage" || form === "neutrophil" ? o.id % 3 : 0;
  const key = `${form}|${body ?? role}|${hue}|${size}|${variant}|${o.dormant ? 1 : 0}${o.spore > 0.55 ? 1 : 0}${o.school > 0.55 ? 1 : 0}|${stage ?? ""}`;
  let c = stamps.get(key);
  if (c) return c;
  if (stamps.size >= STAMP_LIMIT) stamps.clear();
  c = document.createElement("canvas");
  c.width = Math.ceil(size * half[0] * 2);
  c.height = Math.ceil(size * half[1] * 2);
  const g = c.getContext("2d")!;
  g.setTransform(size / STAMP_R, 0, 0, size / STAMP_R, c.width / 2, c.height / 2);
  drawBody(g, { id: variant, radius: STAMP_R, hue, dormant: o.dormant, form: o.form, spore: o.spore, school: o.school }, role, stage, 0, body);
  stamps.set(key, c);
  return c;
}

/** Border of a crowd in device pixels: a larger body is always drawn whole. */
const STAMP_MAX_PX = 40;

function drawCrowd(ctx: CanvasRenderingContext2D, world: World, t: number, now: number) {
  const big = bodyScale();
  const halo = Math.min(1, Math.max(0, (300 - order.length) / 150));
  const beat = reduceMotion || dropFx.still ? 0 : Math.min(0.1, Math.max(0, (now - lens.clock) / 1000));
  if (!dropFx.still) lens.clock = now;
  const clock = reduceMotion ? 0 : lens.clock;
  const spots = new Map<number, Spot & { held?: boolean }>();
  if (cellActs.acts.length + cellActs.bonds.length > 0) for (const o of order) spots.set(o.id, { ...placeOf(o), r: o.radius * big });
  const at = (id: number) => spots.get(id) ?? null;
  const px = view.dpr / view.scale;
  const screen = planeInView(ctx);

  // only the cells on the screen count, whatever else lives in the drop
  const cssScale = view.scale / view.dpr;
  const near: LiveCell[] = [];
  let bodies = 0;
  for (const o of order) {
    const p = placeOf(o);
    const r = o.radius * big;
    if (!inView(screen, p.x, p.y, r)) continue;
    near.push({ o, x: p.x, y: p.y, r });
    // a red cell has one look at every zoom
    if (o.form !== "erythrocyte" && p.x > screen.x0 - r && p.x < screen.x1 + r && p.y > screen.y0 - r && p.y < screen.y1 + r) bodies++;
  }
  lens.shownStride = crowdStride(near.length, lens.shownStride);
  lens.crowd = isCrowd(bodies, lens.crowd);
  const many = lens.shownStride >= 2;
  const share = liveShare(lens.zoom);
  lens.alive = reduceMotion || dropFx.still || Math.abs(share - lens.alive) < 0.02 ? share : damp(lens.alive, share, 8, beat);
  const lively = lens.alive > 0.01;
  // blood keeps its soft bodies at every zoom; the pond of the overview has bold signs of its own
  const soft = world.blood !== null && world.blood !== undefined;
  cellSprites.begin(now, view.dpr);
  let busy = 0;
  const seen = new Set(near.map((c) => c.o.id));
  const alive = (id: number) => (lively && seen.has(id) ? lens.alive : 0);
  liveScenes.frame(world, lively || soft ? near : [], at, cellActs.acts, cellActs.bonds, cellActs.ripe, beat, now);
  // prey in a living mouth is already on its way in
  for (const b of cellActs.bonds) {
    if (b.kind !== "eat" || alive(b.a) <= 0) continue;
    const prey = spots.get(b.b);
    const eater = spots.get(b.a);
    if (prey && eater) spots.set(b.b, { ...heldAt(prey, eater), held: true });
  }

  paintUnder(ctx, cellActs.acts, cellActs.bonds, at, now, clock, alive);
  const one = (o: Organism) => {
    const held = spots.get(o.id);
    const p = held?.held ? held : placeOf(o);
    if (!inView(screen, p.x, p.y, o.radius * big)) return;
    const own = o.id === world.selectedId || o.id === cellHand.id;
    const r = o.radius * big * view.scale;
    const k = cellActs.ripe.get(o.id) ?? 0;
    const k1 = alive(o.id);
    const mood = k1 > 0 || soft ? liveScenes.moods.get(o.id) : undefined;
    if (mood) mood.free = shown.get(o.id)?.free;
    const live = mood ? (soft ? 1 : k1) : 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(big, big);
    if (held?.held) ctx.scale(HELD_SIZE, HELD_SIZE);
    drawMarks(ctx, world, o, halo * (1 - live), mood !== undefined && k1 > 0.5);
    // depth: in the plasma a far cell is dimmer and softer; a chosen one stands in full light
    const chosen = own || o.favored || o.id === world.mateId || o.lineage === world.highlightLineage;
    const depth = !world.blood || chosen ? 1 : depthOf01(o.z, world.geometry.heightUm);
    ctx.globalAlpha *= world.blood ? depthAlpha(depth) : 1;
    if (o.form === "erythrocyte" && !o.dormant) {
      // lit from above whatever way the cell is turned, so it is not turned at all; it breathes as it did
      const stuck = world.blood?.groups?.stuck.get(o.id) !== undefined;
      if (stuck) paintClumpCoat(ctx, o.radius);
      redCells.draw(ctx, lookOfRed(o.id), focusOf(depth), stageOf(world, o), o.radius * (1 + Math.sin(t * 3 + o.id) * 0.02), r, world.blood?.traits?.sickled.has(o.id) ?? false);
      if (stuck) paintClumpShade(ctx, o.radius);
      ctx.restore();
      return;
    }
    ctx.rotate(o.angle);
    if (many && !own && live === 0 && r <= STAMP_MAX_PX) {
      const extent = extentOf(o, roleOf(o));
      const stamp = stampOf(world, o, r, extent);
      const scale = o.radius * (1 + Math.sin(t * 3 + o.id) * (o.dormant ? 0.012 : 0.035));
      const w = extent[0] * scale;
      const h = extent[1] * scale;
      drawDividing(ctx, o, k, () => ctx.drawImage(stamp, -w, -h, w * 2, h * 2));
    } else {
      const role = roleOf(o);
      const stage = stageOf(world, o);
      if (live < 0.85) {
        ctx.save();
        ctx.globalAlpha *= 1 - live;
        drawDividing(ctx, o, k, () => {
          ctx.save();
          drawBody(ctx, o, role, stage, t, bodyOf(o));
          ctx.restore();
        });
        ctx.restore();
      }
      if (mood) {
        // a crowd is copied from ready pictures of the same bodies; the ones that eat or divide are painted as they are
        const acting = mood.gape > 0.06 || mood.full > 0.06 || mood.waist > 0.06;
        const whole = !lens.crowd || own || r > SPRITE_MAX_PX || (acting && ++busy <= MOST_BUSY);
        const to = whole ? 1 : 0;
        mood.solid = mood.solid < 0 || beat === 0 || Math.abs(to - mood.solid) < 0.04 ? to : damp(mood.solid, to, 12, beat);
        const unit = 1 / (cssScale * big);
        const turn = o.angle + mood.turn;
        ctx.save();
        ctx.rotate(mood.turn);
        const base = ctx.globalAlpha * live;
        if (mood.solid < 1) {
          ctx.globalAlpha = base * (1 - mood.solid);
          drawDividing(ctx, o, k, () => {
            ctx.rotate(-turn);
            cellSprites.draw(ctx, mood.kind, o, mood.beat, turn, r);
            ctx.rotate(turn);
          });
        }
        if (mood.solid > 0) {
          ctx.globalAlpha = base * mood.solid;
          paintLive(ctx, mood.kind, o, mood, unit, turn);
        }
        ctx.globalAlpha = base;
        if (k1 > 0.5) drawOutline(ctx, world, o, mood, unit);
        ctx.restore();
      }
    }
    ctx.restore();
  };
  let held: Organism | null = null;
  // prey goes first: the body that closes round it lies over it
  for (const o of order) if (o.id !== cellHand.id && spots.get(o.id)?.held) one(o);
  for (const o of order) {
    if (o.id === cellHand.id) held = o;
    else if (!spots.get(o.id)?.held) one(o);
  }
  paintOver(ctx, cellActs.acts, cellActs.bonds, at, now, clock, px, alive);
  paintScenes(ctx, liveScenes, cellActs.acts, cellActs.bonds, at, alive, now, clock, px);
  if (held) one(held);
  // under the microscope and with a colour layer on the picture belongs to the instrument
  if (lifeFlows.on && !soft && lens.mode === "sky") {
    lifeFlows.frame(world, now);
    flowPen.ctx = ctx;
    for (const c of near) {
      flowPen.x = c.x;
      flowPen.y = c.y;
      flowPen.r = c.r;
      lifeFlows.paint(c.o.id, lens.alive, 1 / (cssScale * c.r), clock, putFlow);
    }
    ctx.globalAlpha = 1;
  }
}

/** Where the flows of a cell are painted: set once for a cell, so that a frame makes no objects. */
const flowPen = { ctx: null as CanvasRenderingContext2D | null, x: 0, y: 0, r: 1 };
const putFlow: PutFlow = (shape, dx, dy, _up, size, tone, alpha) => {
  const g = flowPen.ctx!;
  const d = size * flowPen.r;
  g.globalAlpha = Math.min(1, alpha);
  g.drawImage(cloudOf(tone, shape), flowPen.x + dx * flowPen.r - d / 2, flowPen.y + dy * flowPen.r - d / 2, d, d);
};

/**
 * Plasma cells of the flat view: schematic silhouettes told apart by kind. Drawing only: the parasite stage is
 * read from the model, and the picking radius stays `o.radius`.
 */
function drawBloodCell(ctx: CanvasRenderingContext2D, o: Shape, form: Exclude<BloodForm, "bacterium" | "candida">, stage: number | null, t: number) {
  const r = o.radius;
  const disc = (x: number, y: number, radius: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const nucleus = hsl(265, 45, 34, 0.95);

  if (form === "erythrocyte") {
    paintRedCell(ctx, r * DISC, lookOfRed(o.id), 2, stage);
    return;
  }

  if (form === "macrophage") {
    // big and irregular, with long pseudopods
    ctx.beginPath();
    const arms = 6;
    for (let i = 0; i <= arms * 2; i++) {
      const a = (i / (arms * 2)) * Math.PI * 2;
      const out = i % 2 === 0;
      const reach = r * (out ? 2.1 + 0.25 * Math.sin(t * 1.4 + o.id + (i % (arms * 2))) : 1.15);
      const x = Math.cos(a) * reach;
      const y = Math.sin(a) * reach;
      if (i === 0) ctx.moveTo(x, y);
      else {
        const m = ((i - 0.5) / (arms * 2)) * Math.PI * 2;
        ctx.quadraticCurveTo(Math.cos(m) * r * 1.1, Math.sin(m) * r * 1.1, x, y);
      }
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = nucleus;
    ctx.beginPath();
    ctx.ellipse(-r * 0.25, r * 0.05, r * 0.55, r * 0.38, 0.5, 0, Math.PI * 2);
    ctx.fill();
    disc(r * 0.45, -r * 0.3, r * 0.2, "rgba(255, 255, 255, 0.35)");
    disc(r * 0.35, r * 0.45, r * 0.14, "rgba(255, 255, 255, 0.3)");
    return;
  }

  if (form === "neutrophil") {
    // compact, with a nucleus in three lobes and fine granules
    disc(0, 0, r * 1.05, hsl(o.hue, 68, 68, 0.95));
    ctx.stroke();
    ctx.strokeStyle = nucleus;
    ctx.lineWidth = Math.max(0.5, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.2);
    ctx.quadraticCurveTo(0, -r * 0.6, r * 0.4, -r * 0.15);
    ctx.quadraticCurveTo(r * 0.5, r * 0.3, r * 0.05, r * 0.42);
    ctx.stroke();
    disc(-r * 0.45, -r * 0.18, r * 0.27, nucleus);
    disc(r * 0.42, -r * 0.14, r * 0.27, nucleus);
    disc(r * 0.04, r * 0.44, r * 0.27, nucleus);
    for (let i = 0; i < 6; i++) disc(Math.cos(i * 2.4 + o.id) * r * 0.72, Math.sin(i * 2.4 + o.id) * r * 0.72, r * 0.07, "rgba(40, 20, 60, 0.45)");
    return;
  }

  if (form === "blast") {
    // large and pale, almost all nucleus, with a nucleolus
    disc(0, 0, r * 1.45, hsl(o.hue, 60, 70, 0.95));
    ctx.stroke();
    disc(r * 0.12, 0, r * 1.05, nucleus);
    disc(r * 0.4, -r * 0.3, r * 0.26, hsl(280, 60, 72, 0.9));
    return;
  }

  if (form === "platelet") {
    // a small shard with sharp feelers and no nucleus
    ctx.beginPath();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const reach = r * (i % 2 === 0 ? 1.62 : 0.8);
      ctx.lineTo(Math.cos(a) * reach, Math.sin(a) * reach);
    }
    ctx.closePath();
    ctx.fillStyle = hsl(o.hue, 72, 78, 0.97);
    ctx.fill();
    ctx.stroke();
    disc(-r * 0.2, -r * 0.1, r * 0.24, hsl(300, 50, 44, 0.8));
    disc(r * 0.3, r * 0.2, r * 0.18, hsl(300, 50, 44, 0.7));
    return;
  }

  if (form === "mast") {
    // round and crowded with big granules; the skin is a soft line, not a dark outline
    const body = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.25);
    body.addColorStop(0, hsl(o.hue + 6, 80, 80, 0.97));
    body.addColorStop(1, hsl(o.hue, 70, 58, 0.97));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hsl(o.hue, 80, 86, 0.55);
    ctx.lineWidth = Math.max(0.6, r * 0.09);
    ctx.stroke();
    disc(-r * 0.05, 0.02 * r, r * 0.4, hsl(280, 40, 42, 0.8));
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399 + o.id;
      const d = r * (0.3 + 0.62 * ((i * 0.618) % 1));
      disc(Math.cos(a) * d, Math.sin(a) * d, r * (0.13 + 0.03 * (i % 3)), hsl(o.hue - 10, 62, 38, 0.7));
    }
    return;
  }

  if (form === "plasmocyte") {
    // an oval factory of protein: the nucleus lies to one side, with a pale court beside it and a soft skin
    const body = ctx.createRadialGradient(r * 0.25, -r * 0.2, r * 0.1, 0, 0, r * 1.45);
    body.addColorStop(0, hsl(o.hue, 62, 80, 0.97));
    body.addColorStop(1, hsl(o.hue + 4, 56, 56, 0.97));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.38, r * 1.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hsl(o.hue, 70, 88, 0.55);
    ctx.lineWidth = Math.max(0.6, r * 0.09);
    ctx.stroke();
    disc(r * 0.08, 0, r * 0.36, "rgba(255, 255, 255, 0.45)");
    disc(-r * 0.6, r * 0.04, r * 0.6, nucleus);
    // the clumps of chromatin stand round like the hours of a clock
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + o.id;
      disc(-r * 0.6 + Math.cos(a) * r * 0.36, r * 0.04 + Math.sin(a) * r * 0.36, r * 0.12, hsl(265, 45, 20, 0.85));
    }
    return;
  }

  // lymphocytes: round, with a large nucleus and a narrow rim
  disc(0, 0, r, hsl(o.hue, 72, 62, 0.96));
  ctx.stroke();
  disc(-r * 0.12, 0, r * 0.72, nucleus);
  if (form === "killer") {
    for (let i = -1; i <= 1; i++) disc(r * 0.74, i * r * 0.34, r * 0.14, "rgba(255, 236, 150, 0.95)");
  } else if (form === "bcell") {
    // the Y of an antibody on the rim
    ctx.strokeStyle = "rgba(240, 250, 255, 0.95)";
    ctx.lineWidth = Math.max(0.6, r * 0.13);
    ctx.beginPath();
    ctx.moveTo(r * 0.9, 0);
    ctx.lineTo(r * 1.35, 0);
    ctx.lineTo(r * 1.7, -r * 0.35);
    ctx.moveTo(r * 1.35, 0);
    ctx.lineTo(r * 1.7, r * 0.35);
    ctx.stroke();
  }
}
