import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { simGauss, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { kill } from "../world/reproduction.ts";
import { isLymphForm, type LymphForm } from "../world/species22.ts";
import type { World } from "../world.ts";
import { addBloodCell, cytokineTotal, isForeign, releaseCytokine, type BloodState } from "./blood.ts";
import { killerPace, viralPace, virusClearing } from "./clinic.ts";
import { splitCell, takeNutrients } from "./disease.ts";
import { lysisGain } from "./traits.ts";
import { STORM_THRESHOLD } from "./profile.ts";
import { barren, lacks, shareLeft, unarmed } from "../world/surgery.ts";

/**
 * Phase 22C: the adaptive answer (helpers, killers, B cells, antibody) and two abstract models of viral tropism (helperVirus, macrophageVirus).
 * Phenomenology only (docs/05-dev-rules.md §12): states, counts, a blocking factor. Nothing here runs without `World.blood`.
 */
export type LymphState = "resting" | "activated" | "memory";
export type Lymph = { state: LymphState; clock: number; born: number };

/** Cytokine share of the storm threshold that, together with an antigen in sight, wakes a resting lymphocyte (A047). */
export const ACTIVATION_SIGNAL = 0.06;
/** Seconds of signal before a resting cell is activated; a memory cell needs a tenth of that (A047). */
export const ACTIVATION_SECONDS = 25;
export const MEMORY_SPEEDUP = 10;
/** Seconds without antigen before the answer ends: a share of the cells stays as memory, the rest dies. */
export const MEMORY_AFTER = 60;
export const MEMORY_SHARE = 0.3;
/** The contraction never takes the last cells of a kind. */
const CONTRACTION_FLOOR = 4;
/** Macrophages that show an antigen at the same time for the full speed of the first activation (A047). */
const SHOWN_FULL = 2;
/** Most cells of one kind the expansion may reach (A047); `birthCap` is the hard ceiling above it. */
export const EXPANSION_CAP = 24;
/** Share of its body an activated cell gathers per second while it expands. */
const EXPANSION_GROWTH = 0.035;
/** Antibody carbon one activated B cell pays per second, as a share of its reserve (A052). */
const ANTIBODY_RATE = 0.02;
export const ANTIBODY_N = 0.16;
export const ANTIBODY_DECAY = 0.01;
const ANTIBODY_DIFFUSION = 9;
/** Antibody concentration that halves the entry of a particle (A052). */
export const ANTIBODY_HALF = 1.2e-6;
/** Chance per second that a killer in contact lyses an infected cell it can see, at full help (A047). */
export const LYSIS_RATE = 1.2;
const KILLER_SIGHT = 110;
const ANTIGEN_SIGHT = 120;

export type VirusKind = "helperVirus" | "macrophageVirus";
export type Particle = { x: number; y: number; kind: VirusKind; life: number };
export type Infected = { kind: VirusKind; elapsed: number; hidden: boolean; budded: number };

/**
 * A053 / A054: a virus particle carries no matter in the model. The host pays energy for budding, and a lysed host
 * gives its matter to the detritus as any dead cell does. So the particle list needs no entry in the books.
 */
export const VIRUS: Record<VirusKind, { host: LymphForm | "macrophage"; latent: number; budEvery: number; burst: number; decay: number; hidden: number; entry: number }> = {
  helperVirus: { host: "helper", latent: 40, budEvery: 9, burst: 0, decay: 0.004, hidden: 0.35, entry: 0.5 },
  macrophageVirus: { host: "macrophage", latent: 25, budEvery: 0, burst: 8, decay: 0.01, hidden: 0, entry: 0.7 },
};
/** A virus is a weaker alarm than a bacterium: share of the full cytokine rate (A053). */
export const VIRUS_SIGNAL = 0.25;
const ENTRY_REACH = 14;
/** Share of its reserve that a lysed macrophage spills as cytokine (A054). */
const MACROPHAGE_SPILL = 0.6;
/** Chance per second that a hidden helperVirus infection wakes up. */
const HIDDEN_WAKES = 0.002;
/** Particles kept at once, for the cost of a step. */
const PARTICLE_CAP = 400;
/** Energy a host pays for one budded particle. */
const BUD_COST = 0.6;

export type AdaptiveBooks = { activated: number; expanded: number; memory: number; lysed: number; entered: number; budded: number; blocked: number; antibodyMadeC: number; antibodyDecayedC: number };

export type Adaptive = {
  active: boolean;
  lymph: Map<number, Lymph>;
  infected: Map<number, Infected>;
  particles: Particle[];
  anti: ScalarField | null;
  books: AdaptiveBooks;
};

export type AdaptivePack = {
  lymph: [number, Lymph][];
  infected: [number, Infected][];
  particles: Particle[];
  anti?: number[];
  books: AdaptiveBooks;
};

export function newAdaptive(): Adaptive {
  return {
    active: false,
    lymph: new Map(),
    infected: new Map(),
    particles: [],
    anti: null,
    books: { activated: 0, expanded: 0, memory: 0, lysed: 0, entered: 0, budded: 0, blocked: 0, antibodyMadeC: 0, antibodyDecayedC: 0 },
  };
}

export function packAdaptive(a: Adaptive): AdaptivePack {
  return {
    lymph: [...a.lymph.entries()].map(([k, v]) => [k, { ...v }]),
    infected: [...a.infected.entries()].map(([k, v]) => [k, { ...v }]),
    particles: a.particles.map((p) => ({ ...p })),
    ...(a.anti ? { anti: Array.from(a.anti.values) } : {}),
    books: { ...a.books },
  };
}

export function unpackAdaptive(raw: Partial<AdaptivePack> | undefined): Adaptive {
  const a = newAdaptive();
  if (!raw || typeof raw !== "object") return a;
  a.active = true;
  if (Array.isArray(raw.lymph)) for (const [id, v] of raw.lymph) a.lymph.set(id, { ...v });
  if (Array.isArray(raw.infected)) for (const [id, v] of raw.infected) a.infected.set(id, { ...v });
  if (Array.isArray(raw.particles)) a.particles = raw.particles.map((p) => ({ ...p }));
  if (Array.isArray(raw.anti)) {
    const f = newAntibodyField();
    for (let i = 0; i < Math.min(raw.anti.length, f.values.length); i++) f.values[i] = Number(raw.anti[i]) || 0;
    a.anti = f;
  }
  if (raw.books) a.books = { ...a.books, ...raw.books };
  return a;
}

function newAntibodyField() {
  return new ScalarField(16, 16, GRID_NZ, 0, ANTIBODY_DIFFUSION);
}

export function antibodyTotal(a: Adaptive): number {
  const f = a.anti;
  if (!f) return 0;
  let sum = 0;
  for (let i = 0; i < f.values.length; i++) sum += f.values[i] ?? 0;
  return sum;
}

/** Antibody carbon held outside the fields, for the books. */
export function adaptiveMatter(a: Adaptive) {
  const c = antibodyTotal(a);
  return { c, n: c * ANTIBODY_N };
}

/** Serum from outside: `c` of antibody carbon at a point, with its nitrogen, booked as input (A058). */
export function addAntibody(w: World, b: BloodState, x: number, y: number, c: number) {
  const a = b.adaptive;
  a.active = true;
  a.anti ??= newAntibodyField();
  const uv = w.chemicals.coords(x, y, w.geometry.heightUm * 0.5, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  a.anti.addAt(uv.u, uv.v, uv.w, c);
  w.chemicals.books.carbonIn += c;
  w.chemicals.books.nitrogenIn += c * ANTIBODY_N;
  a.books.antibodyMadeC += c;
}

/** A lymphocyte of the given kind arrives. Its state is resting until an antigen and the cytokines wake it. */
export function addLymph(w: World, form: LymphForm, x?: number, y?: number): Organism | null {
  const o = addBloodCell(w, form, x, y);
  if (o && w.blood) {
    w.blood.adaptive.active = true;
    w.blood.adaptive.lymph.set(o.id, { state: "resting", clock: 0, born: w.time });
  }
  return o;
}

/**
 * Start an infection: `count` particles of the kind beside the cells it can enter. A particle that starts in an empty
 * corner of the drop would simply decay: the drop is wide and the cells are few, so the gate has to be where they are.
 */
export function releaseVirus(w: World, kind: VirusKind, count: number): number {
  const b = w.blood;
  if (!b) return 0;
  b.adaptive.active = true;
  const host = VIRUS[kind].host;
  const gates = w.orgs.filter((o) => !o.dead && o.form === host);
  for (let i = 0; i < count; i++) {
    const g = gates.length ? gates[i % gates.length]! : { x: CX, y: CY };
    const a = (i / Math.max(1, count)) * Math.PI * 2;
    b.adaptive.particles.push({ x: g.x + Math.cos(a) * 12, y: g.y + Math.sin(a) * 12, kind, life: 220 });
  }
  return count;
}

export function countState(w: World, form: LymphForm, state: LymphState): number {
  const b = w.blood;
  if (!b) return 0;
  let n = 0;
  for (const o of w.orgs) if (!o.dead && o.form === form && b.adaptive.lymph.get(o.id)?.state === state) n++;
  return n;
}

export function countInfected(w: World, kind: VirusKind): number {
  const b = w.blood;
  if (!b) return 0;
  let n = 0;
  for (const v of b.adaptive.infected.values()) if (v.kind === kind) n++;
  return n;
}

/** Helpers that can work: alive and not infected. */
function ableHelpers(w: World, b: BloodState): number {
  let n = 0;
  for (const o of w.orgs) if (!o.dead && o.form === "helper" && !b.adaptive.infected.has(o.id)) n++;
  return n;
}

/**
 * How much of the adaptive work can be done at all: it follows the number of able helpers (A047).
 * Without helpers the killers and the B cells keep only a small share of their rate: that is what helperVirus takes away.
 */
export function helpFactor(w: World): number {
  return w.blood ? 0.15 + 0.85 * Math.min(1, ableHelpers(w, w.blood) / 3) : 0.15;
}

/** Priming of the phagocytes by the helpers, 0..1 (A055). Exactly 0 when the blood has no lymphocytes, as in 22B. */
export function phagocyteVigor(w: World, b: BloodState): number {
  return b.adaptive.active ? Math.min(1, ableHelpers(w, b) / 3) : 0;
}

/** Entry of a particle is blocked where the antibody stands (A052). Without the field the factor is exactly 1. */
export function entryFactor(b: BloodState, u: number, v: number, w: number): number {
  const f = b.adaptive.anti;
  if (!f) return 1;
  const here = f.sample(u, v, w);
  return ANTIBODY_HALF / (ANTIBODY_HALF + Math.max(0, here));
}

/** Prey covered with antibody is swallowed up to twice as readily (A052). Exactly 1 without the field. */
export function coating(w: World, b: BloodState, o: Organism): number {
  if (!b.adaptive.anti) return 1;
  const uv = w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  return 2 - entryFactor(b, uv.u, uv.v, uv.w);
}

/** An antigen in sight: a foreign cell, an infected cell of our own that shows itself, or a virus particle. */
function antigenNear(w: World, o: Organism, b: BloodState, reach: number): boolean {
  if (o.lost && lacks(o, "senses")) return false;
  w.collect(o.x, o.y, reach, w.near);
  for (const n of w.near) if (isForeign(n) || b.adaptive.infected.get(n.id)?.hidden === false) return true;
  for (const p of b.adaptive.particles) if (Math.hypot(p.x - o.x, p.y - o.y) <= reach) return true;
  return false;
}

function cellMass(w: World) {
  return w.geometry.volumeUl / (16 * 16 * GRID_NZ);
}

/** What every lymphocyte of one step needs, counted once. */
type Tick = { dt: number; help: number; cytokine: number; shown: number; count: Record<LymphForm, number> };

/** An activated cell builds a body from the solution and divides, up to EXPANSION_CAP of its kind. */
function expand(w: World, o: Organism, b: BloodState, t: Tick) {
  const form = o.form as LymphForm;
  if (t.count[form] >= EXPANSION_CAP || (o.lost && barren(o))) return;
  const env = w.chemicals;
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const cap = cellMass(w);
  const g = env.ensureLazy("glucose").sample(uv.u, uv.v, uv.w);
  const c = takeNutrients(env, uv, (EXPANSION_GROWTH * t.dt * t.help * (g / (g + 0.1)) * o.structuralC * (o.cuts ? shareLeft(o, "builder") : 1)) / cap) * cap;
  o.reduced += c;
  o.reducedN += c * 0.16;
  o.reducedP += c * 0.03;
  if (o.reduced < o.structuralC || o.reducedN < o.structuralN || o.reducedP < o.structuralP || o.energy <= 8) return;
  const child = splitCell(w, o);
  if (!child) return;
  t.count[form]++;
  b.adaptive.lymph.set(child.id, { state: "activated", clock: 0, born: w.time });
  b.adaptive.books.expanded++;
}

/** An activated B cell pays the carbon and nitrogen of the antibody from its own reserve (A052). */
function secrete(w: World, o: Organism, b: BloodState, t: Tick) {
  if (o.lost && (lacks(o, "antibodies") || lacks(o, "builder"))) return;
  const a = b.adaptive;
  const c = Math.min(o.reduced * ANTIBODY_RATE * t.help * t.dt * (o.cuts ? shareLeft(o, "antibodies") : 1), o.reducedN / ANTIBODY_N);
  if (c <= 1e-15) return;
  o.reduced -= c;
  o.reducedN -= c * ANTIBODY_N;
  if (!a.anti) a.anti = newAntibodyField();
  const uv = w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  a.anti.addAt(uv.u, uv.v, uv.w, c);
  a.books.antibodyMadeC += c;
}

/** A killer lyses an infected cell it touches. Its rate follows the help of the helpers (A047). */
function strike(w: World, o: Organism, b: BloodState, t: Tick) {
  const a = b.adaptive;
  if (a.infected.size === 0 || (o.lost && unarmed(o))) return;
  w.collect(o.x, o.y, KILLER_SIGHT, w.near);
  let target: Organism | null = null;
  let bestD = Infinity;
  for (const n of w.near) {
    const inf = a.infected.get(n.id);
    if (!inf || n.dead || inf.hidden) continue;
    const d = Math.hypot(n.x - o.x, n.y - o.y);
    if (d < bestD) {
      bestD = d;
      target = n;
    }
  }
  if (!target) return;
  const dx = target.x - o.x;
  const dy = target.y - o.y;
  const d = Math.hypot(dx, dy) || 1;
  o.vx += ((dx / d) * (30 + 40 * o.speed) - o.vx) * Math.min(1, t.dt * 4);
  o.vy += ((dy / d) * (30 + 40 * o.speed) - o.vy) * Math.min(1, t.dt * 4);
  if (d > o.radius + target.radius + 2) return;
  if (simRandom() > Math.min(1, LYSIS_RATE * t.help * t.dt * killerPace(b.clinic) * lysisGain(b) * (o.cuts ? shareLeft(o, "weapon") : 1))) return;
  a.infected.delete(target.id);
  a.lymph.delete(target.id);
  kill(w, target, true, "predation");
  a.books.lysed++;
}

/** One lymphocyte: resting -> activated -> expanding -> memory (A047). */
function stepLymph(w: World, o: Organism, b: BloodState, t: Tick) {
  const a = b.adaptive;
  const { dt } = t;
  let st = a.lymph.get(o.id);
  if (!st) {
    st = { state: "resting", clock: 0, born: w.time };
    a.lymph.set(o.id, st);
  }
  const infectedSelf = a.infected.get(o.id);
  const antigen = antigenNear(w, o, b, ANTIGEN_SIGHT);
  if (st.state === "memory" || st.state === "resting") {
    // A memory cell knows the antigen and needs no macrophage to show it.
    const pace = st.state === "memory" ? (antigen ? MEMORY_SPEEDUP : 0) : t.shown;
    if (pace > 0 && t.cytokine > ACTIVATION_SIGNAL * STORM_THRESHOLD && !infectedSelf) {
      st.clock += dt * pace;
      if (st.clock >= ACTIVATION_SECONDS) {
        st.state = "activated";
        st.clock = 0;
        a.books.activated++;
      }
    } else st.clock = Math.max(0, st.clock - dt * 0.5);
    return;
  }
  if (!antigen) {
    st.clock += dt;
    if (st.clock >= MEMORY_AFTER) {
      const form = o.form as LymphForm;
      if (t.count[form] > CONTRACTION_FLOOR && simRandom() > MEMORY_SHARE) {
        t.count[form]--;
        a.lymph.delete(o.id);
        kill(w, o, false, "age");
        return;
      }
      st.state = "memory";
      st.clock = 0;
      a.books.memory++;
    }
    return;
  }
  st.clock = 0;
  if (infectedSelf) return;
  if (o.form === "bcell") secrete(w, o, b, t);
  else if (o.form === "killer") strike(w, o, b, t);
  expand(w, o, b, t);
}

function decayAntibody(w: World, b: BloodState, dt: number) {
  const a = b.adaptive;
  const f = a.anti;
  if (!f) return;
  const k = 1 - Math.exp(-ANTIBODY_DECAY * dt);
  const { doc, ammonium } = w.chemicals;
  const cap = cellMass(w);
  let lost = 0;
  for (let i = 0; i < f.values.length; i++) {
    const x = f.values[i] ?? 0;
    if (x <= 0) continue;
    const d = x * k;
    f.values[i] = x - d;
    doc.values[i] = (doc.values[i] ?? 0) + d / cap;
    ammonium.values[i] = (ammonium.values[i] ?? 0) + (d * ANTIBODY_N) / cap;
    lost += d;
  }
  if (lost > 0) {
    f.touch();
    doc.touch();
    ammonium.touch();
    a.books.antibodyDecayedC += lost;
  }
}

/** Particles drift, decay, and enter a host of their own gate. Draws no random number when there is no particle. */
function stepParticles(w: World, b: BloodState, dt: number) {
  const a = b.adaptive;
  if (a.particles.length === 0) return;
  const hosts = new Map<string, Organism[]>();
  for (const o of w.orgs) {
    if (o.dead || !o.form || a.infected.has(o.id)) continue;
    const list = hosts.get(o.form);
    if (list) list.push(o);
    else hosts.set(o.form, [o]);
  }
  const kept: Particle[] = [];
  const clearing = virusClearing(b.clinic);
  for (const p of a.particles) {
    const spec = VIRUS[p.kind];
    p.life -= dt * clearing;
    const flow = w.flowAt(p.x, p.y);
    p.x += (simGauss() * 6 + flow.x * 0.5) * Math.sqrt(dt);
    p.y += (simGauss() * 6 + flow.y * 0.5) * Math.sqrt(dt);
    if (p.life <= 0 || simRandom() < 1 - Math.exp(-spec.decay * clearing * dt)) continue;
    let entered = false;
    for (const h of hosts.get(spec.host) ?? []) {
      if (h.dead || a.infected.has(h.id)) continue;
      if (Math.hypot(h.x - p.x, h.y - p.y) > h.radius + ENTRY_REACH) continue;
      const uv = w.chemicals.coords(p.x, p.y, h.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
      const roll = simRandom();
      if (roll >= spec.entry * dt) continue;
      if (roll >= spec.entry * dt * entryFactor(b, uv.u, uv.v, uv.w)) {
        a.books.blocked++;
        continue;
      }
      a.infected.set(h.id, { kind: p.kind, elapsed: 0, hidden: p.kind === "helperVirus" && simRandom() < spec.hidden, budded: 0 });
      a.books.entered++;
      entered = true;
      break;
    }
    if (!entered) kept.push(p);
  }
  a.particles = kept.length > PARTICLE_CAP ? kept.slice(0, PARTICLE_CAP) : kept;
}

/** Inside the hosts: helperVirus buds slowly from a living helper, macrophageVirus bursts a macrophage (A053, A054). */
function stepInfections(w: World, b: BloodState, dt: number) {
  const a = b.adaptive;
  if (a.infected.size === 0) return;
  const byId = new Map<number, Organism>();
  for (const o of w.orgs) if (!o.dead) byId.set(o.id, o);
  for (const [id, inf] of [...a.infected.entries()]) {
    const host = byId.get(id);
    if (!host) {
      a.infected.delete(id);
      continue;
    }
    inf.elapsed += dt;
    const spec = VIRUS[inf.kind];
    if (inf.hidden) {
      if (simRandom() < HIDDEN_WAKES * dt) inf.hidden = false;
      continue;
    }
    if (inf.elapsed < spec.latent) continue;
    if (inf.kind === "helperVirus") {
      if (host.energy < BUD_COST) continue;
      if (simRandom() >= 1 - Math.exp((-1 / spec.budEvery) * dt)) continue;
      host.energy -= BUD_COST;
      a.particles.push({ x: host.x, y: host.y, kind: "helperVirus", life: 220 });
      inf.budded++;
      a.books.budded++;
      // A helper that has worked for the virus long enough is spent and dies.
      if (inf.budded > 10) {
        a.infected.delete(id);
        a.lymph.delete(id);
        kill(w, host, false, "starvation");
      }
      continue;
    }
    // The dying macrophage spills what it held as one burst of signal: the storm of L009, paid from its own reserve.
    releaseCytokine(w, host, b, host.reduced * MACROPHAGE_SPILL);
    for (let i = 0; i < spec.burst; i++) a.particles.push({ x: host.x, y: host.y, kind: "macrophageVirus", life: 220 });
    a.books.budded += spec.burst;
    a.infected.delete(id);
    a.lymph.delete(id);
    kill(w, host, true, "predation");
  }
}

/** A macrophage notices an infected cell of the body or a virus particle, not only a foreign cell. */
export function virusInSight(w: World, o: Organism, b: BloodState, sight: number): boolean {
  const a = b.adaptive;
  for (const p of a.particles) if (Math.hypot(p.x - o.x, p.y - o.y) <= sight) return true;
  if (a.infected.size === 0) return false;
  for (const n of w.near) if (!n.dead && a.infected.get(n.id)?.hidden === false) return true;
  return false;
}

/** An infected macrophage sends no cytokine: that is how macrophageVirus delays the adaptive answer (A054). */
export function silenced(b: BloodState, o: Organism): boolean {
  return b.adaptive.infected.get(o.id)?.kind === "macrophageVirus";
}

export function tickAdaptive(w: World, b: BloodState, dt: number, showing: number) {
  const a = b.adaptive;
  if (!a.active) return;
  const t: Tick = { dt, help: helpFactor(w), cytokine: cytokineTotal(b), shown: Math.min(1, showing / SHOWN_FULL), count: { helper: 0, killer: 0, bcell: 0 } };
  const lymph: Organism[] = [];
  for (const o of w.orgs) {
    if (o.dead || !isLymphForm(o.form)) continue;
    t.count[o.form]++;
    lymph.push(o);
  }
  for (const o of lymph) if (!o.dead) stepLymph(w, o, b, t);
  stepParticles(w, b, dt);
  stepInfections(w, b, dt * viralPace(b.clinic));
  if (a.anti) {
    decayAntibody(w, b, dt);
    const spacing = (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx;
    a.anti.diffuse(dt, spacing, undefined, Math.max(1, w.geometry.heightUm / GRID_NZ));
  }
  const alive = new Set<number>();
  for (const o of w.orgs) if (!o.dead) alive.add(o.id);
  for (const id of [...a.lymph.keys()]) if (!alive.has(id)) a.lymph.delete(id);
}
