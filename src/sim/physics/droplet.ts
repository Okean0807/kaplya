import { UL_PER_UM3, UM_PER_WORLD } from "./units.ts";

/** Default contact angle of water on a slightly dirty surface, radians. */
export const CONTACT_ANGLE = (68 * Math.PI) / 180;
export const FOOTPRINT_WORLD_AT_SCALE_1 = 392;

export type DropletGeometry = {
  volumeUl: number;
  /** Radius of the sphere the cap is cut from, µm. */
  radiusUm: number;
  heightUm: number;
  contactAngle: number;
  footprintRadiusUm: number;
  footprintRadiusWorld: number;
  /** Free water surface, µm². */
  surfaceAreaUm2: number;
  /** Wetted footprint, µm². */
  baseAreaUm2: number;
  /** 1 / sphere radius, 1/µm. */
  curvature: number;
  /** Height over footprint. A flat cap is small. */
  shapeFactor: number;
  /** Visual scale. 1 is the reference footprint, not a volume. */
  radiusScale: number;
};

function capFactors(theta: number) {
  const t = Math.min(2.4, Math.max(0.28, theta));
  const s = Math.sin(t);
  const c = Math.cos(t);
  const volumeFactor = (2 - 3 * c + c * c * c) / (3 * s * s * s);
  return { s, c, volumeFactor, theta: t };
}

export function geometryFromFootprint(footprintUm: number, theta = CONTACT_ANGLE): DropletGeometry {
  const { s, c, volumeFactor, theta: t } = capFactors(theta);
  const a = Math.max(1, footprintUm);
  const radiusUm = a / s;
  const heightUm = radiusUm * (1 - c);
  const volumeUm3 = Math.PI * a * a * a * volumeFactor;
  return {
    volumeUl: volumeUm3 * UL_PER_UM3,
    radiusUm,
    heightUm,
    contactAngle: t,
    footprintRadiusUm: a,
    footprintRadiusWorld: a / UM_PER_WORLD,
    surfaceAreaUm2: 2 * Math.PI * radiusUm * heightUm,
    baseAreaUm2: Math.PI * a * a,
    curvature: 1 / radiusUm,
    shapeFactor: heightUm / a,
    radiusScale: a / UM_PER_WORLD / FOOTPRINT_WORLD_AT_SCALE_1,
  };
}

/** Height of the free surface above the substrate at `rUm` from the axis of the cap, µm; 0 outside the footprint. */
export function surfaceHeightUm(g: DropletGeometry, rUm: number): number {
  if (rUm >= g.footprintRadiusUm) return 0;
  return Math.max(0, g.heightUm - g.radiusUm + Math.sqrt(Math.max(0, g.radiusUm * g.radiusUm - rUm * rUm)));
}

export function geometryFromRadiusScale(scale: number, theta = CONTACT_ANGLE): DropletGeometry {
  return geometryFromFootprint(Math.max(0.05, scale) * FOOTPRINT_WORLD_AT_SCALE_1 * UM_PER_WORLD, theta);
}

export function geometryFromVolumeUl(volumeUl: number, theta = CONTACT_ANGLE): DropletGeometry {
  const { volumeFactor } = capFactors(theta);
  const volumeUm3 = Math.max(1, volumeUl / UL_PER_UM3);
  const a = Math.cbrt(volumeUm3 / (Math.PI * volumeFactor));
  return geometryFromFootprint(a, theta);
}

export function volumeUlBounds(minScale: number, maxScale: number) {
  return {
    min: geometryFromRadiusScale(minScale).volumeUl,
    max: geometryFromRadiusScale(maxScale).volumeUl,
  };
}

/**
 * Volume-weighted expected column height of a spherical cap:
 * H_eff = (1 / V) ∫∫ h(r)² dA = H · (3 + cos θ) / (2 · (2 + cos θ)).
 * Limits: (2/3)·H as θ → 0 (flat paraboloid), (3/4)·H at θ = 90° (hemisphere), H as θ → π.
 */
export function effectiveColumnHeightUm(
  geometry: Pick<DropletGeometry, "heightUm" | "contactAngle">,
): number {
  const h = Number.isFinite(geometry.heightUm) ? Math.max(0, geometry.heightUm) : 0;
  if (h <= 0) return 0;
  const theta = Number.isFinite(geometry.contactAngle)
    ? Math.min(Math.PI, Math.max(0, geometry.contactAngle))
    : CONTACT_ANGLE;
  const c = Math.cos(theta);
  return h * ((3 + c) / (2 * (2 + c)));
}
