import { CX, CY } from "../sim/world.ts";

/**
 * Where a cell near the edge is drawn. The model keeps the middle of a cell one radius away from its own edge, but the
 * picture draws cells larger than that (on the playful overview up to 1.75 times), and the 3D drop is a round cap with a
 * thin edge. So the outer half of the drop is pressed together a little: the farthest place of the model lands where the
 * drawn body just touches the edge from inside. Order is kept, nothing jumps, and the model is only read.
 */
export function pressIn(d: number, most: number, room: number): number {
  const inner = Math.max(0, room);
  if (most <= inner) return Math.min(d, inner);
  const from = inner * 0.5;
  if (d <= from) return d;
  return from + ((Math.min(d, most) - from) * (inner - from)) / (most - from);
}

/** The model leaves so much between a cell and its edge, world units. */
export const MODEL_GAP = 2;

/** Moves `p` so that a body drawn with `reach` (world units) stays inside the edge of the flat view. */
export function insideEdge(p: { x: number; y: number }, radius: number, reach: number, rimAt: (angle: number) => number): void {
  const dx = p.x - CX;
  const dy = p.y - CY;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  const rim = rimAt(Math.atan2(dy, dx));
  const to = pressIn(d, rim - radius - MODEL_GAP, rim - reach);
  if (to === d) return;
  p.x = CX + (dx / d) * to;
  p.y = CY + (dy / d) * to;
}
