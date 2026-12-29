import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { phFactor } from "../chemistry/rates.ts";
import { metabolismScale } from "../microbial/dormancy.ts";
import { simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { kill } from "../world/reproduction.ts";
import { isLymphForm } from "../world/species22.ts";
import type { World } from "../world.ts";
import type { Lymph } from "./adaptive.ts";
import { addBloodCell, releaseAcid, releaseCytokine, takeAt, type BloodState } from "./blood.ts";
import { blastRoom, SOUR, SOUREST, blastPace } from "./clinic.ts";
import { splitCell, takeNutrients, type TreatLevel } from "./disease.ts";
import { barren, lacks, shareLeft, unarmed } from "../world/surgery.ts";

/**
 * Phase 22D: blasts of leukaemia and two kinds of treatment (chemotherapy, CAR-T / BiTE).
 * In a body leukaemia begins in the bone marrow; the drop shows only how blasts behave, compete and answer treatment.
 * Phenomenology only (docs/05-dev-rules.md §12): shares, rates and levels, no genetics of the tumour.
 * Treatment is a level 0..3 (none / weak / medium / strong), a teaching model, not medical advice.
 */
export type Blast = { marker: number; shield: number; stem: boolean };
export type LeukemiaBooks = {
  born: number;
  escaped: number;
  lysed: number;
  chemoIn: number;
  chemoDecayed: number;
  chemoDeaths: number;
  bystanders: number;
  woken: number;
  crsC: number;
  acidMade: number;
};

export type Leukemia = {
  active: boolean;
  blasts: Map<number, Blast>;
  /** Unrepaired strand breaks by cell id, 0..1. */
  damage: Map<number, number>;
  chemo: ScalarField | null;
  carT: TreatLevel;
  books: LeukemiaBooks;
};

export type LeukemiaPack = { blasts: [number, Blast][]; damage: [number, number][]; chemo?: number[]; carT: TreatLevel; books: LeukemiaBooks };

/** Share of its body carbon a blast takes per second: about twice as fast as a plasma bacterium (A048). */
const BLAST_GROWTH = 0.045;
/** A waking stem blast is still slower than the others. Under the drug it rests as a persister (A016). */
const STEM_AWAKE = 0.5;
/** Drug level below which a resting stem blast wakes: that is the relapse (A050). */
const CHEMO_WAKE = 0.05;
/** Glucose a blast burns per second; most of it goes to lactate even with oxygen, one proton for three carbons (A048). */
const BLAST_GLUCOSE = 0.004;
const FERMENT_SHARE = 0.85;
const LACTATE_ACID = 1 / 3;
/** Chance that a dividing blast loses its marker: antigen escape (A049). */
export const ESCAPE_CHANCE = 0.03;
export const SHIELD = 0.3;
/** Drug level at which strand breaks run at half of their full rate (A050). */
const CHEMO_HALF = 0.4;
export const CHEMO_DOSE: Record<TreatLevel, number> = { 0: 0, 1: 0.5, 2: 1.2, 3: 3 };
const CHEMO_DECAY = 0.01;
const CHEMO_DIFFUSION = 12;
/** Damage per second at full division and a saturating dose, and its repair; at 1 the cell dies (A050). */
const DAMAGE_RATE = 0.2;
const REPAIR_RATE = 0.006;
/** Division of a healthy lymphocyte against a blast: activated and resting (A050). */
const ACTIVE_DIVISION = 0.78;
const RESTING_DIVISION = 0.05;
/** Chance per second that a guided killer lyses a marked blast it touches (A051). */
export const CART_RATE: Record<TreatLevel, number> = { 0: 0, 1: 0.3, 2: 0.8, 3: 1.6 };
/** Share of the reserve of the lysed blast that leaves as cytokine: the release syndrome (A051). */
const CRS_SHARE = 0.3;
const CART_SIGHT = 110;
/** Below this pH the killers slow down. Plasma is held in a narrow range, so a shift counts four times as much as for a pond microbe (A048). */
const KILLER_PH_LOW = 7.35;
const KILLER_PH_GAIN = 4;
const CELLS = 16 * 16 * GRID_NZ;

export function newLeukemia(): Leukemia {
  return {
    active: false,
    blasts: new Map(),
    damage: new Map(),
    chemo: null,
    carT: 0,
    books: { born: 0, escaped: 0, lysed: 0, chemoIn: 0, chemoDecayed: 0, chemoDeaths: 0, bystanders: 0, woken: 0, crsC: 0, acidMade: 0 },
  };
}

export function packLeukemia(l: Leukemia): LeukemiaPack {
  return {
    blasts: [...l.blasts.entries()].map(([k, v]) => [k, { ...v }]),
    damage: [...l.damage.entries()],
    ...(l.chemo ? { chemo: Array.from(l.chemo.values) } : {}),
    carT: l.carT,
    books: { ...l.books },
  };
}

export function unpackLeukemia(raw: Partial<LeukemiaPack> | undefined): Leukemia {
  const l = newLeukemia();
  if (!raw || typeof raw !== "object") return l;
  l.active = true;
  if (Array.isArray(raw.blasts)) for (const [id, v] of raw.blasts) l.blasts.set(id, { ...v });
  if (Array.isArray(raw.damage)) for (const [id, v] of raw.damage) l.damage.set(id, Number(v) || 0);
  if (Array.isArray(raw.chemo)) {
    const f = newChemoField();
    for (let i = 0; i < Math.min(raw.chemo.length, f.values.length); i++) f.values[i] = Number(raw.chemo[i]) || 0;
    l.chemo = f;
  }
  if (raw.carT !== undefined) l.carT = clampLevel(raw.carT);
  if (raw.books) l.books = { ...l.books, ...raw.books };
  return l;
}

function clampLevel(v: number): TreatLevel {
  return (v >= 3 ? 3 : v >= 2 ? 2 : v >= 1 ? 1 : 0) as TreatLevel;
}

function newChemoField() {
  return new ScalarField(16, 16, GRID_NZ, 0, CHEMO_DIFFUSION);
}

function gridUv(w: World, o: Organism) {
  return w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
}

/** Rate of a killer at this pH, through the common phFactor (A048). */
export function killerPh(pH: number): number {
  return pH >= KILLER_PH_LOW ? 1 : phFactor(KILLER_PH_LOW - (KILLER_PH_LOW - pH) * KILLER_PH_GAIN, KILLER_PH_LOW);
}

export function chemoTotal(l: Leukemia): number {
  let sum = 0;
  if (l.chemo) for (let i = 0; i < l.chemo.values.length; i++) sum += l.chemo.values[i] ?? 0;
  return sum;
}

/** One course of the drug, as a level. The field holds shares of the dose (their sum is the dose); the drug carries no C, N or P. */
export function giveChemo(w: World, level: TreatLevel) {
  const l = w.blood?.leukemia;
  if (!l) return;
  l.active = true;
  const dose = CHEMO_DOSE[clampLevel(level)];
  if (dose <= 0) return;
  if (!l.chemo) l.chemo = newChemoField();
  l.chemo.addUniform(dose / CELLS);
  l.books.chemoIn += dose;
}

export function setCarT(w: World, level: TreatLevel) {
  const l = w.blood?.leukemia;
  if (!l) return;
  l.active = true;
  l.carT = clampLevel(level);
}

/** `count` blasts arrive; the first `stem` of them are the slow stem blasts. */
export function seedBlasts(w: World, count: number, stem = 1): number {
  const l = w.blood?.leukemia;
  if (!l) return 0;
  l.active = true;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const o = addBloodCell(w, "blast");
    if (!o) break;
    l.blasts.set(o.id, { marker: 1, shield: SHIELD, stem: n < stem });
    n++;
  }
  return n;
}

export function countBlasts(w: World, stem?: boolean): number {
  const l = w.blood?.leukemia;
  if (!l) return 0;
  let n = 0;
  for (const o of w.orgs) {
    const st = o.dead ? undefined : l.blasts.get(o.id);
    if (st && (stem === undefined || st.stem === stem)) n++;
  }
  return n;
}

function chemoAt(w: World, l: Leukemia, o: Organism): number {
  if (!l.chemo) return 0;
  const uv = gridUv(w, o);
  return Math.max(0, l.chemo.sample(uv.u, uv.v, uv.w)) * CELLS;
}

/**
 * Strand breaks grow with the drug and with how fast the cell divides, so a resting stem blast is nearly spared (A050).
 * Healthy cells that divide fast pay the same price.
 */
function strandBreaks(w: World, l: Leukemia, o: Organism, division: number, dt: number) {
  const here = chemoAt(w, l, o);
  if (here <= 0 && !l.damage.has(o.id)) return;
  const d = (l.damage.get(o.id) ?? 0) + (DAMAGE_RATE * division * (here / (here + CHEMO_HALF)) - REPAIR_RATE) * dt;
  if (d <= 0) l.damage.delete(o.id);
  else if (d < 1) l.damage.set(o.id, d);
  else {
    if (l.blasts.delete(o.id)) l.books.chemoDeaths++;
    else l.books.bystanders++;
    l.damage.delete(o.id);
    kill(w, o, false, "age");
  }
}

/** The blast burns glucose mostly to lactate even with oxygen, and the proton of the lactate lowers the pH (A048). */
function warburg(w: World, o: Organism, l: Leukemia, scale: number, dt: number, soured: boolean) {
  const env = w.chemicals;
  const uv = gridUv(w, o);
  const want = BLAST_GLUCOSE * scale * dt;
  const got = takeAt(env.ensureLazy("glucose"), uv.u, uv.v, uv.w, want);
  if (got > 0) {
    env.doc.addAt(uv.u, uv.v, uv.w, got);
    const acid = soured || (o.lost && lacks(o, "acid")) ? 0 : got * FERMENT_SHARE * LACTATE_ACID * (w.blood!.clinic ? SOUR : 1);
    releaseAcid(w, uv, acid);
    l.books.acidMade += (acid * w.geometry.volumeUl) / CELLS;
  }
  o.energy = Math.min(60, o.energy + ((want > 0 ? got / want : 1) * 1.6 * (o.lost || o.cuts ? shareLeft(o, "power") : 1) - 0.8) * scale * dt * 3);
}

/** A blast builds its body from the solution and divides with no brake but `birthCap` and food (A048). */
function grow(w: World, o: Organism, b: BloodState, l: Leukemia, st: Blast, scale: number, dt: number) {
  if ((o.lost && barren(o)) || !blastRoom(b.clinic, l.blasts.size)) return;
  const cap = w.geometry.volumeUl / CELLS;
  const c = takeNutrients(w.chemicals, gridUv(w, o), (BLAST_GROWTH * scale * dt * o.structuralC * (o.cuts ? shareLeft(o, "builder") : 1)) / cap) * cap;
  o.reduced += c;
  o.reducedN += c * 0.16;
  o.reducedP += c * 0.03;
  if (o.reduced < o.structuralC || o.reducedN < o.structuralN || o.reducedP < o.structuralP || o.energy <= 8) return;
  const child = splitCell(w, o);
  if (!child) return;
  // A stem blast keeps itself and gives an ordinary daughter: from one that survives the whole population comes back (A050).
  const escaped = st.marker > 0 && simRandom() < ESCAPE_CHANCE;
  l.blasts.set(child.id, { marker: escaped ? 0 : st.marker, shield: st.shield, stem: false });
  if (escaped) l.books.escaped++;
  l.books.born++;
}

/** CAR-T / BiTE: a killer goes to the nearest blast with a marker and lyses it past its shield, as fast as the pH there allows (A051). */
function cartStrike(w: World, o: Organism, b: BloodState, dt: number) {
  const l = b.leukemia;
  if (l.carT === 0 || l.blasts.size === 0 || (o.lost && unarmed(o))) return;
  w.collect(o.x, o.y, CART_SIGHT, w.near);
  let target: Organism | null = null;
  let best: Blast | null = null;
  let bestD = Infinity;
  for (const n of w.near) {
    const st = n.dead ? undefined : l.blasts.get(n.id);
    if (!st || st.marker <= 0) continue;
    const d = Math.hypot(n.x - o.x, n.y - o.y);
    if (d >= bestD) continue;
    bestD = d;
    target = n;
    best = st;
  }
  if (!target || !best) return;
  const pull = (30 + 40 * o.speed) / (bestD || 1);
  o.vx += ((target.x - o.x) * pull - o.vx) * Math.min(1, dt * 4);
  o.vy += ((target.y - o.y) * pull - o.vy) * Math.min(1, dt * 4);
  if (bestD > o.radius + target.radius + 2) return;
  const uv = gridUv(w, o);
  const pace = killerPh(w.chemicals.sampleAt(uv.u, uv.v, uv.w).pH);
  if (simRandom() >= CART_RATE[l.carT] * best.marker * (1 - best.shield) * pace * dt) return;
  const before = b.books.cytokineMadeC;
  releaseCytokine(w, target, b, target.reduced * CRS_SHARE);
  l.books.crsC += b.books.cytokineMadeC - before;
  l.blasts.delete(target.id);
  l.damage.delete(target.id);
  kill(w, target, true, "predation");
  l.books.lysed++;
}

function stepChemo(w: World, l: Leukemia, dt: number) {
  const f = l.chemo;
  if (!f) return;
  const k = 1 - Math.exp(-CHEMO_DECAY * dt);
  let lost = 0;
  for (let i = 0; i < f.values.length; i++) {
    const d = (f.values[i] ?? 0) * k;
    f.values[i] = (f.values[i] ?? 0) - d;
    lost += d;
  }
  f.touch();
  l.books.chemoDecayed += lost;
  f.diffuse(dt, (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx, undefined, Math.max(1, w.geometry.heightUm / GRID_NZ));
}

function lymphDivision(st: Lymph | undefined): number {
  return st?.state === "activated" ? ACTIVE_DIVISION : RESTING_DIVISION;
}

/** Under the drug a stem blast rests as a persister; when the drug is nearly gone it wakes and divides again (A016, A050). */
function stemScale(w: World, o: Organism, l: Leukemia): number {
  const rests = chemoAt(w, l, o) > CHEMO_WAKE;
  if (o.physio === "persister" && !rests) l.books.woken++;
  o.physio = rests ? "persister" : "active";
  return rests ? metabolismScale("persister") : STEM_AWAKE;
}

export function tickLeukemia(w: World, b: BloodState, dt: number) {
  const l = b.leukemia;
  if (!l.active) return;
  const cells = w.orgs.filter((o) => !o.dead);
  // A067: the sandbox plasma has a floor of its own, read once a step
  const soured = b.clinic !== undefined && w.chemicals.pHMean() <= SOUREST;
  for (const o of cells) {
    if (o.dead) continue;
    const st = l.blasts.get(o.id);
    if (st) {
      const scale = st.stem ? stemScale(w, o, l) : 1;
      const pace = blastPace(b.clinic);
      warburg(w, o, l, scale, dt * pace, soured);
      grow(w, o, b, l, st, scale, dt * pace);
      strandBreaks(w, l, o, scale, dt);
    } else if (isLymphForm(o.form)) {
      if (o.form === "killer") cartStrike(w, o, b, dt);
      strandBreaks(w, l, o, lymphDivision(b.adaptive.lymph.get(o.id)), dt);
    }
  }
  stepChemo(w, l, dt);
  const alive = new Set<number>();
  for (const o of w.orgs) if (!o.dead) alive.add(o.id);
  for (const id of [...l.blasts.keys()]) if (!alive.has(id)) l.blasts.delete(id);
  for (const id of [...l.damage.keys()]) if (!alive.has(id)) l.damage.delete(id);
}

/** Chemotherapy also holds back the supply of neutrophils: neutropenia (A050). Exactly 1 without the drug. */
export function supplyBrake(l: Leukemia): number {
  return l.chemo ? CHEMO_HALF / (CHEMO_HALF + chemoTotal(l)) : 1;
}
