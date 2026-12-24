import type { Organism } from "../sim/world.ts";

/** Slow state of the body that the drawing follows apart from the molecules. */
export type BodyState = {
  /** A resting cell in its armour. */
  cyst: boolean;
  /** Share of the way out of the rest, 0 while it sleeps. */
  waking: number;
  wakeSeconds: number;
  /** Osmotic load on the cell, 0..1. */
  osmotic: number;
  /** Cells near by. */
  mates: number;
};

/** `stepPhysio` starts the way out with this time; it depends on the life span allele. */
const wakeTime = (life: number) => 1.6 + (1 - Math.min(1, life)) * 2.2;

export function readBody(o: Pick<Organism, "dormant" | "physio" | "revivalLeft" | "life" | "osmoticHurt">, mates = 0): BodyState {
  const up = o.dormant && o.physio === "reviving";
  const left = up ? Math.max(0, o.revivalLeft) : 0;
  return {
    cyst: o.dormant,
    waking: up ? Math.min(1, Math.max(0, 1 - left / wakeTime(o.life))) : 0,
    wakeSeconds: left,
    osmotic: Math.min(1, Math.max(0, o.osmoticHurt)),
    mates,
  };
}
