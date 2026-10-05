export type CalibrationParameter = {
  id: string;
  min: number;
  max: number;
};

export type Observation = {
  id: string;
  x: number;
  value: number;
};

export type CalibrationProblem = {
  parameters: CalibrationParameter[];
  observations: Observation[];
  /** One-parameter predictor. Phase 8 fits a scale, not a new pond. */
  predict: (scale: number, x: number) => number;
};

export type FitResult = {
  scale: number;
  error: number;
};

export type HoldoutResult = {
  train: FitResult;
  validError: number;
  overfit: boolean;
};

function sse(problem: CalibrationProblem, rows: Observation[], scale: number): number {
  let s = 0;
  for (const row of rows) {
    const err = problem.predict(scale, row.x) - row.value;
    s += err * err;
  }
  return s;
}

/** Grid search on the declared interval. No hidden random start. */
export function fitScale(problem: CalibrationProblem, rows: Observation[], steps = 41): FitResult {
  const param = problem.parameters[0];
  if (!param) return { scale: 1, error: sse(problem, rows, 1) };
  let best = param.min;
  let bestError = Number.POSITIVE_INFINITY;
  for (let i = 0; i < steps; i++) {
    const scale = param.min + ((param.max - param.min) * i) / Math.max(1, steps - 1);
    const error = sse(problem, rows, scale);
    if (error < bestError) {
      bestError = error;
      best = scale;
    }
  }
  return { scale: best, error: bestError };
}

/**
 * Fit only on the training rows. The holdout rows never enter the search.
 * A much worse holdout than the training error is marked as overfitting.
 */
export function holdout(problem: CalibrationProblem, train: Observation[], valid: Observation[]): HoldoutResult {
  const fitted = fitScale(problem, train);
  const validError = sse(problem, valid, fitted.scale);
  const trainMean = fitted.error / Math.max(1, train.length);
  const validMean = validError / Math.max(1, valid.length);
  return { train: fitted, validError, overfit: validMean > trainMean * 8 + 1e-6 };
}

export type ModelScore = {
  name: string;
  error: number;
  stable: boolean;
  residual: number;
  ms: number;
};

export function compareModels(a: ModelScore, b: ModelScore): { preferred: string; reason: string } {
  if (a.stable !== b.stable) {
    const preferred = a.stable ? a.name : b.name;
    return { preferred, reason: "устойчивая модель важнее меньшего остатка" };
  }
  if (Math.abs(a.error - b.error) > 1e-9) {
    const preferred = a.error < b.error ? a.name : b.name;
    return { preferred, reason: "меньше ошибка на тех же точках" };
  }
  const preferred = a.ms <= b.ms ? a.name : b.name;
  return { preferred, reason: "при той же ошибке дешевле по времени" };
}
