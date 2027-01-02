import type { Domain } from "./phase12.ts";

/**
 * Phase 21B: tolerance of archaea (A034) and yeast (A035). Pure constants; every number is assigned, not measured, and was
 * set before the first survival curve. A cell without a tolerance is computed exactly as before.
 */
export type CellForm = "halo" | "yeast" | "cleaner" | "erythrocyte" | "macrophage" | "neutrophil" | "bacterium" | "helper" | "killer" | "bcell" | "blast" | "candida" | "platelet" | "mast" | "plasmocyte";

export type Tolerance = {
  /** Share of the salt stress that the cell does not feel, 0..1. */
  salt: number;
  /** The pH range without stress. */
  pHLow: number;
  pHHigh: number;
  /** Heat stress starts above this, °C. */
  hotC: number;
  /** Share of the usual income: the price of the tolerance. */
  income: number;
  /** A085: dissolved solids below which the stress of fresh water is full, and from which there is none. */
  brine?: readonly [number, number];
  /** A085: share of the upkeep that the light pays (bacteriorhodopsin), in full light. */
  pump?: number;
};

/** A085: the square haloarchaeon. Every number was tuned on runs, not measured. */
export const HALO_TOLERANCE: Tolerance = { salt: 1, pHLow: 6, pHHigh: 9.6, hotC: 45, income: 1, brine: [0.25, 0.55], pump: 0.35 };

export const ARCHAEA_TOLERANCE: Tolerance = { salt: 0.75, pHLow: 3.4, pHHigh: 9.6, hotC: 45, income: 0.7 };
/** The chitin wall holds against osmotic pressure, and yeast likes a mildly acid medium; heat is felt as by any cell. */
export const YEAST_TOLERANCE: Tolerance = { salt: 0.4, pHLow: 4.4, pHHigh: 8.6, hotC: 28, income: 0.92 };

export function toleranceOf(domain: Domain, form?: CellForm): Tolerance | undefined {
  // before the domain: the salt lover is an archaeon with its own tolerance
  if (form === "halo") return HALO_TOLERANCE;
  if (domain === "archaea") return ARCHAEA_TOLERANCE;
  return form === "yeast" ? YEAST_TOLERANCE : undefined;
}

/** Cells of different kinds do not mate. All cells of the older presets share one kind, as before. */
export function sameKind(a: { domain: Domain; form?: CellForm }, b: { domain: Domain; form?: CellForm }): boolean {
  return (a.domain === "archaea") === (b.domain === "archaea") && a.form === b.form;
}
