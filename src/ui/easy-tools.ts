import type { IconId } from "../components/easy/icons.tsx";
import type { World } from "../sim/world.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { applyReagent, doseChips, reagentById } from "./reagents.ts";
import { pipetteDispersionRadiusWorld } from "./tool-preview.ts";

/**
 * Tools of the «Чайник» dock. A held tool acts where the finger is: a tap gives a real portion, a stroke gives a trail
 * of small ones. Everything goes through the public actions of World, the same ones that the science panels use.
 */
export type FlaskId = "salt" | "acid" | "base" | "uv" | "antibiotic" | "peroxide" | "copper" | "virus";
export type ResidentId = "algae" | "hunter" | "grazer" | "filter" | "yeast" | "scavenger" | "jelly" | "school";
export type EasyTool = { kind: "feed" } | { kind: "flask"; id: FlaskId } | { kind: "resident"; id: ResidentId };
export type ElementId = "light" | "heat" | "frost" | "rain" | "shake";

type Item<T extends string> = { id: T; name: string; icon: IconId; tone: string };

export const FEED = { name: "Еда", tone: "#d99a1c" } as const;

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

export const RESIDENTS: readonly Item<ResidentId>[] = [
  { id: "algae", name: "Водоросль", icon: "algae", tone: "#4f9a2f" },
  { id: "hunter", name: "Охотник", icon: "hunter", tone: "#c4473c" },
  { id: "grazer", name: "Пастух", icon: "grazer", tone: "#d0851f" },
  { id: "filter", name: "Инфузория", icon: "filter", tone: "#1f93a6" },
  { id: "yeast", name: "Дрожжи", icon: "yeast", tone: "#b98a3a" },
  { id: "scavenger", name: "Уборщик", icon: "scavenger", tone: "#7b5cc4" },
  { id: "jelly", name: "Медуза", icon: "jelly", tone: "#2f9a6a" },
  { id: "school", name: "Стайка", icon: "school", tone: "#c9a227" },
];

/** Tone of the cloud or the ring that a tool leaves in the water. */
export function toolTone(tool: EasyTool): string {
  if (tool.kind === "feed") return FEED.tone;
  return (tool.kind === "flask" ? FLASKS.find((f) => f.id === tool.id) : RESIDENTS.find((r) => r.id === tool.id))?.tone ?? "#ffffff";
}

export function toolName(tool: EasyTool): string {
  if (tool.kind === "feed") return FEED.name;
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

/** Returns false when nothing got into the drop: a point outside, no room for a cell, nobody to infect. */
export function actWithTool(world: World, tool: EasyTool, at: { x: number; y: number; zUm?: number }, stroke: boolean): boolean {
  const { x, y, zUm } = at;
  if (world.blood || !world.contains(x, y, 0)) return false;
  if (tool.kind === "feed") {
    world.dropNutrients(x, y);
    pour(world, "doc", 0, x, y, zUm);
    return true;
  }
  if (tool.kind === "resident") {
    const gene = speciesByName(tool.id);
    if (!gene) return false;
    const before = world.living();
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

export type Weather = { night: boolean; hot: boolean; cold: boolean };
/** What the sky does now, for the pressed look of the bubbles. Reads only. */
export const weatherOf = (w: Pick<World, "lightPower" | "temp">): Weather => ({ night: w.lightPower < 0.5, hot: w.temp > 1.25, cold: w.temp < 0.75 });

/** Light, heat and frost are switches: the second press brings the usual weather back. */
export function applyElement(world: World, id: ElementId) {
  if (world.blood) return;
  const now = weatherOf(world);
  if (id === "light") {
    world.lightPower = now.night ? 1.2 : 0.2;
    world.holdSky("light");
  } else if (id === "heat" || id === "frost") {
    const back = id === "heat" ? now.hot : now.cold;
    world.temp = back ? 1 : id === "heat" ? HOT : COLD;
    world.holdSky("temp");
  } else if (id === "rain") {
    if (world.dryLock) world.pourFresh();
    else world.disturb("dilution");
  } else world.stir();
}
