import { EvaporationModel } from "../physics/evaporation.ts";
import { Rng } from "../physics/rng.ts";
import { mean, variance } from "../lab/stats.ts";

export type Distribution =
  | { kind: "uniform"; min: number; max: number }
  | { kind: "normal"; mean: number; sd: number }
  | { kind: "lognormal"; mu: number; sigma: number };

export function sampleDistribution(dist: Distribution, rng: Rng): number {
  if (dist.kind === "uniform") return dist.min + rng.next() * (dist.max - dist.min);
  if (dist.kind === "lognormal") return Math.exp(dist.mu + dist.sigma * rng.gauss());
  return dist.mean + dist.sd * rng.gauss();
}

export type MonteCarloSummary = {
  n: number;
  mean: number;
  sd: number;
  min: number;
  max: number;
  values: number[];
};

/** N draws from a declared distribution. The seed is the only randomness. */
export function monteCarlo(dist: Distribution, n: number, seed: number, map: (draw: number) => number): MonteCarloSummary {
  const rng = new Rng(seed);
  const values: number[] = [];
  for (let i = 0; i < n; i++) values.push(map(sampleDistribution(dist, rng)));
  let lo = values[0] ?? 0;
  let hi = lo;
  for (const v of values) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const v = variance(values);
  return { n, mean: mean(values), sd: Math.sqrt(v), min: lo, max: hi, values };
}

export type Influence = "high" | "medium" | "low" | "none";

export type SensitivityRank = {
  parameter: string;
  baseline: number;
  low: number;
  high: number;
  swing: number;
  influence: Influence;
};

function lossAt(temperatureC: number, humidity: number): number {
  return new EvaporationModel().lossUlPerSec({
    temperatureC,
    humidity,
    surfaceAreaUm2: 1e6,
    volumeUl: 1,
  });
}

function rank(swing: number): Influence {
  if (swing > 0.25) return "high";
  if (swing > 0.05) return "medium";
  if (swing > 1e-6) return "low";
  return "none";
}

/** Local swing around a baseline. Fraction 0.1 is ±10%, 0.01 is ±1%. Mutation does not enter that law. */
export function evaporationSensitivity(fraction = 0.1): SensitivityRank[] {
  const baseT = 20;
  const baseH = 0.5;
  const baseline = lossAt(baseT, baseH);
  const rows: { parameter: string; low: number; high: number }[] = [
    { parameter: "temperature", low: lossAt(baseT * (1 - fraction), baseH), high: lossAt(baseT * (1 + fraction), baseH) },
    {
      parameter: "humidity",
      low: lossAt(baseT, baseH * (1 - fraction)),
      high: lossAt(baseT, Math.min(0.99, baseH * (1 + fraction))),
    },
    { parameter: "mutation", low: baseline, high: baseline },
  ];
  return rows
    .map((row) => {
      const swing = Math.abs(row.high - row.low) / Math.max(1e-12, Math.abs(baseline));
      return { parameter: row.parameter, baseline, low: row.low, high: row.high, swing, influence: rank(swing) };
    })
    .sort((a, b) => b.swing - a.swing);
}
