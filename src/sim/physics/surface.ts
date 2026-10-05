/** Surface, drying and the flows that fall out of them. Not a second drop. */

export type SubstrateId = "glass" | "plastic" | "metal" | "mineral" | "organic" | "biofilm";

export type SurfaceProperties = {
  wettability: number;
  contactAngle: number;
  roughness: number;
  adhesion: number;
  hydrophobicity: number;
};

export type DropletPhase = "liquid" | "concentrating" | "thin_film" | "near_dry" | "dry" | "rehydrating";

export type AtmosphereState = {
  temperatureC: number;
  relativeHumidity: number;
  pressureKPa: number;
  airflow: number;
};

const DEG = Math.PI / 180;

export const SUBSTRATES: Record<SubstrateId, SurfaceProperties> = {
  glass: { wettability: 0.72, contactAngle: 68 * DEG, roughness: 0.15, adhesion: 0.55, hydrophobicity: 0.28 },
  plastic: { wettability: 0.34, contactAngle: 98 * DEG, roughness: 0.08, adhesion: 0.26, hydrophobicity: 0.74 },
  metal: { wettability: 0.58, contactAngle: 78 * DEG, roughness: 0.22, adhesion: 0.48, hydrophobicity: 0.4 },
  mineral: { wettability: 0.64, contactAngle: 62 * DEG, roughness: 0.4, adhesion: 0.6, hydrophobicity: 0.32 },
  organic: { wettability: 0.8, contactAngle: 48 * DEG, roughness: 0.35, adhesion: 0.7, hydrophobicity: 0.18 },
  biofilm: { wettability: 0.9, contactAngle: 40 * DEG, roughness: 0.45, adhesion: 0.84, hydrophobicity: 0.1 },
};

export function substrateOf(id: SubstrateId): SurfaceProperties {
  return SUBSTRATES[id] ?? SUBSTRATES.glass;
}

/** EPS wets the wall, so the angle closes a little. A label does not. */
export function livingAngle(baseRad: number, eps: number): number {
  const wet = 40 * DEG;
  const k = Math.min(0.5, Math.max(0, eps) * 10);
  return baseRad + (wet - baseRad) * k;
}

/** mN/m. Hot water and surfactant slime loosen it. Salt tightens it a little. */
export function surfaceTension(temperatureC: number, solute: number, eps: number): number {
  const thermal = 72 - 0.15 * (temperatureC - 20);
  return Math.max(28, thermal + Math.max(0, solute) * 8 - Math.max(0, eps) * 18);
}

/**
 * Flow toward higher tension. A flat field returns zero.
 * `ahead - here` is the finite difference along one axis.
 */
export function marangoniVelocity(tensionHere: number, tensionAhead: number, viscosityPaS: number): number {
  const slope = tensionAhead - tensionHere;
  if (Math.abs(slope) < 0.04) return 0;
  const thick = Math.max(0.4, viscosityPaS / 0.001);
  const v = (slope * 0.8) / thick;
  return Math.max(-12, Math.min(12, v));
}

/** Deegan weight. Finite at the contact line. Larger near the rim than in the middle. */
export function edgeEvapWeight(radial: number): number {
  const r = Math.min(0.985, Math.max(0, radial));
  return Math.min(3.2, 1 / Math.sqrt(Math.max(0.08, 1 - r * r)) - 0.85);
}

/** Outward speed, world units/s. Zero when the drop is not losing water. */
export function coffeeSpeed(lossFractionPerSec: number, radial: number, mobility: number): number {
  if (lossFractionPerSec <= 0) return 0;
  const v = lossFractionPerSec * 420 * edgeEvapWeight(radial) * Math.max(0.2, mobility);
  return Math.min(9, Math.max(0, v));
}

export function advectOutward(
  x: number,
  y: number,
  cx: number,
  cy: number,
  speed: number,
  dt: number,
): { x: number; y: number } {
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.hypot(dx, dy) || 1;
  const step = Math.min(9, Math.max(0, speed)) * Math.max(0, dt);
  return { x: x + (dx / d) * step, y: y + (dy / d) * step };
}

/** °C lost if `lossUl` leaves `volumeUl`. The whole drop would be hundreds of degrees. */
export function evaporativeCooling(lossUl: number, volumeUl: number): number {
  if (volumeUl <= 1e-9 || lossUl <= 0) return 0;
  return Math.min(4, (lossUl / volumeUl) * 540);
}

export function relaxTemperature(current: number, target: number, rate: number, dt: number): number {
  const next = current + (target - current) * (1 - Math.exp(-Math.max(0, rate) * Math.max(0, dt)));
  return Math.min(45, Math.max(0, next));
}

export function dropletPhase(scale: number, netFractionPerSec: number): DropletPhase {
  if (netFractionPerSec > 0.0015 && scale < 0.92) return "rehydrating";
  if (scale <= 0.3) return "dry";
  if (scale <= 0.42) return "near_dry";
  if (scale <= 0.62) return "thin_film";
  if (netFractionPerSec < -0.0012) return "concentrating";
  return "liquid";
}

export function depositionChance(input: {
  radial: number;
  heightFrac: number;
  speed: number;
  adhesion: number;
  eps: number;
  shear: number;
}): number {
  if (input.heightFrac > 0.4) return 0;
  const edge = Math.min(1, Math.max(0, (input.radial - 0.62) / 0.3));
  const slow = 1 / (1 + Math.max(0, input.speed) * 0.09);
  const glue = 0.2 + input.adhesion * 0.55 + Math.min(0.35, Math.max(0, input.eps) * 6);
  const hold = 1 / (1 + Math.max(0, input.shear) * 0.04);
  return Math.min(0.9, edge * slow * glue * hold);
}

export function resuspensionRate(shear: number, adhesion: number): number {
  return Math.min(0.85, Math.max(0, shear) * 0.015 * (1.25 - Math.min(1, adhesion)));
}

/** Downslope drift. Zero on a level slide. */
export function slopeDrift(inclineRad: number, azimuth: number, mobility: number): { x: number; y: number } {
  const g = Math.sin(inclineRad) * 18 * Math.max(0.15, mobility);
  return { x: Math.cos(azimuth) * g, y: Math.sin(azimuth) * g };
}

export type WaterLedger = { initial: number; input: number; evaporated: number; overflow: number };

export function waterGap(book: WaterLedger, current: number): number {
  return current - (book.initial + book.input - book.evaporated - book.overflow);
}

export function phaseLabel(phase: DropletPhase): string {
  switch (phase) {
    case "concentrating":
      return "сгущение";
    case "thin_film":
      return "тонкая плёнка";
    case "near_dry":
      return "почти сухо";
    case "dry":
      return "сухо";
    case "rehydrating":
      return "намокает";
    default:
      return "жидкость";
  }
}
