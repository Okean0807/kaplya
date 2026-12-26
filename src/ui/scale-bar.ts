import { num } from "./num.ts";

export type ScaleBar = {
  um: number;
  px: number;
  label: string;
};

const NICE_STEPS_UM = [
  0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000,
] as const;

export function formatUm(um: number): string {
  if (!Number.isFinite(um) || um <= 0) return "0 мкм";
  if (um < 10) return `${num(um, 1)} мкм`;
  if (um < 1000) return `${Math.round(um)} мкм`;
  return `${num(um / 1000, um % 1000 === 0 ? 0 : 1)} мм`;
}

export function niceScaleBar(
  umPerPixel: number,
  targetPx = 88,
  minPx = 44,
  maxPx = 140,
): ScaleBar | null {
  if (!Number.isFinite(umPerPixel) || umPerPixel <= 0 || !Number.isFinite(targetPx) || targetPx <= 0) {
    return null;
  }
  let bestStep: number = NICE_STEPS_UM[0];
  let bestDist = Infinity;
  let foundInRange = false;

  for (const step of NICE_STEPS_UM) {
    const px = step / umPerPixel;
    const inRange = px >= minPx && px <= maxPx;
    const dist = Math.abs(px - targetPx);
    if (inRange) {
      if (!foundInRange || dist < bestDist) {
        foundInRange = true;
        bestStep = step;
        bestDist = dist;
      }
    } else if (!foundInRange && dist < bestDist) {
      bestStep = step;
      bestDist = dist;
    }
  }

  return {
    um: bestStep,
    px: bestStep / umPerPixel,
    label: formatUm(bestStep),
  };
}
