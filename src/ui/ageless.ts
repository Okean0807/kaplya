/**
 * «★ не стареет». Old age ends about half of the cells of the water, so a favourite is gone before one has got to know it. While this
 * is on, the screen holds the age of a grown favourite before each step, as the switch of the drying sets its numbers. A cell
 * may divide from 5.5 to 6.5 seconds on, so the hold takes nothing from it. Hunger, hunters, poison and viruses work as before.
 * The rules of the model are not touched, no random number is drawn and a save gets no new key. In the blood it does nothing.
 */
import type { Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";

/** Seconds of the model. */
export const HOLD_AGE = 8;

export type AgelessWorld = Pick<World, "blood" | "protocolLock" | "chemicals">;
/** Set by the app. The clock of the living drop asks before every step; `held` names the favourites of this very drop. */
export const liveAgeless: { on: boolean; held: (w: AgelessWorld) => readonly Organism[] } = { on: false, held: () => [] };

/** Does the switch do anything in this drop? A protocol keeps its own numbers. */
export const agelessWorks = (w: Pick<World, "blood" | "protocolLock">): boolean => w.blood === null && !w.protocolLock;

/** Is the hold at work in this drop right now? */
export const agelessNow = (w: Pick<World, "blood" | "protocolLock">): boolean => liveAgeless.on && agelessWorks(w);

export function holdAge(w: AgelessWorld, cells: readonly Organism[]): void {
  if (!agelessWorks(w)) return;
  for (const o of cells) if (!o.dead && o.age > HOLD_AGE) o.age = HOLD_AGE;
}

const KEY = "kaplya-ageless";

/** A habit of the person, not a part of the drop. On until the person turns it off. */
export function loadAgeless(store: Pick<Storage, "getItem"> | null): boolean {
  try {
    return store?.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveAgeless(store: Pick<Storage, "setItem"> | null, on: boolean): void {
  try {
    store?.setItem(KEY, on ? "on" : "off");
  } catch {
    // private mode: the choice lasts until the page is closed
  }
}

export const AGELESS_NAME = "★ не стареет";
export const AGELESS_NOTE = "От голода, хищников и яда не защищает";
export const AGELESS_OFF = "Клетки стареют как обычно";
export const AGELESS_TEST = "Пока идёт опыт, клетки стареют как обычно";
export const AGELESS_BLOOD = "В крови клетки стареют как обычно";
/** In the card, in place of the age. */
export const AGELESS_CARD = "★ Не стареет. Голод, хищники и яд опасны";
