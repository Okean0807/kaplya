import { co2Solubility, oxygenSolubility, temperatureResponse } from "./rates.ts";

export type GasState = {
  temperatureC: number;
  dissolvedSolids: number;
  /** 0–1 mixing from flow and stirring. */
  mixing: number;
  surfaceAreaUm2: number;
  volumeUl: number;
  /** Closed droplets do not trade gas with the air. */
  open: boolean;
};

/**
 * Air–water exchange on the surface layer only.
 * The rate grows with area/volume, mixing and a mild Q10. It is not a bulk clamp.
 */
export class GasExchangeModel {
  piston(state: GasState): number {
    if (!state.open) return 0;
    const area = Math.max(0, state.surfaceAreaUm2);
    const vol = Math.max(0.05, state.volumeUl);
    const mix = 0.35 + Math.min(1.5, Math.max(0, state.mixing));
    const thermal = temperatureResponse(state.temperatureC, 1.4);
    const k = 0.06 * mix * thermal * Math.sqrt(area / 1e6) / vol;
    return Math.min(0.45, Math.max(0, k));
  }

  oxygenTarget(state: GasState): number {
    return oxygenSolubility(state.temperatureC, state.dissolvedSolids);
  }

  carbonDioxideTarget(state: GasState): number {
    return co2Solubility(state.temperatureC, state.dissolvedSolids);
  }
}
