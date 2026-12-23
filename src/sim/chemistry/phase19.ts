/**
 * Phase 19 (A029): what a cell takes up from its grid cell must not depend on the number of grid layers.
 *
 * Antibiotic binding, copper uptake and catalase take a share of the substance in one grid cell. Their constants were set
 * when the grid had 4 layers. A grid cell is 4 / nz of that volume, so the share is scaled back by nz / 4.
 */
export const UPTAKE_REFERENCE_LAYERS = 4;

/** Share of one grid cell that carries the same mass as `share` of a grid cell on the 4-layer grid. */
export function layerShare(share: number, nz: number): number {
  return share * (nz / UPTAKE_REFERENCE_LAYERS);
}
