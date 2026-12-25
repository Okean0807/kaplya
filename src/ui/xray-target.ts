import type { Particle } from "../sim/blood/adaptive.ts";
import type { FreePhage, PhageGenome, VirusKind } from "../sim/microbial/types.ts";
import type { GeneParcel, Organism, Spore } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import type { Hit, Target } from "./hit-list.ts";

/**
 * Things in the water that are not living cells. Spores and pieces of DNA have no number in the model, so the X-ray keeps
 * the object itself and never writes to it. The choice lives in the interface, not in the World.
 */
export type Thing = { kind: "particle"; item: Particle } | { kind: "phage"; item: FreePhage } | { kind: "carrier" | "vesicle" | "dna"; item: GeneParcel } | { kind: "spore"; item: Spore };
export type ThingKind = Thing["kind"];
/** What is drawn: a bacteriophage and the two viruses of complex cells are different bodies of one kind of particle. */
export type ThingLook = ThingKind | VirusKind;
export const lookOf = (t: Thing): ThingLook => (t.kind === "particle" ? "particle" : t.kind === "phage" ? (t.item.genome.kind ?? "phage") : t.kind);
/** Buttons of the X-ray; both kinds of virus shells are under one of them. */
export type ThingGroup = "phage" | "spore" | "vesicle" | "dna";
export const THING_GROUPS: readonly ThingGroup[] = ["phage", "spore", "vesicle", "dna"];
export const groupOf = (kind: ThingKind): ThingGroup => (kind === "carrier" || kind === "particle" ? "phage" : kind);

export function listThings(world: World, group: ThingGroup): Thing[] {
  if (group === "spore") return world.spores.filter((s) => s.life > 0).map((item) => ({ kind: "spore", item }));
  const parcels = world.parcels.filter((p) => p.kind === group && p.life > 0);
  if (group !== "phage") return parcels.map((item) => ({ kind: group, item }));
  return [...world.microbes.phages.map((item): Thing => ({ kind: "phage", item })), ...parcels.map((item): Thing => ({ kind: "carrier", item })), ...particlesOf(world).map((item): Thing => ({ kind: "particle", item }))];
}

/** Virus particles of the blood (phase 22C); read only. */
const particlesOf = (world: World): readonly Particle[] => world.blood?.adaptive.particles ?? [];

export function countThings(world: World): Record<ThingGroup, number> {
  const n = { phage: world.microbes.phages.length + particlesOf(world).length, spore: world.spores.length, vesicle: 0, dna: 0 };
  for (const p of world.parcels) n[p.kind]++;
  return n;
}

export function nearestThing(world: World, group: ThingGroup, x: number, y: number, reach = Infinity): Thing | null {
  let best: Thing | null = null;
  let bestD = reach;
  for (const t of listThings(world, group)) {
    const d = Math.hypot(t.item.x - x, t.item.y - y);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

export function isPresent(world: World, t: Thing): boolean {
  if (t.kind === "particle") return particlesOf(world).includes(t.item);
  if (t.kind === "phage") return world.microbes.phages.includes(t.item);
  if (t.kind === "spore") return t.item.life > 0 && world.spores.includes(t.item);
  return t.item.life > 0 && world.parcels.includes(t.item);
}

export type ThingWatch = {
  thing: Thing;
  /** Drop time of the last look. */
  seen: number;
  /** Phages with the very same genome at that time: with two of them gone nobody can tell which one infected a cell. */
  twins: number;
  /** Cells of that time, to tell a new cell and a loaded drop. */
  cells: ReadonlySet<Organism>;
};

const sameGenome = (a: PhageGenome, b: PhageGenome) => a.receptor === b.receptor && a.latent === b.latent && a.burst === b.burst && a.decay === b.decay && a.breadth === b.breadth && a.snippet === b.snippet && a.kind === b.kind;
const twinsOf = (world: World, t: Thing) => (t.kind === "phage" ? world.microbes.phages.filter((p) => sameGenome(p.genome, t.item.genome)).length : 0);

export function watchThing(world: World, thing: Thing): ThingWatch | null {
  if (!isPresent(world, thing)) return null;
  return { thing, seen: world.time, twins: twinsOf(world, thing), cells: new Set(world.orgs) };
}

export type ThingFate =
  /** Another drop was loaded: there is nothing to tell. */
  | { type: "reloaded" }
  | { type: "infected" | "hatched"; cellId: number }
  | { type: "eaten" | "taken" | "decayed" | "crowded" | "unknown" };

/** Farther than a thing drifts between two looks at the usual speeds; the cells themselves are matched exactly. */
const NEAR = 90;

/** What happened to a watched thing that is gone. Only what the model shows for sure gets a name. */
export function thingFate(world: World, w: ThingWatch): ThingFate {
  const { thing } = w;
  if (world.time < w.seen || (w.cells.size > 0 && world.orgs.length > 0 && !world.orgs.some((o) => w.cells.has(o)))) return { type: "reloaded" };
  const past = world.time - w.seen + 0.05;
  const near = (o: Organism) => !o.dead && Math.hypot(o.x - thing.item.x, o.y - thing.item.y) < NEAR;
  if (thing.kind === "particle") {
    const b = world.blood;
    const hosts = b ? world.orgs.filter((o) => near(o) && b.adaptive.infected.get(o.id)?.kind === thing.item.kind && b.adaptive.infected.get(o.id)!.elapsed <= past) : [];
    return hosts.length === 1 ? { type: "infected", cellId: hosts[0]!.id } : { type: hosts.length === 0 ? "decayed" : "unknown" };
  }
  if (thing.kind === "phage") {
    const hosts = world.orgs.filter((o) => near(o) && o.infection != null && o.infection.elapsed <= past && sameGenome(o.infection.genome, thing.item.genome));
    const gone = w.twins - twinsOf(world, thing);
    if (hosts.length === 1 && gone === 1) return { type: "infected", cellId: hosts[0]!.id };
    return { type: hosts.length === 0 ? "decayed" : "unknown" };
  }
  const life = thing.item.life;
  if (life > 0) return { type: "crowded" };
  // the model sets exactly 0 when a cell takes the thing or the spore sprouts; ageing goes below it
  if (thing.kind !== "spore") return { type: life === 0 ? "taken" : "decayed" };
  if (life < 0) return { type: "decayed" };
  const s = thing.item;
  if (s.age <= s.hatch) return { type: "eaten" };
  const young = world.orgs.filter((o) => near(o) && !w.cells.has(o) && o.bornAt >= w.seen && o.generation === s.generation && o.domain === s.domain && o.photo === s.genome.photo && o.armor === s.genome.armor);
  return young.length === 1 ? { type: "hatched", cellId: young[0]!.id } : { type: "unknown" };
}

/** The next (1) or the previous (-1) one of a list that closes into a ring; the list may change between two steps. */
export function stepIn<T>(list: readonly T[], at: number, dir: 1 | -1): T | null {
  if (list.length === 0) return null;
  if (at < 0) return list[dir === 1 ? 0 : list.length - 1]!;
  return list[(at + dir + list.length) % list.length]!;
}

/** Place of the opened object among all of its kind, in the order of the arrows. */
export type Rank = { at: number; of: number };
const rank = (at: number, of: number): Rank | null => (at < 0 ? null : { at: at + 1, of });

export function rankThing(world: World, t: Thing): Rank | null {
  const list = listThings(world, groupOf(t.kind));
  return rank(list.findIndex((x) => x.item === t.item), list.length);
}

export function rankCell(world: World, id: number | null): Rank | null {
  const ids = cellIds(world);
  return rank(id == null ? -1 : ids.indexOf(id), ids.length);
}

const cellIds = (world: World) => world.orgs.filter((o) => !o.dead).map((o) => o.id).sort((a, b) => a - b);

export function stepThing(world: World, t: Thing, dir: 1 | -1): Thing | null {
  const list = listThings(world, groupOf(t.kind));
  return stepIn(list, list.findIndex((x) => x.item === t.item), dir);
}

export function stepCell(world: World, id: number | null, dir: 1 | -1): number | null {
  const ids = cellIds(world);
  return stepIn(ids, id == null ? -1 : ids.indexOf(id), dir);
}

/**
 * A tap on the drop while the section is open: the best object under the finger that is not the opened cell. Specks have
 * no section, and there is no list to choose from, so the X-ray never loses its object by a tap.
 */
export function xrayTap(hits: readonly Hit[], opened: number | null): Exclude<Target, { type: "speck" }> | null {
  for (const h of hits) {
    if (h.target.type === "speck" || (h.target.type === "cell" && h.target.id === opened)) continue;
    return h.target;
  }
  return null;
}

/** The cell to open for a row of «Живые виды»: the next one of these lineages after the opened cell, in a ring. */
export function cellOfLines(world: World, lineages: readonly number[], opened: number | null): number | null {
  const ids = world.orgs.filter((o) => !o.dead && lineages.includes(o.lineage)).map((o) => o.id).sort((a, b) => a - b);
  return ids.find((id) => id > (opened ?? -1)) ?? ids[0] ?? null;
}
