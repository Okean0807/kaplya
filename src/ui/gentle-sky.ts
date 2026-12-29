/**
 * «Мягкая погода» of the playful screen. The sky of the model rolls droughts, dust, frost, snow and floods, and each of them can put a
 * whole drop to sleep before a beginner has looked at it. Here the screen picks the next weather itself, just before the
 * model would roll it, so the model announces nothing that is not there. The rules of the weather stay those of the model;
 * no random number is drawn, and «Наука» never uses this.
 */
import type { World } from "../sim/world.ts";

export type SkyWorld = Pick<World, "blood" | "exchange" | "protocolLock" | "dryLock" | "season" | "weather" | "weatherLeft">;

/** Set by the app. The clock of the living drop asks before every step. */
export const liveSky = { gentle: false };

/** Model seconds of one weather: the middle of what the model gives (70 to 150). */
export const GENTLE_S = 110;
/** The model rolls when its count reaches zero; no step of the clock is longer than this. */
const SOON = 0.5;

/** Clear sky and one mild weather that the model knows for the season, in turn. */
const mildOf = (season: SkyWorld["season"]) => (season === "spring" || season === "summer" ? "bloom" : "haze");

export function keepSkyGentle(w: SkyWorld): void {
  // a closed drop has no sky, and drying that the person has started goes on
  if (w.blood || w.exchange !== "open" || w.protocolLock || w.dryLock) return;
  const mild = w.weather === "clear" || w.weather === "bloom" || w.weather === "haze";
  if (mild && w.weatherLeft > SOON) return;
  w.weather = w.weather === "clear" ? mildOf(w.season) : "clear";
  w.weatherLeft = GENTLE_S;
}

const SKY_KEY = "kaplya-sky";

/** A habit of the person, not a part of the drop: never in its save. Gentle until the person asks for the living sky. */
export function loadGentle(store: Pick<Storage, "getItem"> | null): boolean {
  try {
    return store?.getItem(SKY_KEY) !== "live";
  } catch {
    return true;
  }
}

export function saveGentle(store: Pick<Storage, "setItem"> | null, gentle: boolean): void {
  try {
    store?.setItem(SKY_KEY, gentle ? "gentle" : "live");
  } catch {
    // private mode: the choice lasts until the page is closed
  }
}
