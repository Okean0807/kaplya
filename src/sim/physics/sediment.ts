import { GRAVITY } from "./units.ts";

/** Sim time is compressed. Multiply Stokes µm/s by this so sorting is visible in the drop. */
export const SETTLE_CLOCK = 1400;

export function fluidDensityKgM3(solute: number, organic: number, eps: number): number {
  return 1000 + Math.max(0, solute) * 160 + Math.max(0, organic) * 25 + Math.max(0, eps) * 30;
}

/** Stokes settling, µm/s. Positive sinks, negative rises. */
export function settlingVelocityUmPerSec(
  radiusUm: number,
  densityKgM3: number,
  viscosityPaS: number,
  fluidDensity = 1000,
): number {
  const r = Math.max(0.05, radiusUm) * 1e-6;
  const eta = Math.max(1e-4, viscosityPaS);
  const v = ((2 / 9) * (densityKgM3 - fluidDensity) * GRAVITY * r * r) / eta;
  return v * 1e6;
}

export function densityOf(photo: number, spore: number): number {
  return 1028 + spore * 140 + (1 - photo) * 18;
}
