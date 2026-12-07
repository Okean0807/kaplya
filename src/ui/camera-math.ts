export const MIN_ZOOM_2D = 1;
export const MAX_ZOOM_2D = 18;
export const MICROSCOPE_ZOOM_2D = 6;
export const MIN_DISTANCE_3D = 0.16;
export const MAX_DISTANCE_3D = 38;
export const MICROSCOPE_DISTANCE_3D = 1.4;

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
  if (zoom < 10) return `×${zoom.toFixed(1)}`;
  return `×${Math.round(zoom)}`;
}
