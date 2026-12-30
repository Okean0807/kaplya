/**
 * How fast the drop of the screen dries: as in the model, four times slower, or not at all under a cover glass. Slow uses the
 * multiplier of the model (`evapBoost`, obeyed while `labEvaporate` is on). That alone does not keep a size: an open drop
 * follows the size that the weather asks for, and a drought shrinks it. So the glass holds the size as the size slider does
 * (`skyHold.vol`); the hold runs out by itself within a second. The gases go through the surface as before. The screen sets
 * all this before a step, and no random number is drawn.
 */
import type { World } from "../sim/world.ts";

export type EvapMode = "glass" | "slow" | "normal";
export type EvapWorld = Pick<World, "blood" | "exchange" | "protocolLock" | "dryLock" | "flux" | "labEvaporate" | "evapBoost" | "skyHold" | "lastLossRate" | "netWaterRate">;

export const EVAP_PACE: Record<EvapMode, number> = { glass: 0, slow: 0.25, normal: 1 };

/** Set by the app. The clock of the living drop asks before every step; null leaves the drop alone. */
export const liveEvaporation: { mode: EvapMode | null } = { mode: null };

/** Longer than any step of the clock. */
const HOLD_S = 1;

const wet = (w: Pick<World, "exchange" | "flux">) => w.exchange === "open" && w.flux.rainInput > 0;

export function keepEvaporation(w: EvapWorld, mode: EvapMode): void {
  // a protocol keeps its own numbers, and so does the drying that the person has started
  if (w.blood || w.protocolLock || w.dryLock) return;
  // where the model lets nothing evaporate (a closed drop, a held volume), the multiplier must not open the way
  const slow = mode === "slow" && wet(w);
  w.labEvaporate = slow;
  w.evapBoost = slow ? EVAP_PACE.slow : 1;
  if (mode !== "glass" || !wet(w)) return;
  w.skyHold.vol = Math.max(w.skyHold.vol, HOLD_S);
  // the model does not count the water of a held drop, so the last numbers would stay
  w.lastLossRate = 0;
  w.netWaterRate = 0;
}

export type EvapNote = EvapMode | "drying" | "scenario" | "still";

/** What the water really does now: a drying, a scenario or a closed drop come before the switch. */
export function evaporationNow(w: Pick<World, "dryLock" | "exchange" | "flux"> | null, mode: EvapMode, scenario = false): EvapNote {
  if (w?.dryLock) return "drying";
  if (w && !wet(w)) return "still";
  return scenario ? "scenario" : mode;
}

export const EVAP_NAME: Record<EvapMode, string> = { glass: "Под стеклом", slow: "Медленно", normal: "Обычное" };
export const EVAP_FACTOR: Record<EvapMode, string> = { glass: "0×", slow: "×0,25", normal: "×1" };
export const EVAP_NOTE: Record<EvapNote, string> = {
  glass: "Капля под стеклом. Размер держится, воздух проходит",
  slow: "Вода испаряется в 4 раза медленнее",
  normal: "Вода испаряется с обычной скоростью",
  drying: "Идёт «Сушь». Вода уходит в 8 раз быстрее обычного",
  scenario: "Идёт сценарий. Вода испаряется с обычной скоростью",
  still: "Сейчас вода не испаряется. Капля закрыта или размер удержан",
};

const KEY = "kaplya-evaporation";
const known = (v: unknown): v is EvapMode => v === "glass" || v === "slow" || v === "normal";

/** A habit of the person, not a part of the drop. Slow until the person asks for another. */
export function loadEvaporation(store: Pick<Storage, "getItem"> | null): EvapMode {
  try {
    const v = store?.getItem(KEY);
    return known(v) ? v : "slow";
  } catch {
    return "slow";
  }
}

export function saveEvaporation(store: Pick<Storage, "setItem"> | null, mode: EvapMode): void {
  try {
    store?.setItem(KEY, mode);
  } catch {
    // private mode: the choice lasts until the page is closed
  }
}
