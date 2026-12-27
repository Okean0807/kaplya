import { poolCarbon } from "../chemistry/environment.ts";
import { locusIndex, type Locus } from "../genetics/genome.ts";
import { biomassPg } from "../physics/biomass.ts";
import { bindSimRng, simRandom } from "../physics/rng.ts";
import type { World } from "../world.ts";
import { birthFrom, reline } from "./reproduction.ts";
import { setHealth, settleBody } from "./sandbox.ts";
import { CX, CY, clamp, radiusOf, roleOf, type Organism, type Role } from "./shared.ts";
import { barren, dull } from "./surgery.ts";

/**
 * Toys of «Чайник»: stir, gather, mutate, cut, fence off, heal and freeze with a finger. All of them are called by the
 * hand of the person only. The step knows one of them, the bubbles, and a drop without bubbles never reaches that line,
 * so it runs bit for bit as before. Matter that appears or goes is written in the books, as in `sandbox.ts`.
 * In a drop of plasma only the stream and the laser act (the procedures of the clinic, `src/sim/blood/clinic.ts`).
 */
export type Churn = "whirl" | "pull" | "push";
/** How far a toy reaches from the finger, world units. */
export const CHURN_REACH: Record<Churn, number> = { whirl: 150, pull: 210, push: 170 };
export const BEAM_REACH = 46;
export const MIST_REACH = 78;
export const FROST_REACH = 70;
const LASER_REACH = 16;

/** World units per second of the person: the model itself is ten times slower than the clock (`REAL_PACE`). */
const WHIRL_SPEED = 210;
const PULL_SPEED = 190;
const PUSH_SPEED = 260;

type Drifter = { x: number; y: number; vx: number; vy: number };
const crowd: { o: Organism; d: number }[] = [];

/**
 * One frame of a whirl, a gathering or a scattering around a point: `seconds` is the time of the person, not of the model.
 * Places and speeds change, no matter and no genes. Uses no random numbers. Returns the number of cells that it moved.
 */
export function churn(w: World, kind: Churn, x: number, y: number, seconds: number): number {
  if (!(seconds > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return 0;
  const dt = Math.min(0.1, seconds);
  const reach = CHURN_REACH[kind];
  /** Moves one thing; `core`: a gathered cell comes no closer than this. Returns the angle that it went around the point. */
  const carry = (m: Drifter, d: number, core: number, weight: number): number => {
    const ux = d > 1e-6 ? (m.x - x) / d : 1;
    const uy = d > 1e-6 ? (m.y - y) / d : 0;
    const s = d / reach;
    let out = 0;
    let round = 0;
    if (kind === "whirl") {
      round = WHIRL_SPEED * 4 * s * (1 - s) + 24 * (1 - s);
      out = -34 * s;
    } else if (kind === "pull") out = d > core ? -Math.min(PULL_SPEED * (1 - 0.6 * s), (d - core) / dt) : 0;
    else out = PUSH_SPEED * (1 - s);
    const vx = (ux * out - uy * round) * weight;
    const vy = (uy * out + ux * round) * weight;
    m.x += vx * dt;
    m.y += vy * dt;
    // it goes on by itself for a moment after the finger is lifted
    m.vx += (vx * 0.5 - m.vx) * Math.min(1, dt * 6);
    m.vy += (vy * 0.5 - m.vy) * Math.min(1, dt * 6);
    return d > 1e-6 ? (round * weight * dt) / d : 0;
  };
  crowd.length = 0;
  for (const o of w.orgs) {
    if (o.dead) continue;
    const d = Math.hypot(o.x - x, o.y - y);
    if (d < reach) crowd.push({ o, d });
  }
  // the nearest one takes the middle and the next ones lie around it, so a heap does not collapse into a point
  if (kind === "pull") crowd.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
  let area = 0;
  for (const { o, d } of crowd) {
    const core = Math.sqrt(area);
    area += (o.radius * 1.15) ** 2;
    o.attached = false;
    // a large cell is heavier
    const turned = carry(o, d, core, 1.25 - 0.5 * o.size);
    if (kind === "whirl") o.angle += turned;
    w.contain(o);
  }
  for (const list of [w.motes, w.detritus, w.plankton, w.nectar, w.spores] as const)
    for (const m of list) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d >= reach) continue;
      const fromX = m.x;
      const fromY = m.y;
      carry(m, d, 0, 1);
      if (!w.contains(m.x, m.y, 8)) {
        m.x = fromX;
        m.y = fromY;
      }
    }
  if (w.blood) {
    const { adaptive, disease, clinic } = w.blood;
    for (const list of [adaptive.particles, disease.free, clinic?.phages ?? []])
      for (const p of list) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d >= reach) continue;
        const to = { x: p.x, y: p.y, vx: 0, vy: 0 };
        carry(to, d, 0, 1);
        if (!w.contains(to.x, to.y, 8)) continue;
        p.x = to.x;
        p.y = to.y;
      }
  }
  const moved = crowd.length;
  crowd.length = 0;
  return moved;
}

/** Safe range of a gene under the beam and the widest jump in it. */
const JUMPS: readonly (readonly [Locus, jump: number, low: number, high: number])[] = [
  ["size", 0.34, 0.08, 0.95],
  ["speed", 0.45, 0.05, 0.98],
  ["armor", 0.4, 0, 0.95],
  ["sense", 0.25, 0.2, 0.95],
  ["school", 0.5, 0, 0.95],
  ["spore", 0.35, 0, 0.95],
];
/** Ways of life that a cell can take up. A parasite is not made: it could not feed without a host. */
const WAYS = { eukaryote: ["photo", "graze", "hunt", "filter", "venom", "scavenge"], other: ["photo", "scavenge", "sip"] } as const satisfies Record<string, readonly Role[]>;
const NEW_WAY = 0.4;

/** The beam of mutations: every cell in it that is not in `skip` gets a visibly changed genome within the usual range of the genes. */
export function mutateNear(w: World, x: number, y: number, skip?: ReadonlySet<number>): number[] {
  if (w.blood) return [];
  const hit = w.orgs.filter((o) => !o.dead && !skip?.has(o.id) && Math.hypot(o.x - x, o.y - y) < BEAM_REACH + o.radius);
  if (hit.length === 0) return [];
  bindSimRng(w.rng);
  for (const o of hit) {
    w.ensureGenes(o);
    const a = o.genes.a.slice();
    let on = o.genes.on;
    const write = (locus: Locus, v: number) => {
      const i = locusIndex(locus);
      a[i] = clamp(v, 0, 1);
      on |= 1 << i;
    };
    const read = (locus: Locus) => a[locusIndex(locus)]!;
    for (const [locus, jump, low, high] of JUMPS) {
      // never a tiny change: at least a third of the jump, in the direction that has room
      const by = jump * (0.35 + 0.65 * simRandom());
      const now = read(locus);
      const up = now + by > high ? false : now - by < low ? true : simRandom() < 0.5;
      write(locus, clamp(now + (up ? by : -by), low, high));
    }
    write("pigment", (read("pigment") + 0.14 + 0.72 * simRandom()) % 1);
    if (!o.form && o.latch < 0.5 && simRandom() < NEW_WAY) {
      const was = roleOf(o);
      const ways = (o.domain === "eukaryote" ? WAYS.eukaryote : WAYS.other).filter((r) => r !== was);
      const next = ways[Math.floor(simRandom() * ways.length)]!;
      write(next, Math.max(0.82, read(next)));
      write(was, read(was) * 0.4);
    }
    const before = biomassPg(o.radius);
    o.genes = { ...o.genes, a, on };
    w.paintPhenotype(o, w.expressionAt(o));
    if (o.lost) dull(o);
    settleBody(w, o, before);
    reline(w, o, o, true);
    w.burst(o.x, o.y, o.hue);
  }
  w.recount();
  return hit.map((o) => o.id);
}

export type Zapped = { what: "cut" | "burst"; x: number; y: number; hue: number };
/** Share of the body of a grown cell that a cut needs: each half keeps half of it, so the same cell is not cut twice at once. */
const CUT_BODY = 0.6;

/** One shot of the laser at the cell under the point. The halves share the matter of the cell; a burst one goes to the dead matter. */
export function zap(w: World, x: number, y: number): Zapped | null {
  let o: Organism | null = null;
  let best = Infinity;
  for (const n of w.orgs) {
    const d = Math.hypot(n.x - x, n.y - y) - n.radius;
    if (!n.dead && d < LASER_REACH && d < best) {
      o = n;
      best = d;
    }
  }
  if (!o) return null;
  bindSimRng(w.rng);
  const at = { x: o.x, y: o.y, hue: o.hue };
  // a cell of the blood is burnt, not cut: its halves would have no part in the plasma step
  const grown = !w.blood && o.structuralC >= poolCarbon(biomassPg(radiusOf(o.size))) * CUT_BODY;
  const child = grown && !o.dormant && !barren(o) && w.living() < w.birthCap ? birthFrom(w, o, o.energy / 2) : null;
  if (!child) {
    w.kill(o, true, "predation");
    w.orgs = w.orgs.filter((n) => n !== o);
    if (w.selectedId === o.id) w.selectedId = null;
    if (w.mateId === o.id) w.mateId = null;
    w.recount();
    return { what: "burst", ...at };
  }
  o.energy /= 2;
  for (const pool of ["structuralC", "structuralN", "structuralP", "reduced", "reducedN", "reducedP"] as const) {
    const half = (o[pool] + child[pool]) / 2;
    o[pool] = half;
    child[pool] = half;
  }
  o.children++;
  // the halves part across the length of the cell
  const nx = -Math.sin(o.angle);
  const ny = Math.cos(o.angle);
  const gap = o.radius * 0.95 + 1;
  child.x = at.x + nx * gap;
  child.y = at.y + ny * gap;
  o.x = at.x - nx * gap;
  o.y = at.y - ny * gap;
  child.angle = o.angle;
  child.vx = nx * 26;
  child.vy = ny * 26;
  o.vx = -nx * 26;
  o.vy = -ny * 26;
  w.contain(o);
  w.contain(child);
  w.orgs.push(child);
  w.markBirth(child.lineage);
  w.recount();
  return { what: "cut", ...at };
}

/** An air bubble in the drop. It reaches from the glass to the surface: the cells go around it. */
export type ToyBubble = { x: number; y: number; r: number };
export const BUBBLE_R = 46;
export const MAX_BUBBLES = 6;

/** Puts a bubble or pops the one under the point. With the last place taken the oldest one gives way. */
export function toggleBubble(w: World, x: number, y: number): "placed" | "popped" | null {
  if (w.blood || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const list = w.bubbles ?? [];
  const under = list.findIndex((b) => Math.hypot(b.x - x, b.y - y) <= b.r);
  if (under >= 0) {
    const rest = list.filter((_, i) => i !== under);
    w.bubbles = rest.length > 0 ? rest : null;
    return "popped";
  }
  if (!w.contains(x, y, BUBBLE_R * 0.5)) return null;
  w.bubbles = [...list, { x, y, r: BUBBLE_R }].slice(-MAX_BUBBLES);
  holdBubbles(w);
  return "placed";
}

/** Everything that got into a bubble is put back on its wall and slides along it. Uses no random numbers. */
export function holdBubbles(w: World) {
  const kept = w.bubbles?.filter((b) => w.contains(b.x, b.y, 0)) ?? [];
  if (kept.length !== w.bubbles?.length) w.bubbles = kept.length > 0 ? kept : null;
  for (const b of kept) {
    const out = (m: Drifter, body: number): boolean => {
      const dx = m.x - b.x;
      const dy = m.y - b.y;
      const d = Math.hypot(dx, dy);
      const wall = b.r + body;
      if (d >= wall) return false;
      // from the very middle there is no direction: towards the middle of the drop
      const far = Math.hypot(CX - b.x, CY - b.y);
      const nx = d > 1e-6 ? dx / d : far > 1e-6 ? (CX - b.x) / far : 1;
      const ny = d > 1e-6 ? dy / d : far > 1e-6 ? (CY - b.y) / far : 0;
      m.x = b.x + nx * wall;
      m.y = b.y + ny * wall;
      const into = -(m.vx * nx + m.vy * ny);
      if (into > 0) {
        // the push into the wall turns along it, to the side where the thing was already going
        const side = m.vy * nx - m.vx * ny >= 0 ? 1 : -1;
        m.vx += into * nx - side * into * 0.7 * ny;
        m.vy += into * ny + side * into * 0.7 * nx;
      }
      return true;
    };
    for (const o of w.orgs)
      if (!o.dead && out(o, o.radius)) {
        o.attached = false;
        w.contain(o);
      }
    for (const list of [w.motes, w.detritus, w.plankton, w.nectar, w.spores] as const) for (const m of list) out(m, 2);
  }
}

/** Bubbles of a save; anything that is not a bubble is left out. */
export function normalizeBubbles(raw: unknown): ToyBubble[] | null {
  if (!Array.isArray(raw)) return null;
  const list = raw
    .filter((b): b is ToyBubble => [b?.x, b?.y, b?.r].every((v) => typeof v === "number" && Number.isFinite(v)) && b.r > 0 && b.r <= 200)
    .slice(-MAX_BUBBLES)
    .map((b) => ({ x: b.x, y: b.y, r: b.r }));
  return list.length > 0 ? list : null;
}

const within = (w: World, x: number, y: number, reach: number) => (w.blood ? [] : w.orgs.filter((o) => !o.dead && Math.hypot(o.x - x, o.y - y) < reach + o.radius));

/** Healing mist: wounds, stress and poison go, strength comes back, sleepers wake. Taken out parts do not grow back. */
export function soothe(w: World, x: number, y: number): number {
  const list = within(w, x, y, MIST_REACH);
  if (list.length > 0) bindSimRng(w.rng);
  for (const o of list) {
    setHealth(w, o, 1);
    o.energy = Math.max(o.energy, Math.min(80, o.energy + 18));
    o.minerals = Math.max(o.minerals, 0.8);
    o.dormant = false;
    o.physio = "active";
    o.revivalLeft = 0;
  }
  return list.length;
}

/** Beam of frost: the cells fall asleep where they are. They wake by the usual rules of the model when nothing hurts them. */
export function chill(w: World, x: number, y: number): number {
  const list = within(w, x, y, FROST_REACH);
  for (const o of list) {
    o.dormant = true;
    o.physio = "dormant";
    o.revivalLeft = 0;
    o.vx = o.vy = o.vz = 0;
    o.dash = 0;
  }
  return list.length;
}
