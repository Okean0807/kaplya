import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { simGauss, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { BLOOD_SPECIES, isBloodForm, isLymphForm, type BloodForm } from "../world/species22.ts";
import { kill } from "../world/reproduction.ts";
import { adaptiveMatter, coating, VIRUS_SIGNAL, newAdaptive, packAdaptive, phagocyteVigor, silenced, virusInSight, tickAdaptive, unpackAdaptive, type Adaptive, type AdaptivePack } from "./adaptive.ts";
import { newLeukemia, packLeukemia, supplyBrake, tickLeukemia, unpackLeukemia, type Leukemia, type LeukemiaPack } from "./leukemia.ts";
import { newDisease, oxygenFactor, packDisease, parasiteMatter, stepBacterium, stepParasites, stormDrain, unpackDisease, type Disease, type DiseasePack } from "./disease.ts";
import { appetite, beginClinic, clinicVigor, DART, heldStill, packClinic, stepCandida, tickClinic, tremble, unpackClinic, type Clinic, type ClinicPack } from "./clinic.ts";
import { allergyMatter, packAllergy, tickAllergy, unpackAllergy, type Allergy, type AllergyPack } from "./allergy.ts";
import { alarmGain, carryShare, engulfGain, guardSpeed, packTraits, plasmaPace, tickTraits, traitMatter, unpackTraits, type TraitPack, type Traits } from "./traits.ts";
import { CLUMP, clumpedCell, isStuck, packGroups, packWound, tickVessel, unpackGroups, unpackWound, type GroupPack, type GroupState, type WoundState } from "./vessel.ts";
import type { World } from "../world.ts";
import { PLASMA } from "./profile.ts";
import { lacks, shareLeft, sufferCuts, unarmed } from "../world/surgery.ts";

/**
 * Phase 22A: plasma world. Everything here runs only when `World.blood` exists, so the water drop is untouched.
 * Cells are representative: one model cell stands for `BLOOD_WEIGHT[form]` real ones (A036).
 */
export const BLOOD_WEIGHT: Record<BloodForm, number> = { erythrocyte: 20000, macrophage: 200, neutrophil: 500, bacterium: 1000, helper: 300, killer: 300, bcell: 300, blast: 600, candida: 200, platelet: 5000, mast: 100, plasmocyte: 300 };
/** Nitrogen share of the cytokine carbon (protein-like, same ratio as the cell body). */
export const CYTOKINE_N = 0.16;
export const CYTOKINE_DECAY = 0.06;
/** Model seconds of life (A037: time is compressed, each figure is labelled in the mode card). */
export const BLOOD_LIFESPAN: Record<BloodForm, number> = { erythrocyte: 900, macrophage: 600, neutrophil: 120, bacterium: 400, helper: 1200, killer: 900, bcell: 900, blast: 1500, candida: 1200, platelet: 600, mast: 1200, plasmocyte: 1500 };
/**
 * Phase 22C (A055). T helpers prime the phagocytes. `vigor` 0..1 follows the able helpers (adaptive.ts). At 0 (no helpers: the
 * depleted blood of 22B, or late helperVirus) a phagocyte crawls by the cytokine gradient and meets its prey by chance, exactly as in 22B.
 * At 1 it goes straight at a foreign cell it can see and swallows it at the rate below. A full phagocyte does not swallow more.
 */
export const PHAGOCYTE_SIGHT: Record<Phagocyte, number> = { macrophage: 130, neutrophil: 200 };
export const ENGULF_RATE: Record<Phagocyte, number> = { macrophage: 4, neutrophil: 7 };
const ENGULF_RATE_UNPRIMED: Record<Phagocyte, number> = { macrophage: 0.9, neutrophil: 1.6 };
export const ENGULF_LOAD = 6;
type Phagocyte = "macrophage" | "neutrophil";
/** Seconds to digest one swallowed cell. */
export const DIGEST_SECONDS = 12;
const CYTOKINE_DIFFUSION = 18;
const GLUCOSE_NEED = 0.00022;
const O2_HALF = 0.2;
/** One lactate (three carbons) comes with one proton. */
const LACTATE_ACID = 1 / 3;
const CELLS = 16 * 16 * GRID_NZ;

export type BloodBooks = {
  supplied: Partial<Record<BloodForm, number>>;
  engulfed: number;
  cytokineMadeC: number;
  cytokineDecayedC: number;
};

export type BloodState = {
  cyto: ScalarField;
  bound: Map<number, number>;
  /** Phase 22C: how many foreign cells a phagocyte is digesting now, by cell id. */
  load: Map<number, number>;
  supplyClock: number;
  books: BloodBooks;
  disease: Disease;
  adaptive: Adaptive;
  leukemia: Leukemia;
  /** Only after a touch of a tool of the clinic (A058). */
  clinic?: Clinic;
  /** Stage B2: tears of the vessel wall (A068) and the groups of a transfusion (A069); only after those tools. */
  wound?: WoundState;
  groups?: GroupState;
  /** Stage B3: pollen, the mast cells that have just burst and the cloud of histamine (A071); only after the pollen of the clinic. */
  allergy?: Allergy;
  /** Stage B4: the traits of this body (A073–A076); only for a drop that was started with one of them. */
  traits?: Traits;
};

export type BloodPack = {
  cyto: number[];
  bound: [number, number][];
  load?: [number, number][];
  supplyClock: number;
  books: BloodBooks;
  disease?: DiseasePack;
  adaptive?: AdaptivePack;
  leukemia?: LeukemiaPack;
  clinic?: ClinicPack;
  wound?: WoundState;
  groups?: GroupPack;
  allergy?: AllergyPack;
  traits?: TraitPack;
};

export function newBlood(): BloodState {
  return {
    cyto: new ScalarField(16, 16, GRID_NZ, 0, CYTOKINE_DIFFUSION),
    bound: new Map(),
    load: new Map(),
    supplyClock: 0,
    books: { supplied: { erythrocyte: 0, macrophage: 0, neutrophil: 0 }, engulfed: 0, cytokineMadeC: 0, cytokineDecayedC: 0 },
    disease: newDisease(),
    adaptive: newAdaptive(),
    leukemia: newLeukemia(),
  };
}

export function packBlood(b: BloodState): BloodPack {
  return { cyto: Array.from(b.cyto.values), bound: [...b.bound.entries()], ...(b.load.size > 0 ? { load: [...b.load.entries()] } : {}), supplyClock: b.supplyClock, books: structuredClone(b.books), ...(b.disease.active ? { disease: packDisease(b.disease) } : {}), ...(b.adaptive.active ? { adaptive: packAdaptive(b.adaptive) } : {}), ...(b.leukemia.active ? { leukemia: packLeukemia(b.leukemia) } : {}), ...(b.clinic ? { clinic: packClinic(b.clinic) } : {}), ...(b.wound ? { wound: packWound(b.wound) } : {}), ...(b.groups ? { groups: packGroups(b.groups) } : {}), ...(b.allergy ? { allergy: packAllergy(b.allergy) } : {}), ...(b.traits ? { traits: packTraits(b.traits) } : {}) };
}

export function unpackBlood(raw: Partial<BloodPack> | undefined): BloodState {
  const b = newBlood();
  if (!raw || typeof raw !== "object") return b;
  if (Array.isArray(raw.cyto) && raw.cyto.length === b.cyto.values.length) for (let i = 0; i < raw.cyto.length; i++) b.cyto.values[i] = Number(raw.cyto[i]) || 0;
  if (Array.isArray(raw.bound)) for (const [id, v] of raw.bound) b.bound.set(id, Number(v) || 0);
  if (Array.isArray(raw.load)) for (const [id, v] of raw.load) b.load.set(id, Number(v) || 0);
  if (typeof raw.supplyClock === "number") b.supplyClock = raw.supplyClock;
  if (raw.books && typeof raw.books === "object") b.books = { ...b.books, ...raw.books, supplied: { ...b.books.supplied, ...raw.books.supplied } };
  if (raw.disease) b.disease = unpackDisease(raw.disease);
  if (raw.adaptive) b.adaptive = unpackAdaptive(raw.adaptive);
  if (raw.leukemia) b.leukemia = unpackLeukemia(raw.leukemia);
  if (raw.clinic && typeof raw.clinic === "object") b.clinic = unpackClinic(raw.clinic);
  if (raw.wound && typeof raw.wound === "object") b.wound = unpackWound(raw.wound);
  if (raw.groups && typeof raw.groups === "object") b.groups = unpackGroups(raw.groups);
  if (raw.allergy && typeof raw.allergy === "object") b.allergy = unpackAllergy(raw.allergy);
  if (raw.traits && typeof raw.traits === "object") b.traits = unpackTraits(raw.traits);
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
  const par = parasiteMatter(b.disease);
  const ab = adaptiveMatter(b.adaptive);
  const al = allergyMatter(b.allergy);
  const tr = traitMatter(b.traits);
  env.heldC = c + par.c + ab.c + al.c + tr.c;
  env.heldN = c * CYTOKINE_N + par.n + ab.n + al.n + tr.n;
  env.heldO = o;
}

/** Switch a fresh world to plasma: 37 °C, no light, a closed drop with glucose. Cells are added by the caller. */
export function enableBlood(w: World, glucose: number = PLASMA.glucose, salt: number = PLASMA.salt) {
  w.genesis();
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
  w.lightPower = PLASMA.light;
  w.temperature.celsius = PLASMA.temperatureC;
  w.temperature.surfaceC = PLASMA.temperatureC;
  w.temperature.substrateC = PLASMA.temperatureC;
  w.temperature.airC = PLASMA.temperatureC;
  w.salt = salt;
  // The pond that genesis made is gone with its dead matter; the books start after this, at markBooks.
  w.chemicals.detritusC = 0;
  w.chemicals.detritusN = 0;
  w.chemicals.detritusP = 0;
  w.chemicals.carbonDioxide.scaleToMean(PLASMA.carbonDioxide);
  w.blood = newBlood();
  w.chemicals.addSubstanceUniform("glucose", glucose, w.geometry.volumeUl);
  w.chemicals.syncSolids(w.salt);
  w.chemicals.refreshPH(PLASMA.alkalinity);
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
  w.blood.books.supplied[form] = (w.blood.books.supplied[form] ?? 0) + 1;
  return o;
}

export function countForm(w: World, form: BloodForm): number {
  let n = 0;
  for (const o of w.orgs) if (!o.dead && o.form === form) n++;
  return n;
}

/** Take at most half of what the grid cell holds (concentration units). Never drives a cell negative. */
export function takeAt(field: ScalarField, u: number, v: number, w: number, want: number): number {
  if (want <= 0) return 0;
  const i = Math.min(field.nx - 1, Math.max(0, Math.floor(u * field.nx)));
  const j = Math.min(field.ny - 1, Math.max(0, Math.floor(v * field.ny)));
  const k = Math.min(field.nz - 1, Math.max(0, Math.floor(w * field.nz)));
  const got = Math.min(want, field.get(i, j, k) * 0.5);
  if (got > 0) field.addAt(u, v, w, -got);
  return got;
}

function cellMass(w: World) {
  return w.geometry.volumeUl / CELLS;
}

/** The closest foreign cell a phagocyte can see, or null. Uses the spatial index, never a pass over all cells. */
function nearestForeign(w: World, o: Organism, sight: number): Organism | null {
  w.collect(o.x, o.y, sight, w.near);
  let best: Organism | null = null;
  let bestD = Infinity;
  for (const n of w.near) {
    if (!isForeign(n) && !clumpedCell(w.blood!, n)) continue;
    const d = Math.hypot(n.x - o.x, n.y - o.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/** Pull of the flagella (A057), world units per second of the model: a constant and a share that follows the speed gene. */
const SWIM_BASE = 30;
const SWIM_GENE = 150;
/** Turns per second: between two of them the bacterium runs straight. */
const TUMBLE_RATE = 0.9;
const WALL_MARGIN = 14;

/** A bacterium runs and tumbles. It turns away from the edge of the drop; without its motor it only drifts. */
function swim(w: World, o: Organism, dt: number) {
  const motor = o.lost && lacks(o, "motor") ? 0 : o.cuts ? shareLeft(o, "motor") : 1;
  if (!w.contains(o.x, o.y, WALL_MARGIN + o.radius)) o.wander = Math.atan2(CY - o.y, CX - o.x) + (simRandom() - 0.5) * 1.6;
  else if (simRandom() < TUMBLE_RATE * dt) o.wander += (simRandom() - 0.5) * Math.PI * 1.5;
  else o.wander += simGauss() * 0.35 * Math.sqrt(dt);
  // a hungry one is slower
  const push = (SWIM_BASE + SWIM_GENE * o.speed) * motor * (0.4 + 0.6 * Math.min(1, Math.max(0, o.energy) / 12)) * (w.blood?.clinic ? DART : 1);
  const flow = w.flowAt(o.x, o.y);
  o.vx += (Math.cos(o.wander) * push + flow.x * 0.6 - o.vx) * Math.min(1, dt * 5);
  o.vy += (Math.sin(o.wander) * push + flow.y * 0.6 - o.vy) * Math.min(1, dt * 5);
  if (motor > 0) o.angle += Math.atan2(Math.sin(o.wander - o.angle), Math.cos(o.wander - o.angle)) * Math.min(1, dt * 7);
  o.x += o.vx * dt + simGauss() * 0.9 * Math.sqrt(dt);
  o.y += o.vy * dt + simGauss() * 0.9 * Math.sqrt(dt);
  o.z = Math.min(w.geometry.heightUm, Math.max(0, o.z + simGauss() * 3 * Math.sqrt(dt)));
  o.age += dt;
  w.contain(o);
}

function move(w: World, o: Organism, b: BloodState, dt: number, vigor: number) {
  if (b.clinic && heldStill(w, b.clinic, o, dt)) return;
  // a cell of a clump does not drift
  if (b.groups?.stuck.get(o.id)) return tremble(w, o, dt);
  if (o.form === "bacterium") return swim(w, o, dt * (b.clinic?.tags.has(o.id) ? 0.5 : 1));
  const crawls = o.form === "macrophage" || o.form === "neutrophil" || isLymphForm(o.form);
  let vx = 0;
  let vy = 0;
  if (crawls) {
    const prey = vigor > 0 && !isLymphForm(o.form) ? nearestForeign(w, o, PHAGOCYTE_SIGHT[o.form as Phagocyte] * vigor) : null;
    if (prey) {
      const dx = prey.x - o.x;
      const dy = prey.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const push = (34 + 46 * o.speed) * ((b.load.get(o.id) ?? 0) >= ENGULF_LOAD ? 0.35 : 1);
      o.vx += ((dx / d) * push - o.vx) * Math.min(1, dt * 4);
      o.vy += ((dy / d) * push - o.vy) * Math.min(1, dt * 4);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.age += dt;
      w.contain(o);
      return;
    }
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

/** A cell gives acid to its grid cell (concentration units); the reagent book counts it as input, like a pipette dose. */
export function releaseAcid(w: World, uv: { u: number; v: number; w: number }, amount: number) {
  if (amount <= 0) return;
  const env = w.chemicals;
  env.ensureLazy("acid").addAt(uv.u, uv.v, uv.w, amount);
  env.lazy!.reagentBooks.acidIn += amount * cellMass(w);
}

/** Glycolysis: glucose carbon returns to the solution as lactate carbon (DOC) with its proton (acid field), the cell gets energy. Without glucose the cell starves. */
function glycolysis(w: World, o: Organism, dt: number) {
  const env = w.chemicals;
  const glucose = env.ensureLazy("glucose");
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const want = GLUCOSE_NEED * dt * (o.form === "erythrocyte" ? 1 : 2);
  const got = takeAt(glucose, uv.u, uv.v, uv.w, want);
  if (got > 0) {
    env.doc.addAt(uv.u, uv.v, uv.w, got);
    releaseAcid(w, uv, got * LACTATE_ACID);
  }
  const fed = want > 0 ? got / want : 1;
  const upkeep = o.form === "neutrophil" ? 0.9 : 0.7;
  o.energy = Math.min(60, o.energy + (fed * 1.3 * upkeep * (o.lost || o.cuts ? shareLeft(o, "power") : 1) - upkeep) * dt * 3);
}

/** What a sound red cell takes at this level of free oxygen (A039): the measure of the reading of the transfusion. */
export const oxygenLoad = (w: World, free: number) => (1.5 * cellMass(w) * free) / (free + O2_HALF);

/** Bound oxygen follows the local free oxygen (A039): loaded where it is high, released where it is low. Mass moves between field and cell. */
function carryOxygen(w: World, o: Organism, b: BloodState, dt: number) {
  const env = w.chemicals;
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const free = env.oxygen.sample(uv.u, uv.v, uv.w);
  const cell = cellMass(w);
  const whole = (o.lost && lacks(o, "carrier")) || isStuck(b, o.id) ? 0 : (1.5 * cell * free * oxygenFactor(b, o.id) * carryShare(b, o.id)) / (free + O2_HALF);
  const target = o.cuts ? whole * shareLeft(o, "carrier") : whole;
  const cur = b.bound.get(o.id) ?? 0;
  const delta = (target - cur) * Math.min(1, 0.9 * dt);
  if (delta > 0) {
    const take = takeAt(env.oxygen, uv.u, uv.v, uv.w, delta / cell) * cell;
    b.bound.set(o.id, cur + take);
  } else if (delta < 0) {
    env.oxygen.addAt(uv.u, uv.v, uv.w, -delta / cell);
    b.bound.set(o.id, cur + delta);
  }
}

/** A cell killed outside this module (UV, a lab tool) must not keep oxygen that nobody can use. */
function releaseOrphans(w: World, b: BloodState) {
  if (b.bound.size === 0 && b.load.size === 0) return;
  const alive = new Set<number>();
  for (const o of w.orgs) if (!o.dead) alive.add(o.id);
  for (const id of b.load.keys()) if (!alive.has(id)) b.load.delete(id);
  for (const [id, held] of b.bound) {
    if (alive.has(id)) continue;
    b.bound.delete(id);
    if (held > 0) w.chemicals.oxygen.addUniform(held / Math.max(1e-6, w.geometry.volumeUl));
  }
}

/** In a hypotonic solution an erythrocyte swells and bursts (A038). It has no wall and no pump in the model. */
function swell(w: World, o: Organism, dt: number) {
  const env = w.chemicals;
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const lack = 1 - env.dissolvedSolids.sample(uv.u, uv.v, uv.w) / PLASMA.hypotonic;
  o.osmoticHurt = Math.max(0, o.osmoticHurt + (lack > 0 ? lack * 0.12 : -0.05) * dt);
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

const SELF_FORMS = new Set<string>(["erythrocyte", "macrophage", "neutrophil", "helper", "killer", "bcell", "blast", "platelet", "mast", "plasmocyte"]);
/** A041: any cell without a blood form is foreign. */
export function isForeign(o: Organism): boolean {
  return !o.dead && !(o.form && SELF_FORMS.has(o.form));
}

/** Returns true when a macrophage has an antigen in sight and can show it to the lymphocytes (A047). */
function phagocytose(w: World, o: Organism, b: BloodState, dt: number, vigor: number): boolean {
  const kind = o.form as Phagocyte;
  const crawl = o.radius + 14 + o.sense * 18;
  const sight = Math.max(crawl, PHAGOCYTE_SIGHT[kind] * vigor);
  let load = Math.max(0, (b.load.get(o.id) ?? 0) - dt / DIGEST_SECONDS);
  let seen = 0;
  w.collect(o.x, o.y, sight, w.near);
  const rate = ENGULF_RATE_UNPRIMED[kind] + (ENGULF_RATE[kind] - ENGULF_RATE_UNPRIMED[kind]) * vigor;
  const coated = coating(w, b, o);
  for (const n of w.near) {
    const stuck = clumpedCell(b, n);
    if (!isForeign(n) && !stuck) continue;
    // a clumped red cell is no antigen to show: the alarm of a wrong group comes from the clump itself (A070)
    if (!stuck) seen++;
    if (Math.hypot(n.x - o.x, n.y - o.y) > o.radius + n.radius) continue;
    if (o.lost && unarmed(o)) continue;
    if (load >= ENGULF_LOAD || simRandom() > Math.min(1, rate * coated * engulfGain(b) * (o.cuts ? shareLeft(o, "feeder") * shareLeft(o, "weapon") : 1) * (b.clinic ? appetite(b.clinic, n) : 1) * (stuck ? CLUMP.engulf : 1) * dt)) continue;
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
    if (vigor > 0) load++;
    o.energy = Math.min(60, o.energy + 6);
    b.books.engulfed++;
  }
  if (load > 0) b.load.set(o.id, load);
  else b.load.delete(o.id);
  let shows = false;
  if (o.form === "macrophage" && !silenced(b, o)) {
    const virus = seen === 0 && virusInSight(w, o, b, sight);
    shows = seen > 0 || virus;
    if (shows) emitCytokine(w, o, b, virus ? dt * VIRUS_SIGNAL : dt);
  }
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
  return shows;
}

/** The sender pays the carbon and nitrogen of the signal from its own reserve (A040); it is returned when the signal decays. */
function emitCytokine(w: World, o: Organism, b: BloodState, dt: number) {
  releaseCytokine(w, o, b, o.reduced * 0.04 * alarmGain(b) * dt);
}

/** Move `amount` of carbon (with its nitrogen) from the reserve of the cell into the cytokine field. */
export function releaseCytokine(w: World, o: Organism, b: BloodState, amount: number) {
  const c = Math.min(amount, o.reduced, o.reducedN / CYTOKINE_N);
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
  const { doc, ammonium } = w.chemicals;
  const cell = cellMass(w);
  let lost = 0;
  for (let i = 0; i < v.length; i++) {
    const x = v[i] ?? 0;
    if (x <= 0) continue;
    const d = x * k;
    v[i] = x - d;
    doc.values[i] = (doc.values[i] ?? 0) + d / cell;
    ammonium.values[i] = (ammonium.values[i] ?? 0) + (d * CYTOKINE_N) / cell;
    lost += d;
  }
  if (lost > 0) {
    b.cyto.touch();
    doc.touch();
    ammonium.touch();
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
  if (countForm(w, "neutrophil") < 2 + Math.min(10, Math.floor((cyto / 4e-6) * supplyBrake(b.leukemia)))) addBloodCell(w, "neutrophil");
}

export function tickBlood(w: World, dt: number) {
  for (const _ of bloodParts(w, dt));
}

/** The blood part of a step; it may rest after every cell. */
export function* bloodParts(w: World, dt: number): Generator<void, void> {
  const b = w.blood;
  if (!b) return;
  if (b.clinic) beginClinic(w, b.clinic);
  const primed = phagocyteVigor(w, b);
  const vigor = b.clinic ? clinicVigor(b.clinic, primed) : primed;
  // thick plasma slows every cell, over-eager guards are faster (A074, A076); 1 in a drop without traits
  const flowing = plasmaPace(b);
  const eager = guardSpeed(b);
  let showing = 0;
  for (const o of w.orgs) {
    if (o.dead || !isBloodForm(o.form)) continue;
    const pace = o.form === "macrophage" || o.form === "neutrophil" || o.form === "killer" ? flowing * eager : flowing;
    const x = o.x;
    const y = o.y;
    move(w, o, b, dt, vigor);
    if (pace !== 1) {
      o.x = x + (o.x - x) * pace;
      o.y = y + (o.y - y) * pace;
      w.contain(o);
    }
    if (o.form === "bacterium") stepBacterium(w, o, b, dt);
    else if (o.form === "candida") stepCandida(w, o, b, dt);
    else if (o.form !== "blast") glycolysis(w, o, dt);
    if (o.form === "erythrocyte") {
      carryOxygen(w, o, b, dt);
      swell(w, o, dt);
    } else if (o.form === "macrophage" || o.form === "neutrophil") {
      if (phagocytose(w, o, b, dt, vigor)) showing++;
    }
    if (o.lost || o.cuts) sufferCuts(w, o, dt);
    const burst = o.osmoticHurt > 1;
    if (burst || o.energy <= 0 || o.age > BLOOD_LIFESPAN[o.form]) {
      releaseOxygen(w, o, b);
      kill(w, o, burst, burst ? "osmoticStress" : o.energy <= 0 ? "starvation" : "age");
    }
    yield;
  }
  if (cytokineTotal(b) > 0) {
    decayCytokine(w, b, dt);
    const spacing = (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx;
    b.cyto.diffuse(dt, spacing, undefined, Math.max(1, w.geometry.heightUm / GRID_NZ));
  }
  if (b.clinic) tickClinic(w, b, dt);
  tickVessel(w, b, dt);
  tickAllergy(w, b, dt);
  tickTraits(w, b, dt);
  tickAdaptive(w, b, dt, showing);
  tickLeukemia(w, b, dt);
  stepParasites(w, b, dt);
  // the clinic has a softer storm of its own (`wear`)
  if (!b.clinic) stormDrain(w, b, dt);
  supply(w, b, dt);
  releaseOrphans(w, b);
  syncHeld(w);
}
