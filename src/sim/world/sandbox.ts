import { syncHeld } from "../blood/blood.ts";
import { OXIDATIVE_LETHAL_DAMAGE } from "../chemistry/phase17.ts";
import { locusIndex, type Locus, type PackedGenome } from "../genetics/genome.ts";
import { biomassPg } from "../physics/biomass.ts";
import { bindSimRng } from "../physics/rng.ts";
import { defaultPhys } from "../physiology/model.ts";
import type { World } from "../world.ts";
import { clamp, cloneGenome, radiusOf, type Organism } from "./shared.ts";
import { isBloodForm } from "./species22.ts";
import { barren, cleanse, lacks } from "./surgery.ts";

/**
 * The hand of the person on one cell («Чайник»): carry it, change it, copy it, take it out. Nothing here is called by
 * `World.step` or by a laboratory run. Matter that the hand brings or takes is written in the books as external input or
 * output, so the balance of the drop stays closed. Size and speed are written into the genes: the next step computes the
 * phenotype from them, and a save keeps them without new fields.
 */
export type CellDial = "size" | "energy" | "health" | "speed";
/** Every dial runs 0..1 over its safe range. `speed` is null for a cell that does not move by itself. */
export type CellDials = { size: number; energy: number; health: number; speed: number | null };

const SIZE = { water: [0.06, 0.95], blood: [0.08, 0.95] } as const;
const ENERGY = { water: [4, 88], blood: [4, 60] } as const;
/** The weakest state that the hand gives: the cell is ill, but it is not killed by the slider. */
const WEAKEST = 0.08;

const share = (v: number, [lo, hi]: readonly [number, number]) => clamp((v - lo) / (hi - lo), 0, 1);
const within = (s: number, [lo, hi]: readonly [number, number]) => lo + (hi - lo) * clamp(s, 0, 1);
const worldOf = (o: Organism) => (isBloodForm(o.form) ? "blood" : "water");
/** Plasma cells that crawl; the others only drift with the water. */
const crawls = (o: Organism) => !isBloodForm(o.form) || !(o.form === "erythrocyte" || o.form === "bacterium" || o.form === "blast" || o.form === "candida" || o.form === "platelet" || o.form === "mast" || o.form === "plasmocyte");

function healthOf(w: World, o: Organism): number {
  const hurt = Math.max(o.phys?.damage ? o.phys.damage / OXIDATIVE_LETHAL_DAMAGE : 0, o.hypoxia, o.osmoticHurt, o.heatHurt, o.phHurt, w.blood?.leukemia.damage.get(o.id) ?? 0);
  return clamp(1 - hurt, 0, 1);
}

/** Reads only. */
export function cellDials(w: World, id: number): CellDials | null {
  const o = w.find(id);
  if (!o) return null;
  const kind = worldOf(o);
  return { size: share(o.size, SIZE[kind]), energy: share(o.energy, ENERGY[kind]), health: healthOf(w, o), speed: crawls(o) && !lacks(o, "motor") ? clamp(o.speed, 0, 1) : null };
}

/** Put a cell at a place inside the drop, at rest. `zUm` is the height above the glass; without it the height stays. */
export function placeCell(w: World, id: number, x: number, y: number, zUm?: number): boolean {
  const o = w.find(id);
  if (!o || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  // out of the hand of a host and off the glass: otherwise the next step would pull it back
  if (o.host >= 0) {
    w.occupied.delete(o.host);
    o.host = -1;
  }
  o.attached = false;
  o.x = x;
  o.y = y;
  if (zUm !== undefined && Number.isFinite(zUm)) o.z = zUm;
  o.vx = o.vy = o.vz = 0;
  o.dash = 0;
  w.contain(o);
  return true;
}

/** Write an allele, so that the phenotype comes out as asked in the medium around the cell. */
function express(w: World, o: Organism, locus: Locus & ("size" | "speed"), value: number) {
  w.ensureGenes(o);
  const i = locusIndex(locus);
  const write = (v: number) => {
    const a = o.genes.a.slice();
    a[i] = clamp(v, 0, 1);
    // a new object: spores and gene parcels may still hold the old one
    o.genes = { ...o.genes, a, on: o.genes.on | (1 << i) } satisfies PackedGenome;
  };
  write(value);
  if (isBloodForm(o.form)) {
    // the plasma step keeps the phenotype of its cells as it is
    o[locus] = value;
    return;
  }
  const env = w.expressionAt(o);
  w.paintPhenotype(o, env);
  if (o[locus] > 1e-6 && Math.abs(o[locus] - value) > 1e-6) {
    write((value * value) / o[locus]);
    w.paintPhenotype(o, env);
  }
}

function resize(w: World, o: Organism, s: number) {
  const before = biomassPg(o.radius);
  express(w, o, "size", within(s, SIZE[worldOf(o)]));
  settleBody(w, o, before);
}

/** After a change of `size`: the matter follows the body, and the difference is booked. `before` is the old mass of the body, pg. */
export function settleBody(w: World, o: Organism, before: number) {
  o.radius = radiusOf(o.size);
  o.biomass = biomassPg(o.radius);
  // the body and its reserve grow and shrink together, in the proportions that they have
  const k = o.biomass / before - 1;
  const books = w.chemicals.books;
  const c = (o.structuralC + o.reduced) * k;
  const n = (o.structuralN + o.reducedN) * k;
  const p = (o.structuralP + o.reducedP) * k;
  for (const pool of ["structuralC", "structuralN", "structuralP", "reduced", "reducedN", "reducedP"] as const) o[pool] *= 1 + k;
  if (k >= 0) {
    books.carbonIn += c;
    books.nitrogenIn += n;
    books.phosphorusIn += p;
  } else {
    books.carbonOut -= c;
    books.nitrogenOut -= n;
    books.phosphorusOut -= p;
  }
  w.contain(o);
}

function heal(w: World, o: Organism) {
  cleanse(w, o);
  o.wound = 0;
  o.toxinStress = 0;
  o.nutrientStress = 0;
  if (o.mol) o.mol.dna = 0;
}

export function setHealth(w: World, o: Organism, s: number) {
  const h = clamp(s, WEAKEST, 1);
  if (h > healthOf(w, o) && h >= 0.5) heal(w, o);
  o.hypoxia = o.osmoticHurt = o.heatHurt = o.phHurt = 0;
  const phys = { ...defaultPhys(), ...o.phys, damage: 0 };
  w.blood?.leukemia.damage.delete(o.id);
  // in plasma the model knows weakness only as swelling
  if (isBloodForm(o.form)) o.osmoticHurt = 1 - h;
  else phys.damage = (1 - h) * OXIDATIVE_LETHAL_DAMAGE;
  o.phys = phys;
}

export function setCellDial(w: World, id: number, dial: CellDial, s: number): boolean {
  const o = w.find(id);
  if (!o || !Number.isFinite(s)) return false;
  bindSimRng(w.rng);
  if (dial === "size") resize(w, o, s);
  else if (dial === "health") setHealth(w, o, s);
  else if (dial === "energy") {
    const next = within(s, ENERGY[worldOf(o)]);
    if (next > o.energy) {
      o.dormant = false;
      o.minerals = Math.max(o.minerals, clamp(s, 0, 1));
    }
    o.energy = next;
  } else if (crawls(o)) express(w, o, "speed", clamp(s, 0, 1));
  else return false;
  return true;
}

/** A whole twin beside the cell, or null when the drop is full or the cell cannot divide. Its whole body is booked as input, as for a sown cell. */
export function cloneCell(w: World, id: number): Organism | null {
  const o = w.find(id);
  if (!o || w.living() >= w.birthCap || barren(o)) return null;
  bindSimRng(w.rng);
  w.ensureGenes(o);
  const twin = w.makeOrg(cloneGenome(o), o.lineage, o.generation + 1, structuredClone(o.genes), o.domain, o.form);
  twin.parentId = o.id;
  twin.energy = o.energy;
  twin.minerals = o.minerals;
  twin.upkeep = o.upkeep;
  // the side goes by the number of the twin, so that several copies do not lie on each other
  const side = twin.id * 2.399963;
  twin.x = o.x + Math.cos(side) * (o.radius * 2 + 2);
  twin.y = o.y + Math.sin(side) * (o.radius * 2 + 2);
  twin.z = o.z;
  w.contain(twin);
  w.orgs.push(twin);
  o.children++;
  const books = w.chemicals.books;
  books.carbonIn += twin.structuralC + twin.reduced;
  books.nitrogenIn += twin.structuralN + twin.reducedN;
  books.phosphorusIn += twin.structuralP + twin.reducedP;
  const b = w.blood;
  if (b && isBloodForm(twin.form)) {
    b.books.supplied[twin.form] = (b.books.supplied[twin.form] ?? 0) + 1;
    const lymph = b.adaptive.lymph.get(o.id);
    if (lymph) b.adaptive.lymph.set(twin.id, { ...lymph });
    const blast = b.leukemia.blasts.get(o.id);
    if (blast) b.leukemia.blasts.set(twin.id, { ...blast });
  }
  w.markBirth(twin.lineage);
  w.recount();
  return twin;
}

/** Take a cell out of the drop: it leaves no body behind. What it was made of is booked as output. */
export function removeCell(w: World, id: number): boolean {
  const o = w.find(id);
  if (!o) return false;
  bindSimRng(w.rng);
  const books = w.chemicals.books;
  books.carbonOut += o.structuralC + o.reduced;
  books.nitrogenOut += o.structuralN + o.reducedN;
  books.phosphorusOut += o.structuralP + o.reducedP;
  if (o.cu && w.chemicals.lazy) w.chemicals.lazy.books.copperDetritus += o.cu;
  w.orgs = w.orgs.filter((n) => n !== o);
  const line = w.lineages.get(o.lineage);
  if (line) line.deaths++;
  const b = w.blood;
  if (b) {
    // the oxygen that it carried stays in the water; the parasite inside goes to the dead matter of the drop
    const held = b.bound.get(id) ?? 0;
    b.bound.delete(id);
    if (held > 0) w.chemicals.oxygen.addUniform(held / Math.max(1e-6, w.geometry.volumeUl));
    const parasite = b.disease.parasites.get(id);
    if (parasite) w.chemicals.bury(parasite.pC, parasite.pN, 0);
    for (const map of [b.load, b.disease.parasites, b.adaptive.lymph, b.adaptive.infected, b.leukemia.blasts, b.leukemia.damage]) map.delete(id);
    syncHeld(w);
  }
  w.occupied.delete(id);
  if (w.selectedId === id) w.selectedId = null;
  if (w.mateId === id) w.mateId = null;
  w.recount();
  return true;
}
