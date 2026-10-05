export type OxygenStyle = "aerobe" | "microaerophile" | "anaerobe";

export function oxygenStyle(g: { photo: number; hunt: number; scavenge: number; filter: number; spore: number }): OxygenStyle {
  if (g.scavenge > 0.55 && g.photo < 0.2 && g.spore > 0.35) return "anaerobe";
  if (g.photo > 0.45 && g.hunt < 0.35) return "microaerophile";
  return "aerobe";
}

/**
 * Biased walk, not a compass. `ahead` is the cue just in front of the heading.
 * Positive bias keeps that heading. A bad step raises the tumble chance.
 */
export function taxisStep(ahead: number, memory: number, seekHigh: boolean) {
  const delta = ahead - memory;
  const good = seekHigh ? delta : -delta;
  const tumble = good > 0.012 ? 0.18 : good < -0.012 ? 0.72 : 0.46;
  const bias = Math.max(-1, Math.min(1, good * 6));
  return { bias: bias * 0.7, tumble, nextMemory: memory * 0.62 + ahead * 0.38 };
}

export function lightAvoid(light: number): boolean {
  return light > 1.12;
}

/** Local score used to test that a gradient can sort a community. Not a damage hack. */
export function patchFit(oxygen: number, style: OxygenStyle): number {
  if (style === "anaerobe") return Math.max(0, 1 - oxygen);
  if (style === "microaerophile") return Math.max(0, 1 - Math.abs(oxygen - 0.35) * 2.2);
  return Math.max(0, oxygen);
}
