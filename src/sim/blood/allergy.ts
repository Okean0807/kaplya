import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { simGauss, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import type { World } from "../world.ts";
import { addBloodCell, countForm, releaseCytokine, type BloodState } from "./blood.ts";
import { takeNutrients } from "./disease.ts";

/**
 * Stage B3, «allergy» (A071, A072): pollen wakes the mast cells, a mast cell empties its granules into the plasma as a
 * cloud of histamine, and the cloud calls the guards, rouses their alarm and hurts the red cells around it. A teaching
 * toy, not medical advice. `BloodState.allergy` exists only after the pollen of the clinic has been used; a drop without it
 * runs, and is saved, bit for bit as before, and throws no random number for it.
 * Histamine is made of matter: the carbon and the nitrogen come from the reserve of the mast cell and go back to the
 * solution as it decays. A grain of pollen carries no matter (as a virus particle of A053): it only wakes a cell.
 */
/** Histamine, C5H9N3: three nitrogens to five carbons. */
export const HISTAMINE_N = 0.6;

export const HIS = {
  /** Share of the field lost to the solution per second, and the spreading of the cloud. */
  decay: 0.1,
  diffusion: 14,
  /** Share of its reserve that a mast cell asks for at one burst; the nitrogen of the reserve limits it first. */
  burst: 0.5,
  /** Seconds a mast cell rests after a burst, and the first of them that still call the guards. */
  rest: 40,
  call: 20,
  /** Per second that a grain beside a mast cell sticks to it, and how far from the body that is. */
  bind: 1.5,
  reach: 14,
  /** Grains: how long one lasts, how many there may be, how many a touch and a stroke put out, and the way they steer. */
  life: 40,
  most: 60,
  touch: 14,
  stroke: 4,
  steer: 28,
  /** Mast cells that the first pollen brings, and how many there are at most. */
  mast: 4,
  /** Share of the structural carbon a resting cell takes from the solution per second to fill its granules again. */
  refill: 0.012,
  /** The amount of one grid cell that is a full dose (1), what hurts the red cells and rouses the guards per second at it. */
  ref: 2e-5,
  harm: 2.4,
  alarm: 0.05,
  /** The guards crawl to a fresh burst this fast, from this far. */
  pull: 34,
  sight: 320,
  /** What is left of the effects while an antihistamine is in the blood, and of the bursts and the alarm under a steroid. */
  blocked: 0.08,
  calmed: 0.4,
  stable: 0.3,
  shut: 0.25,
} as const;

export type Grain = { x: number; y: number; life: number };
export type AllergyBooks = { madeC: number; decayedC: number; bursts: number; bound: number };

export type Allergy = {
  pollen: Grain[];
  /** Mast cells that have just emptied their granules: seconds of rest left, by cell id. */
  rest: Map<number, number>;
  /** Histamine as carbon; its nitrogen follows (`HISTAMINE_N`). Made on the first burst. */
  his: ScalarField | null;
  books: AllergyBooks;
};
export type AllergyPack = { pollen: Grain[]; rest: [number, number][]; his?: number[]; books: AllergyBooks };

export function newAllergy(): Allergy {
  return { pollen: [], rest: new Map(), his: null, books: { madeC: 0, decayedC: 0, bursts: 0, bound: 0 } };
}

const field = () => new ScalarField(16, 16, GRID_NZ, 0, HIS.diffusion);
const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? v : or);

export function packAllergy(a: Allergy): AllergyPack {
  return { pollen: a.pollen.map((g) => ({ ...g })), rest: [...a.rest], ...(a.his ? { his: Array.from(a.his.values) } : {}), books: { ...a.books } };
}

export function unpackAllergy(raw: Partial<AllergyPack>): Allergy {
  const a = newAllergy();
  if (Array.isArray(raw.pollen)) a.pollen = raw.pollen.slice(0, HIS.most).map((g) => ({ x: num(g.x), y: num(g.y), life: num(g.life) }));
  if (Array.isArray(raw.rest)) for (const [id, left] of raw.rest) a.rest.set(id, num(left));
  if (Array.isArray(raw.his)) {
    const f = field();
    for (let i = 0; i < Math.min(raw.his.length, f.values.length); i++) f.values[i] = num(raw.his[i]);
    a.his = f;
  }
  if (raw.books) a.books = { madeC: num(raw.books.madeC), decayedC: num(raw.books.decayedC), bursts: num(raw.books.bursts), bound: num(raw.books.bound) };
  return a;
}

export function histamineTotal(a: Allergy | undefined): number {
  const f = a?.his;
  if (!f) return 0;
  let sum = 0;
  for (let i = 0; i < f.values.length; i++) sum += f.values[i] ?? 0;
  return sum;
}

/** Histamine held outside the cells, for the books the closed-world audit reads. */
export function allergyMatter(a: Allergy | undefined) {
  const c = histamineTotal(a);
  return { c, n: c * HISTAMINE_N };
}

const cellMass = (w: World) => w.geometry.volumeUl / (16 * 16 * GRID_NZ);
const uvOf = (w: World, o: { x: number; y: number; z: number }) => w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);

// ---------------------------------------------------------------- the hand of the person

/** A place for a mast cell: round the touch, moved into the drop. */
function spot(w: World, x: number, y: number, i: number) {
  const a = i * 2.39996 + 0.7;
  const r = 70 + 14 * i;
  const p = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  return w.contains(p.x, p.y, 16) ? p : { x: x + (CX - x) * (0.3 + 0.12 * i), y: y + (CY - y) * (0.3 + 0.12 * i) };
}

/** One touch of pollen. The first one brings the mast cells of the tissue (their matter is booked as an arrival). False when nothing was added. */
export function sprinkle(w: World, b: BloodState, x: number, y: number, stroke: boolean): boolean {
  const a = (b.allergy ??= newAllergy());
  let planted = 0;
  for (let i = countForm(w, "mast"); i < HIS.mast; i++) {
    const p = spot(w, x, y, i);
    if (addBloodCell(w, "mast", p.x, p.y)) planted++;
  }
  let grains = 0;
  for (let i = 0; i < (stroke ? HIS.stroke : HIS.touch) && a.pollen.length < HIS.most; i++) {
    const t = i * 2.39996;
    const r = 5 + 8 * Math.sqrt(i);
    const g = { x: x + Math.cos(t) * r, y: y + Math.sin(t) * r, life: HIS.life };
    if (!w.contains(g.x, g.y, 2)) continue;
    a.pollen.push(g);
    grains++;
  }
  return grains + planted > 0;
}

// ---------------------------------------------------------------- the step

/** A mast cell pays the carbon and the nitrogen of the histamine from its own reserve. Returns the carbon that was given. */
function releaseHistamine(w: World, o: Organism, a: Allergy, amount: number): number {
  const c = Math.min(amount, o.reduced, o.reducedN / HISTAMINE_N);
  if (c <= 1e-15) return 0;
  o.reduced -= c;
  o.reducedN -= c * HISTAMINE_N;
  const uv = uvOf(w, o);
  (a.his ??= field()).addAt(uv.u, uv.v, uv.w, c);
  a.books.madeC += c;
  return c;
}

function stepPollen(w: World, a: Allergy, mast: readonly Organism[], dt: number, stable: number) {
  if (a.pollen.length === 0) return;
  const kept: Grain[] = [];
  for (const g of a.pollen) {
    g.life -= dt;
    if (g.life <= 0) continue;
    const flow = w.flowAt(g.x, g.y);
    g.x += (simGauss() * 5 + flow.x * 0.5) * Math.sqrt(dt);
    g.y += (simGauss() * 5 + flow.y * 0.5) * Math.sqrt(dt);
    let target: Organism | null = null;
    let best = Infinity;
    for (const m of mast) {
      if (a.rest.has(m.id)) continue;
      const d = Math.hypot(m.x - g.x, m.y - g.y);
      if (d < best) {
        best = d;
        target = m;
      }
    }
    if (target) {
      if (best > target.radius + HIS.reach) {
        const go = Math.min(HIS.steer * dt, best - target.radius - HIS.reach * 0.5);
        g.x += ((target.x - g.x) / best) * go;
        g.y += ((target.y - g.y) / best) * go;
      } else if (simRandom() < 1 - Math.exp(-HIS.bind * stable * dt)) {
        a.books.bound++;
        a.books.bursts++;
        releaseHistamine(w, target, a, target.reduced * HIS.burst);
        a.rest.set(target.id, HIS.rest);
        continue;
      }
    }
    if (w.contains(g.x, g.y, 2)) kept.push(g);
  }
  a.pollen = kept;
}

/** A resting mast cell fills its granules again from the solution, up to the share it was born with. */
function refill(w: World, mast: readonly Organism[], dt: number) {
  const cap = cellMass(w);
  for (const o of mast) {
    if (o.reduced >= o.structuralC * 0.2 && o.reducedN >= o.structuralC * 0.2 * 0.16) continue;
    const got = takeNutrients(w.chemicals, uvOf(w, o), (HIS.refill * dt * o.structuralC) / cap) * cap;
    o.reduced += got;
    o.reducedN += got * 0.16;
    o.reducedP += got * 0.03;
  }
}

/** Histamine goes back to the solution as it breaks down: the carbon as organic matter, the nitrogen as ammonium. */
function decayHistamine(w: World, a: Allergy, dt: number) {
  const f = a.his!;
  const k = 1 - Math.exp(-HIS.decay * dt);
  const { doc, ammonium } = w.chemicals;
  const cap = cellMass(w);
  let lost = 0;
  for (let i = 0; i < f.values.length; i++) {
    const x = f.values[i] ?? 0;
    if (x <= 0) continue;
    const d = x * k;
    f.values[i] = x - d;
    doc.values[i] = (doc.values[i] ?? 0) + d / cap;
    ammonium.values[i] = (ammonium.values[i] ?? 0) + (d * HISTAMINE_N) / cap;
    lost += d;
  }
  if (lost > 0) {
    f.touch();
    doc.touch();
    ammonium.touch();
    a.books.decayedC += lost;
  }
}

/** The antihistamine binds histamine in the plasma: the share goes back to the solution like the rest of the decay. */
export function takeHistamine(w: World, a: Allergy, index: number, share: number) {
  const f = a.his;
  if (!f) return;
  const have = f.values[index] ?? 0;
  const d = have * share;
  if (d <= 0) return;
  const cap = cellMass(w);
  f.values[index] = have - d;
  w.chemicals.doc.values[index] = (w.chemicals.doc.values[index] ?? 0) + d / cap;
  w.chemicals.ammonium.values[index] = (w.chemicals.ammonium.values[index] ?? 0) + (d * HISTAMINE_N) / cap;
  a.books.decayedC += d;
}

/** What the cloud does to the cells in it: it hurts the red cells and rouses the alarm of the guards, which crawl to the burst. */
function affect(w: World, b: BloodState, a: Allergy, cells: readonly Organism[], mast: readonly Organism[], dt: number) {
  const f = a.his!;
  const c = b.clinic;
  const block = c?.now.blocked ? HIS.blocked : 1;
  const calm = c?.now.damped ? HIS.calmed : 1;
  const fresh = mast.filter((m) => (a.rest.get(m.id) ?? 0) > HIS.rest - HIS.call);
  for (const o of cells) {
    const red = o.form === "erythrocyte";
    const guard = o.form === "macrophage" || o.form === "neutrophil";
    if (!red && !guard) continue;
    const uv = uvOf(w, o);
    const local = f.sample(uv.u, uv.v, uv.w);
    if (local > 0) {
      const l = Math.min(2, local / HIS.ref);
      if (red) o.energy -= HIS.harm * l * block * dt;
      else releaseCytokine(w, o, b, o.reduced * HIS.alarm * Math.min(1, l) * block * calm * dt);
    }
    if (!guard || fresh.length === 0) continue;
    let near: Organism | null = null;
    let nearD: number = HIS.sight;
    for (const m of fresh) {
      const d = Math.hypot(m.x - o.x, m.y - o.y);
      if (d < nearD) {
        nearD = d;
        near = m;
      }
    }
    if (!near || nearD <= o.radius + near.radius + 4) continue;
    const go = Math.min(HIS.pull * block * calm * dt, nearD - o.radius - near.radius - 4);
    o.x += ((near.x - o.x) / nearD) * go;
    o.y += ((near.y - o.y) / nearD) * go;
    w.contain(o);
  }
}

/** After the vessel and before the adaptive part of a step. Nothing happens, and no random number is drawn, until pollen has been used. */
export function tickAllergy(w: World, b: BloodState, dt: number) {
  const a = b.allergy;
  if (!a) return;
  const cells = w.orgs.filter((o) => !o.dead);
  const mast = cells.filter((o) => o.form === "mast");
  const alive = new Set(mast.map((m) => m.id));
  for (const [id, left] of [...a.rest]) {
    if (left - dt > 0 && alive.has(id)) a.rest.set(id, left - dt);
    else a.rest.delete(id);
  }
  stepPollen(w, a, mast, dt, b.clinic?.now.blocked ? HIS.shut : b.clinic?.now.damped ? HIS.stable : 1);
  refill(w, mast, dt);
  if (!a.his || histamineTotal(a) <= 0) return;
  affect(w, b, a, cells, mast, dt);
  decayHistamine(w, a, dt);
  const spacing = (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx;
  a.his.diffuse(dt, spacing, undefined, Math.max(1, w.geometry.heightUm / GRID_NZ));
}
