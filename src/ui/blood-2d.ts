/**
 * The plasma as the flat view paints it: red cells with the volume of a biconcave disc, soft threads of fibrin, small
 * soft bodies in the plasma and the sense of depth. Pictures only: nothing of the World is read or written here, and
 * whatever differs from cell to cell comes from a hash of its number, never from a random one.
 */
import type { Rgb, Sprite } from "./drop-fx.ts";

type Ctx = CanvasRenderingContext2D;

/** 0..1 from a number and a salt, the same on every frame. */
export function hash01(n: number, salt = 0): number {
  const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

// --- depth ------------------------------------------------------------------

/** Where a cell stands between the glass (0) and the lens (1). */
export const depthOf01 = (z: number, height: number) => (height > 0 ? Math.min(1, Math.max(0, z / height)) : 1);
/** A far cell lets more of the dark plasma through: it is dimmer and softer; a near one is whole. */
export const depthAlpha = (depth: number) => 0.78 + 0.22 * Math.min(1, Math.max(0, (depth - 0.2) / 0.55));
/** Three grades of focus of a red cell: far, middle, near. */
export const focusOf = (depth: number): 0 | 1 | 2 => (depth < 0.4 ? 0 : depth < 0.62 ? 1 : 2);

// --- red cells --------------------------------------------------------------

/** Radius of the disc in the radii of the cell. */
export const DISC = 1.24;
/** How flat a tilted disc looks and along which axis. About half of the cells lie flat. */
const TILTS: readonly (readonly [number, number])[] = [[1, 0], [1, 0], [0.93, 0.5], [0.88, 1.9], [1, 0], [0.83, 2.7], [0.9, 1.15], [1, 0]];
export const lookOfRed = (id: number) => Math.floor(hash01(id, 3) * TILTS.length) % TILTS.length;

function soft(g: Ctx, x: number, y: number, r: number, color: string, clear: string) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, color);
  f.addColorStop(1, clear);
  g.fillStyle = f;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

/** An uneven closed blob. */
function blob(g: Ctx, x: number, y: number, r: number, seed: number, rough: number) {
  const n = 9;
  const at = (i: number) => {
    const a = (i / n) * Math.PI * 2;
    const k = r * (1 - rough / 2 + rough * hash01(seed, (i % n) + 5));
    return [x + Math.cos(a) * k, y + Math.sin(a) * k] as const;
  };
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const [ax, ay] = at(i);
    const [bx, by] = at(i + 1);
    if (i === 0) g.moveTo((ax + bx) / 2, (ay + by) / 2);
    else g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
  }
  g.closePath();
}

/** The parasite under the membrane: a ring, a growing body or a cluster of young ones. */
function parasite(g: Ctx, R: number, stage: number, seed: number) {
  const turn = hash01(seed, 1) * Math.PI * 2;
  if (stage === 0) {
    const x = Math.cos(turn) * R * 0.3;
    const y = Math.sin(turn) * R * 0.3;
    soft(g, x, y, R * 0.42, "rgba(216, 170, 255, 0.5)", "rgba(216, 170, 255, 0)");
    g.strokeStyle = "rgba(226, 190, 255, 0.82)";
    g.lineWidth = R * 0.09;
    g.beginPath();
    g.ellipse(x, y, R * 0.24, R * 0.2, turn, 0, Math.PI * 2);
    g.stroke();
    // the dot of chromatin that makes a signet of the ring
    soft(g, x + Math.cos(turn) * R * 0.23, y + Math.sin(turn) * R * 0.23, R * 0.13, "rgba(70, 14, 92, 0.95)", "rgba(70, 14, 92, 0.1)");
  } else if (stage === 1) {
    const x = Math.cos(turn) * R * 0.16;
    const y = Math.sin(turn) * R * 0.16;
    soft(g, x, y, R * 0.66, "rgba(200, 150, 240, 0.4)", "rgba(200, 150, 240, 0)");
    const f = g.createRadialGradient(x - R * 0.14, y - R * 0.14, 0, x, y, R * 0.52);
    f.addColorStop(0, "rgba(214, 170, 248, 0.92)");
    f.addColorStop(0.7, "rgba(150, 90, 200, 0.86)");
    f.addColorStop(1, "rgba(128, 60, 170, 0.6)");
    g.fillStyle = f;
    blob(g, x, y, R * 0.46, seed, 0.55);
    g.fill();
    soft(g, x + R * 0.14, y - R * 0.1, R * 0.17, "rgba(66, 14, 88, 0.95)", "rgba(66, 14, 88, 0.15)");
    for (let i = 0; i < 4; i++) soft(g, x + (hash01(seed, i + 20) - 0.5) * R * 0.55, y + (hash01(seed, i + 30) - 0.5) * R * 0.55, R * 0.07, "rgba(84, 40, 20, 0.9)", "rgba(84, 40, 20, 0.1)");
  } else {
    soft(g, 0, 0, R * 0.82, "rgba(190, 130, 235, 0.45)", "rgba(190, 130, 235, 0)");
    for (let i = 0; i < 8; i++) {
      const a = turn + i * 2.4;
      const d = R * 0.56 * Math.sqrt((i + 0.4) / 8);
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d;
      const s = R * (0.14 + 0.05 * hash01(seed, i + 40));
      g.fillStyle = "rgba(208, 166, 246, 0.9)";
      g.beginPath();
      g.ellipse(x, y, s * 1.2, s * 0.92, hash01(seed, i + 50) * Math.PI, 0, Math.PI * 2);
      g.fill();
      soft(g, x + s * 0.2, y - s * 0.15, s * 0.6, "rgba(74, 20, 100, 0.9)", "rgba(74, 20, 100, 0.2)");
    }
  }
}

/**
 * A red cell at the origin, `R` wide, lit from the upper left as it lies on the screen: the disc is thick at its rim and
 * thin in the middle, and it has no drawn outline. `look`: its tilt; `focus`: how sharp it stands; `stage`: the parasite.
 */
export function paintRedCell(g: Ctx, R: number, look: number, focus: 0 | 1 | 2, stage: number | null) {
  const [flat, axis] = TILTS[look]!;
  g.save();
  g.rotate(axis);
  g.scale(1, flat);
  g.rotate(-axis);
  // a sharp cell ends in a thin line of shade, a far one melts into the plasma
  const crisp = [0.84, 0.9, 0.95][focus]!;
  const out = R * [1.08, 1.05, 1.02][focus]!;
  const body = g.createRadialGradient(0, 0, 0, 0, 0, out);
  const k = R / out;
  body.addColorStop(0, "rgba(196, 50, 66, 0.9)");
  body.addColorStop(0.34 * k, "rgba(197, 46, 62, 0.93)");
  body.addColorStop(0.64 * k, "rgba(238, 82, 90, 0.98)");
  body.addColorStop(0.82 * k, "rgba(214, 56, 70, 0.98)");
  body.addColorStop(crisp * k, "rgba(160, 28, 52, 0.94)");
  body.addColorStop(1, "rgba(130, 14, 40, 0)");
  g.fillStyle = body;
  g.beginPath();
  g.arc(0, 0, out, 0, Math.PI * 2);
  g.fill();
  // the hollow: its near wall lies in shade, the far one catches the light
  soft(g, -R * 0.13, -R * 0.16, R * 0.46, "rgba(84, 4, 30, 0.5)", "rgba(84, 4, 30, 0)");
  soft(g, R * 0.14, R * 0.18, R * 0.38, "rgba(255, 158, 146, 0.42)", "rgba(255, 158, 146, 0)");
  if (stage !== null) {
    parasite(g, R, stage, look + stage * 11);
    // the membrane lies over what is inside
    soft(g, 0, 0, R * 0.9, "rgba(224, 62, 84, 0.16)", "rgba(224, 62, 84, 0.07)");
  }
  const shine = [0.24, 0.36, 0.5][focus]!;
  g.save();
  g.translate(-R * 0.4, -R * 0.45);
  g.rotate(-Math.PI / 4);
  g.scale(1, 0.55);
  soft(g, 0, 0, R * 0.38, `rgba(255, 232, 228, ${shine})`, "rgba(255, 232, 228, 0)");
  g.restore();
  g.restore();
}

/**
 * A red cell of the sickle trait that has bent (A073): a crescent of the same matter and light as the disc, with no drawn
 * outline. `R` is the radius of the disc it was.
 */
export function paintSickle(g: Ctx, R: number, look: number, focus: 0 | 1 | 2, stage: number | null) {
  g.save();
  g.rotate(look * 0.79);
  // the crescent sits lower than its chord, so it is moved to stand on the place of the disc
  g.translate(0, R * 0.24);
  const body = g.createLinearGradient(0, -R * 0.95, 0, R * 0.55);
  body.addColorStop(0, "rgba(238, 82, 90, 0.98)");
  body.addColorStop(0.55, "rgba(197, 46, 62, 0.96)");
  body.addColorStop(1, "rgba(140, 18, 44, 0.92)");
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(-R * 1.34, R * 0.5);
  g.bezierCurveTo(-R * 0.86, -R * 0.66, -R * 0.36, -R * 0.96, 0, -R * 0.96);
  g.bezierCurveTo(R * 0.36, -R * 0.96, R * 0.86, -R * 0.66, R * 1.34, R * 0.5);
  g.bezierCurveTo(R * 0.6, -R * 0.02, R * 0.3, -R * 0.14, 0, -R * 0.14);
  g.bezierCurveTo(-R * 0.3, -R * 0.14, -R * 0.6, -R * 0.02, -R * 1.34, R * 0.5);
  g.closePath();
  g.fill();
  if (stage !== null) {
    g.save();
    g.translate(0, -R * 0.54);
    parasite(g, R * 0.6, stage, look + stage * 11);
    g.restore();
  }
  // the light along the back of the crescent
  g.save();
  g.translate(-R * 0.22, -R * 0.68);
  g.rotate(-0.22);
  g.scale(1, 0.3);
  soft(g, 0, 0, R * 0.52, `rgba(255, 232, 228, ${[0.22, 0.34, 0.46][focus]})`, "rgba(255, 232, 228, 0)");
  g.restore();
  g.restore();
}

/** Sizes of the ready pictures: radius of the disc in device pixels. */
const RED_SIZES = [8, 12, 18, 27, 40, 60, 90, 128] as const;
/** Pictures kept at most; far more than a drop can ask for at one zoom. */
export const RED_KEPT = 160;

export class RedCells {
  private readonly kept = new Map<number, HTMLCanvasElement>();
  private readonly sheet: (w: number, h: number) => HTMLCanvasElement;

  constructor(sheet: (w: number, h: number) => HTMLCanvasElement = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h })) {
    this.sheet = sheet;
  }

  get size() {
    return this.kept.size;
  }

  /** Copies a red cell of radius `radius` to the origin of a canvas that is not turned. `px`: that radius on the screen. */
  draw(g: Ctx, look: number, focus: 0 | 1 | 2, stage: number | null, radius: number, px: number, sickle = false) {
    let n = 0;
    while (n < RED_SIZES.length - 1 && RED_SIZES[n]! < px * DISC * 0.9) n++;
    const key = ((((n * 8 + look) * 3 + focus) * 4) + (stage === null ? 0 : stage + 1)) * 2 + (sickle ? 1 : 0);
    let pic = this.kept.get(key);
    if (!pic) {
      if (this.kept.size >= RED_KEPT) this.kept.clear();
      const R = RED_SIZES[n]!;
      // the tips of a sickle reach a little past the disc
      const wide = sickle ? 2.8 : 2.2;
      pic = this.sheet(Math.ceil(R * wide), Math.ceil(R * wide));
      const c = pic.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, pic.width / 2, pic.height / 2);
      (sickle ? paintSickle : paintRedCell)(c, R, look, focus, stage);
      this.kept.set(key, pic);
    }
    const half = (radius * DISC * pic.width) / (2 * RED_SIZES[n]!);
    g.drawImage(pic, -half, -half, half * 2, half * 2);
  }
}

/** One for the page. */
export const redCells = new RedCells();

// --- fibrin -----------------------------------------------------------------

export type Fibre = { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number; w0: number; mid: number; w1: number };

/**
 * A clot as a net of uneven fibres: thick where they hold on to the cells and thin between, some with a finer one twined
 * round them or a hair that goes over to the nearest neighbour. The ends stay on the cells that the model ties together.
 */
export function fibresOf(threads: readonly Sprite[]): Fibre[] {
  const out: Fibre[] = [];
  const ends = threads.map((s) => {
    const x = Math.cos(s.turn) * s.size * 0.45;
    const y = Math.sin(s.turn) * s.size * 0.45;
    return { x0: s.x - x, y0: s.y - y, x1: s.x + x, y1: s.y + y, x: s.x, y: s.y, size: s.size, seed: s.seed ?? 0 };
  });
  const fibre = (x0: number, y0: number, x1: number, y1: number, bend: number, w0: number, mid: number, w1: number) => out.push({ x0, y0, x1, y1, cx: (x0 + x1) / 2 - (y1 - y0) * bend, cy: (y0 + y1) / 2 + (x1 - x0) * bend, w0, mid, w1 });
  const along = (e: (typeof ends)[number], u: number) => [e.x0 + (e.x1 - e.x0) * u, e.y0 + (e.y1 - e.y0) * u] as const;
  for (let i = 0; i < ends.length; i++) {
    const e = ends[i]!;
    const h = (salt: number) => hash01(e.seed, salt);
    const side = h(1) < 0.5 ? -1 : 1;
    fibre(e.x0, e.y0, e.x1, e.y1, side * (0.08 + 0.3 * h(2)), 0.7 + 2.2 * h(3), 0.2 + 0.5 * h(4), 0.5 + 1.9 * h(5));
    if (h(11) < 0.3) fibre(e.x0, e.y0, e.x1, e.y1, -side * (0.1 + 0.25 * h(6)), 0.4, 0.15 + 0.15 * h(7), 0.3);
    if (h(12) >= 0.3) continue;
    let near = -1;
    let best = e.size * 1.3;
    for (let j = 0; j < ends.length; j++) {
      const d = Math.hypot(ends[j]!.x - e.x, ends[j]!.y - e.y);
      if (j !== i && d > 1 && d < best) {
        best = d;
        near = j;
      }
    }
    if (near < 0) continue;
    const [ax, ay] = along(e, 0.2 + 0.4 * h(8));
    const [bx, by] = along(ends[near]!, 0.35 + 0.45 * h(9));
    fibre(ax, ay, bx, by, side * (0.4 * h(10) - 0.2), 0.45, 0.16, 0.35);
  }
  return out;
}

const STEPS = 5;
const side = new Float64Array((STEPS + 1) * 2);
/** Adds the outline of a fibre to the path that is being built. `least`: the thinnest half width that is still seen. */
export function addFibre(g: Ctx, f: Fibre, least: number) {
  for (let i = 0; i <= STEPS; i++) {
    const u = i / STEPS;
    const v = 1 - u;
    const x = v * v * f.x0 + 2 * v * u * f.cx + u * u * f.x1;
    const y = v * v * f.y0 + 2 * v * u * f.cy + u * u * f.y1;
    const dx = v * (f.cx - f.x0) + u * (f.x1 - f.cx);
    const dy = v * (f.cy - f.y0) + u * (f.y1 - f.cy);
    const len = Math.hypot(dx, dy) || 1;
    const half = Math.max(least, (v * v * f.w0 + 2 * v * u * f.mid + u * u * f.w1) / 2);
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    if (i === 0) g.moveTo(x + nx, y + ny);
    else g.lineTo(x + nx, y + ny);
    side[i * 2] = x - nx;
    side[i * 2 + 1] = y - ny;
  }
  for (let i = STEPS; i >= 0; i--) g.lineTo(side[i * 2]!, side[i * 2 + 1]!);
  g.closePath();
}

/** The threads of a clot are cream and golden, never orange. */
export const FIBRE_TONE: Rgb = [240, 218, 168];

// --- small bodies in the plasma ---------------------------------------------

/** The things that the flat view paints softly, without the dark rim that reads on a sign. */
export type SoftShape = "seedling" | "worm" | "hypha";
export const isSoftShape = (s: string): s is SoftShape => s === "seedling" || s === "worm" || s === "hypha";
const CREAM: Rgb = [250, 224, 204];
/** How many differing young parasites there are. */
export const SEEDLING_LOOKS = 3;

/** A soft body in a unit square around the origin. */
export function paintSoft(g: Ctx, shape: SoftShape, tone: Rgb, look = 0) {
  // the flat view takes the glare off a colour: a third of the way to the cream of the plasma
  const [red, green, blue] = shape === "worm" ? tone.map((v, i) => Math.round(v * 0.62 + CREAM[i]! * 0.38)) : tone;
  const c = (a: number) => `rgba(${red}, ${green}, ${blue}, ${a})`;
  g.lineCap = "round";
  g.lineJoin = "round";
  if (shape === "seedling") {
    // a young parasite: a plump body, never quite even, with its nucleus off the middle
    soft(g, 0, 0, 0.46, c(0.4), c(0));
    const f = g.createRadialGradient(-0.09, -0.09, 0.02, 0, 0, 0.3);
    f.addColorStop(0, "rgba(236, 214, 255, 0.95)");
    f.addColorStop(0.6, c(0.85));
    f.addColorStop(1, c(0.35));
    g.fillStyle = f;
    const long = 0.3 + 0.03 * look;
    const fat = 0.22 - 0.015 * look;
    g.beginPath();
    g.moveTo(long, 0.02 * look);
    g.bezierCurveTo(long * 0.6, -fat * (1.15 - 0.1 * look), -long * 0.8, -fat, -long * 0.82, 0.03);
    g.bezierCurveTo(-long * 0.78, fat * (0.9 + 0.15 * look), long * 0.5, fat, long, 0.02 * look);
    g.fill();
    soft(g, -0.08 + 0.05 * look, 0.04 - 0.04 * look, 0.11, "rgba(70, 18, 104, 0.9)", "rgba(70, 18, 104, 0.15)");
    return;
  }
  if (shape === "worm") {
    // a particle of the virus of the «storm»: a thin glowing thread with a crook
    for (const [wide, color] of [[0.2, c(0.16)], [0.11, c(0.4)], [0.05, c(0.95)]] as const) {
      g.lineWidth = wide;
      g.strokeStyle = color;
      g.beginPath();
      g.moveTo(-0.38, 0.24);
      g.bezierCurveTo(-0.18, -0.12, 0.02, 0.32, 0.2, 0.02);
      g.bezierCurveTo(0.3, -0.19, 0.13, -0.33, 0.04, -0.22);
      g.stroke();
    }
    soft(g, -0.38, 0.24, 0.08, c(0.9), c(0.1));
    return;
  }
  // a thread of the fungus: a soft tube with thin walls across it
  for (const [wide, color] of [[0.24, c(0.16)], [0.14, c(0.6)], [0.045, "rgba(255, 244, 216, 0.55)"]] as const) {
    g.lineWidth = wide;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(-0.37, 0);
    g.quadraticCurveTo(0, 0.08, 0.37, 0);
    g.stroke();
  }
  g.lineWidth = 0.022;
  g.strokeStyle = "rgba(128, 94, 44, 0.55)";
  g.beginPath();
  for (const x of [-0.16, 0.13]) {
    g.moveTo(x, -0.025);
    g.lineTo(x, 0.09);
  }
  g.stroke();
}

// --- the pulse of the plasma ------------------------------------------------

/** The breath of the plasma, 0..1: one slow swell to a round of the rhythm, so that even a fast rhythm does not flicker. */
export const breathOf = (phase: number) => 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
/** Lines of the current are a thing of the overview: close up they fade out. */
export const flowFade = (zoom: number) => 1 - Math.min(1, Math.max(0, (zoom - 1.2) / 1.6));
export const FLOW_LINES = 7;

/**
 * How whole the plasma shows at this point of the breath: it thins a little and the dark of the depth comes through. It
 * is the same copy of the water with another strength, so the breath costs no drawing of its own.
 */
export const breathAlpha = (phase: number, strength: number) => 1 - strength * 0.24 * (1 - breathOf(phase));

/** The thin lines of the current of the plasma, inside the edge of the drop. */
export function paintCurrent(g: Ctx, cx: number, cy: number, radius: number, tone: Rgb, strength: number, phase: number, zoom: number, px: number) {
  const fade = flowFade(zoom);
  if (fade <= 0) return;
  g.strokeStyle = `rgba(${tone[0]}, ${tone[1]}, ${tone[2]}, ${(0.26 * strength * fade).toFixed(3)})`;
  g.lineWidth = px;
  const drift = phase * Math.PI * 2;
  g.beginPath();
  for (let i = 0; i < FLOW_LINES; i++) {
    const base = cy + (i - (FLOW_LINES - 1) / 2) * radius * 0.23;
    for (let n = 0; n <= 24; n++) {
      const x = cx - radius + (n / 12) * radius;
      const y = base + Math.sin(x * 0.016 + i * 1.7 + drift) * 8 + Math.sin(x * 0.037 - i - drift) * 3.5;
      if (n === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  }
  g.stroke();
}

// --- the vessel wall and clumps (stage B2) ----------------------------------

/**
 * A tear of the vessel wall at angle `a` of the edge: a ragged gap with pale lips, strands of fibrin drawn across it as
 * it closes (`seal` 0..1). `radiusAt` is the edge of the drop, `fade` 0..1 the going away of a closed tear. No outline,
 * and nothing moves by itself.
 */
export function paintTear(g: Ctx, cx: number, cy: number, radiusAt: (angle: number) => number, a: number, seal: number, fade: number) {
  const wide = 0.17;
  const half = wide * (1 - 0.6 * seal);
  const depth = 52 * (1 - 0.7 * seal);
  const at = (angle: number, off: number) => [cx + Math.cos(angle) * (radiusAt(angle) + off), cy + Math.sin(angle) * (radiusAt(angle) + off)] as const;
  const n = 12;
  /** The ragged bottom of the gap, from one lip to the other. */
  const bottom = Array.from({ length: n + 1 }, (_, i) => at(a - half + (2 * half * i) / n, 2 - depth * Math.sin((Math.PI * i) / n) * (0.75 + 0.5 * hash01(i, 71))));
  /** A soft line through the bottom, from the last lip back to the first or the other way round. */
  const along = (points: readonly (readonly [number, number])[]) => {
    for (let i = 1; i < points.length - 1; i++) g.quadraticCurveTo(points[i]![0], points[i]![1], (points[i]![0] + points[i + 1]![0]) / 2, (points[i]![1] + points[i + 1]![1]) / 2);
    const end = points[points.length - 1]!;
    g.lineTo(end[0], end[1]);
  };
  g.save();
  g.globalAlpha *= 1 - fade;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const [x, y] = at(a - half + (2 * half * i) / n, 16);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  const back = [...bottom].reverse();
  g.lineTo(back[0]![0], back[0]![1]);
  along(back);
  g.closePath();
  g.fillStyle = "rgba(24, 4, 10, 0.94)";
  g.fill();
  // the torn flesh of the wall is lighter than the plasma: two soft strokes along the ragged bottom
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [style, width] of [["rgba(255, 140, 132, 0.35)", 14], ["rgba(255, 190, 178, 0.85)", 4.5]] as const) {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(bottom[0]![0], bottom[0]![1]);
    along(bottom);
    g.stroke();
  }
  for (const side of [-1, 1]) {
    const [x, y] = at(a + side * half, 0);
    soft(g, x, y, 22, "rgba(255, 196, 188, 0.85)", "rgba(255, 196, 188, 0)");
  }
  // fibrin spans the gap strand after strand
  g.strokeStyle = "rgba(255, 232, 196, 0.85)";
  g.lineWidth = 3;
  for (let i = 0; i < Math.round(seal * 9); i++) {
    const [x1, y1] = at(a - wide * (0.45 + 0.5 * hash01(i, 72)), -26 * hash01(i, 73));
    const [x2, y2] = at(a + wide * (0.45 + 0.5 * hash01(i, 74)), -26 * hash01(i, 75));
    const [qx, qy] = at(a + wide * (hash01(i, 76) - 0.5), -34 * hash01(i, 77));
    g.beginPath();
    g.moveTo(x1, y1);
    g.quadraticCurveTo(qx, qy, x2, y2);
    g.stroke();
  }
  g.restore();
}

/** The sticky coat of a clumped red cell: neighbours' coats melt into one soft mass. At the origin, `R` the cell. */
export function paintClumpCoat(g: Ctx, R: number) {
  soft(g, 0, 0, R * 2.2, "rgba(196, 128, 176, 0.5)", "rgba(196, 128, 176, 0)");
}

/** Over a clumped red cell: darker and duller, for it carries no oxygen. At the origin, `R` the cell. */
export function paintClumpShade(g: Ctx, R: number) {
  soft(g, 0, 0, R * DISC, "rgba(62, 8, 58, 0.62)", "rgba(62, 8, 58, 0.3)");
}
