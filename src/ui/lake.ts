/**
 * «Солёное озеро» on the screen: how it starts, how its sky stays calm and what the rain button does there.
 * The rules of the salt are those of the model (A085–A088); nothing here draws a random number.
 */
import type { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { GENTLE_S } from "./gentle-sky.ts";

/** Salt that the water of the lake keeps coming back to. */
export const LAKE_BRINE = 0.85;
/** No rain of the lake, by button or from the sky, takes the salt below this; the salt lovers die under 0,25. */
export const LAKE_FLOOR = 0.45;
/** Model seconds of one shower over the lake. */
export const LAKE_RAIN_S = 12;
/** Share of the salt that is left right after a press. */
const THINNED = 0.68;
const CRYSTALS = [
  [-160, 0],
  [160, 0],
  [0, 160],
] as const;

export type LakeSky = Pick<World, "brine" | "weather" | "weatherLeft" | "salt" | "dryLock" | "protocolLock">;

/** Puts the brine, the calm sky and the first crystals on a drop that has just got the community of the lake. */
export function fillLake(w: World): void {
  w.brine = LAKE_BRINE;
  w.weather = "clear";
  w.weatherLeft = GENTLE_S;
  for (const [x, y] of CRYSTALS) w.putCrystal(CX + x, CY + y);
}

const showers = (w: Pick<World, "weather">) => w.weather === "rain" || w.weather === "snow";

/** The clock asks before every step: a lake rolls no weather of its own, and a shower ends soon. */
export function keepLakeCalm(w: LakeSky): void {
  if (w.brine === null || w.protocolLock || w.dryLock) return;
  if (showers(w) && w.salt > LAKE_FLOOR) {
    w.weatherLeft = Math.min(w.weatherLeft, LAKE_RAIN_S);
    if (w.weatherLeft > 0.5) return;
  } else if (w.weather === "clear" && w.weatherLeft > 0.5) return;
  w.weather = "clear";
  w.weatherLeft = GENTLE_S;
}

/** One press of «Дождь»: the water thins at once, the size of the lake stays, and a short shower falls. */
export function lakeRain(w: World): void {
  const salt = Math.min(w.salt, Math.max(LAKE_FLOOR, w.salt * THINNED));
  w.salt = salt;
  w.chemicals.syncSolids(salt);
  w.weather = "rain";
  w.weatherLeft = LAKE_RAIN_S;
}

export const PINK = [255, 110, 166] as const;
/** How strongly the salt lovers tint the water of the lake: none once it is fresh. The picture and «Цвет воды» read it. */
export const pinkOf = (w: Pick<World, "brine" | "salt">): number => (w.brine === null ? 0 : 0.55 * Math.min(1, Math.max(0, (w.salt - 0.25) / 0.5)));

/** Where the buttons of «Наука» put things: one place after another, so that a second press is seen. */
const SPOTS = [[0, -170], [-170, 40], [170, 40], [0, 190]] as const;

export type LakeThing = "crystal" | "oil" | "no-oil";

export function putInLake(w: Pick<World, "crystals" | "oil" | "putCrystal" | "toggleOil">, what: LakeThing): void {
  if (what === "no-oil") {
    for (const spot of [...(w.oil ?? [])]) w.toggleOil(spot.x, spot.y);
    return;
  }
  const taken = what === "crystal" ? (w.crystals ?? []) : (w.oil ?? []);
  // the first place that nothing of this kind covers; with all taken the first one again
  const [dx, dy] = SPOTS.find(([x, y]) => taken.every((t) => Math.hypot(t.x - (CX + x), t.y - (CY + y)) > 100)) ?? SPOTS[0];
  if (what === "crystal") w.putCrystal(CX + dx, CY + dy);
  else {
    const under = w.oil?.find((s) => Math.hypot(s.x - (CX + dx), s.y - (CY + dy)) <= s.r);
    if (!under) w.toggleOil(CX + dx, CY + dy);
  }
}
