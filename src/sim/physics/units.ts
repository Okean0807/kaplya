/** One world pixel is two micrometres. The reference drop is a sub-millimetre sessile droplet. */
export const UM_PER_WORLD = 2;
export const UL_PER_UM3 = 1e-9;
export const BOLTZMANN = 1.380649e-23;
export const GRAVITY = 9.80665;

/** Legacy slider `temp = 1` is 20 °C. The ends of the slider are 4 °C and 35 °C. */
export function temperatureCFromLegacy(temp: number): number {
  if (temp <= 1) return 4 + ((temp - 0.5) / 0.5) * 16;
  return 20 + ((temp - 1) / 0.55) * 15;
}

export function legacyTempFromC(celsius: number): number {
  if (celsius <= 20) return 0.5 + ((celsius - 4) / 16) * 0.5;
  return 1 + ((celsius - 20) / 15) * 0.55;
}
