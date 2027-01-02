import type { IconId } from "../components/easy/icons.tsx";
import type { World } from "../sim/world.ts";
import type { DropFx, Rgb, SplashLook, StreamLook } from "./drop-fx.ts";
import type { Cue } from "./sound.ts";
import type { Genome } from "../sim/world/shared.ts";
import type { PlaySpeciesId } from "../sim/world/species-play.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { BEAM_REACH, CHURN_REACH, type Churn } from "../sim/world/toys.ts";
import { DISEASE_IDS, type DiseaseId } from "../sim/blood/clinic.ts";
import { threatRefusal } from "./blood-threats.ts";
import { lakeRain } from "./lake.ts";
import { CLINIC_SPLASH, clinicCue, clinicEntry, PROCEDURES, type ClinicTool } from "./clinic-tools.ts";
import { applyReagent, doseChips, reagentById } from "./reagents.ts";
import { pipetteDispersionRadiusWorld } from "./tool-preview.ts";

/**
 * Tools of the «Чайник» dock. A held tool acts where the finger is: a tap gives a real portion, a stroke gives a trail
 * of small ones. Everything goes through the public actions of World, the same ones that the science panels use.
 */
export type FlaskId = "salt" | "acid" | "base" | "uv" | "antibiotic" | "peroxide" | "copper" | "virus";
export type ResidentId = PlaySpeciesId | "algae" | "yeast" | "grazer" | "parasite" | "halo";
export type EasyTool = { kind: "feed" } | { kind: "flask"; id: FlaskId } | { kind: "resident"; id: ResidentId } | ToyTool | ClinicTool;
export type ElementId = "light" | "heat" | "frost" | "rain" | "shake";

type Item<T extends string> = { id: T; name: string; icon: IconId; tone: string };

export const FLASKS: readonly (Item<FlaskId> & { reagent?: string })[] = [
  { id: "salt", name: "Соль", icon: "salt", tone: "#8fb4c4", reagent: "dissolvedSolids" },
  { id: "acid", name: "Кислота", icon: "lemon", tone: "#e8842b", reagent: "acid" },
  { id: "base", name: "Щёлочь", icon: "soap", tone: "#8a5bd0", reagent: "base" },
  { id: "uv", name: "УФ", icon: "uv", tone: "#5a45d6" },
  { id: "antibiotic", name: "Антибиотик", icon: "pill", tone: "#d1566a", reagent: "antibiotic" },
  { id: "peroxide", name: "Перекись", icon: "bubbles", tone: "#5fa8c9", reagent: "peroxide" },
  { id: "copper", name: "Медь", icon: "skull", tone: "#159a92", reagent: "copper" },
  { id: "virus", name: "Вирусы", icon: "virus", tone: "#c4447f", reagent: "phage" },
];

/** `gene`: the founder in the model when its name differs; `group`: sown as a family of this many. */
export const RESIDENTS: readonly (Item<ResidentId> & { habit: string; gene?: string; group?: number })[] = [
  { id: "amoeba", name: "Амёба", habit: "Медленно обнимает добычу", icon: "amoeba", tone: "#9a5bd6" },
  { id: "ciliate", name: "Инфузория", habit: "Шустрая, вся в ресничках", icon: "filter", tone: "#1f93a6" },
  { id: "spirillum", name: "Спирилла", habit: "Ввинчивается, как штопор", icon: "spirillum", tone: "#c4447f" },
  { id: "diatom", name: "Диатомея", habit: "Хрусталь, сияет на свету", icon: "diatom", tone: "#2f9a80" },
  { id: "chain", name: "Цепочка", habit: "Держится своей семьи", icon: "chain", tone: "#3f9a3a", group: 4 },
  { id: "whale", name: "Кит", habit: "Мирно цедит мелкую еду", icon: "whale", tone: "#3f6fc4" },
  { id: "harpoon", name: "Гарпун", habit: "Стремительный, бьёт жалом", icon: "harpoon", tone: "#c4473c" },
  { id: "armadillo", name: "Броненосец", habit: "В беде прячется в спору", icon: "armadillo", tone: "#b06a2a" },
  { id: "algae", name: "Водоросль", habit: "Ловит свет, даёт кислород", icon: "algae", tone: "#4f9a2f", gene: "spore" },
  { id: "yeast", name: "Дрожжи", habit: "Стоят и растят почки", icon: "yeast", tone: "#b98a3a" },
  { id: "grazer", name: "Пастух", habit: "Щиплет водоросли", icon: "grazer", tone: "#d0851f" },
  { id: "cleaner", name: "Санитар", habit: "Разрушает антибиотик", icon: "cleaner", tone: "#1fa890" },
  { id: "parasite", name: "Паразит", habit: "Цепляется и сосёт силы", icon: "leech", tone: "#b8404f" },
  { id: "halo", name: "Солелюб", habit: "Квадратик из рассола", icon: "halo", tone: "#c4527f" },
];

/** What a person can do to the water and to the cells with a finger. `alt` is the second face of a two-sided toy. */
export type ToyId = "whirl" | "magnet" | "mutator" | "laser" | "bubble" | "mist" | "crystal" | "oil";
export type ToyTool = { kind: "toy"; id: ToyId; alt?: boolean };
type Side = { name: string; hint: string };
export const TOYS: readonly (Item<ToyId> & { hint: string; /** Names of the two sides on the switch. */ sides?: readonly [Side, Side] })[] = [
  { id: "whirl", name: "Водоворот", hint: "держите палец и кружите воду", icon: "whirl", tone: "#2b86c4" },
  {
    id: "magnet",
    name: "Магнит",
    hint: "",
    icon: "magnet",
    tone: "#d1464f",
    sides: [
      { name: "Собрать", hint: "держите палец: все плывут к нему" },
      { name: "Распугать", hint: "держите палец: все плывут прочь" },
    ],
  },
  { id: "mutator", name: "Мутатор", hint: "ведите лучом по клеткам", icon: "mutator", tone: "#9a4fd0" },
  { id: "laser", name: "Лазер", hint: "крупную режет, мелкая лопается", icon: "laser", tone: "#d9592b" },
  { id: "bubble", name: "Пузырёк", hint: "поставьте, а потом лопните", icon: "bubble", tone: "#4fa3c9" },
  {
    id: "mist",
    name: "Туман и лёд",
    hint: "",
    icon: "mist",
    tone: "#2f9a6a",
    sides: [
      { name: "Лечить", hint: "ведите: раны и яд уходят" },
      { name: "Заморозить", hint: "ведите: клетки засыпают" },
    ],
  },
  { id: "crystal", name: "Кристалл соли", hint: "нажмите: он растворится и посолит воду", icon: "crystal", tone: "#5f8fb8" },
  { id: "oil", name: "Плёнка масла", hint: "нажмите, а повторное касание уберёт", icon: "oilfilm", tone: "#9a7a2a" },
];
const toyOf = (id: ToyId) => TOYS.find((t) => t.id === id)!;
const sideOf = (t: ToyTool): Side => toyOf(t.id).sides?.[t.alt ? 1 : 0] ?? toyOf(t.id);

/** Line over the dock for a held tool: its name and what to do. */
export function toolHint(tool: EasyTool, blood = false): { name: string; hint: string } {
  const act = blood && tool.kind === "toy" ? PROCEDURES.find((p) => p.id === tool.id) : undefined;
  if (act) return { name: act.name, hint: act.hint };
  if (tool.kind === "toy") return { name: toolName(tool), hint: sideOf(tool).hint };
  if (tool.kind === "clinic") return { name: toolName(tool), hint: clinicEntry(tool.id).hint };
  return { name: toolName(tool), hint: "нажмите или ведите по капле" };
}

/** Toys that work on every frame while the finger is down, also when it rests. */
export function streamOf(tool: EasyTool): { look: StreamLook; churn: Churn | null; reach: number } | null {
  if (tool.kind !== "toy") return null;
  if (tool.id === "whirl") return { look: "whirl", churn: "whirl", reach: CHURN_REACH.whirl };
  if (tool.id === "magnet") return tool.alt ? { look: "push", churn: "push", reach: CHURN_REACH.push } : { look: "pull", churn: "pull", reach: CHURN_REACH.pull };
  return tool.id === "mutator" ? { look: "beam", churn: null, reach: BEAM_REACH } : null;
}

/** The same cell does not mutate again while the beam still rests on it. */
export const MUTATE_AGAIN_MS = 900;

/** One finger on the drop: from the touch until it is lifted. */
export class ToyHand {
  private readonly struck = new Map<number, number>();
  private stream: { tool: ToyTool; x: number; y: number; at: number } | null = null;

  /** The finger is at this point. True when the toy has to be driven on every frame. */
  hold(tool: EasyTool, x: number, y: number, now: number): boolean {
    if (tool.kind !== "toy" || !streamOf(tool)) return false;
    if (this.stream && this.stream.tool.id === tool.id) Object.assign(this.stream, { tool, x, y });
    else this.stream = { tool, x, y, at: now };
    return true;
  }

  release() {
    this.stream = null;
    this.struck.clear();
  }

  /** One frame of a held stream; false when nothing is held any more. */
  frame(world: World, fx: DropFx, now: number): boolean {
    const s = this.stream;
    const kind = s && streamOf(s.tool);
    if (!s || !kind || (world.blood && s.tool.id !== "whirl")) return false;
    const seconds = Math.min(0.1, Math.max(0, (now - s.at) / 1000));
    s.at = now;
    fx.flow(kind.look, s.x, s.y, kind.reach, now);
    if (kind.churn) world.churn(kind.churn, s.x, s.y, seconds);
    else {
      for (const [id, at] of this.struck) if (now - at > MUTATE_AGAIN_MS) this.struck.delete(id);
      for (const id of world.mutateNear(s.x, s.y, new Set(this.struck.keys()))) {
        this.struck.set(id, now);
        const o = world.find(id);
        if (o) fx.splash("mutate", [255, 255, 255], o.x, o.y, now, o.radius > 9);
      }
    }
    return true;
  }
}

/** Colour and kind of the cloud that a reagent leaves in the water, by the id of the reagent rack. */
const SPLASHES: Record<string, readonly [SplashLook, Rgb]> = {
  doc: ["cloud", [255, 200, 60]],
  dissolvedSolids: ["cloud", [240, 248, 255]],
  acid: ["cloud", [255, 142, 40]],
  base: ["cloud", [176, 108, 255]],
  uv: ["flash", [160, 120, 255]],
  antibiotic: ["cloud", [255, 120, 140]],
  peroxide: ["fizz", [235, 248, 255]],
  copper: ["cloud", [52, 224, 206]],
  phage: ["cloud", [255, 120, 180]],
  chemo: ["cloud", [190, 120, 255]],
  seed: ["seed", [190, 255, 150]],
};

export function splashAt(fx: DropFx, id: string, x: number, y: number, now: number, big: boolean) {
  const [look, tone] = SPLASHES[id] ?? CLINIC_SPLASH[id as ClinicTool["id"]] ?? ["cloud", [190, 240, 255] as const];
  fx.splash(look, tone, x, y, now, big);
}

const TOY_CUE: Record<ToyId, Cue> = { whirl: "swish", magnet: "swish", mutator: "chime", laser: "zap", bubble: "pop", mist: "swish", crystal: "chime", oil: "drip" };
export const cueOf = (tool: EasyTool): Cue =>
  tool.kind === "toy" ? TOY_CUE[tool.id] : tool.kind === "clinic" ? clinicCue(tool.id) : tool.kind === "resident" ? "pop" : tool.kind === "flask" ? "fizz" : "drip";

/** Name of the splash of a held tool. */
export function splashOf(tool: Exclude<EasyTool, ToyTool>): string {
  if (tool.kind === "feed") return "doc";
  if (tool.kind === "clinic") return tool.id;
  return tool.kind === "resident" ? "seed" : (FLASKS.find((f) => f.id === tool.id)?.reagent ?? "uv");
}

export function toolName(tool: EasyTool): string {
  if (tool.kind === "feed") return "Еда";
  if (tool.kind === "clinic") return clinicEntry(tool.id).name;
  if (tool.kind === "toy") return toyOf(tool.id).sides ? sideOf(tool).name : toyOf(tool.id).name;
  return (tool.kind === "flask" ? FLASKS.find((f) => f.id === tool.id) : RESIDENTS.find((r) => r.id === tool.id))?.name ?? "";
}

/** World units and milliseconds between two portions of one stroke. */
export const STROKE_STEP = 26;
export const STROKE_GAP_MS = 70;

export type Stroke = { x: number; y: number; at: number };
/** True when a stroke has gone far enough from its last portion. */
export const strokeDue = (last: Stroke | null, x: number, y: number, now: number): boolean => !last || (now - last.at >= STROKE_GAP_MS && Math.hypot(x - last.x, y - last.y) >= STROKE_STEP);

function pour(world: World, id: string, level: 0 | 1 | 2, x: number, y: number, zUm?: number): boolean {
  const item = reagentById(id);
  return item !== undefined && applyReagent(world, item, doseChips(item, "spread")[level], "spread", { x, y, zUm }) > 0;
}

/** Sisters of one line, side by side: only those keep together. */
function sowFamily(world: World, gene: Genome, x: number, y: number, count: number): boolean {
  const before = world.living();
  world.sow(gene, x, y);
  const first = world.living() > before ? world.orgs[world.orgs.length - 1] : undefined;
  if (!first) return false;
  for (let i = 1; i < count; i++) {
    const twin = world.cloneCell(first.id);
    if (!twin) break;
    world.placeCell(twin.id, x + (i % 2 === 0 ? -1 : 1) * Math.ceil(i / 2) * first.radius * 2.6, y + (i % 2 === 0 ? 1 : -1) * first.radius);
  }
  return true;
}

/** A touch of a toy that acts at once; it also leaves its own picture. The streams are driven by `ToyHand`. */
export function touchWithToy(world: World, tool: ToyTool, at: { x: number; y: number }, stroke: boolean, fx: DropFx, now: number): boolean {
  const { x, y } = at;
  if ((world.blood && tool.id !== "laser") || !world.contains(x, y, 0)) return false;
  if (tool.id === "laser") {
    const shot = world.zap(x, y);
    // a miss is seen too: a small flash in the water
    fx.splash("laser", [255, 120, 120], shot?.x ?? x, shot?.y ?? y, now, shot !== null);
    if (shot?.what === "burst") fx.splash("burst", [255, 206, 120], shot.x, shot.y, now, true);
    return true;
  }
  if (tool.id === "bubble") {
    if (stroke) return false;
    const done = world.toggleBubble(x, y);
    if (done) fx.splash(done === "popped" ? "pop" : "seed", [220, 246, 255], x, y, now, true);
    return done !== null;
  }
  if (tool.id === "crystal" || tool.id === "oil") {
    if (stroke) return false;
    const done = tool.id === "crystal" ? world.putCrystal(x, y) : world.toggleOil(x, y);
    if (done) fx.splash(done === "removed" ? "pop" : "seed", tool.id === "crystal" ? [240, 248, 255] : [255, 214, 110], x, y, now, true);
    return done !== null;
  }
  if (tool.id !== "mist") return false;
  if (tool.alt) world.chill(x, y);
  else world.soothe(x, y);
  fx.splash(tool.alt ? "freeze" : "mist", tool.alt ? [150, 214, 255] : [120, 240, 150], x, y, now, true);
  return true;
}

/** The threat a held tool sows, or null for every other tool. */
export const threatOf = (tool: EasyTool): DiseaseId | null => (tool.kind === "clinic" && (DISEASE_IDS as readonly string[]).includes(tool.id) ? (tool.id as DiseaseId) : null);

/** Returns false when nothing got into the drop: a point outside, no room for a cell, nobody to infect. */
export function actWithTool(world: World, tool: Exclude<EasyTool, ToyTool>, at: { x: number; y: number; zUm?: number }, stroke: boolean): boolean {
  const { x, y, zUm } = at;
  if (tool.kind === "clinic") {
    const threat = threatOf(tool);
    // one more portion is refused where the drop can hold no more of it
    if (threat && threatRefusal(world, threat)) return false;
    return world.treat(tool.id, x, y, stroke, tool.donor);
  }
  if (world.blood || !world.contains(x, y, 0)) return false;
  if (tool.kind === "feed") {
    world.dropNutrients(x, y);
    pour(world, "doc", 0, x, y, zUm);
    return true;
  }
  if (tool.kind === "resident") {
    const who = RESIDENTS.find((r) => r.id === tool.id);
    const gene = speciesByName(who?.gene ?? tool.id);
    if (!gene) return false;
    const before = world.living();
    if (who?.group) return sowFamily(world, gene, x, y, stroke ? 1 : who.group);
    for (let i = 0; i < (stroke ? 1 : 2); i++) world.sow(gene, x + i * 9, y);
    return world.living() > before;
  }
  if (tool.id === "uv") {
    world.uvPulse(x, y, pipetteDispersionRadiusWorld(world.geometry.footprintRadiusWorld), stroke ? 0.6 : 2);
    return true;
  }
  const reagent = FLASKS.find((f) => f.id === tool.id)?.reagent;
  return reagent !== undefined && pour(world, reagent, stroke ? 0 : 2, x, y, zUm);
}

export const HOT = 1.45;
export const COLD = 0.55;
/** Heat pressed in frost: about 25 °C, where the cells wake up and are not too hot yet. */
export const WARM = 1.2;

export type Weather = { night: boolean; hot: boolean; cold: boolean };
/** What the sky does now, for the pressed look of the bubbles. Reads only. */
export const weatherOf = (w: Pick<World, "lightPower" | "temp">): Weather => ({ night: w.lightPower < 0.5, hot: w.temp > 1.25, cold: w.temp < 0.75 });

const FREEZING: readonly string[] = ["frost", "snow"];

/** Heat ends frost and snow, frost ends a drought. The sky then stays calm for a while; drying that the person has started goes on. */
function calmSky(world: World, ends: readonly string[]) {
  if (world.dryLock || !ends.includes(world.weather)) return;
  world.weather = "clear";
  world.weatherLeft = Math.max(world.weatherLeft, 60);
}

/**
 * Light, heat and frost are switches: the second press brings the usual weather back. Out of the cold the first press of heat
 * only warms the drop, so that the cells wake up; the next one makes it hot.
 */
export function applyElement(world: World, id: ElementId) {
  if (world.blood) return;
  const now = weatherOf(world);
  if (id === "light") {
    world.lightPower = now.night ? 1.2 : 0.2;
    world.holdSky("light");
  } else if (id === "heat" || id === "frost") {
    const freezing = now.cold || FREEZING.includes(world.weather);
    const back = id === "heat" ? now.hot : now.cold;
    world.temp = id === "heat" && freezing ? WARM : back ? 1 : id === "heat" ? HOT : COLD;
    // a switch turned off ends its own weather as well
    calmSky(world, id === "heat" || back ? FREEZING : []);
    calmSky(world, id === "frost" || back ? ["drought"] : []);
    world.holdSky("temp");
  } else if (id === "rain") {
    if (world.dryLock) world.pourFresh();
    else if (world.brine !== null) lakeRain(world);
    else world.disturb("dilution");
  } else world.stir();
}
