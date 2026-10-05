import type { ReferenceRange } from "./types.ts";

/**
 * Ranges, not a single true number. Each row names the conditions it was taken under.
 * Model units that are not SI are labelled as such.
 */
export const REFERENCES: ReferenceRange[] = [
  {
    parameter: "water.viscosity",
    minimum: 8e-4,
    maximum: 1.4e-3,
    unit: "Pa·s",
    source: "Vogel fit for liquid water",
    conditions: "T=20°C, salinity=0, P=1 atm",
  },
  {
    parameter: "water.viscosity.cold",
    minimum: 1.4e-3,
    maximum: 2.2e-3,
    unit: "Pa·s",
    source: "Vogel fit for liquid water",
    conditions: "T=4°C, salinity=0, P=1 atm",
  },
  {
    parameter: "oxygen.diffusivity",
    minimum: 1.5e-9,
    maximum: 2.6e-9,
    unit: "m²/s",
    source: "order of dissolved O₂ in water",
    conditions: "T≈20°C, dilute",
  },
  {
    parameter: "brownian.micrometre",
    minimum: 1e-13,
    maximum: 5e-13,
    unit: "m²/s",
    source: "Stokes–Einstein, 1 µm sphere",
    conditions: "T=20°C, η=1.0e-3 Pa·s, r=1 µm",
  },
  {
    parameter: "stokes.6um",
    minimum: 6,
    maximum: 10,
    unit: "µm/s",
    source: "analytic Stokes (2/9)·g·r²·Δρ/η",
    conditions: "r=6 µm, η=1e-3 Pa·s, Δρ=100 kg/m³, g=9.81 m/s²",
  },
  {
    parameter: "oxygen.solubility.relative",
    minimum: 0.65,
    maximum: 0.9,
    unit: "model saturation",
    source: "internal scale, 1 is not mg/L",
    conditions: "T=20°C, dissolved solids=0",
  },
  {
    parameter: "bacterial.doubling",
    minimum: 20,
    maximum: 120,
    unit: "min",
    source: "typical heterotroph in rich medium; the pond is not that medium",
    conditions: "lab flask, ~37°C, excess substrate — not the droplet clock",
  },
];

export function referenceOf(parameter: string): ReferenceRange | undefined {
  return REFERENCES.find((row) => row.parameter === parameter);
}

export function insideRange(parameter: string, value: number): boolean | null {
  const row = referenceOf(parameter);
  if (!row || !Number.isFinite(value)) return null;
  if (row.minimum != null && value < row.minimum) return false;
  if (row.maximum != null && value > row.maximum) return false;
  return true;
}
