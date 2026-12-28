import { VIRUS } from "../blood/adaptive.ts";
import { syncHeld } from "../blood/blood.ts";
import { BROOD } from "../blood/disease.ts";
import { SHIELD } from "../blood/leukemia.ts";
import { OXIDATIVE_LETHAL_DAMAGE } from "../chemistry/phase17.ts";
import { bindSimRng } from "../physics/rng.ts";
import type { World } from "../world.ts";
import type { Organism } from "./shared.ts";

/**
 * Parts that the person takes out of one cell in its section («Чайник»). A cell without `lost` never reaches any line
 * that acts here, so a drop that nobody operated on runs bit for bit as before. The model keeps no mass for a single
 * organelle: a cut changes what the cell can do and moves no matter, except for the stores, which are booked as output.
 *
 * `lost` names the parts that are gone as a whole. `cuts` keeps the parts of which only some pieces are gone, by the
 * index that a piece has in the section: what such a part does goes on at the share of the pieces that are left.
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

/**
 * Parts that the section can draw as several pieces (or as groups of very small things), each of which can be taken out
 * on its own. A part that is drawn as one in this cell goes as a whole. Guests are counted apart, see `guestsOf`.
 */
const COUNTED = new Set([
  "mitochondria", "chloroplast", "ribosomes", "foodVacuole", "flagellum", "archaellum", "pseudopods", "peroxisome", "contractile",
  "granules", "oil", "plasmid", "carboxysome", "thylakoids", "chromatin", "skeleton", "stingers", "budScars", "hooks",
  "enzymes", "pili", "pumps", "cilia", "hemoglobin", "weapons", "receptors", "antibodies", "markerTags",
]);
export const isCounted = (part: string): boolean => COUNTED.has(part);
/** `of` pieces in the whole cell, `gone`: which of them were taken out, the latest at the end. */
export type PieceCut = { of: number; gone: number[] };
export type Cuts = Record<string, PieceCut>;
type Marks = Pick<Organism, "lost" | "cuts">;

/** Each ring of extra genes is one mobile element or more; a record is out of date once the cell has caught new ones. */
export const plasmidCut = (cut: PieceCut | undefined, mobile: number): PieceCut | undefined =>
  cut && mobile <= cut.of - cut.gone.length ? cut : undefined;

/** How much of a kind of work the cell can still do: 1 whole, 0 nothing. */
export function shareLeft(o: Marks, loss: Loss): number {
  if (o.lost !== undefined && lacks(o, loss)) return 0;
  let share = 1;
  if (o.cuts) for (const [part, c] of Object.entries(o.cuts)) if (LOSS[part] === loss) share = Math.min(share, (c.of - c.gone.length) / c.of);
  return share;
}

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
/** Growth of a cell without ribosomes; not zero, because the intake of energy is counted as a share of it. */
export const STALLED_SYNTHESIS = 1e-3;

/** Phenotype of a cell that has lost its cover. Called after the genes are expressed. */
export function dull(o: Organism) {
  if (lacks(o, "shield")) o.armor = 0;
}

/** One step of a cell with cuts, after its usual metabolism. Uses no random numbers. */
export function sufferCuts(w: World, o: Organism, dt: number) {
  if (lacks(o, "membrane")) o.osmoticHurt += LEAK * dt;
  else {
    const pump = shareLeft(o, "pump");
    if (pump < 1) o.osmoticHurt += PUMP_LEAK * (1 - pump) * Math.max(0, 1 - w.salt) * dt;
  }
  if (lacks(o, "power")) o.energy = Math.max(0, o.energy - POWER_DRAIN * dt);
  if (lacks(o, "core")) {
    o.energy = Math.max(0, o.energy - CORE_DRAIN * dt);
    o.age += CORE_AGE * dt;
  }
  const guard = shareLeft(o, "guard");
  if (guard < 1 && o.phys) o.phys = { ...o.phys, damage: o.phys.damage + OXIDATIVE_LETHAL_DAMAGE * GUARD_BURN * (1 - guard) * dt };
  if (lacks(o, "stores")) emptyStores(w, o);
  if (lacks(o, "grip")) letGo(w, o);
}

function letGo(w: World, o: Organism) {
  if (o.host >= 0) w.occupied.delete(o.host);
  o.host = -1;
  o.attached = false;
}

/** `share`: what the pieces that go had of the reserve; the matter is booked as output. */
function emptyStores(w: World, o: Organism, share = 1) {
  const books = w.chemicals.books;
  const c = o.reduced * share;
  const n = o.reducedN * share;
  const p = o.reducedP * share;
  books.carbonOut += c;
  books.nitrogenOut += n;
  books.phosphorusOut += p;
  o.reduced -= c;
  o.reducedN -= n;
  o.reducedP -= p;
}

/** A blast is found by the share of the marks that it still has. */
function markBlast(w: World, id: number, share: number) {
  const blast = w.blood?.leukemia.blasts.get(id);
  if (blast) blast.marker = share;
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
    setCut(o, part, null);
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
  setCut(o, part, null);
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
  // genes that are gone stay gone
  if (!o || o.dead || lossOf(part) === "plasmid") return false;
  const some = o.cuts !== undefined && Object.hasOwn(o.cuts, part);
  setCut(o, part, null);
  if (some && lossOf(part) === "tags") markBlast(w, id, 1);
  if (!o.lost?.includes(part)) return some;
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

/** Always a new object, for the same reason as `lost`. */
function setCut(o: Organism, part: string, cut: PieceCut | null) {
  if (!cut && !o.cuts) return;
  const { [part]: _, ...rest } = o.cuts ?? {};
  if (cut) rest[part] = cut;
  if (Object.keys(rest).length) o.cuts = rest;
  else delete o.cuts;
}

/** Virus particles drawn in a cell when the assembly is over: in water and in the plasma. */
export const VIRUS_CROWD = 24;
export const BLOOD_CROWD = 10;

/** Foreign bodies in a cell now, `of`: the most there can be; null without any. A sleeping virus is one, whatever its drawing. */
export function guestsOf(w: World, id: number, part: string): { left: number; of: number } | null {
  const o = w.find(id);
  if (!o || o.dead) return null;
  const b = w.blood;
  if (part === "parasite") {
    const p = b?.disease.parasites.get(id);
    return p ? (p.stage === 2 ? { left: BROOD - (p.gone?.length ?? 0), of: BROOD } : { left: 1, of: 1 }) : null;
  }
  if (part !== "viruses") return null;
  const v = b?.adaptive.infected.get(id);
  if (v) return v.hidden ? { left: 1, of: 1 } : crowd(v.elapsed / VIRUS[v.kind].latent, BLOOD_CROWD);
  if (o.lysogenic || o.infection?.lysogenic) return { left: 1, of: 1 };
  return o.infection ? crowd(o.infection.elapsed / o.infection.genome.latent, VIRUS_CROWD) : null;
}
const crowd = (share: number, of: number) => ({ left: Math.max(1, Math.floor(Math.min(1, share) * of)), of });

/** One virus or one young parasite less: the assembly is set back by one particle, a burst sets free one parasite less. */
function pullGuest(w: World, o: Organism, part: string, piece: number | null): boolean {
  const now = guestsOf(w, o.id, part);
  if (!now) return false;
  if (now.left <= 1) return cleanse(w, o);
  const b = w.blood;
  if (part === "parasite") {
    const p = b!.disease.parasites.get(o.id)!;
    const gone = take(p.gone ?? [], piece, BROOD);
    if (!gone) return false;
    const part1 = 1 / now.left;
    w.chemicals.bury(p.pC * part1, p.pN * part1, 0);
    b!.disease.parasites.set(o.id, { ...p, pC: p.pC * (1 - part1), pN: p.pN * (1 - part1), gone });
    syncHeld(w);
    return true;
  }
  // the middle of the step, so that rounding cannot take two
  const share = (now.left - 0.5) / now.of;
  const v = b?.adaptive.infected.get(o.id);
  if (v) b!.adaptive.infected.set(o.id, { ...v, elapsed: VIRUS[v.kind].latent * share });
  else if (o.infection) o.infection = { ...o.infection, elapsed: o.infection.genome.latent * share };
  return true;
}

/** The list with one piece more: the named one, or the first that is still there. */
function take(gone: readonly number[], piece: number | null, of: number): number[] | null {
  let at = piece ?? 0;
  if (piece === null) while (gone.includes(at)) at++;
  return Number.isInteger(at) && at >= 0 && at < of && !gone.includes(at) ? [...gone, at] : null;
}

/** Take out one piece of a part that the section draws as `of` pieces. Without a number the first that is left goes. */
export function removePiece(w: World, id: number, part: string, piece: number | null, of: number): boolean {
  const o = w.find(id);
  if (!o || o.dead) return false;
  if (lossOf(part) === "guest") {
    bindSimRng(w.rng);
    return pullGuest(w, o, part, piece);
  }
  if (!isCounted(part) || !(of > 1)) return removePart(w, id, part);
  if (o.lost?.includes(part)) return false;
  const loss = lossOf(part);
  const mobile = o.genes?.mobile?.length ?? 0;
  if (loss === "plasmid" && !mobile) return false;
  const cut = loss === "plasmid" ? plasmidCut(o.cuts?.[part], mobile) : o.cuts?.[part];
  const before = (cut?.gone ?? []).filter((i) => i < of);
  const gone = take(before, piece, of);
  if (!gone) return false;
  if (gone.length >= of) return removePart(w, id, part);
  if (loss === "stores") emptyStores(w, o, 1 / (of - before.length));
  if (loss === "plasmid") {
    // the genes of the ring that was taken; as many are left as there are rings
    const left = Array.from({ length: of }, (_, i) => i).filter((i) => !before.includes(i));
    const at = left.indexOf(gone.at(-1)!);
    o.genes = { ...o.genes!, mobile: o.genes!.mobile.filter((_, k) => k !== at).slice(0, left.length - 1) };
  }
  setCut(o, part, { of, gone });
  if (loss === "tags") markBlast(w, id, (of - gone.length) / of);
  return true;
}

/** Put one piece back, the one that was taken out last. */
export function restorePiece(w: World, id: number, part: string, of: number): boolean {
  const o = w.find(id);
  if (!o || o.dead || !isCounted(part) || !(of > 1) || !canMend(part)) return restorePart(w, id, part);
  if (o.lost?.includes(part)) {
    restorePart(w, id, part);
    setCut(o, part, { of, gone: Array.from({ length: of - 1 }, (_, i) => i + 1) });
    if (lossOf(part) === "tags") markBlast(w, id, 1 / of);
    return true;
  }
  const cut = o.cuts?.[part];
  if (!cut) return false;
  const gone = cut.gone.slice(0, -1);
  setCut(o, part, gone.length ? { of: cut.of, gone } : null);
  if (lossOf(part) === "tags") markBlast(w, id, (cut.of - gone.length) / cut.of);
  return true;
}

/** From a save: only counted parts, only whole numbers that a piece can have, and never a part that is gone as a whole. */
export function normalizeCuts(raw: unknown, lost: readonly string[] = []): Cuts | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Cuts = {};
  for (const [part, c] of Object.entries(raw as Record<string, Partial<PieceCut> | null>)) {
    const of = c?.of;
    if (!isCounted(part) || lost.includes(part) || typeof of !== "number" || !Number.isInteger(of) || of < 2 || of > 64 || !Array.isArray(c?.gone)) continue;
    const gone = [...new Set(c.gone.filter((i) => Number.isInteger(i) && i >= 0 && i < of))];
    if (gone.length > 0 && gone.length < of) out[part] = { of, gone };
  }
  return Object.keys(out).length ? out : undefined;
}

/** From a save: only known parts, each once; undefined when nothing is missing. */
export function normalizeLost(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = [...new Set(raw.filter((p): p is string => typeof p === "string" && canMend(p)))];
  return list.length ? list : undefined;
}
