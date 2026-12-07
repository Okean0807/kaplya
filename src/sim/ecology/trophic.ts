export type TrophicStrategy =
  | "phototroph"
  | "heterotroph"
  | "mixotroph"
  | "decomposer"
  | "predator"
  | "detritivore"
  | "parasite";

export type StrategySource = {
  photo: number;
  graze: number;
  hunt: number;
  scavenge: number;
  filter: number;
  venom: number;
  latch: number;
};

/** A cell can wear more than one strategy. Role labels stay visual. */
export function strategiesOf(g: StrategySource): TrophicStrategy[] {
  const out: TrophicStrategy[] = [];
  if (g.photo > 0.35) out.push("phototroph");
  if (g.photo > 0.28 && (g.graze > 0.28 || g.filter > 0.28 || g.hunt > 0.25)) out.push("mixotroph");
  if (g.scavenge > 0.35) out.push("decomposer");
  if (g.scavenge > 0.28 || g.filter > 0.4) out.push("detritivore");
  if (g.hunt > 0.35 || (g.venom > 0.55 && g.hunt > 0.2)) out.push("predator");
  if ((g.graze > 0.35 || g.filter > 0.35 || g.hunt > 0.3) && g.photo < 0.5) out.push("heterotroph");
  if (g.latch > 0.45) out.push("parasite");
  if (out.length === 0) out.push(g.photo >= g.hunt ? "phototroph" : "heterotroph");
  return out;
}

export type ResourceTrait = {
  /** Relative uptake capacity. */
  vmax: number;
  /** Half-saturation. Small means high affinity. */
  half: number;
};

export function resourceTrait(g: { size: number; sense: number; filter: number }): ResourceTrait {
  return {
    vmax: 0.45 + g.size * 0.7 + g.filter * 0.25,
    half: Math.min(0.42, Math.max(0.04, 0.2 - g.sense * 0.1 + g.size * 0.05)),
  };
}

const REF_TRAIT = resourceTrait({ size: 0.4, sense: 0.5, filter: 0.2 });

/** 1 for a reference cell at the reference concentration. 0 if the pool is empty. */
export function uptakeFactor(
  g: { size: number; sense: number; filter: number },
  concentration: number,
  reference = 0.3,
): number {
  const a = resourceTrait(g);
  const c = Math.max(0, concentration);
  const refC = Math.max(0, reference);
  const u = (a.vmax * c) / (a.half + c);
  const r = (REF_TRAIT.vmax * refC) / (REF_TRAIT.half + refC);
  return r > 1e-8 ? u / r : 0;
}

/** Phase 12: the cell's maximum uptake relative to the reference cell, without a second saturation (used for glucose, A011). */
export function uptakeCapacity(g: { size: number; sense: number; filter: number }): number {
  return resourceTrait(g).vmax / REF_TRAIT.vmax;
}
