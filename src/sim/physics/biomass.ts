import { UM_PER_WORLD } from "./units.ts";

const DRY_FRACTION = 0.18;

/** Dry biomass in picograms. A world-pixel radius is converted with UM_PER_WORLD. */
export function biomassPg(radiusWorld: number): number {
  const r = Math.max(0.4, radiusWorld) * UM_PER_WORLD;
  const vol = (4 / 3) * Math.PI * r * r * r;
  return vol * DRY_FRACTION;
}

/** Maintenance relative to a reference body. 1 means "same cost as the reference radius". */
export function maintenanceFactor(radiusWorld: number, referenceRadius: number): number {
  const ref = biomassPg(referenceRadius);
  return ref > 0 ? biomassPg(radiusWorld) / ref : 1;
}
