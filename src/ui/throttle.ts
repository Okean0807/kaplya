export const UI_POLL_MS = 220;
export const UI_INTERACTION_MIN_MS = 180;

export type ThrottleGate = {
  shouldRun(nowMs: number, force?: boolean): boolean;
  mark(nowMs: number): void;
  reset(): void;
};

/**
 * Limits continuous 60-120 FPS input bursts to <= ~5.5 Hz while allowing discrete clicks
 * (`force = true`) to update React HUD state immediately.
 */
export function createThrottleGate(minIntervalMs = UI_INTERACTION_MIN_MS): ThrottleGate {
  const interval = Number.isFinite(minIntervalMs) ? Math.max(0, minIntervalMs) : 0;
  let lastMs = Number.NEGATIVE_INFINITY;
  return {
    shouldRun(nowMs: number, force = false) {
      if (force || nowMs - lastMs >= interval) {
        lastMs = nowMs;
        return true;
      }
      return false;
    },
    mark(nowMs: number) {
      lastMs = nowMs;
    },
    reset() {
      lastMs = Number.NEGATIVE_INFINITY;
    },
  };
}

export type CameraHudSnapshot = {
  zoom: number;
  follow: boolean;
  umPerPixel: number;
};

export function cameraHudEqual(a: CameraHudSnapshot, b: CameraHudSnapshot): boolean {
  return (
    a.follow === b.follow &&
    Math.abs(a.zoom - b.zoom) < 0.01 &&
    Math.abs(a.umPerPixel - b.umPerPixel) < 0.01
  );
}
