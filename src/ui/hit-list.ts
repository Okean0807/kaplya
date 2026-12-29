import type { Mote, Toxin } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import { energyShare } from "./cell-condition.ts";
import { readCellDetails } from "./inspect.ts";
import { cellStatus, domainName } from "./plain-language.ts";
import { listThings, lookOf, THING_GROUPS, type Thing } from "./xray-target.ts";
import { THING_LIFE, THING_NAME } from "./xray-things.ts";

type Pair = readonly [plain: string, science: string];

/** Food, minerals and clouds of poison: a name and a line of text, no section. */
export type SpeckKind = "mineral" | "plankton" | "nectar" | "detritus" | "toxin" | "puff";
export type Speck = { kind: SpeckKind; item: Mote | Toxin };
export type Target = { type: "cell"; id: number } | { type: "thing"; thing: Thing } | { type: "speck"; speck: Speck };
/** `off` is the distance from the tap to the middle of the object, `r` its radius; both in screen pixels. */
export type Hit = { target: Target; off: number; r: number };

/** Width of a finger, px: the same at any zoom, in 2D and in 3D. */
export const REACH_PX = 22;
export const LIST_MAX = 5;
/** Two objects closer to each other than this cannot be told apart by a finger. */
const TIE_PX = 6;
/** Specks are many and lie everywhere: they come after any cell and any virus near the finger. */
const SPECK_PX = REACH_PX;

export const SPECK_NAME: Record<SpeckKind, Pair> = {
  mineral: ["Минералы", "Минеральная частица"],
  plankton: ["Планктон", "Фитопланктон"],
  nectar: ["Нектар", "Нектар: выделения фототрофов"],
  detritus: ["Остатки", "Детрит"],
  toxin: ["Облако яда", "Облако токсина"],
  puff: ["Яд хищной клетки", "Токсин, выпущенный клеткой"],
};

export const SPECK_TEXT: Record<SpeckKind, Pair> = {
  mineral: ["Крупинка с солями. Питает зелёные клетки, сама не живая.", "Источник неорганических элементов для фототрофов, неживая частица."],
  plankton: ["Крошечная зелёная еда. Растёт на свету, её цедят и глотают другие клетки.", "Растёт на свету; корм для фильтраторов и пастбищных форм. В модели это частица без внутреннего строения."],
  nectar: ["Сладкая капля, которую роняют зелёные клетки. Её пьют другие жители.", "Органика, выделенная фототрофами; корм для форм, пьющих нектар."],
  detritus: ["Кусочек погибшей клетки. Его доедают уборщики.", "Органические остатки; корм для сапротрофов."],
  toxin: ["Яд в воде. Клетки внутри облака теряют силы. Со временем он исчезнет.", "Клетки внутри облака несут потери энергии; облако распадается со временем."],
  puff: ["Облако, которым клетка защищается или охотится. Со временем оно исчезнет.", "Выпущено клеткой с высоким аллелем яда; распадается со временем."],
};

/** The short line under the name of a speck: whether it is alive and what it is for. */
export const SPECK_LIFE: Record<SpeckKind, Pair> = {
  mineral: ["не живое: соли для зелёных клеток", "неживая неорганическая частица"],
  plankton: ["еда: растёт на свету", "пищевая частица, растёт на свету"],
  nectar: ["не живой: сладкая еда", "органика, не клетка"],
  detritus: ["не живое: кусочек погибшей клетки", "неживая органика"],
  toxin: ["не живой: яд в воде", "токсин, не организм"],
  puff: ["не живой: яд, выпущенный клеткой", "выделенный токсин, не организм"],
};

export function listSpecks(world: World): Speck[] {
  const of = (kind: SpeckKind, items: readonly (Mote | Toxin)[]) => items.map((item): Speck => ({ kind, item }));
  return [...of("mineral", world.motes), ...of("detritus", world.detritus), ...of("plankton", world.plankton), ...of("nectar", world.nectar), ...of("toxin", world.toxins), ...of("puff", world.puffs)];
}

const kindOf = (t: Target): string => (t.type === "cell" ? `cell${t.id}` : t.type === "thing" ? lookOf(t.thing) : t.speck.kind);
const costOf = (h: Hit) => Math.max(0, h.off - h.r) + (h.target.type === "speck" ? SPECK_PX : 0);

/** Objects under a finger, the best first. Of equal particles only the nearest one stays. */
export function sortHits(all: readonly Hit[]): Hit[] {
  const seen = new Set<string>();
  return all
    .filter((h) => h.off - h.r <= REACH_PX)
    .sort((a, b) => costOf(a) - costOf(b) || a.off - b.off)
    .filter((h) => {
      const kind = kindOf(h.target);
      return !seen.has(kind) && seen.add(kind);
    });
}

/** What to offer: nothing when the first one is clearly meant. */
export function choicesOf(hits: readonly Hit[]): Hit[] {
  const [a, b] = hits;
  return a && b && b.target.type !== "speck" && costOf(b) - costOf(a) < TIE_PX ? hits.slice(0, LIST_MAX) : [];
}

/** Everything of the flat view near a point of the drop; `px` is the size of a screen pixel there. */
export function hitsAt(world: World, x: number, y: number, px: number, place: (o: World["orgs"][number]) => { x: number; y: number }, placeSmall: (m: { x: number; y: number }) => { x: number; y: number } = (m) => m): Hit[] {
  const all: Hit[] = [];
  const add = (target: Target, p: { x: number; y: number }, r: number) => all.push({ target, off: Math.hypot(p.x - x, p.y - y) / px, r: r / px });
  for (const o of world.orgs) if (!o.dead) add({ type: "cell", id: o.id }, place(o), o.radius);
  for (const g of THING_GROUPS) for (const thing of listThings(world, g)) add({ type: "thing", thing }, thing.kind === "spore" ? placeSmall(thing.item) : thing.item, 0);
  for (const speck of listSpecks(world)) add({ type: "speck", speck }, "r" in speck.item ? speck.item : placeSmall(speck.item), "r" in speck.item ? speck.item.r : 0);
  return sortHits(all);
}

/** `hue` is the colour of the cell in the drop: relatives share a name, the colour and the energy tell them apart. */
/** `life`: a short status for a thing whose note is a whole sentence. */
export type TargetText = { name: string; note: string; warn: boolean; hue?: number; life?: string };

export function targetText(world: World, t: Target, science: boolean): TargetText {
  const i = science ? 1 : 0;
  if (t.type === "speck") return { name: SPECK_NAME[t.speck.kind][i], note: SPECK_TEXT[t.speck.kind][i], life: SPECK_LIFE[t.speck.kind][i], warn: false };
  if (t.type === "thing") return { name: THING_NAME[lookOf(t.thing)][i], note: THING_LIFE[lookOf(t.thing)][i], warn: false };
  const d = readCellDetails(world, t.id);
  if (!d) return { name: "Клетка погибла", note: "", warn: true };
  const status = cellStatus(d, science);
  return { name: d.name, note: `${domainName(d.domain, science, d.form)} · ${status.text} · энергия ${Math.round(energyShare(d.energy) * 100)} %`, warn: status.tone === "warn", hue: d.hue };
}
