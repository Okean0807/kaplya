import {
  CONTACT_ANGLE,
  geometryFromRadiusScale,
  geometryFromVolumeUl,
  type DropletGeometry,
} from "../sim/physics/droplet.ts";
import { DROP_RADIUS_MAX, VOL_MIN } from "../sim/world/shared.ts";

export const UI_MIN_RADIUS_SCALE = 0.7;

export type DropletSizePreset = {
  id: string;
  label: string;
  volumeUl: number;
  note: string;
};

export const DROPLET_SIZE_PRESETS: readonly DropletSizePreset[] = [
  { id: "micro", label: "Микрокапля", volumeUl: 0.25, note: "тесно, быстрая диффузия" },
  { id: "standard", label: "Стандарт", volumeUl: 0.59, note: "базовая капля (×1)" },
  { id: "medium", label: "Средняя", volumeUl: 1.5, note: "больше пространства" },
  { id: "large", label: "Крупная", volumeUl: 5.0, note: "просторная среда" },
  { id: "puddle", label: "Лужица", volumeUl: 15.0, note: "близко к пределу модели" },
];

export function dropletVolumeBoundsUl(contactAngle = CONTACT_ANGLE): {
  minUl: number;
  maxUl: number;
} {
  return {
    minUl: geometryFromRadiusScale(UI_MIN_RADIUS_SCALE, contactAngle).volumeUl,
    maxUl: geometryFromRadiusScale(DROP_RADIUS_MAX, contactAngle).volumeUl,
  };
}

export function radiusScaleForVolumeUl(volumeUl: number, contactAngle = CONTACT_ANGLE): number {
  const safeVol = Number.isFinite(volumeUl) ? Math.max(1e-4, volumeUl) : 0.59;
  const scale = geometryFromVolumeUl(safeVol, contactAngle).radiusScale;
  return Math.max(VOL_MIN, Math.min(DROP_RADIUS_MAX, scale));
}

export function sliderToVolumeUl(t01: number, minUl: number, maxUl: number): number {
  const lo = Math.max(1e-4, minUl);
  const hi = Math.max(lo * 1.0001, maxUl);
  const t = Number.isFinite(t01) ? Math.max(0, Math.min(1, t01)) : 0;
  return lo * Math.pow(hi / lo, t);
}

export function volumeUlToSlider(volumeUl: number, minUl: number, maxUl: number): number {
  const lo = Math.max(1e-4, minUl);
  const hi = Math.max(lo * 1.0001, maxUl);
  const v = Number.isFinite(volumeUl) ? Math.max(lo, Math.min(hi, volumeUl)) : lo;
  return Math.log(v / lo) / Math.log(hi / lo);
}

export function describeDropletGeometry(g: DropletGeometry): {
  volumeUl: number;
  diameterUm: number;
  heightUm: number;
  contactAngleDeg: number;
  surfaceAreaMm2: number;
  areaFactor: number;
} {
  return {
    volumeUl: g.volumeUl,
    diameterUm: g.footprintRadiusUm * 2,
    heightUm: g.heightUm,
    contactAngleDeg: (g.contactAngle * 180) / Math.PI,
    surfaceAreaMm2: g.surfaceAreaUm2 / 1e6,
    areaFactor: g.radiusScale * g.radiusScale,
  };
}

export function nearestDropletPresetId(volumeUl: number): string | null {
  if (!Number.isFinite(volumeUl) || volumeUl <= 0) return null;
  let bestId: string | null = null;
  let bestErr = 0.12;
  for (const preset of DROPLET_SIZE_PRESETS) {
    const relErr = Math.abs(volumeUl - preset.volumeUl) / preset.volumeUl;
    if (relErr <= bestErr) {
      bestErr = relErr;
      bestId = preset.id;
    }
  }
  return bestId;
}
