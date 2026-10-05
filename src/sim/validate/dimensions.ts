export type Dimension = { L: number; M: number; T: number; Θ: number; N: number };

export const LENGTH: Dimension = { L: 1, M: 0, T: 0, Θ: 0, N: 0 };
export const MASS: Dimension = { L: 0, M: 1, T: 0, Θ: 0, N: 0 };
export const TIME: Dimension = { L: 0, M: 0, T: 1, Θ: 0, N: 0 };
export const TEMPERATURE: Dimension = { L: 0, M: 0, T: 0, Θ: 1, N: 0 };
export const AMOUNT: Dimension = { L: 0, M: 0, T: 0, Θ: 0, N: 1 };

export function mul(a: Dimension, b: Dimension): Dimension {
  return { L: a.L + b.L, M: a.M + b.M, T: a.T + b.T, Θ: a.Θ + b.Θ, N: a.N + b.N };
}

export function div(a: Dimension, b: Dimension): Dimension {
  return { L: a.L - b.L, M: a.M - b.M, T: a.T - b.T, Θ: a.Θ - b.Θ, N: a.N - b.N };
}

export function pow(a: Dimension, n: number): Dimension {
  return { L: a.L * n, M: a.M * n, T: a.T * n, Θ: a.Θ * n, N: a.N * n };
}

export function sameDimension(a: Dimension, b: Dimension): boolean {
  return a.L === b.L && a.M === b.M && a.T === b.T && a.Θ === b.Θ && a.N === b.N;
}

export function dimensionText(d: Dimension): string {
  const parts = [
    ["L", d.L],
    ["M", d.M],
    ["T", d.T],
    ["Θ", d.Θ],
    ["N", d.N],
  ] as const;
  const shown = parts.filter(([, n]) => n !== 0).map(([s, n]) => (n === 1 ? s : `${s}^${n}`));
  return shown.length ? shown.join(" ") : "1";
}

export type PhysicalQuantity = { value: number; dimension: Dimension; unit: string };

export function quantity(value: number, dimension: Dimension, unit: string): PhysicalQuantity {
  return { value, dimension, unit };
}
