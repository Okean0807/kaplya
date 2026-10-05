import { BOLTZMANN, UM_PER_WORLD } from "./units.ts";

/** Stokes–Einstein diffusion coefficient, µm²/s. */
export function stokesEinsteinUm2PerSec(temperatureC: number, viscosityPaS: number, radiusUm: number): number {
  const t = temperatureC + 273.15;
  const r = Math.max(0.05, radiusUm) * 1e-6;
  const eta = Math.max(1e-4, viscosityPaS);
  const m2 = (BOLTZMANN * t) / (6 * Math.PI * eta * r);
  return m2 * 1e12;
}

/** One-dimensional step std-dev, world pixels. */
export function brownianSigmaWorld(
  temperatureC: number,
  viscosityPaS: number,
  radiusUm: number,
  dt: number,
): number {
  const d = stokesEinsteinUm2PerSec(temperatureC, viscosityPaS, radiusUm);
  return Math.sqrt(Math.max(0, 2 * d * dt)) / UM_PER_WORLD;
}
