export type EvapState = {
  temperatureC: number;
  /** Relative humidity, 0–1. */
  humidity: number;
  surfaceAreaUm2: number;
  volumeUl: number;
  /** 0 is still air. 1 is a dry breeze. */
  airflow?: number;
  pressureKPa?: number;
  /** Dissolved load, 0–1. Salt lowers the vapour pressure. */
  solute?: number;
};

export function humidityOf(weather: string): number {
  switch (weather) {
    case "rain":
    case "snow":
      return 0.97;
    case "drought":
      return 0.32;
    case "dust":
      return 0.4;
    case "frost":
      return 0.72;
    case "haze":
      return 0.7;
    default:
      return 0.8;
  }
}

/**
 * µL per second per µm² per kPa of vapour-pressure deficit.
 * Tuned so a reference drop in mild air loses a few percent of its water per simulated day
 * (a simulated day is 48 s). The shape of the law is Tetens; the clock is the sim clock.
 */
export const EVAP_COEFF = 2.7e-10;

export function saturationKPa(temperatureC: number): number {
  const t = Math.min(60, Math.max(-5, temperatureC));
  return 0.6108 * Math.exp((17.27 * t) / (t + 237.3));
}

export class EvaporationModel {
  lossUlPerSec(state: EvapState): number {
    const humidity = Math.min(1, Math.max(0, state.humidity));
    const vpd = saturationKPa(state.temperatureC) * (1 - humidity);
    const solute = Math.min(1.2, Math.max(0, state.solute ?? 0));
    const raoult = 1 / (1 + 1.15 * solute);
    const wind = 1 + 0.45 * Math.min(2, Math.max(0, state.airflow ?? 0));
    const pressure = 101.3 / Math.max(70, state.pressureKPa ?? 101.3);
    return EVAP_COEFF * Math.max(0, state.surfaceAreaUm2) * Math.max(0, vpd) * raoult * wind * pressure;
  }
}

/** Closed-system step: water leaves, solute mass stays, concentration rises. */
export function evaporateSolute(volumeUl: number, soluteMass: number, lossUl: number) {
  const next = Math.max(volumeUl * 0.05, volumeUl - Math.max(0, lossUl));
  return { volumeUl: next, concentration: soluteMass / next, soluteMass };
}
