import { CX, CY } from "../sim/world/shared.ts";
import { clampFocus2D, damp, MIN_ZOOM_2D } from "./camera-math.ts";

/** The part of the flat view that looks at the drop: where, how near, and at whom. */
export type Lens2D = {
  zoom: number;
  targetZoom: number;
  focusX: number;
  focusY: number;
  targetX: number;
  targetY: number;
  follow: boolean;
  /** What is followed, and how far the look still is from it: only the way to a new target takes time. */
  followKey: string | null;
  leadX: number;
  leadY: number;
  /** The followed cell is gone: the look stays where it is until the person moves it. */
  hold: boolean;
  span: number;
};

/** «Вся капля»: lets the followed cell go and glides back to the whole drop. `now`: without the glide. */
export function wholeDrop(l: Lens2D, now = false) {
  l.targetZoom = MIN_ZOOM_2D;
  l.targetX = CX;
  l.targetY = CY;
  l.follow = false;
  l.followKey = null;
  l.leadX = l.leadY = 0;
  l.hold = false;
  if (!now) return;
  l.zoom = l.targetZoom;
  l.focusX = CX;
  l.focusY = CY;
}

/** Is the look away from the whole drop, so that the way back has to be offered? */
export const isAway = (l: Pick<Lens2D, "follow" | "zoom">): boolean => l.follow || l.zoom > 1.25;

/** Only the goal is kept near the drop: the look comes back to it smoothly. */
export function clampTarget(l: Lens2D) {
  const c = clampFocus2D(l.targetX, l.targetY, CX, CY, l.span, l.targetZoom);
  l.targetX = c.x;
  l.targetY = c.y;
}

/** One frame of the look. `target`: the followed cell or species, asked for only while the look follows. */
export function easeLens(l: Lens2D, target: () => { x: number; y: number; key: string } | null, dt: number, calm: boolean) {
  l.zoom = calm || Math.abs(l.zoom - l.targetZoom) < 1e-4 ? l.targetZoom : damp(l.zoom, l.targetZoom, 14, dt);
  const at = l.follow ? target() : null;
  if (at) {
    if (at.key !== l.followKey) {
      l.followKey = at.key;
      l.leadX = l.focusX - at.x;
      l.leadY = l.focusY - at.y;
    }
    const left = calm ? 0 : Math.exp(-9 * dt);
    l.leadX *= left;
    l.leadY *= left;
    l.targetX = at.x;
    l.targetY = at.y;
    l.focusX = at.x + l.leadX;
    l.focusY = at.y + l.leadY;
    return;
  }
  if (l.follow) {
    l.follow = false;
    l.hold = true;
    l.targetX = l.focusX;
    l.targetY = l.focusY;
  }
  if (!l.hold) clampTarget(l);
  l.focusX = calm ? l.targetX : damp(l.focusX, l.targetX, 18, dt);
  l.focusY = calm ? l.targetY : damp(l.focusY, l.targetY, 18, dt);
}
