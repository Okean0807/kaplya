import { simGauss, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { BLOOD_SPECIES, isBloodForm } from "../world/species22.ts";
import { kill } from "../world/reproduction.ts";
import type { World } from "../world.ts";
import { germRoom, inheritResistance, PACE } from "./clinic.ts";
import { parasitePace } from "./traits.ts";
import { addBloodCell, countForm, cytokineTotal, releaseAcid, takeAt, type BloodState } from "./blood.ts";

/**
 * Phase 22B: sepsis (bacteria in plasma) and malaria (a parasite inside erythrocytes, by stages).
 * Phenomenology only (docs/05-dev-rules.md §12): counts, cytokines, oxygen and acid. Treatment is a level 0..3 (none / weak / medium / strong),
 * a teaching model, not medical advice.
 */
export type TreatLevel = 0 | 1 | 2 | 3;
/** Share of bacterial growth that the antibiotic removes (A044, bacteriostatic: it stops growth, it does not kill). */
export const ANTIBIOTIC_EFFECT: Record<TreatLevel, number> = { 0: 0, 1: 0.4, 2: 0.7, 3: 0.95 };
/** Chance per second that a young parasite is cleared (A044). */
export const ANTIMALARIAL_RATE: Record<TreatLevel, number> = { 0: 0, 1: 0.012, 2: 0.04, 3: 0.12 };

export type Parasite = { stage: 0 | 1 | 2; t: number; pC: number; pN: number; /** Young ones of the last stage that the person pulled out. */ gone?: number[] };
export type Merozoites = { x: number; y: number; n: number; life: number };
export type DiseaseBooks = { bacteriaBorn: number; infections: number; bursts: number; cleared: number; acidMade: number; stormDrain: number };

export type Disease = {
  active: boolean;
  antibiotic: TreatLevel;
  antimalarial: TreatLevel;
  parasites: Map<number, Parasite>;
  free: Merozoites[];
  books: DiseaseBooks;
};

export type DiseasePack = {
  antibiotic: TreatLevel;
  antimalarial: TreatLevel;
  parasites: [number, Parasite][];
  free: Merozoites[];
  books: DiseaseBooks;
};

export function newDisease(): Disease {
  return {
    active: false,
    antibiotic: 0,
    antimalarial: 0,
    parasites: new Map(),
    free: [],
    books: { bacteriaBorn: 0, infections: 0, bursts: 0, cleared: 0, acidMade: 0, stormDrain: 0 },
  };
}

export function packDisease(d: Disease): DiseasePack {
  return { antibiotic: d.antibiotic, antimalarial: d.antimalarial, parasites: [...d.parasites.entries()].map(([k, v]) => [k, { ...v }]), free: d.free.map((f) => ({ ...f })), books: { ...d.books } };
}

export function unpackDisease(raw: Partial<DiseasePack> | undefined): Disease {
  const d = newDisease();
  if (!raw || typeof raw !== "object") return d;
  d.active = true;
  if (raw.antibiotic !== undefined) d.antibiotic = clampLevel(raw.antibiotic);
  if (raw.antimalarial !== undefined) d.antimalarial = clampLevel(raw.antimalarial);
  if (Array.isArray(raw.parasites)) for (const [id, p] of raw.parasites) d.parasites.set(id, { ...p });
  if (Array.isArray(raw.free)) d.free = raw.free.map((f) => ({ ...f }));
  if (raw.books) d.books = { ...d.books, ...raw.books };
  return d;
}

function clampLevel(v: number): TreatLevel {
  return (v >= 3 ? 3 : v >= 2 ? 2 : v >= 1 ? 1 : 0) as TreatLevel;
}

/** Bacterial growth (A043). */
/** Share of its own body carbon that a well-fed bacterium takes per second: a doubling in a little over a minute (A043). */
const BACTERIUM_GROWTH = 0.02;
const GLUCOSE_HALF = 0.1;
export { STORM_THRESHOLD } from "./profile.ts";
import { STORM_THRESHOLD } from "./profile.ts";
import { barren, shareLeft } from "../world/surgery.ts";
const STORM_DRAIN = 14;
/** Malaria stage lengths (model seconds, A045) and uptake. */
export const STAGE_SECONDS: [number, number, number] = [30, 55, 15];
/** Body carbon of the host that the parasite gathers per second of its growth stage (A045): about 0.8 of the host over the stage. */
const PARASITE_GROWTH = 0.8 / 55;
export const BROOD = 6;
const ACID_PER_PARASITE = 2e-6;
const INFECT_REACH = 90;

export function setTreatment(w: World, kind: "antibiotic" | "antimalarial", level: number) {
  const b = w.blood;
  if (!b) return;
  b.disease.active = true;
  b.disease[kind] = clampLevel(level);
}

export function infectBacteria(w: World, count: number): number {
  if (!w.blood) return 0;
  w.blood.disease.active = true;
  let n = 0;
  for (let i = 0; i < count; i++) if (addBloodCell(w, "bacterium")) n++;
  return n;
}

/** The first erythrocytes in the list get one ring-stage parasite each. */
export function infectMalaria(w: World, count: number): number {
  const b = w.blood;
  if (!b) return 0;
  b.disease.active = true;
  let n = 0;
  for (const o of w.orgs) {
    if (n >= count) break;
    if (o.dead || o.form !== "erythrocyte" || b.disease.parasites.has(o.id)) continue;
    b.disease.parasites.set(o.id, { stage: 0, t: 0, pC: 0, pN: 0 });
    b.disease.books.infections++;
    n++;
  }
  return n;
}

export function parasitemia(w: World): number {
  const b = w.blood;
  const red = countForm(w, "erythrocyte");
  return b && red > 0 ? b.disease.parasites.size / red : 0;
}

/** Share of the oxygen capacity an infected erythrocyte keeps (A045). */
export function oxygenFactor(b: BloodState, id: number): number {
  const p = b.disease.parasites.get(id);
  return p ? 1 - 0.35 * (p.stage + 1) / 3 - (p.stage === 2 ? 0.2 : 0) : 1;
}

type Uv = { u: number; v: number; w: number };
/**
 * Glucose carbon with its nitrogen (and phosphorus) from one grid cell. Everything is taken first, the carbon actually built is the
 * scarcest of them, and the surplus goes back to the cell, so nothing is created or lost.
 */
export function takeNutrients(env: World["chemicals"], uv: Uv, wantC: number, needP = true): number {
  if (wantC <= 0) return 0;
  const glucose = env.ensureLazy("glucose");
  const c0 = takeAt(glucose, uv.u, uv.v, uv.w, wantC);
  const n0 = takeAt(env.ammonium, uv.u, uv.v, uv.w, c0 * 0.16);
  const p0 = needP ? takeAt(env.phosphate, uv.u, uv.v, uv.w, c0 * 0.03) : Infinity;
  const c = Math.min(c0, n0 / 0.16, p0 / 0.03);
  if (c0 > c) glucose.addAt(uv.u, uv.v, uv.w, c0 - c);
  if (n0 > c * 0.16) env.ammonium.addAt(uv.u, uv.v, uv.w, n0 - c * 0.16);
  if (needP && p0 > c * 0.03) env.phosphate.addAt(uv.u, uv.v, uv.w, p0 - c * 0.03);
  return c;
}

export function stepBacterium(w: World, o: Organism, b: BloodState, dt: number) {
  const env = w.chemicals;
  const uv = env.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  const glucose = env.ensureLazy("glucose");
  const g = glucose.sample(uv.u, uv.v, uv.w);
  const pace = b.clinic ? PACE.germ : 1;
  const open = 1 - ANTIBIOTIC_EFFECT[b.disease.antibiotic];
  const cap = w.geometry.volumeUl / (env.nx * env.ny * env.nz);
  const wantC = (BACTERIUM_GROWTH * pace * open * dt * (g / (g + GLUCOSE_HALF)) * o.structuralC * (o.lost || o.cuts ? shareLeft(o, "builder") : 1)) / cap;
  const amount = takeNutrients(env, uv, wantC);
  if (amount > 0) {
    o.reduced += amount * cap;
    o.reducedN += amount * cap * 0.16;
    o.reducedP += amount * cap * 0.03;
  }
  const fed = wantC > 0 ? Math.min(1, amount / wantC) : 0;
  o.energy = Math.min(60, o.energy + (fed * (b.clinic ? 2 : 1.2) - 0.7 * (b.disease.antibiotic > 0 ? 0.6 : 1)) * dt * 2);
  if (o.reduced < o.structuralC || o.energy <= 8 || !germRoom(b.clinic)) return;
  const child = splitCell(w, o);
  if (!child) return;
  b.disease.books.bacteriaBorn++;
  if (b.clinic) inheritResistance(b.clinic, o, child);
}

/** The parent hands half of its built matter to a child of the same form. Nothing enters or leaves the books. */
export function splitCell(w: World, o: Organism): Organism | null {
  if (!isBloodForm(o.form) || w.living() >= w.birthCap || (o.lost && barren(o))) return null;
  const sp = w.inoculate(BLOOD_SPECIES[o.form].genome, 0);
  const child = w.makeOrg(sp.traits, o.lineage, o.generation + 1, sp.genes, sp.domain, sp.form);
  child.x = o.x + simGauss() * 4;
  child.y = o.y + simGauss() * 4;
  child.z = o.z;
  child.structuralC = o.structuralC;
  child.structuralN = o.structuralN;
  child.structuralP = o.structuralP;
  child.reduced = 0;
  child.reducedN = 0;
  child.reducedP = 0;
  child.energy = o.energy * 0.5;
  o.reduced -= o.structuralC;
  o.reducedN -= o.structuralN;
  o.reducedP -= o.structuralP;
  o.energy *= 0.5;
  w.contain(child);
  w.orgs.push(child);
  return child;
}

/** Parasites inside erythrocytes: stages ring -> growth -> division -> synchronous burst, and merozoites that find new cells. */
export function stepParasites(w: World, b: BloodState, dt: number) {
  const d = b.disease;
  if (d.parasites.size === 0 && d.free.length === 0) return;
  const env = w.chemicals;
  const glucose = env.ensureLazy("glucose");
  const cap = w.geometry.volumeUl / (env.nx * env.ny * env.nz);
  const byId = new Map<number, Organism>();
  for (const o of w.orgs) if (!o.dead && o.form === "erythrocyte") byId.set(o.id, o);
  for (const [id, p] of [...d.parasites.entries()]) {
    const host = byId.get(id);
    if (!host) {
      env.bury(p.pC, p.pN, 0);
      d.parasites.delete(id);
      continue;
    }
    const slow = parasitePace(b, id);
    p.t += dt * slow;
    if (p.stage < 2 && simRandom() < ANTIMALARIAL_RATE[d.antimalarial] * dt) {
      env.bury(p.pC, p.pN, 0);
      d.parasites.delete(id);
      d.books.cleared++;
      continue;
    }
    if (p.stage === 1) {
      const uv = env.coords(host.x, host.y, host.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
      const g = glucose.sample(uv.u, uv.v, uv.w);
      const amount = takeNutrients(env, uv, (PARASITE_GROWTH * slow * dt * (g / (g + GLUCOSE_HALF)) * host.structuralC) / cap, false);
      if (amount > 0) {
        p.pC += amount * cap;
        p.pN += amount * cap * 0.16;
      }
      releaseAcid(w, uv, (ACID_PER_PARASITE * dt) / cap);
      d.books.acidMade += ACID_PER_PARASITE * dt;
    }
    if (p.t >= STAGE_SECONDS[p.stage]) {
      if (p.stage < 2) {
        p.stage = (p.stage + 1) as 1 | 2;
        p.t = 0;
      } else {
        env.bury(p.pC, p.pN, 0);
        d.free.push({ x: host.x, y: host.y, n: BROOD - (p.gone?.length ?? 0), life: 25 });
        d.parasites.delete(id);
        d.books.bursts++;
        kill(w, host, true, "predation");
        const tail = b.bound.get(id);
        if (tail !== undefined) {
          b.bound.delete(id);
          const uv = env.coords(host.x, host.y, host.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
          env.oxygen.addAt(uv.u, uv.v, uv.w, tail / cap);
        }
      }
    }
  }
  for (const f of d.free) {
    f.life -= dt;
    for (const o of byId.values()) {
      if (f.n <= 0 || o.dead || d.parasites.has(o.id)) continue;
      if (Math.hypot(o.x - f.x, o.y - f.y) > INFECT_REACH || simRandom() > 1.5 * dt) continue;
      d.parasites.set(o.id, { stage: 0, t: 0, pC: 0, pN: 0 });
      d.books.infections++;
      f.n--;
    }
    f.x += simGauss() * 2 * Math.sqrt(dt);
    f.y += simGauss() * 2 * Math.sqrt(dt);
  }
  d.free = d.free.filter((f) => f.life > 0 && f.n > 0);
}

/** Cytokine storm (L009): above the threshold the cytokines drain the energy of every erythrocyte. */
export function stormDrain(w: World, b: BloodState, dt: number) {
  const over = cytokineTotal(b) / STORM_THRESHOLD - 1;
  if (over <= 0) return;
  const drain = Math.min(over, 4) * STORM_DRAIN * dt * 0.05;
  for (const o of w.orgs) if (!o.dead && o.form === "erythrocyte") o.energy -= drain;
  b.disease.books.stormDrain += drain;
}

/** Parasite matter that belongs to the books. */
export function parasiteMatter(d: Disease) {
  let c = 0;
  let n = 0;
  for (const p of d.parasites.values()) {
    c += p.pC;
    n += p.pN;
  }
  return { c, n };
}
