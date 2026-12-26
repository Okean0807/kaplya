import { syncHeld } from "../blood/blood.ts";
import { SHIELD } from "../blood/leukemia.ts";
import { OXIDATIVE_LETHAL_DAMAGE } from "../chemistry/phase17.ts";
import { bindSimRng } from "../physics/rng.ts";
import type { World } from "../world.ts";
import type { Organism } from "./shared.ts";

/**
 * Parts that the person takes out of one cell in its section («Чайник»). A cell without `lost` never reaches any line
 * that acts here, so a drop that nobody operated on runs bit for bit as before. The model keeps no mass for a single
 * organelle: a cut changes what the cell can do and moves no matter, except for the stores, which are booked as output.
 */
export type Loss =
  | "motor" | "power" | "leaf" | "core" | "builder" | "membrane" | "shield" | "guard" | "feeder" | "grip" | "pump" | "stores"
  | "carrier" | "weapon" | "senses" | "antibodies" | "tags" | "coat" | "acid"
  /** Taken away for good: the cell does not miss it. */
  | "guest" | "plasmid" | "cyst"
  /** The model has no work for this part: only the picture changes. */
  | "look";

const LOSS: Record<string, Loss> = {
  flagellum: "motor", archaellum: "motor", cilia: "motor", pseudopods: "motor",
  mitochondria: "power", pumps: "power",
  chloroplast: "leaf", thylakoids: "leaf", carboxysome: "leaf",
  nucleus: "core", macronucleus: "core", chromatin: "core", nucleoid: "core",
  ribosomes: "builder", reticulum: "builder", nucleolus: "builder",
  membrane: "membrane", etherMembrane: "membrane", plasm: "membrane",
  slime: "shield", wall: "shield", sLayer: "shield", chitinWall: "shield", pellicle: "shield", frustule: "shield",
  peroxisome: "guard",
  mouth: "feeder", foodVacuole: "feeder", enzymes: "feeder",
  hooks: "grip", pili: "grip",
  contractile: "pump",
  granules: "stores", oil: "stores", sapVacuole: "stores", bud: "stores",
  hemoglobin: "carrier", weapons: "weapon", stingers: "weapon", receptors: "senses", antibodies: "antibodies", markerTags: "tags", shieldCoat: "coat", acidCloud: "acid",
  parasite: "guest", viruses: "guest", plasmid: "plasmid", cystWall: "cyst",
  golgi: "look", skeleton: "look", budScars: "look", micronucleus: "look",
};

/** What the cell loses with a part; null for a thing that is not a part of the cell (neighbours, common slime). */
export const lossOf = (part: string): Loss | null => (Object.hasOwn(LOSS, part) ? LOSS[part]! : null);
const FOR_GOOD = new Set<Loss>(["guest", "plasmid", "cyst"]);
/** Can the part be put back? */
export const canMend = (part: string): boolean => {
  const loss = lossOf(part);
  return loss !== null && !FOR_GOOD.has(loss);
};

export const lacks = (o: Pick<Organism, "lost">, loss: Loss): boolean => o.lost !== undefined && o.lost.some((p) => LOSS[p] === loss);
/** Without the DNA or the makers of proteins there is nothing to build a daughter with. */
export const barren = (o: Pick<Organism, "lost">): boolean => o.lost !== undefined && (lacks(o, "core") || lacks(o, "builder"));

/** Nothing to catch or to swallow a victim with. */
export const unarmed = (o: Pick<Organism, "lost">): boolean => o.lost !== undefined && (lacks(o, "weapon") || lacks(o, "feeder") || lacks(o, "senses"));

/** Per second of the model. At the usual speed the person waits ten seconds for one (`REAL_PACE`), so these are quick. */
const POWER_DRAIN = 40;
const CORE_DRAIN = 4;
const CORE_AGE = 4;
const LEAK = 8;
const PUMP_LEAK = 0.4;
const GUARD_BURN = 0.1;
/** Share of the usual intake that a cell without its power stations still turns into energy. */
export const POWER_LEFT = 0.1;
/** Growth of a cell without ribosomes; not zero, because the intake of energy is counted as a share of it. */
export const STALLED_SYNTHESIS = 1e-3;

/** Phenotype of a cell that has lost its cover. Called after the genes are expressed. */
export function dull(o: Organism) {
  if (lacks(o, "shield")) o.armor = 0;
}

/** One step of a cell with cuts, after its usual metabolism. Uses no random numbers. */
export function sufferCuts(w: World, o: Organism, dt: number) {
  if (lacks(o, "membrane")) o.osmoticHurt += LEAK * dt;
  else if (lacks(o, "pump")) o.osmoticHurt += PUMP_LEAK * Math.max(0, 1 - w.salt) * dt;
  if (lacks(o, "power")) o.energy = Math.max(0, o.energy - POWER_DRAIN * dt);
  if (lacks(o, "core")) {
    o.energy = Math.max(0, o.energy - CORE_DRAIN * dt);
    o.age += CORE_AGE * dt;
  }
  if (lacks(o, "guard") && o.phys) o.phys = { ...o.phys, damage: o.phys.damage + OXIDATIVE_LETHAL_DAMAGE * GUARD_BURN * dt };
  if (lacks(o, "stores")) emptyStores(w, o);
  if (lacks(o, "grip")) letGo(w, o);
}

function letGo(w: World, o: Organism) {
  if (o.host >= 0) w.occupied.delete(o.host);
  o.host = -1;
  o.attached = false;
}

function emptyStores(w: World, o: Organism) {
  const books = w.chemicals.books;
  books.carbonOut += o.reduced;
  books.nitrogenOut += o.reducedN;
  books.phosphorusOut += o.reducedP;
  o.reduced = o.reducedN = o.reducedP = 0;
}

/** Virus and parasite leave; the matter of the parasite goes to the dead matter of the drop. */
export function cleanse(w: World, o: Organism): boolean {
  let found = o.infection !== null || o.lysogenic;
  o.infection = null;
  o.lysogenic = false;
  const b = w.blood;
  if (!b) return found;
  if (b.adaptive.infected.delete(o.id)) found = true;
  const parasite = b.disease.parasites.get(o.id);
  if (parasite) {
    w.chemicals.bury(parasite.pC, parasite.pN, 0);
    b.disease.parasites.delete(o.id);
    syncHeld(w);
    found = true;
  }
  return found;
}

export const lostParts = (w: World, id: number): readonly string[] => w.find(id)?.lost ?? [];

/** Take a part out of a living cell. False when there is nothing to take. */
export function removePart(w: World, id: number, part: string): boolean {
  const o = w.find(id);
  const loss = lossOf(part);
  if (!o || o.dead || !loss || o.lost?.includes(part)) return false;
  bindSimRng(w.rng);
  if (loss === "guest") return cleanse(w, o);
  if (loss === "plasmid") {
    if (!o.genes?.mobile?.length) return false;
    o.genes = { ...o.genes, mobile: [] };
    return true;
  }
  if (loss === "cyst") {
    if (!o.dormant) return false;
    o.dormant = false;
    o.physio = "active";
    o.revivalLeft = 0;
    return true;
  }
  // a new list: a spore or a gene parcel may still hold a copy of the cell
  o.lost = [...(o.lost ?? []), part];
  if (loss === "stores") emptyStores(w, o);
  if (loss === "motor") {
    o.vx = o.vy = 0;
    o.dash = 0;
  }
  if (loss === "grip") letGo(w, o);
  dull(o);
  const blast = w.blood?.leukemia.blasts.get(id);
  if (blast && loss === "tags") blast.marker = 0;
  if (blast && loss === "coat") blast.shield = 0;
  return true;
}

/** Put a part back. The harm that is done stays, except for the leak of an open membrane. */
export function restorePart(w: World, id: number, part: string): boolean {
  const o = w.find(id);
  if (!o || o.dead || !o.lost?.includes(part)) return false;
  bindSimRng(w.rng);
  const loss = lossOf(part);
  const left = o.lost.filter((p) => p !== part);
  if (left.length) o.lost = left;
  else delete o.lost;
  if (loss === "membrane" && !lacks(o, "membrane")) o.osmoticHurt = 0;
  if (loss === "shield" && !lacks(o, "shield")) w.paintPhenotype(o, w.expressionAt(o));
  const blast = w.blood?.leukemia.blasts.get(id);
  if (blast && loss === "tags") blast.marker = 1;
  if (blast && loss === "coat") blast.shield = SHIELD;
  return true;
}

/** From a save: only known parts, each once; undefined when nothing is missing. */
export function normalizeLost(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = [...new Set(raw.filter((p): p is string => typeof p === "string" && canMend(p)))];
  return list.length ? list : undefined;
}
