export function shannon(weights: number[]): number {
  let total = 0;
  for (const w of weights) if (w > 0) total += w;
  if (total <= 0) return 0;
  let h = 0;
  for (const w of weights) {
    if (w <= 0) continue;
    const p = w / total;
    h -= p * Math.log(p);
  }
  return h;
}

export function simpson(weights: number[]): number {
  let total = 0;
  for (const w of weights) if (w > 0) total += w;
  if (total <= 0) return 0;
  let s = 0;
  for (const w of weights) {
    if (w <= 0) continue;
    const p = w / total;
    s += p * p;
  }
  return 1 - s;
}

export function evenness(weights: number[]): number {
  const rich = weights.filter((w) => w > 0).length;
  if (rich <= 1) return rich === 1 ? 1 : 0;
  return shannon(weights) / Math.log(rich);
}

export type Population = {
  lineageId: number;
  speciesId: number;
  individuals: number;
  biomass: number;
  births: number;
  deaths: number;
  growthRate: number;
  x: number;
  y: number;
};

export function growthRate(births: number, deaths: number, individuals: number): number {
  return (births - deaths) / Math.max(1, individuals);
}

/** Stochastic identical competitors. Fixation is an absorbing state, not a scripted winner. */
export function moranStep(a: number, b: number, next: () => number) {
  const n = a + b;
  if (a <= 0 || b <= 0 || n <= 1) return { a, b };
  const birthA = next() * n < a;
  const deathA = next() * n < a;
  if (birthA === deathA) return { a, b };
  return birthA ? { a: a + 1, b: b - 1 } : { a: a - 1, b: b + 1 };
}

/** Two specialists, two renewing resources. Neither needs a rescue. */
export function nicheStep(na: number, nb: number, ra: number, rb: number) {
  const eatA = Math.min(Math.max(0, ra), Math.max(0, na) * 0.08);
  const eatB = Math.min(Math.max(0, rb), Math.max(0, nb) * 0.08);
  return {
    na: Math.max(0, na + eatA * 0.55 - na * 0.02),
    nb: Math.max(0, nb + eatB * 0.55 - nb * 0.02),
    ra: Math.max(0, ra - eatA + 0.04),
    rb: Math.max(0, rb - eatB + 0.04),
  };
}

/** Same resource. `advantage` > 1 lets A exclude B. Equal advantage only shares the pool. */
export function competeStep(na: number, nb: number, resource: number, advantage = 1) {
  const demand = Math.max(0, na) * advantage + Math.max(0, nb);
  const eat = Math.min(Math.max(0, resource), demand * 0.06);
  const shareA = demand > 0 ? (na * advantage) / demand : 0;
  const gA = eat * shareA;
  const gB = eat * (1 - shareA);
  return {
    na: Math.max(0, na + gA * 0.5 - na * 0.03),
    nb: Math.max(0, nb + gB * 0.5 - nb * 0.03),
    resource: Math.max(0, resource - eat + 0.015),
  };
}
