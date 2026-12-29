import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { bindSimRng, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import type { World } from "../world.ts";
import { addBloodCell, cytokineTotal, type BloodState } from "./blood.ts";
import { attackOwn } from "./clinic.ts";
import { takeNutrients } from "./disease.ts";
import { STORM_THRESHOLD } from "./profile.ts";

/**
 * Stage B4, «the traits of a body» (A073–A076): sickle trait, thick blood (myeloma), weak immunity and an over-eager one.
 * A teaching toy, not medical advice. `BloodState.traits` exists only for a drop that was started with a trait on; a drop
 * without it runs, and is saved, bit for bit as before, and throws no random number for it.
 * The M protein is made of matter: the plasma cell takes glucose and ammonium, pays the protein from its reserve, and the
 * carbon and nitrogen go back to the solution as it breaks down, or out of the drop through the blood filter.
 */
export const TRAIT_IDS = ["sickle", "thick", "weak", "strong"] as const;
export type TraitId = (typeof TRAIT_IDS)[number];
export type TraitChoice = Partial<Record<TraitId, boolean>>;

/** A073. */
export const SICKLE = {
  /** A carrier's red cell bends below this pH and straightens again above `back`: blood below 7.36 is acid. */
  acid: 7.36,
  back: 7.37,
  /** The same for free oxygen of the plasma (the level of the sandbox is about 0.65). */
  low: 0.4,
  lowBack: 0.45,
  /** Share of its pace at which the parasite of malaria grows inside a bent cell. */
  parasite: 0.4,
  /** Gap at which two bent cells catch each other, how often per second, and the ceilings. */
  reach: 34,
  stick: 0.5,
  links: 24,
  perCell: 2,
  /** Share of its oxygen a caught cell still carries, and what it loses in energy per second. */
  carry: 0.4,
  drain: 0.5,
} as const;

/** A074. */
export const THICK = {
  /** Plasma cells of the drop. */
  cells: 5,
  /** Share of its reserve that a plasma cell turns into protein per second, and the food it takes to fill it. */
  secrete: 0.04,
  refill: 0.03,
  /** Nitrogen of the protein per carbon. */
  n: 0.16,
  /** Share that breaks down per second, the spreading, and the share the filter washes out of the whole drop per second. */
  decay: 0.006,
  diffusion: 5,
  wash: 0.6,
  /** Total protein that halves the pace of the cells, and the least pace there is. */
  half: 1.5e-2,
  floor: 0.35,
} as const;

/** A076. */
export const STRONG = {
  speed: 1.35,
  engulf: 1.5,
  lysis: 1.4,
  alarm: 1.8,
  /** Above this share of the storm the guards may mistake the red cells for enemies: chance per second and for how long. */
  failAt: 0.4,
  failRate: 0.08,
  failSeconds: 8,
} as const;

export type TraitBooks = { madeC: number; decayedC: number; washedC: number; bent: number; caught: number; failures: number };

export type Traits = {
  on: TraitChoice;
  /** Red cells that are bent now, by id. */
  sickled: Set<number>;
  /** Pairs of bent cells that hold each other: the microclot. */
  links: [number, number][];
  /** M protein as carbon; its nitrogen follows (`THICK.n`). Made with the first protein. */
  protein: ScalarField | null;
  /** Seconds that the guards still attack the red cells. */
  rage: number;
  books: TraitBooks;
};
export type TraitPack = { on: TraitChoice; sickled: number[]; links: [number, number][]; protein?: number[]; rage: number; books: TraitBooks };

const noBooks = (): TraitBooks => ({ madeC: 0, decayedC: 0, washedC: 0, bent: 0, caught: 0, failures: 0 });
const field = () => new ScalarField(16, 16, GRID_NZ, 0, THICK.diffusion);
const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? v : or);
const cleanChoice = (raw: unknown): TraitChoice => {
  const out: TraitChoice = {};
  if (raw && typeof raw === "object") for (const id of TRAIT_IDS) if ((raw as TraitChoice)[id] === true) out[id] = true;
  return out;
};

export function newTraits(on: TraitChoice): Traits {
  return { on: cleanChoice(on), sickled: new Set(), links: [], protein: null, rage: 0, books: noBooks() };
}

export function packTraits(t: Traits): TraitPack {
  return { on: { ...t.on }, sickled: [...t.sickled], links: t.links.map(([a, b]) => [a, b]), ...(t.protein ? { protein: Array.from(t.protein.values) } : {}), rage: t.rage, books: { ...t.books } };
}

export function unpackTraits(raw: Partial<TraitPack>): Traits {
  const t = newTraits(raw.on ?? {});
  if (Array.isArray(raw.sickled)) t.sickled = new Set(raw.sickled);
  if (Array.isArray(raw.links)) t.links = raw.links.slice(0, SICKLE.links).map(([a, b]) => [num(a), num(b)]);
  if (Array.isArray(raw.protein)) {
    const f = field();
    for (let i = 0; i < Math.min(raw.protein.length, f.values.length); i++) f.values[i] = num(raw.protein[i]);
    t.protein = f;
  }
  t.rage = num(raw.rage);
  if (raw.books) t.books = { madeC: num(raw.books.madeC), decayedC: num(raw.books.decayedC), washedC: num(raw.books.washedC), bent: num(raw.books.bent), caught: num(raw.books.caught), failures: num(raw.books.failures) };
  return t;
}

export function proteinTotal(t: Traits | undefined): number {
  const f = t?.protein;
  if (!f) return 0;
  let sum = 0;
  for (let i = 0; i < f.values.length; i++) sum += f.values[i] ?? 0;
  return sum;
}

/** Protein held outside the cells, for the books the closed-world audit reads. */
export function traitMatter(t: Traits | undefined) {
  const c = proteinTotal(t);
  return { c, n: c * THICK.n };
}

// ---------------------------------------------------------------- what the other parts of the blood step ask

/** 1 for thin plasma; the thicker it is, the slower every cell moves in it (A074). */
export function plasmaPace(b: BloodState): number {
  const total = proteinTotal(b.traits);
  return total > 0 ? Math.max(THICK.floor, 1 / (1 + total / THICK.half)) : 1;
}

/** Guards of an over-eager body (A076): the factor of their speed, of the swallowing, of the killing and of the alarm. */
export const guardSpeed = (b: BloodState) => (b.traits?.on.strong ? STRONG.speed : 1);
export const engulfGain = (b: BloodState) => (b.traits?.on.strong ? STRONG.engulf : 1);
export const lysisGain = (b: BloodState) => (b.traits?.on.strong ? STRONG.lysis : 1);
export const alarmGain = (b: BloodState) => (b.traits?.on.strong ? STRONG.alarm : 1);
/** The parasite of malaria grows slowly in a bent cell (A073). */
export const parasitePace = (b: BloodState, id: number) => (b.traits?.sickled.has(id) ? SICKLE.parasite : 1);
export const caughtCell = (b: BloodState, id: number) => b.traits?.links.some((l) => l[0] === id || l[1] === id) ?? false;
export const carryShare = (b: BloodState, id: number) => (b.traits && caughtCell(b, id) ? SICKLE.carry : 1);

/**
 * Weak immunity (A075): the guards of a new drop come every second one. Ask the gate once for every guard that a usual
 * drop would get, in the same order.
 */
export function guardGate(choice: TraitChoice | undefined): () => boolean {
  let n = 0;
  return () => !choice?.weak || n++ % 2 === 0;
}

/**
 * Give a fresh drop its traits. Call right after its cells were placed. With every trait off nothing is kept and nothing
 * happens. The plasma cells of thick blood arrive here; their matter is booked like that of any arrival.
 */
export function setTraits(w: World, choice: TraitChoice) {
  const b = w.blood;
  if (!b) return;
  const t = newTraits(choice);
  if (Object.keys(t.on).length === 0) {
    b.traits = undefined;
    return;
  }
  b.traits = t;
  if (!t.on.thick) return;
  bindSimRng(w.rng);
  for (let i = 0; i < THICK.cells; i++) {
    const a = i * 2.39996 + 1.3;
    const r = 60 + 22 * i;
    addBloodCell(w, "plasmocyte", CX + Math.cos(a) * r, CY + Math.sin(a) * r);
  }
  w.recount();
}

// ---------------------------------------------------------------- the step

const uvOf = (w: World, o: { x: number; y: number; z: number }) => w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);

/** Which red cells are bent now: the plasma around them is acid or poor in oxygen, or a parasite breathes inside. */
function bend(w: World, b: BloodState, t: Traits, red: readonly Organism[]) {
  const env = w.chemicals;
  const next = new Set<number>();
  for (const o of red) {
    const uv = uvOf(w, o);
    const was = t.sickled.has(o.id);
    const bent = b.disease.parasites.has(o.id) || env.sampleAt(uv.u, uv.v, uv.w).pH < (was ? SICKLE.back : SICKLE.acid) || env.oxygen.sample(uv.u, uv.v, uv.w) < (was ? SICKLE.lowBack : SICKLE.low);
    if (!bent) continue;
    next.add(o.id);
    if (!was) t.books.bent++;
  }
  t.sickled = next;
}

/** Bent cells catch each other and pull together; the catch lets go when both are round again. */
function clot(w: World, t: Traits, red: readonly Organism[], dt: number) {
  if (t.sickled.size === 0 && t.links.length === 0) return;
  const at = new Map<number, Organism>();
  for (const o of red) at.set(o.id, o);
  t.links = t.links.filter(([a, b]) => at.has(a) && at.has(b) && (t.sickled.has(a) || t.sickled.has(b)));
  const holds = new Map<number, number>();
  for (const [a, b] of t.links) {
    holds.set(a, (holds.get(a) ?? 0) + 1);
    holds.set(b, (holds.get(b) ?? 0) + 1);
  }
  const bent = red.filter((o) => t.sickled.has(o.id));
  for (let i = 0; i < bent.length && t.links.length < SICKLE.links; i++) {
    const p = bent[i]!;
    for (let j = i + 1; j < bent.length && t.links.length < SICKLE.links; j++) {
      const q = bent[j]!;
      if ((holds.get(p.id) ?? 0) >= SICKLE.perCell) break;
      if ((holds.get(q.id) ?? 0) >= SICKLE.perCell) continue;
      if (Math.hypot(q.x - p.x, q.y - p.y) - p.radius - q.radius > SICKLE.reach) continue;
      if (t.links.some(([a, b]) => (a === p.id && b === q.id) || (a === q.id && b === p.id))) continue;
      if (simRandom() > SICKLE.stick * dt) continue;
      t.links.push([p.id, q.id]);
      t.books.caught++;
      holds.set(p.id, (holds.get(p.id) ?? 0) + 1);
      holds.set(q.id, (holds.get(q.id) ?? 0) + 1);
    }
  }
  const pulled = new Set<number>();
  for (const [a, b] of t.links) {
    const p = at.get(a)!;
    const q = at.get(b)!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const rest = (p.radius + q.radius) * 0.95;
    const pull = ((d - rest) / d) * Math.min(0.45, dt * 2.5);
    p.x += dx * pull;
    p.y += dy * pull;
    q.x -= dx * pull;
    q.y -= dy * pull;
    w.contain(p);
    w.contain(q);
    pulled.add(a);
    pulled.add(b);
  }
  for (const id of pulled) at.get(id)!.energy -= SICKLE.drain * dt;
}

/** Plasma cells fill their reserve from the solution and pay the M protein out of it. */
function secrete(w: World, t: Traits, plasma: readonly Organism[], dt: number) {
  const cap = w.geometry.volumeUl / (16 * 16 * GRID_NZ);
  for (const o of plasma) {
    const uv = uvOf(w, o);
    if (o.reduced < o.structuralC * 0.4 || o.reducedN < o.structuralC * 0.4 * THICK.n) {
      const got = takeNutrients(w.chemicals, uv, (THICK.refill * dt * o.structuralC) / cap) * cap;
      o.reduced += got;
      o.reducedN += got * 0.16;
      o.reducedP += got * 0.03;
    }
    const c = Math.min(o.reduced * THICK.secrete * dt, o.reducedN / THICK.n);
    if (c <= 1e-15) continue;
    o.reduced -= c;
    o.reducedN -= c * THICK.n;
    (t.protein ??= field()).addAt(uv.u, uv.v, uv.w, c);
    t.books.madeC += c;
  }
}

function decay(w: World, t: Traits, dt: number) {
  const f = t.protein!;
  const k = 1 - Math.exp(-THICK.decay * dt);
  const { doc, ammonium } = w.chemicals;
  const cap = w.geometry.volumeUl / f.values.length;
  let lost = 0;
  for (let i = 0; i < f.values.length; i++) {
    const x = f.values[i] ?? 0;
    if (x <= 0) continue;
    const d = x * k;
    f.values[i] = x - d;
    doc.values[i] = (doc.values[i] ?? 0) + d / cap;
    ammonium.values[i] = (ammonium.values[i] ?? 0) + (d * THICK.n) / cap;
    lost += d;
  }
  if (lost > 0) {
    f.touch();
    doc.touch();
    ammonium.touch();
    t.books.decayedC += lost;
  }
}

/** The blood filter takes protein out of the drop (plasmapheresis); the books count it as output. */
export function washProtein(w: World, t: Traits, index: number, share: number) {
  const f = t.protein;
  if (!f) return;
  const d = (f.values[index] ?? 0) * share;
  if (d <= 0) return;
  f.values[index] = (f.values[index] ?? 0) - d;
  w.chemicals.books.carbonOut += d;
  w.chemicals.books.nitrogenOut += d * THICK.n;
  t.books.washedC += d;
}

/** An over-eager body in alarm may turn on its own red cells for a while. */
function misfire(w: World, b: BloodState, t: Traits, cells: readonly Organism[], dt: number) {
  if (t.rage <= 0) {
    if (cytokineTotal(b) / STORM_THRESHOLD > STRONG.failAt && simRandom() < STRONG.failRate * dt) {
      t.rage = STRONG.failSeconds;
      t.books.failures++;
    }
    return;
  }
  // a calming drug ends it sooner, as it does the other attack on the own cells
  t.rage = Math.max(0, t.rage - dt * (b.clinic?.now.damped ? 6 : 1));
  attackOwn(w, b, cells, dt, b.clinic?.cart);
}

/** After the allergy and before the adaptive part of a step. Nothing happens in a drop without traits. */
export function tickTraits(w: World, b: BloodState, dt: number) {
  const t = b.traits;
  if (!t) return;
  const cells = w.orgs.filter((o) => !o.dead);
  if (t.on.sickle) {
    const red = cells.filter((o) => o.form === "erythrocyte");
    bend(w, b, t, red);
    clot(w, t, red, dt);
  }
  if (t.on.thick) {
    secrete(w, t, cells.filter((o) => o.form === "plasmocyte"), dt);
    if (t.protein && proteinTotal(t) > 0) {
      decay(w, t, dt);
      const spacing = (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx;
      t.protein.diffuse(dt, spacing, undefined, Math.max(1, w.geometry.heightUm / GRID_NZ));
    }
  }
  if (t.on.strong) misfire(w, b, t, cells, dt);
}
