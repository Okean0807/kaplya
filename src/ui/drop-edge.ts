import { CX, CY } from "../sim/world.ts";
import { farthest, roomOf, type Reach } from "./body-reach.ts";

/**
 * Where a cell near the edge is drawn. The model keeps the middle of a cell one radius away from its own edge, but the
 * picture draws cells larger than that (on the playful overview up to 1.75 times) and longer than their ball, see
 * `body-reach.ts`, and the 3D drop is a round cap with a thin edge. So the outer half of the drop is pressed together a
 * little: the farthest place of the model lands where the drawn body just touches the edge from inside. Order is kept,
 * nothing jumps, and the model is only read.
 */
export function pressIn(d: number, most: number, room: number): number {
  const inner = Math.max(0, room);
  if (most <= inner) return Math.min(d, inner);
  const from = inner * 0.5;
  if (d <= from) return d;
  return from + ((Math.min(d, most) - from) * (inner - from)) / (most - from);
}

/** The model leaves so much between a cell and its edge, world units. */
export const MODEL_GAP = 2;

/** The outline is painted by so many straight pieces: none of them can be seen as a corner at the closest zoom. */
export const RIM_STEPS = 240;
/** Clear water between a body and the bright line of the edge, world units: the soft shade of the meniscus lies there. */
export const RIM_LINE = 7;
/** Halos and rings around a cell need this much room, in its radii; at the edge they are drawn smaller. */
const RINGS = 2.8;
/** More room than anything around a cell can use. */
export const FREE = 99;

/** Numbers spread evenly over 0..1, the same for the same cell. */
const evenly = (n: number) => (n * 0.6180339887498949) % 1;
/** A scattered number 0..1: two even rows together would lie in a lattice. */
const scattered = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
/**
 * The model lets all cells of one size end on one and the same line, where the picture would show a string of beads. Each
 * cell gets a depth of its own before the edge, up to this much: in its drawn radii and as a share of the drop.
 */
export const depthOf = (id: number, size: number, rim: number) => evenly(id) * Math.min(2.4 * size, rim * 0.1);

export type Speck = { x: number; y: number };
const seeds = new WeakMap<object, number>();
let born = 0;
/**
 * Where a small thing without a body is drawn: a spore, a grain, a crumb. The model lets them all lie on one line 8 units
 * before the edge, one upon another. Near the edge each is drawn a little deeper and to the side, by numbers of its own;
 * order towards the edge is kept, the middle of the drop is not touched, and the model is only read.
 */
export function speckInside(m: Speck, rimAt: (angle: number) => number, out: Speck): Speck {
  const dx = m.x - CX;
  const dy = m.y - CY;
  const d = Math.hypot(dx, dy);
  out.x = m.x;
  out.y = m.y;
  if (d < 1e-6) return out;
  const a = Math.atan2(dy, dx);
  const rim = rimAt(a);
  const near = (d / rim - 0.63) / 0.35;
  if (near <= 0) return out;
  let seed = seeds.get(m);
  if (seed === undefined) seeds.set(m, (seed = ++born));
  const k = Math.min(1, near) ** 2;
  const to = a + k * (scattered(seed) - 0.5) * 0.24;
  // the edge is a wave: the same share of the way to it at the new angle
  const r = (Math.min(d, rim) - k * rim * (0.03 + evenly(seed) * 0.11)) * (rimAt(to) / rim);
  out.x = CX + Math.cos(to) * r;
  out.y = CY + Math.sin(to) * r;
  return out;
}

export type Placed = { x: number; y: number; /** Room around the middle up to the edge, in drawn radii of the cell. */ free: number };
export type EdgeBody = { radius: number; angle: number; reach: Reach; rest?: boolean; split?: number; /** Own depth before the edge, world units, see `depthOf`. */ depth?: number };

/**
 * Moves `p` so that everything painted of the body stays inside the edge of the flat view. `scale`: how much larger than
 * the model the bodies are drawn; `line`: thickness that a line on the screen adds to a body, world units.
 */
export function insideEdge(p: Placed, body: EdgeBody, scale: number, line: number, rimAt: (angle: number) => number): void {
  const dx = p.x - CX;
  const dy = p.y - CY;
  const d = Math.hypot(dx, dy);
  const { reach, rest = false, split = 0, depth = 0 } = body;
  const size = body.radius * scale;
  const most = farthest(reach, rest, split) * size + line;
  p.free = FREE;
  const a = Math.atan2(dy, dx);
  const own = rimAt(a);
  // the outline waves by less than a tenth: here neither the body nor its rings come near it
  if (d < 1e-6 || (d < (own * 0.88 - most - depth) * 0.5 && d + RINGS * size < own * 0.88)) return;
  // the edge is a wave, so the nearest place of it may lie to the side of the body
  const wide = Math.asin(Math.min(1, Math.max(most, RINGS * size) / Math.max(1, d)));
  let rim = own;
  for (let i = 1; i <= 3; i++) rim = Math.min(rim, rimAt(a + (wide * i) / 3), rimAt(a - (wide * i) / 3));
  rim -= RIM_LINE + line;
  const to = pressIn(d, own - body.radius - MODEL_GAP, roomOf(reach, size, body.angle - a, (r) => rim - r, rest, split) - depth);
  p.free = Math.max(0, rim - to) / size;
  if (to === d) return;
  p.x = CX + (dx / d) * to;
  p.y = CY + (dy / d) * to;
}
