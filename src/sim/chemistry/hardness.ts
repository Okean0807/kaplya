/**
 * Phase 18: water hardness, Ca²⁺ + Mg²⁺ as one pool (A028). Pure kinetics, no World.
 * Without the reagent every function is neutral and copper and EDTA behave as in Phase 17 (A013, A025).
 */
import { UM_PER_UNIT } from "./phase17.ts";

/** Ambipolar diffusion of CaCl₂, 1.335e-9 m²/s (dilute, 25 °C), µm²/s. */
export const D_HARDNESS = 1335;

/** Biotic ligand model: Ca²⁺ and Mg²⁺ compete with Cu²⁺ for the binding site of the cell, log K = 3.6, 1/M. */
export const HARDNESS_SITE_LOG_K = 3.6;
const SITE_K_PER_UNIT = 10 ** HARDNESS_SITE_LOG_K * UM_PER_UNIT * 1e-6;

/** Ca-EDTA + Cu²⁺ → Cu-EDTA + Ca²⁺, toward completion, 1/s of model time: far slower than free EDTA (2/s). */
export const CALCIUM_EXCHANGE_RATE = 0.02;

/** 1 °dH = 178.3 µM Ca²⁺ + Mg²⁺. */
export const UM_PER_GERMAN_DEGREE = 178.3;

export function unitsToGermanDegrees(units: number): number {
  return (units * UM_PER_UNIT) / UM_PER_GERMAN_DEGREE;
}

/** Share of the copper dose that still reaches the cell's binding site. */
export function copperSiteShare(hardness: number): number {
  return 1 / (1 + SITE_K_PER_UNIT * Math.max(0, hardness));
}
