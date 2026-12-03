/**
 * Phase 11: dose-response analysis for the antibiotic family of lab presets.
 * Pure arithmetic on the numbers a run produced; nothing here touches the simulation.
 */

/** Hill curve 1 / (1 + (dose / ic50)^h): the same shape the model uses for the growth multiplier. */
export function hillResponse(dose: number, ic50: number, hill: number): number {
  return 1 / (1 + Math.pow(Math.max(0, dose) / Math.max(1e-12, ic50), hill));
}

export type DoseFit = { ic50: number; hill: number; rmse: number };

/**
 * Least-squares fit of a Hill curve to (dose, response relative to the zero-dose control).
 * A deterministic grid search (IC50 on a log grid, h in 0.8..2.4): no random numbers, no optimiser state.
 */
export function fitHill(doses: number[], responses: number[]): DoseFit {
  let best: DoseFit = { ic50: Number.NaN, hill: Number.NaN, rmse: Number.POSITIVE_INFINITY };
  const n = Math.min(doses.length, responses.length);
  if (n < 3) return best;
  for (let i = 0; i <= 240; i++) {
    const ic50 = 0.002 * Math.pow(10, (i / 240) * 2.2);
    for (let h = 0.8; h <= 2.4001; h += 0.1) {
      let sse = 0;
      for (let k = 0; k < n; k++) {
        const e = hillResponse(doses[k]!, ic50, h) - responses[k]!;
        sse += e * e;
      }
      const rmse = Math.sqrt(sse / n);
      if (rmse < best.rmse) best = { ic50, hill: h, rmse };
    }
  }
  return best;
}

/** True when the response never rises with dose (small tolerance for noise). */
export function isMonotoneDecreasing(responses: number[], tolerance = 0.02): boolean {
  for (let i = 1; i < responses.length; i++) if (responses[i]! > responses[i - 1]! + tolerance) return false;
  return true;
}

/** Relative response of a family: value / value at the lowest dose (the control). */
export function relativeTo(values: number[]): number[] {
  const base = values[0] ?? 0;
  return values.map((v) => (base > 0 ? v / base : 0));
}
