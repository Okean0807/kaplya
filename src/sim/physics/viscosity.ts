/**
 * The last two pure-water values: a step asks for the bulk and for the surface temperature in turn, the same for
 * all cells, and the power is slow. The value depends on the temperature alone, so the memory cannot change it.
 */
let lastT = Number.NaN;
let lastPure = 0;
let olderT = Number.NaN;
let olderPure = 0;

function pureWater(t: number): number {
  if (t === lastT) return lastPure;
  const pure = t === olderT ? olderPure : 2.414e-5 * 10 ** (247.8 / (t + 133.15));
  olderT = lastT;
  olderPure = lastPure;
  lastT = t;
  lastPure = pure;
  return pure;
}

/** Dynamic viscosity of water, Pa·s, plus a linear solute correction. */
export function waterViscosity(temperatureC: number, dissolvedIndex: number): number {
  const t = Math.min(80, Math.max(0, temperatureC));
  const pure = pureWater(t);
  const load = Math.min(1.5, Math.max(0, dissolvedIndex));
  return pure * (1 + 0.65 * load);
}

const REFERENCE = waterViscosity(20, 0);

/** Swimming speed relative to 20 °C freshwater. Higher viscosity, slower cells. */
export function mobilityFactor(temperatureC: number, dissolvedIndex: number): number {
  return REFERENCE / waterViscosity(temperatureC, dissolvedIndex);
}
