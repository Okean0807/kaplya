import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { simGauss, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { BLOOD_SPECIES, isBloodForm, type BloodForm } from "../world/species22.ts";
import { kill } from "../world/reproduction.ts";
import type { World } from "../world.ts";

/**
 * Phase 22A: plasma world. Everything here runs only when `World.blood` exists, so the water drop is untouched.
 * Cells are representative: one model cell stands for `BLOOD_WEIGHT[form]` real ones (A036).
 */
export const BLOOD_WEIGHT: Record<BloodForm, number> = { erythrocyte: 20000, macrophage: 200, neutrophil: 500 };
/** Nitrogen share of the cytokine carbon (protein-like, same ratio as the cell body). */
export const CYTOKINE_N = 0.16;
export const CYTOKINE_DECAY = 0.06;
/** Model seconds of life (A037: time is compressed, each figure is labelled in the mode card). */
export const BLOOD_LIFESPAN: Record<BloodForm, number> = { erythrocyte: 900, macrophage: 600, neutrophil: 120 };
const CYTOKINE_DIFFUSION = 18;
const GLUCOSE_NEED = 0.00022;
const O2_HALF = 0.2;
const CELLS = 16 * 16 * GRID_NZ;

export type BloodBooks = {
  supplied: Record<BloodForm, number>;
  engulfed: number;
  cytokineMadeC: number;
  cytokineDecayedC: number;
};

export type BloodState = {
  cyto: ScalarField;
  bound: Map<number, number>;
  supplyClock: number;
  books: BloodBooks;
};

export type BloodPack = {
  cyto: number[];
  bound: [number, number][];
  supplyClock: number;
  books: BloodBooks;
};

export function newBlood(): BloodState {
  return {
    cyto: new ScalarField(16, 16, GRID_NZ, 0, CYTOKINE_DIFFUSION),
    bound: new Map(),
    supplyClock: 0,
    books: { supplied: { erythrocyte: 0, macrophage: 0, neutrophil: 0 }, engulfed: 0, cytokineMadeC: 0, cytokineDecayedC: 0 },
  };
}

export function packBlood(b: BloodState): BloodPack {
  return { cyto: Array.from(b.cyto.values), bound: [...b.bound.entries()], supplyClock: b.supplyClock, books: structuredClone(b.books) };
}

export function unpackBlood(raw: Partial<BloodPack> | undefined): BloodState {
  const b = newBlood();
  if (!raw || typeof raw !== "object") return b;
  if (Array.isArray(raw.cyto) && raw.cyto.length === b.cyto.values.length) for (let i = 0; i < raw.cyto.length; i++) b.cyto.values[i] = Number(raw.cyto[i]) || 0;
  if (Array.isArray(raw.bound)) for (const [id, v] of raw.bound) b.bound.set(id, Number(v) || 0);
  if (typeof raw.supplyClock === "number") b.supplyClock = raw.supplyClock;
  if (raw.books && typeof raw.books === "object") b.books = { ...b.books, ...raw.books, supplied: { ...b.books.supplied, ...raw.books.supplied } };
  return b;
}

export function cytokineTotal(b: BloodState): number {
  let sum = 0;
  for (let i = 0; i < b.cyto.values.length; i++) sum += b.cyto.values[i] ?? 0;
  return sum;
}

/** Held matter goes to the books the closed-world audit reads. */
export function syncHeld(w: World) {
  const b = w.blood;
  const env = w.chemicals;
  if (!b) {
    env.heldC = 0;
    env.heldN = 0;
    env.heldO = 0;
    return;
  }
  const c = cytokineTotal(b);
  let o = 0;
  for (const v of b.bound.values()) o += v;
  env.heldC = c;
  env.heldN = c * CYTOKINE_N;
  env.heldO = o;
}

/** Switch a fresh world to plasma: 37 °C, no light, a closed drop with glucose. Cells are added by the caller. */
export function enableBlood(w: World, glucose = 0.35) {
  w.genesis();
  for (const o of w.orgs) w.chemicals.bury(o.structuralC + o.reduced, o.structuralN + o.reducedN, o.structuralP + o.reducedP);
  w.orgs = [];
  w.motes = [];
  w.detritus = [];
  w.plankton = [];
  w.nectar = [];
  w.spores = [];
  w.parcels = [];
  w.pili = [];
  w.pending = [];
  w.microbes.clear();
  w.setMode("laboratory");
  w.setProtocolLock(true);
  w.lightPower = 0;
  w.temperature.celsius = 37;
  w.temperature.surfaceC = 37;
  w.temperature.substrateC = 37;
  w.temperature.airC = 37;
  w.salt = 0.18;
  w.blood = newBlood();
  w.chemicals.addSubstanceUniform("glucose", glucose, w.geometry.volumeUl);
  w.chemicals.syncSolids(w.salt);
  syncHeld(w);
  w.resetWaterBook();
  w.markBooks();
}

/** A cell of the given form arrives (start of the run or influx). Its matter is booked as external input. */
export function addBloodCell(w: World, form: BloodForm, x?: number, y?: number): Organism | null {
  if (!w.blood || w.living() >= w.birthCap) return null;
  const sp = BLOOD_SPECIES[form];
  const born = w.inoculate(sp.genome, 0);
  const id = w.foundLineage(born.traits, 1, false, null, born.genes);
  const o = w.makeOrg(born.traits, id, 1, born.genes, born.domain, born.form);
  const p = x === undefined || y === undefined ? w.randomPoint(o.radius + 8) : { x, y };
  o.x = p.x;
  o.y = p.y;
  o.z = w.geometry.heightUm * (0.2 + simRandom() * 0.6);
  o.energy = 40;
  w.contain(o);
  w.orgs.push(o);
  const books = w.chemicals.books;
  books.carbonIn += o.structuralC + o.reduced;
  books.nitrogenIn += o.structuralN + o.reducedN;
  books.phosphorusIn += o.structuralP + o.reducedP;
  w.blood.books.supplied[form]++;
  return o;
}

export function countForm(w: World, form: BloodForm): number {
  let n = 0;
  for (const o of w.orgs) if (!o.dead && o.form === form) n++;
  return n;
}

function cellMass(w: World) {
  return w.geometry.volumeUl / CELLS;
}

function move(w: World, o: Organism, b: BloodState, dt: number) {
  const phagocyte = o.form !== "erythrocyte";
  let vx = 0;
  let vy = 0;
  if (phagocyte) {
    const foot = w.geometry.footprintRadiusWorld;
    const height = w.geometry.heightUm;
    const step = 14 + o.sense * 10;
    const hereUv = w.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
    const aheadUv = w.chemicals.coords(o.x + Math.cos(o.wander) * step, o.y + Math.sin(o.wander) * step, o.z, CX, CY, foot, height);
    const here = b.cyto.sample(hereUv.u, hereUv.v, hereUv.w);
    const ahead = b.cyto.sample(aheadUv.u, aheadUv.v, aheadUv.w);
    const gain = (ahead - here) / (here + ahead + 1e-12);
    if (gain > 0.02) {
      vx += Math.cos(o.wander) * (10 + 40 * gain) * (0.4 + o.speed);
      vy += Math.sin(o.wander) * (10 + 40 * gain) * (0.4 + o.speed);
    } else if (simRandom() < dt * 1.6) o.wander += (simRandom() - 0.5) * Math.PI * 1.4;
    else {
      vx += Math.cos(o.wander) * 6 * (0.4 + o.speed);
      vy += Math.sin(o.wander) * 6 * (0.4 + o.speed);
    }
  }
  const flow = w.flowAt(o.x, o.y);
  o.vx += (vx + flow.x * 0.6 - o.vx) * Math.min(1, dt * 3);
  o.vy += (vy + flow.y * 0.6 - o.vy) * Math.min(1, dt * 3);
  o.x += o.vx * dt + simGauss() * 0.9 * Math.sqrt(dt);
  o.y += o.vy * dt + simGauss() * 0.9 * Math.sqrt(dt);
  o.z = Math.min(w.geometry.heightUm, Math.max(0, o.z + simGauss() * 2 * Math.sqrt(dt)));
  o.age += dt;
  w.contain(o);
}

/** Glycolysis: glucose carbon returns to the solution as lactate carbon (DOC), the cell gets energy. Without glucose the cell starves. */
function glycolysis(w: World, o: Organism, dt: number) {
  const env = w.chemicals;
  const glucose = env.ensureLazy("glucose");
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const have = glucose.sample(uv.u, uv.v, uv.w);
  const want = GLUCOSE_NEED * dt * (o.form === "erythrocyte" ? 1 : 2);
  const got = Math.min(want, have * 0.5);
  if (got > 0) {
    glucose.addAt(uv.u, uv.v, uv.w, -got);
    env.doc.addAt(uv.u, uv.v, uv.w, got);
  }
  const fed = want > 0 ? got / want : 1;
  const upkeep = o.form === "neutrophil" ? 0.9 : 0.7;
  o.energy = Math.min(60, o.energy + (fed * 1.3 * upkeep - upkeep) * dt * 3);
}

/** Bound oxygen follows the local free oxygen (A039): loaded where it is high, released where it is low. Mass moves between field and cell. */
function carryOxygen(w: World, o: Organism, b: BloodState, dt: number) {
  const env = w.chemicals;
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const free = env.oxygen.sample(uv.u, uv.v, uv.w);
  const cell = cellMass(w);
  const target = (1.5 * cell * free) / (free + O2_HALF);
  const cur = b.bound.get(o.id) ?? 0;
  const delta = (target - cur) * Math.min(1, 0.9 * dt);
  if (delta > 0) {
    const take = Math.min(delta, free * 0.5 * cell);
    env.oxygen.addAt(uv.u, uv.v, uv.w, -take / cell);
    b.bound.set(o.id, cur + take);
  } else if (delta < 0) {
    env.oxygen.addAt(uv.u, uv.v, uv.w, -delta / cell);
    b.bound.set(o.id, cur + delta);
  }
}

function releaseOxygen(w: World, o: Organism, b: BloodState) {
  const held = b.bound.get(o.id);
  if (held === undefined) return;
  b.bound.delete(o.id);
  if (held <= 0) return;
  const env = w.chemicals;
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  env.oxygen.addAt(uv.u, uv.v, uv.w, held / cellMass(w));
}

const SELF_FORMS = new Set<string>(["erythrocyte", "macrophage", "neutrophil"]);
/** A041: any cell without a blood form is foreign. */
export function isForeign(o: Organism): boolean {
  return !o.dead && !(o.form && SELF_FORMS.has(o.form));
}

function phagocytose(w: World, o: Organism, b: BloodState, dt: number) {
  const reach = o.radius + 14 + o.sense * 18;
  let seen = 0;
  w.collect(o.x, o.y, reach, w.near);
  const rate = o.form === "neutrophil" ? 1.6 : 0.9;
  for (const n of w.near) {
    if (!isForeign(n)) continue;
    seen++;
    if (Math.hypot(n.x - o.x, n.y - o.y) > o.radius + n.radius) continue;
    if (simRandom() > Math.min(1, rate * dt)) continue;
    const c = Math.max(0, n.structuralC) + Math.max(0, n.reduced);
    const nn = Math.max(0, n.structuralN) + Math.max(0, n.reducedN);
    const p = Math.max(0, n.structuralP) + Math.max(0, n.reducedP);
    const keep = 0.55;
    o.reduced += c * keep;
    o.reducedN += nn * keep;
    o.reducedP += p * keep;
    w.chemicals.bury(c * (1 - keep), nn * (1 - keep), p * (1 - keep));
    n.structuralC = 0;
    n.structuralN = 0;
    n.structuralP = 0;
    n.reduced = 0;
    n.reducedN = 0;
    n.reducedP = 0;
    n.energy = 0;
    kill(w, n, false, "predation");
    o.energy = Math.min(60, o.energy + 6);
    b.books.engulfed++;
  }
  if (seen > 0 && o.form === "macrophage") emitCytokine(w, o, b, dt);
  const spill = Math.max(0, o.reduced - (o.structuralC * 0.6));
  if (spill > 0) {
    const share = spill / o.reduced;
    const n = o.reducedN * share;
    const p = o.reducedP * share;
    o.reduced -= spill;
    o.reducedN -= n;
    o.reducedP -= p;
    w.chemicals.bury(spill, n, p);
  }
}

/** The sender pays the carbon and nitrogen of the signal from its own reserve (A040); it is returned when the signal decays. */
function emitCytokine(w: World, o: Organism, b: BloodState, dt: number) {
  const c = Math.min(o.reduced * 0.04 * dt, o.reducedN / CYTOKINE_N);
  if (c <= 1e-15) return;
  o.reduced -= c;
  o.reducedN -= c * CYTOKINE_N;
  const uv = w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  b.cyto.addAt(uv.u, uv.v, uv.w, c);
  b.books.cytokineMadeC += c;
}

function decayCytokine(w: World, b: BloodState, dt: number) {
  const k = 1 - Math.exp(-CYTOKINE_DECAY * dt);
  const v = b.cyto.values;
  let lost = 0;
  for (let i = 0; i < v.length; i++) {
    const x = v[i] ?? 0;
    if (x <= 0) continue;
    const d = x * k;
    v[i] = x - d;
    lost += d;
  }
  if (lost > 0) {
    b.cyto.touch();
    w.chemicals.bury(lost, lost * CYTOKINE_N, 0);
    b.books.cytokineDecayedC += lost;
  }
}

/** Open-world influx (A038, counted as external input): erythrocytes keep their number, phagocytes arrive faster near cytokines. */
function supply(w: World, b: BloodState, dt: number) {
  if (w.flux.organismInput <= 0) return;
  b.supplyClock += dt;
  if (b.supplyClock < 2) return;
  b.supplyClock = 0;
  const cyto = cytokineTotal(b);
  if (countForm(w, "erythrocyte") < 12) addBloodCell(w, "erythrocyte");
  if (countForm(w, "macrophage") < 2) addBloodCell(w, "macrophage");
  if (countForm(w, "neutrophil") < 2 + Math.min(10, Math.floor(cyto / 4e-6))) addBloodCell(w, "neutrophil");
}

export function tickBlood(w: World, dt: number) {
  const b = w.blood;
  if (!b) return;
  for (const o of w.orgs) {
    if (o.dead || !isBloodForm(o.form)) continue;
    move(w, o, b, dt);
    glycolysis(w, o, dt);
    if (o.form === "erythrocyte") carryOxygen(w, o, b, dt);
    else phagocytose(w, o, b, dt);
    if (o.energy <= 0 || o.age > BLOOD_LIFESPAN[o.form as BloodForm]) {
      releaseOxygen(w, o, b);
      kill(w, o, false, o.energy <= 0 ? "starvation" : "age");
    }
  }
  if (cytokineTotal(b) > 0) {
    decayCytokine(w, b, dt);
    const spacing = (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx;
    b.cyto.diffuse(dt, spacing, undefined, Math.max(1, w.geometry.heightUm / GRID_NZ));
  }
  supply(w, b, dt);
  syncHeld(w);
}
