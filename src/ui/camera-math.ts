import { num } from "./num.ts";

export const MIN_ZOOM_2D = 1;
export const MAX_ZOOM_2D = 18;
export const MICROSCOPE_ZOOM_2D = 6;
export const MIN_DISTANCE_3D = 0.16;
export const MAX_DISTANCE_3D = 120;
export const MICROSCOPE_DISTANCE_3D = 1.4;
/** Share of the narrow side of the screen that the cell under the lens takes. */
const LENS_SHARE = 0.3;

/** How far the lens stands from a cell of this radius (scene units): a big cell must not cover the whole screen. */
export function lensDistance(radius: number, fovRad: number, aspect: number): number {
  const fit = radius / (LENS_SHARE * Math.tan(fovRad / 2) * Math.min(1, aspect > 0 ? aspect : 1));
  return Math.max(MICROSCOPE_DISTANCE_3D, Number.isFinite(fit) ? fit : 0);
}

export function clampZoom2D(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_ZOOM_2D;
  return Math.max(MIN_ZOOM_2D, Math.min(MAX_ZOOM_2D, zoom));
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(target) || lambda <= 0 || dt <= 0) {
    return Number.isFinite(current) ? current : 0;
  }
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function panLimit2D(spanWorld: number, zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 1.001 || !Number.isFinite(spanWorld) || spanWorld <= 0) {
    return 0;
  }
  return spanWorld * 0.48 * (1 - 1 / zoom);
}

export function clampFocus2D(
  x: number,
  y: number,
  cx: number,
  cy: number,
  spanWorld: number,
  zoom: number,
): { x: number; y: number } {
  const lim = panLimit2D(spanWorld, zoom);
  if (lim <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
    return { x: cx, y: cy };
  }
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d <= lim || d === 0) return { x, y };
  const k = lim / d;
  return { x: cx + dx * k, y: cy + dy * k };
}

export function umPerPixel2D(scaleCssPxPerWorld: number, umPerWorld = 2): number {
  if (!Number.isFinite(scaleCssPxPerWorld) || scaleCssPxPerWorld <= 0 || !Number.isFinite(umPerWorld) || umPerWorld <= 0) {
    return 0;
  }
  return umPerWorld / scaleCssPxPerWorld;
}

export function umPerPixel3D(
  distanceScene: number,
  fovDeg: number,
  viewportHeightCssPx: number,
  umPerSceneUnit = 100,
): number {
  if (
    !Number.isFinite(distanceScene) ||
    distanceScene <= 0 ||
    !Number.isFinite(fovDeg) ||
    fovDeg <= 0 ||
    fovDeg >= 179 ||
    !Number.isFinite(viewportHeightCssPx) ||
    viewportHeightCssPx <= 0 ||
    !Number.isFinite(umPerSceneUnit) ||
    umPerSceneUnit <= 0
  ) {
    return 0;
  }
  const visibleHeightScene = 2 * distanceScene * Math.tan((fovDeg * Math.PI) / 360);
  return (visibleHeightScene * umPerSceneUnit) / viewportHeightCssPx;
}

export function magnification3D(distanceScene: number, homeDistanceScene: number): number {
  if (!Number.isFinite(distanceScene) || !Number.isFinite(homeDistanceScene) || homeDistanceScene <= 0) {
    return 1;
  }
  const mag = homeDistanceScene / Math.max(MIN_DISTANCE_3D, distanceScene);
  return Math.max(0.25, Math.min(120, mag));
}

export function formatZoomLabel(zoom: number): string {
  if (!Number.isFinite(zoom) || zoom < 1.05) return "обзор";
  if (zoom < 10) return `×${num(zoom, 1)}`;
  return `×${Math.round(zoom)}`;
}

export type CameraPreset3D = "top" | "iso" | "side";

export type CameraPose3D = {
  target: { x: number; y: number; z: number };
  position: { x: number; y: number; z: number };
};

export function presetPose3D(preset: CameraPreset3D, distance: number): CameraPose3D {
  const safeDist = Number.isFinite(distance) ? distance : 14;
  const d = Math.max(MIN_DISTANCE_3D, Math.min(MAX_DISTANCE_3D, safeDist));
  if (preset === "side") {
    const target = { x: 0, y: 2.2, z: 0 };
    const phi = Math.PI / 2 - 0.02;
    return {
      target,
      position: { x: 0, y: target.y + d * Math.cos(phi), z: d * Math.sin(phi) },
    };
  }
  if (preset === "iso") {
    const target = { x: 0, y: 0.7, z: 0 };
    const phi = Math.PI * 0.3;
    const theta = Math.PI * 0.25;
    return {
      target,
      position: {
        x: d * Math.sin(phi) * Math.sin(theta),
        y: target.y + d * Math.cos(phi),
        z: d * Math.sin(phi) * Math.cos(theta),
      },
    };
  }
  const target = { x: 0, y: 0.5, z: 0 };
  const phi = 0.0001;
  return {
    target,
    position: { x: 0, y: target.y + d * Math.cos(phi), z: d * Math.sin(phi) },
  };
}

/** Screen-drag delta `{ dx, dy }` (positive = viewport moves left/up) for WASD / Arrow panning. */
export function panDeltaFromKeys(
  keys: { up: boolean; down: boolean; left: boolean; right: boolean },
  dt: number,
  speedPxPerSec = 420,
): { dx: number; dy: number } {
  if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(speedPxPerSec) || speedPxPerSec <= 0) {
    return { dx: 0, dy: 0 };
  }
  const mx = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
  const my = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  if (mx === 0 && my === 0) return { dx: 0, dy: 0 };
  const len = Math.hypot(mx, my);
  const step = speedPxPerSec * dt;
  return { dx: (mx / len) * step, dy: (my / len) * step };
}
