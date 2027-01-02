import type { Organism } from "../sim/world.ts";
import { roleOf, type Role } from "../sim/world/shared.ts";
import { isBloodForm } from "../sim/world/species22.ts";
import { lacks } from "../sim/world/surgery.ts";
import { bodyOf, paintSpark, paintSpike, type BeingBody } from "./bodies.ts";

/**
 * A water cell close up in the flat view: a see-through body with a double membrane, soft volume and a hint of a nucleus,
 * and above all the way it swims. This is no section: the organelles are shown in «Внутрь (3D)» only. The look is read
 * from the genes and from the state of the cell; nothing here writes to it, and no random numbers are used.
 */
type Ctx = CanvasRenderingContext2D;
export type LiveKind = BeingBody | "swimmer" | "hunter" | "grazer" | "filterer" | "jelly" | "rod" | "glider" | "leech" | "alga" | "ball" | "archaeon" | "macrophage" | "neutrophil" | "platelet" | "mast" | "plasmocyte" | "lymph";
export type Mover = "flagella" | "cilia" | "arms" | "wave" | "tentacles" | "glide" | "none";
export type Looks = Pick<Organism, "domain" | "form" | "photo" | "graze" | "hunt" | "scavenge" | "filter" | "sip" | "venom" | "latch" | "speed" | "size" | "armor" | "school" | "spore">;

/** What moves the body. */
export const MOVER: Record<LiveKind, Mover> = {
  amoeba: "arms", macrophage: "arms", neutrophil: "arms", platelet: "arms",
  ciliate: "cilia", grazer: "cilia", filterer: "cilia", whale: "cilia", lymph: "cilia", cleaner: "cilia",
  spirillum: "wave", leech: "wave",
  swimmer: "flagella", hunter: "flagella", harpoon: "flagella", rod: "flagella", glider: "flagella", armadillo: "flagella", alga: "flagella", archaeon: "flagella",
  jelly: "tentacles",
  diatom: "glide", chain: "glide", ball: "glide",
  budding: "none",
  square: "none",
  mast: "none",
  plasmocyte: "none",
};

const BY_ROLE: Record<Role, LiveKind> = { hunt: "hunter", graze: "grazer", filter: "filterer", venom: "jelly", sip: "rod", scavenge: "glider", latch: "leech", photo: "alga" };

/** Null for an erythrocyte: the disc of the overview already shows what matters, the parasite inside. */
export function liveKindOf(o: Looks): LiveKind | null {
  if (o.form === "erythrocyte") return null;
  if (o.form === "macrophage" || o.form === "neutrophil" || o.form === "platelet" || o.form === "mast" || o.form === "plasmocyte") return o.form;
  if (o.form === "bacterium") return "rod";
  if (o.form && o.form !== "yeast" && o.form !== "candida" && o.form !== "cleaner" && o.form !== "halo") return "lymph";
  const body = bodyOf(o);
  if (body) return body;
  if (o.domain === "archaea") return "archaeon";
  const role = roleOf(o);
  if (role === "graze" && o.school > 0.55) return "swimmer";
  if (role === "photo" && o.domain !== "eukaryote") return "ball";
  return BY_ROLE[role];
}

/** How the body is held in this frame. Angles are turned with the body; all lengths are in its radii. */
export type Pose = {
  /** Phase of the beat, grows faster in a quick cell. */
  beat: number;
  /** Real speed of the cell, 0..1. */
  swim: number;
  /** Direction of the way against the head. */
  way: number;
  /** Open mouth, 0..1, its direction, and the thing it closes on: distance and radius. */
  gape: number;
  mouth: number;
  reach: number;
  prey: number;
  /** Waist of a division, 0..1. */
  waist: number;
  /** The body is full of food, 0..1. */
  full: number;
  /** Room around the cell up to the edge of the drop, in its radii: ripples do not run out of the water. */
  free?: number;
};
export const REST: Pose = { beat: 0, swim: 0, way: 0, gape: 0, mouth: 0, reach: 1.6, prey: 0.5, waist: 0, full: 0 };

/** Points of an outline; a small cell on the screen needs only half of them. */
export const RIM = 64;
/** Radius on the screen, in CSS pixels, from which the outline needs all its points. The details are the same at every size. */
const FINE_PX = 19;
/** Below this radius a grain is thinner than half a pixel and nobody can see it. */
const GRAIN_PX = 11;
const rim = new Float32Array(RIM * 2);
const near = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const bump = (d: number, w: number) => Math.exp(-((d / w) ** 2));

type Plan = {
  /** Half length and half width. */
  a: number;
  b: number;
  /** Silhouette of the nucleus: place and half axes; none in a cell without one. */
  core?: readonly [number, number, number, number];
};
const PLAN: Record<LiveKind, Plan> = {
  amoeba: { a: 1, b: 0.94, core: [-0.22, 0.08, 0.32, 0.27] },
  macrophage: { a: 1.35, b: 1.3, core: [-0.25, 0.05, 0.5, 0.34] },
  neutrophil: { a: 1.06, b: 1.03 },
  platelet: { a: 1.05, b: 1 },
  mast: { a: 1.08, b: 1.06 },
  plasmocyte: { a: 1.22, b: 1.02 },
  lymph: { a: 1.04, b: 1.02, core: [-0.08, 0, 0.7, 0.68] },
  ciliate: { a: 1.26, b: 0.74, core: [-0.28, -0.08, 0.36, 0.22] },
  grazer: { a: 1.2, b: 0.76, core: [-0.2, 0.06, 0.32, 0.24] },
  filterer: { a: 1.16, b: 0.72, core: [-0.42, 0, 0.27, 0.22] },
  whale: { a: 1.14, b: 0.98, core: [-0.34, 0, 0.32, 0.28] },
  swimmer: { a: 1.12, b: 0.6, core: [-0.05, 0, 0.27, 0.22] },
  hunter: { a: 1.3, b: 0.62, core: [-0.12, 0, 0.3, 0.22] },
  harpoon: { a: 1.2, b: 0.56, core: [-0.15, 0, 0.28, 0.2] },
  jelly: { a: 0.92, b: 0.86, core: [0.25, 0, 0.26, 0.3] },
  rod: { a: 0.98, b: 0.44 },
  glider: { a: 1.08, b: 0.76 },
  armadillo: { a: 1.28, b: 0.93 },
  cleaner: { a: 1.16, b: 0.62 },
  alga: { a: 1, b: 0.96, core: [0.2, 0, 0.27, 0.27] },
  ball: { a: 0.98, b: 0.98 },
  archaeon: { a: 0.96, b: 0.92 },
  diatom: { a: 1.45, b: 0.72, core: [0, 0, 0.2, 0.22] },
  budding: { a: 1, b: 0.9, core: [0.24, 0.05, 0.25, 0.22] },
  square: { a: 1.02, b: 1.02 },
  spirillum: { a: 1.6, b: 0.3 },
  leech: { a: 0.95, b: 0.7 },
  chain: { a: 1.65, b: 0.48 },
};
const RIBBON = new Set<LiveKind>(["spirillum", "leech", "chain"]);

/** Cosines and sines of the points of an outline, kept for every number of points. */
const rounds = new Map<number, Float32Array>();
function roundOf(n: number): Float32Array {
  let c = rounds.get(n);
  if (!c) {
    c = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      c[i * 2] = Math.cos((i / n) * Math.PI * 2);
      c[i * 2 + 1] = Math.sin((i / n) * Math.PI * 2);
    }
    rounds.set(n, c);
  }
  return c;
}

/** The outline in the radii of the cell: `n` pairs of x, y. The returned array is used again by the next call. */
export function outlineOf(kind: LiveKind, o: { id: number }, p: Pose, n = RIM): Float32Array {
  const { a: la, b: lb } = PLAN[kind];
  const arms = MOVER[kind] === "arms";
  const swell = 1 + 0.12 * p.full;
  const lips = Math.min(1.05, Math.max(0.42, Math.asin(Math.min(0.95, p.prey / Math.max(p.prey, p.reach))) + 0.16));
  const round = roundOf(n);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = round[i * 2]!;
    const s = round[i * 2 + 1]!;
    let x = c * la;
    let y = s * lb;
    if (arms) {
      // arms are put out toward the way and drawn in behind
      let r = kind === "neutrophil" ? 0.96 : kind === "platelet" ? 0.72 : 0.84;
      const many = kind === "amoeba" ? 5 : kind === "platelet" ? 8 : 6;
      const most = kind === "macrophage" ? 0.62 : kind === "neutrophil" ? 0.2 : kind === "platelet" ? 1 : 0.55;
      for (let k = 0; k < many; k++) {
        const own = o.id * 1.7 + k * 2.399;
        const at = (k / many) * Math.PI * 2 + 0.5 * Math.sin(p.beat * 0.09 + own) + p.beat * 0.012;
        const ahead = 0.5 + 0.5 * Math.cos(at - p.way);
        const long = most * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(p.beat * 0.17 + own * 1.3))) * (1 - 0.6 * p.swim + 1.25 * p.swim * ahead);
        r += long * bump(near(t, at), kind === "platelet" ? 0.13 : 0.34);
      }
      r += 0.03 * Math.sin(t * 7 + p.beat * 0.4);
      x = c * r * la;
      y = s * r * lb;
    } else if (kind === "whale") {
      x -= 0.42 * bump(near(t, 0), 0.5);
      y *= 1 + 0.12 * c;
    } else if (kind === "swimmer" || kind === "hunter" || kind === "harpoon") {
      // a drop: full in front, thin behind; the tail end follows the beat
      y *= 1 + (kind === "swimmer" ? 0.24 : 0.36) * c;
      y += 0.07 * (1 - c) * Math.sin(p.beat - 1.2) * (0.4 + 0.6 * p.swim);
    } else if (kind === "ciliate" || kind === "grazer" || kind === "filterer") {
      y *= 1 + 0.12 * c;
      x -= kind === "ciliate" ? 0.1 * bump(near(t, 0.55), 0.3) : kind === "filterer" ? 0.2 * bump(near(t, 0), 0.42) : 0;
    } else if (kind === "jelly") {
      // the bell closes with every stroke
      const close = 0.12 * Math.sin(p.beat * 0.5) * (0.4 + 0.6 * p.swim);
      x = c > 0 ? c * (la + close) : c * 0.36;
      y *= 1 - close;
    } else if (kind === "rod") {
      x = Math.sign(c) * Math.abs(c) ** 0.55 * la;
    } else if (kind === "glider") {
      const w = 1 + 0.12 * Math.sin(t * 3 + o.id * 0.7 + p.beat * 0.12) + 0.05 * Math.sin(t * 5 - p.beat * 0.17);
      x *= w;
      y *= w;
    } else if (kind === "archaeon") {
      const w = 1 + 0.08 * Math.cos(t * 5 + o.id) + 0.02 * Math.sin(p.beat * 0.2);
      x *= w;
      y *= w;
    } else if (kind === "square") {
      // straight sides and corners just rounded off
      x = Math.sign(c) * Math.abs(c) ** 0.22 * la;
      y = Math.sign(s) * Math.abs(s) ** 0.22 * lb;
    } else if (kind === "diatom") {
      const k = Math.min(1, (la - Math.abs(x)) / 0.62 + 0.12);
      y = Math.sign(s) * Math.min(1, Math.abs(s) * 2.2) * lb * k;
    } else {
      const w = 1 + 0.02 * Math.sin(p.beat * 0.25 + t * 2);
      x *= w;
      y *= w;
    }
    if (p.gape > 0.01) {
      // the front opens like a cup: the lips go round the prey, the bottom gives way to it
      const d = Math.abs(near(Math.atan2(y, x), p.mouth));
      const r = Math.hypot(x, y) || 1e-6;
      const bottom = Math.max(0.24, p.reach - p.prey * 1.02);
      const lip = Math.min(2.7, Math.max(r, p.reach + p.prey * 0.55));
      let to = r + (Math.min(r, bottom) - r) * bump(d, lips * 0.72);
      to += (lip - to) * bump(d - lips, 0.2);
      const k = 1 + (to / r - 1) * p.gape;
      x *= k;
      y *= k;
    }
    if (p.waist > 0) {
      // a figure of eight: longer, and thin in the middle
      x *= 1 + 0.42 * p.waist;
      y *= 1 - 0.8 * p.waist * bump(x, 0.42 * la);
    }
    rim[i * 2] = x * swell;
    rim[i * 2 + 1] = y * swell;
  }
  return rim;
}

/** A smooth closed line through the middles of the sides. */
function trace(g: Ctx, pts: Float32Array, n: number, r: number, k = 1) {
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = (i % n) * 2;
    const b = ((i + 1) % n) * 2;
    const mx = ((pts[a]! + pts[b]!) / 2) * r * k;
    const my = ((pts[a + 1]! + pts[b + 1]!) / 2) * r * k;
    if (i === 0) g.moveTo(mx, my);
    else g.quadraticCurveTo(pts[a]! * r * k, pts[a + 1]! * r * k, mx, my);
  }
  g.closePath();
}

/** The middle line of a body that is a bent thread, from head to tail. */
function ribbon(kind: LiveKind, p: Pose, i: number, n: number): [number, number] {
  const u = i / n;
  if (kind === "leech") {
    const a = 0.35 + u * 4.3;
    const wag = 0.12 * Math.sin(p.beat * 0.6 - u * 5) * u;
    return [Math.cos(a) * (0.72 + wag), Math.sin(a) * (0.66 + wag)];
  }
  if (kind === "chain") return [1.2 - u * 2.4, 0.16 * Math.sin(p.beat * 0.25 - u * 5) * (0.5 + 0.5 * p.swim)];
  // a real screw: the wave runs back faster than the cell goes forward
  const soft = Math.min(1, u * 5, (1 - u) * 5);
  return [1.6 - u * 3.2, 0.36 * soft * Math.sin(u * Math.PI * 5 - p.beat) * (0.75 + 0.25 * p.swim)];
}

export type Shade = { hue: number; sat: number; light: number };
/** A cell painted at the origin, turned with its head along x. */
export type LiveBody = { id: number; radius: number; hue: number; dormant: boolean; lost?: string[]; form?: Organism["form"] };

/** Colours are asked for thousands of times a frame, and to write one down costs more than to find it. */
const tones = new Map<number, string>();
function tone(h: number, s: number, l: number, a: number): string {
  const hue = Math.round(((h % 360) + 360) % 360) % 360;
  const key = ((hue * 101 + s) * 101 + l) * 1001 + Math.round(a * 1000);
  let c = tones.get(key);
  if (c === undefined) {
    if (tones.size > 6000) tones.clear();
    tones.set(key, (c = `hsla(${hue}, ${s}%, ${l}%, ${a.toFixed(3)})`));
  }
  return c;
}

const WHIP = 11;
/** One long whip from a point backwards along `turn`, with a running wave that grows toward its end. */
function whip(g: Ctx, x: number, y: number, turn: number, long: number, wide: number, waves: number, beat: number) {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  g.moveTo(x, y);
  for (let i = 1; i <= WHIP; i++) {
    const u = i / WHIP;
    const side = wide * Math.min(1, u * 1.6) * Math.sin(u * waves * Math.PI * 2 - beat);
    g.lineTo(x + c * u * long - s * side, y + s * u * long + c * side);
  }
}

/** Strokes the current path as a thin living thread: a dark edge and a bright middle. */
function thread(g: Ctx, o: LiveBody, px: number, wide: number) {
  const w = Math.max(px * 1.1, Math.min(px * 3.4, o.radius * wide));
  g.lineWidth = w * 2;
  g.strokeStyle = tone(o.hue, 60, 22, 0.35);
  g.stroke();
  g.lineWidth = w;
  g.strokeStyle = tone(o.hue, 78, 82, 0.95);
  g.stroke();
}

function flagella(g: Ctx, kind: LiveKind, o: LiveBody, p: Pose, px: number) {
  const r = o.radius;
  const force = 0.45 + 0.55 * p.swim;
  g.beginPath();
  if (kind === "hunter" || kind === "harpoon") {
    whip(g, -1.1 * r, 0, Math.PI, 1.9 * r, 0.34 * r * force, 1.25, p.beat);
  } else if (kind === "swimmer") {
    for (const side of [-1, 1]) whip(g, -0.95 * r, side * 0.1 * r, Math.PI + side * 0.2, 1.55 * r, 0.26 * r * force, 1.2, p.beat + side * 0.7);
  } else if (kind === "alga") {
    // two arms in front that row together
    for (const side of [-1, 1]) {
      const row = 0.75 + 0.5 * Math.sin(p.beat * 0.8) * force;
      const x = 0.9 * r;
      const y = side * 0.14 * r;
      g.moveTo(x, y);
      g.bezierCurveTo(x + 0.5 * r, y + side * 0.1 * r, x + (0.9 - 0.4 * row) * r, side * (0.4 + 0.5 * row) * r, x + (0.55 - 0.85 * row) * r, side * (0.75 + 0.55 * row) * r);
    }
  } else if (kind === "glider") {
    for (let i = 0; i < 6; i++) {
      const a = 0.7 + i * 0.95;
      whip(g, Math.cos(a) * 0.95 * r, Math.sin(a) * 0.68 * r, a + near(Math.PI, a) * 0.55, 0.95 * r, 0.12 * r * force, 1.1, p.beat + i * 1.9);
    }
  } else {
    // a bundle that turns as one screw
    const at = kind === "armadillo" ? 1.18 : 0.9;
    for (const k of kind === "archaeon" ? [0] : [-1, 0, 1]) whip(g, -at * r, k * 0.1 * r, Math.PI + k * 0.13, (kind === "rod" ? 1.6 : 1.15) * r, 0.17 * r * force, 1.7, p.beat * 1.15 + k * 0.5);
  }
  thread(g, o, px, kind === "hunter" || kind === "harpoon" || kind === "swimmer" ? 0.07 : 0.05);
}

/** Hairs across the outline; a wave of beating runs along them. */
function cilia(g: Ctx, kind: LiveKind, o: LiveBody, pts: Float32Array, n: number, p: Pose, px: number) {
  const r = o.radius;
  const long = kind === "lymph" ? 0.12 : kind === "whale" ? 0.16 : kind === "ciliate" ? 0.27 : kind === "cleaner" ? 0.34 : 0.23;
  g.lineWidth = Math.max(px * 0.8, Math.min(px * 2.2, r * 0.045));
  for (const lit of [false, true]) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const wave = Math.sin((i / n) * Math.PI * 2 * 5 - p.beat * (kind === "lymph" ? 0.2 : 1));
      if (wave > 0.25 !== lit) continue;
      const j = i * 2;
      const b = ((i + n - 1) % n) * 2;
      const f = ((i + 1) % n) * 2;
      let nx = pts[f + 1]! - pts[b + 1]!;
      let ny = pts[b]! - pts[f]!;
      const d = Math.hypot(nx, ny) || 1;
      nx /= d;
      ny /= d;
      // the hairs of both sides sweep back
      const back = (ny > 0 ? 1 : -1) * (0.35 + 0.6 * wave) * (0.5 + 0.5 * p.swim);
      const tx = -ny * back;
      const ty = nx * back;
      const x = pts[j]! * r;
      const y = pts[j + 1]! * r;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + nx * long * 0.6 * r, y + ny * long * 0.6 * r, x + (nx + tx * 0.8) * long * r, y + (ny + ty * 0.8) * long * r);
    }
    g.strokeStyle = lit ? tone(o.hue, 90, 92, 1) : tone(o.hue, 72, 72, 0.8);
    g.stroke();
  }
}

/** The ripples below reach so far. */
const RIPPLES = 4.4;
/** Faint ripples that a quick swimmer leaves behind. */
function wake(g: Ctx, o: LiveBody, p: Pose, px: number) {
  if (p.swim < 0.12 || (p.free ?? RIPPLES) < RIPPLES) return;
  const r = o.radius;
  const back = p.way + Math.PI;
  g.lineWidth = Math.max(px, r * 0.04);
  for (let i = 0; i < 3; i++) {
    const u = (p.beat * 0.055 + i / 3) % 1;
    const far = (1.7 + 1.8 * u) * r;
    g.beginPath();
    g.arc(Math.cos(back) * far * 0.6, Math.sin(back) * far * 0.6, far * 0.62, back - 0.5, back + 0.5);
    g.strokeStyle = `rgba(214, 248, 255, ${0.3 * p.swim * Math.sin(u * Math.PI)})`;
    g.stroke();
  }
}

const dot = (g: Ctx, x: number, y: number, r: number) => {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, Math.PI * 2);
};

/** Double membrane: a light line with a dark one inside it. */
function membrane(g: Ctx, o: LiveBody, px: number, thick = 1) {
  const w = Math.max(px * 1.9, Math.min(px * 5, o.radius * 0.13)) * thick;
  g.lineWidth = w;
  g.strokeStyle = tone(o.hue, 82, 84, 0.95);
  g.stroke();
  g.lineWidth = w * 0.4;
  g.strokeStyle = tone(o.hue, 62, 30, 0.9);
  g.stroke();
}

/** The defenders, the platelets and the blasts: soft jelly in the plasma, where the germs keep a clear skin. */
export const isBloodJelly = (form: Organism["form"]) => isBloodForm(form) && form !== "bacterium" && form !== "candida" && form !== "erythrocyte";

/** A thin half clear skin with a soft halo of the same line: no white outline. */
function jellySkin(g: Ctx, o: LiveBody, px: number) {
  g.lineWidth = Math.max(px * 2.6, o.radius * 0.2);
  g.strokeStyle = tone(o.hue, 72, 72, 0.2);
  g.stroke();
  g.lineWidth = Math.max(px * 0.9, Math.min(px * 1.6, o.radius * 0.05));
  g.strokeStyle = tone(o.hue, 76, 78, 0.56);
  g.stroke();
}

/** A soft round spot of the nucleus, dense in the middle and gone at its border. */
function lobe(g: Ctx, x: number, y: number, a: number, b: number, turn: number, light: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(a, b);
  const f = g.createRadialGradient(-0.2, -0.2, 0, 0, 0, 1.08);
  f.addColorStop(0, tone(264, 44, light + 8, 0.82));
  f.addColorStop(0.72, tone(264, 48, light - 6, 0.76));
  f.addColorStop(1, tone(264, 48, light, 0));
  g.fillStyle = f;
  g.beginPath();
  g.arc(0, 0, 1.08, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** The nucleus of a plasma cell and its clumps: what tells a lymphocyte, a blast, a neutrophil and a macrophage apart. */
function bloodNucleus(g: Ctx, kind: LiveKind, o: LiveBody, p: Pose) {
  const r = o.radius;
  const apart = p.waist > 0.15 ? [-0.62 * p.waist, 0.62 * p.waist] : [0];
  for (const shift of apart) {
    const dx = shift * r;
    if (kind === "neutrophil") {
      // three lobes on one thin thread
      g.beginPath();
      g.moveTo(dx - 0.42 * r, -0.16 * r);
      g.quadraticCurveTo(dx - 0.02 * r, -0.44 * r, dx + 0.36 * r, -0.2 * r);
      g.quadraticCurveTo(dx + 0.36 * r, 0.26 * r, dx + 0.02 * r, 0.4 * r);
      g.lineWidth = r * 0.09;
      g.strokeStyle = tone(264, 46, 32, 0.6);
      g.stroke();
      lobe(g, dx - 0.42 * r, -0.16 * r, 0.31 * r, 0.27 * r, 0.5, 34);
      lobe(g, dx + 0.36 * r, -0.2 * r, 0.3 * r, 0.26 * r, -0.4, 34);
      lobe(g, dx + 0.02 * r, 0.4 * r, 0.31 * r, 0.25 * r, 0.1, 34);
    } else if (kind === "plasmocyte") {
      // the nucleus lies to one side, its chromatin in a ring of clumps; beside it the pale court where the protein is packed
      g.beginPath();
      dot(g, dx + 0.14 * r, 0, 0.34 * r);
      g.fillStyle = tone(210, 70, 88, 0.45);
      g.fill();
      lobe(g, dx - 0.52 * r, 0.04 * r, 0.52 * r, 0.5 * r, 0.1, 38);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + o.id;
        g.beginPath();
        dot(g, dx - 0.52 * r + Math.cos(a) * 0.3 * r, 0.04 * r + Math.sin(a) * 0.3 * r, 0.11 * r);
        g.fillStyle = tone(264, 55, 22, 0.75);
        g.fill();
      }
    } else if (kind === "mast") {
      // a small round nucleus, almost hidden by large granules that crowd the whole body
      lobe(g, dx - 0.04 * r, 0.02 * r, 0.3 * r, 0.27 * r, 0.3, 40);
      // the granules stain purple, as in a real preparation, so they stand out from the warm body
      for (let i = 0; i < 18; i++) {
        const a = i * 2.399 + o.id * 0.7;
        const d = r * (0.3 + 0.58 * (((i * 0.618) % 1) ** 0.7));
        g.beginPath();
        dot(g, dx + Math.cos(a) * d, Math.sin(a) * d, r * (0.12 + 0.04 * (i % 3)));
        g.fillStyle = tone(286, 52, 34, 0.86);
        g.fill();
        g.beginPath();
        dot(g, dx + Math.cos(a) * d - r * 0.03, Math.sin(a) * d - r * 0.03, r * 0.035);
        g.fillStyle = tone(300, 60, 80, 0.5);
        g.fill();
      }
    } else if (kind === "macrophage") {
      // a kidney: two spots that run into one
      lobe(g, dx - 0.36 * r, -0.04 * r, 0.42 * r, 0.3 * r, 0.7, 34);
      lobe(g, dx - 0.12 * r, 0.18 * r, 0.36 * r, 0.27 * r, -0.2, 34);
    } else if (kind === "lymph") {
      const blast = o.form === "blast";
      const k = blast ? 0.78 : 0.64;
      lobe(g, dx - 0.08 * r, 0, k * r, k * 0.96 * r, 0.2, blast ? 44 : 32);
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * 2.4 + o.id;
        const d = k * r * (0.2 + 0.55 * ((i * 0.37) % 1));
        dot(g, dx - 0.08 * r + Math.cos(a) * d, Math.sin(a) * d, r * (0.07 + 0.03 * (i % 3)));
      }
      g.fillStyle = tone(264, 55, blast ? 28 : 18, 0.3);
      g.fill();
      // a blast keeps the nucleolus of a young nucleus
      if (blast) lobe(g, dx + 0.16 * r, -0.22 * r, 0.2 * r, 0.19 * r, 0, 66);
    }
  }
}

/** Extra signs that make a kind known at a glance; faint, all of them are seen through the body. */
function signs(g: Ctx, kind: LiveKind, o: LiveBody, p: Pose) {
  const r = o.radius;
  const veil = (h: number, s: number, l: number, a: number) => (g.fillStyle = tone(h, s, l, a));
  if (kind === "alga" || kind === "ball") {
    veil(104, 60, 32, 0.32);
    g.beginPath();
    if (kind === "alga") {
      g.arc(-0.06 * r, 0, 0.72 * r, 0.7, Math.PI * 2 - 0.7);
      g.quadraticCurveTo(-0.15 * r, 0, 0.5 * r, 0.46 * r);
    } else for (const k of [0.66, 0.4]) dot(g, 0, 0, k * r);
    g.fill();
  } else if (kind === "diatom") {
    // ribs of the glass house and grains that run along its seam
    g.beginPath();
    for (let i = -5; i <= 5; i++) {
      const x = i * 0.2;
      const y = 0.58 * Math.min(1, (1.45 - Math.abs(x)) / 0.66);
      g.moveTo(x * r, -y * r);
      g.lineTo(x * r, y * r);
    }
    g.lineWidth = r * 0.03;
    g.strokeStyle = "rgba(240, 255, 250, 0.38)";
    g.stroke();
    veil(62, 60, 40, 0.42);
    g.beginPath();
    for (const side of [-1, 1]) {
      g.moveTo(0.68 * r, side * 0.3 * r);
      g.ellipse(0, side * 0.3 * r, 0.68 * r, 0.17 * r, 0, 0, Math.PI * 2);
    }
    g.fill();
    g.fillStyle = "rgba(255, 255, 255, 0.85)";
    g.beginPath();
    for (let i = 0; i < 6; i++) dot(g, (1.25 - ((p.beat * 0.03 * (0.4 + p.swim) + i / 6) % 1) * 2.5) * r, 0, 0.04 * r);
    g.fill();
  } else if (kind === "square") {
    // patches of the purple membrane that catches light, and bubbles of gas along the sides
    veil(o.hue - 8, 80, 42, 0.5);
    g.beginPath();
    for (const [x, y] of [[-0.45, -0.42], [0.42, -0.1], [-0.1, 0.48], [0.52, 0.52]] as const) dot(g, x * r, y * r, 0.17 * r);
    g.fill();
    g.fillStyle = "rgba(255, 255, 255, 0.72)";
    g.beginPath();
    for (const [x, y, d] of [[0.16, -0.6, 0.14], [0.52, -0.55, 0.1], [-0.62, 0.1, 0.13], [-0.58, 0.48, 0.09]] as const) dot(g, x * r, y * r, d * r);
    g.fill();
  } else if (kind === "armadillo") {
    g.beginPath();
    for (const x of [-0.78, -0.36, 0.06, 0.48]) {
      const h = 0.84 * Math.sqrt(1 - (x / 1.3) ** 2);
      g.moveTo(x * r, -h * r);
      g.ellipse(x * r, 0, 0.26 * r, h * r, 0, -Math.PI / 2, Math.PI / 2);
    }
    g.lineWidth = r * 0.07;
    g.strokeStyle = tone(o.hue, 70, 80, 0.55);
    g.stroke();
  } else if (kind === "jelly") {
    g.beginPath();
    for (const k of [-0.5, 0, 0.5]) {
      g.moveTo(-0.2 * r, k * r);
      g.quadraticCurveTo(0.45 * r, k * r, 0.62 * r, k * 0.35 * r);
    }
    g.lineWidth = r * 0.05;
    g.strokeStyle = tone(o.hue, 80, 88, 0.35);
    g.stroke();
  } else if (kind === "whale" || kind === "filterer") {
    // the comb of the mouth beats and drives water in
    g.beginPath();
    for (let i = -3; i <= 3; i++) {
      const y = i * (kind === "whale" ? 0.17 : 0.11);
      const x = kind === "whale" ? 0.76 : 0.94;
      g.moveTo(x * r, y * r);
      g.lineTo((x + 0.32) * r, (y * 1.25 + 0.05 * Math.sin(p.beat + i)) * r);
    }
    g.lineWidth = r * 0.045;
    g.strokeStyle = tone(o.hue, 85, 88, 0.9);
    g.stroke();
  } else if (kind === "lymph" && o.form === "killer") {
    // the grains with which it kills
    veil(48, 95, 78, 0.9);
    g.beginPath();
    for (const k of [-1, 0, 1]) dot(g, (0.8 - 0.1 * Math.abs(k)) * r, k * 0.34 * r, 0.1 * r);
    g.fill();
  } else if (kind === "lymph" && o.form === "bcell") {
    // it wears the marks that it makes
    g.beginPath();
    for (const a of [-2.3, -0.6, 1.1]) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      g.moveTo(c * 0.98 * r, s * 0.98 * r);
      g.lineTo(c * 1.14 * r, s * 1.14 * r);
      g.lineTo((c * 1.24 - s * 0.1) * r, (s * 1.24 + c * 0.1) * r);
      g.moveTo(c * 1.14 * r, s * 1.14 * r);
      g.lineTo((c * 1.24 + s * 0.1) * r, (s * 1.24 - c * 0.1) * r);
    }
    g.lineWidth = r * 0.07;
    g.strokeStyle = tone(o.hue, 85, 90, 0.82);
    g.stroke();
  } else if (kind === "cleaner") {
    paintSpark(g, 0.1 * r, 0, 0.36 * r);
  } else if (kind === "ciliate" || kind === "grazer") {
    // the furrow that leads to the mouth
    g.beginPath();
    g.moveTo(0.98 * r, 0.34 * r);
    g.quadraticCurveTo(0.5 * r, 0.2 * r, 0.12 * r, 0.26 * r);
    g.lineWidth = r * 0.1;
    g.strokeStyle = tone(o.hue, 60, 28, 0.35);
    g.stroke();
  }
  if (kind === "hunter" || kind === "harpoon" || kind === "swimmer" || kind === "alga") {
    // the spot that feels light
    g.fillStyle = "rgba(255, 112, 70, 0.9)";
    g.beginPath();
    dot(g, (kind === "alga" ? 0.45 : 0.62) * r, -0.2 * r, 0.085 * r);
    g.fill();
  }
}

/** A thread-like body: nothing but a bent line of an even width. */
function paintRibbon(g: Ctx, kind: LiveKind, o: LiveBody, p: Pose, px: number) {
  const r = o.radius;
  if (kind === "chain") {
    // sisters in a row, each with its own membrane
    for (let i = 0; i < 4; i++) {
      const [x, y] = ribbon(kind, p, i, 3);
      const side = p.waist * 0.3 * (i < 2 ? 1 : -1);
      const cx = (x + side) * r;
      const cy = y * r;
      const f = g.createRadialGradient(cx - 0.12 * r, cy - 0.14 * r, 0.04 * r, cx, cy, 0.5 * r);
      f.addColorStop(0, tone(o.hue, 80, 82, 0.7));
      f.addColorStop(1, tone(o.hue, 72, 38, 0.72));
      g.fillStyle = f;
      g.beginPath();
      dot(g, cx, cy, 0.45 * r);
      g.fill();
      membrane(g, o, px, 0.8);
    }
    return;
  }
  const n = kind === "leech" ? 18 : 40;
  const swell = 1 + 0.15 * p.full;
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const [x, y] = ribbon(kind, p, i, n);
    g.lineTo(x * r * (1 + 0.2 * p.waist), y * r);
  }
  const w = (kind === "leech" ? 0.5 : 0.36) * r * swell;
  const m = Math.max(px * 0.9, Math.min(px * 1.8, r * 0.04));
  for (const [wide, color] of [[w + m * 2.6, tone(o.hue, 82, 84, 0.95)], [w + m, tone(o.hue, 62, 28, 0.9)], [w, tone(o.hue, 72, 56, 1)], [w * 0.45, tone(o.hue, 80, 74, 0.55)]] as const) {
    g.lineWidth = wide;
    g.strokeStyle = color;
    g.stroke();
  }
  if (kind === "leech") {
    // the sucker of the head
    const [x, y] = ribbon(kind, p, 0, n);
    g.beginPath();
    dot(g, x * r, y * r, 0.33 * r);
    g.fillStyle = tone(o.hue, 74, 70, 1);
    g.fill();
    membrane(g, o, px, 0.8);
    g.beginPath();
    dot(g, x * r, y * r, 0.12 * r);
    g.fillStyle = tone(o.hue, 60, 20, 0.85);
    g.fill();
  }
}

/** Paints the cell at the origin, looking along x. `px`: one screen pixel in units of the drawing; `turn`: the turn of the body on the screen; `trail`: with the ripples behind a swimmer. */
export function paintLive(g: Ctx, kind: LiveKind, o: LiveBody, p: Pose, px: number, turn: number, trail = true) {
  const r = o.radius;
  g.lineCap = g.lineJoin = "round";
  const stuck = o.dormant || (o.lost !== undefined && lacks(o, "motor"));
  if (!stuck && MOVER[kind] === "flagella") {
    if (trail) wake(g, o, p, px);
    flagella(g, kind, o, p, px);
  }
  if (!stuck && MOVER[kind] === "tentacles") {
    g.beginPath();
    for (let i = -2; i <= 2; i++) whip(g, -0.2 * r, i * 0.3 * r, Math.PI + i * 0.1, (1.5 - 0.12 * Math.abs(i)) * r, 0.16 * r, 1.1, p.beat * 0.5 + i * 0.8);
    thread(g, o, px, 0.06);
  }
  if (kind === "whale" && !stuck) {
    const flap = 0.16 * Math.sin(p.beat * 0.35) * (0.5 + 0.5 * p.swim);
    g.beginPath();
    g.moveTo(-0.9 * r, -0.1 * r);
    g.quadraticCurveTo(-1.25 * r, -(0.2 + flap) * r, -1.62 * r, -(0.6 + flap) * r);
    g.quadraticCurveTo(-1.4 * r, -flap * r, -1.62 * r, (0.6 - flap) * r);
    g.quadraticCurveTo(-1.25 * r, (0.2 - flap) * r, -0.9 * r, 0.1 * r);
    g.fillStyle = tone(o.hue, 66, 52, 0.7);
    g.fill();
    membrane(g, o, px, 0.7);
  }
  if (RIBBON.has(kind)) return paintRibbon(g, kind, o, p, px);
  if (kind === "budding") {
    g.beginPath();
    dot(g, 1.02 * r, -0.4 * r, (0.4 + 0.25 * p.waist) * r);
    g.fillStyle = tone(o.hue, 76, 66, 0.8);
    g.fill();
    membrane(g, o, px, 0.8);
    p = { ...p, waist: 0 };
  }

  const plan = PLAN[kind];
  const fine = r / px > FINE_PX;
  const n = fine ? RIM : r / px > 13 ? RIM / 2 : 24;
  const pts = outlineOf(kind, o, p, n);
  if (!stuck && MOVER[kind] === "cilia") {
    // the fuzz of a lymphocyte is faint: a bright one reads as a drawing
    const full = g.globalAlpha;
    if (isBloodJelly(o.form)) g.globalAlpha = full * 0.55;
    cilia(g, kind, o, pts, n, p, px);
    g.globalAlpha = full;
  }
  if (kind === "harpoon") paintSpike(g, { radius: r, hue: o.hue }, 0.95);

  // volume: the light comes from above, the far edge is in shade
  const c = Math.cos(-turn);
  const s = Math.sin(-turn);
  const lx = (-0.4 * c + 0.5 * s) * plan.b * r;
  const ly = (-0.4 * s - 0.5 * c) * plan.b * r;
  const fill = g.createRadialGradient(lx, ly, 0.08 * r, 0, 0, Math.max(plan.a, plan.b) * 1.12 * r);
  const glass = kind === "diatom" || kind === "jelly" ? 0.72 : 1;
  const jelly = isBloodJelly(o.form);
  if (jelly) {
    fill.addColorStop(0, tone(o.hue, 74, 78, 0.6));
    fill.addColorStop(0.55, tone(o.hue, 66, 58, 0.56));
    fill.addColorStop(1, tone(o.hue, 68, 40, 0.74));
  } else {
    fill.addColorStop(0, tone(o.hue, 84, 84, 0.62 * glass));
    fill.addColorStop(0.5, tone(o.hue, 74, 60, 0.6 * glass));
    fill.addColorStop(1, tone(o.hue, 74, 34, 0.82 * glass));
  }
  trace(g, pts, n, r);
  g.fillStyle = fill;
  g.fill();
  // the same line serves the skin; what lies inside does not reach it
  if (jelly) jellySkin(g, o, px);
  else membrane(g, o, px, kind === "diatom" || kind === "armadillo" ? 1.35 : 1);

  // what is seen through the body: soft shades and nothing more
  const flow = p.beat * 0.05;
  const core = !(o.lost !== undefined && lacks(o, "core"));
  if (jelly) {
    if (core) bloodNucleus(g, kind, o, p);
  } else if (plan.core && core) {
    const [cx, cy, ca, cb] = plan.core;
    const apart = p.waist > 0.15 ? [-0.62 * p.waist, 0.62 * p.waist] : [0];
    for (const dx of apart)
      for (const k of [1, 0.72]) {
        g.beginPath();
        g.ellipse(((p.waist > 0.15 ? 0 : cx) + dx) * r, cy * r, ca * k * r, cb * k * r, 0.2, 0, Math.PI * 2);
        g.fillStyle = tone(o.form ? 265 : o.hue + 12, 46, 24, o.form ? 0.24 : 0.17);
        g.fill();
      }
  }
  g.beginPath();
  dot(g, 0.42 * plan.a * r, (0.36 + 0.04 * Math.sin(flow)) * plan.b * r, 0.15 * plan.b * r);
  dot(g, -0.6 * plan.a * r, (-0.28 + 0.04 * Math.cos(flow)) * plan.b * r, 0.12 * plan.b * r);
  g.fillStyle = tone(o.hue, 85, 92, jelly ? 0.13 : 0.24);
  g.fill();
  signs(g, kind, o, p);
  if (r / px > GRAIN_PX) {
    // grains drift with the streaming of the cell
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + flow * (0.5 + 0.1 * (i % 4));
      const d = 0.28 + 0.4 * ((i * 0.37) % 1);
      dot(g, Math.cos(a) * d * plan.a * r, Math.sin(a) * d * plan.b * r, 0.026 * r);
    }
    g.fillStyle = tone(o.hue, 90, 92, 0.42);
    g.fill();
  }

  // a gleam on the wet skin
  g.beginPath();
  g.ellipse(lx * 1.05, ly * 1.05, 0.26 * plan.b * r, 0.1 * plan.b * r, -turn - 0.7, 0, Math.PI * 2);
  g.fillStyle = jelly ? "rgba(255, 255, 255, 0.19)" : "rgba(255, 255, 255, 0.34)";
  g.fill();
}

/** Line around a chosen cell that keeps to its body. */
export function traceLive(g: Ctx, kind: LiveKind, o: LiveBody, p: Pose, gap: number) {
  if (!RIBBON.has(kind)) return trace(g, outlineOf(kind, o, p), RIM, o.radius, 1 + gap / o.radius);
  g.beginPath();
  g.ellipse(0, 0, PLAN[kind].a * o.radius + gap, (PLAN[kind].b + 0.15) * o.radius + gap, 0, 0, Math.PI * 2);
}

/** A bubble with food that is being digested. `k` runs 0..1; at the end nothing is left. */
export function paintVacuole(g: Ctx, x: number, y: number, r: number, hue: number, k: number, px: number) {
  if (r <= 0 || k >= 1) return;
  const a = Math.min(1, (1 - k) * 3);
  g.beginPath();
  dot(g, x, y, r);
  g.fillStyle = `rgba(255, 246, 214, ${0.42 * a})`;
  g.fill();
  g.lineWidth = Math.max(px * 1.4, r * 0.09);
  g.strokeStyle = `rgba(255, 250, 230, ${0.9 * a})`;
  g.stroke();
  // the food falls apart into crumbs
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const t = i * 2.4 + k * 5;
    const d = i === 0 ? 0 : r * (0.24 + 0.42 * k);
    dot(g, x + Math.cos(t) * d, y + Math.sin(t) * d, r * (i === 0 ? 0.5 : 0.24) * (1 - 0.75 * k));
  }
  g.fillStyle = tone(hue, 72, 46, 0.85 * a);
  g.fill();
}
