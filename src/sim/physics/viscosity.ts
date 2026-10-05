/** Dynamic viscosity of water, Pa·s, plus a linear solute correction. */
export function waterViscosity(temperatureC: number, dissolvedIndex: number): number {
  const t = Math.min(80, Math.max(0, temperatureC));
  const pure = 2.414e-5 * 10 ** (247.8 / (t + 133.15));
  const load = Math.min(1.5, Math.max(0, dissolvedIndex));
  return pure * (1 + 0.65 * load);
}

/** Swimming speed relative to 20 °C freshwater. Higher viscosity, slower cells. */
export function mobilityFactor(temperatureC: number, dissolvedIndex: number): number {
  const ref = waterViscosity(20, 0);
  return ref / waterViscosity(temperatureC, dissolvedIndex);
}
