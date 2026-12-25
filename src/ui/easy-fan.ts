/** Places of the bubbles of an open fan. Pure, so that a test can hold it inside a phone screen. */
export type FanSpot = { /** from the middle of the fan */ x: number; /** from its lower edge */ y: number };
export type FanLayout = { spots: FanSpot[]; width: number; height: number };

export const FAN_ITEM = { width: 82, height: 80 } as const;
/** How much the middle of a row stands over its ends. */
const LIFT = 16;
const MARGIN = 6;

/**
 * Rows of an arc from the bottom up. `most` limits a row on a wide screen, where a long line is hard to reach.
 * `step` is the wished distance between bubbles with long names; a narrow screen gives what it has.
 */
export function fanLayout(count: number, viewport: number, most = 8, step: number = FAN_ITEM.width): FanLayout {
  const room = Math.max(FAN_ITEM.width, viewport - MARGIN * 2);
  const perRow = Math.max(1, Math.min(most, Math.floor(room / FAN_ITEM.width)));
  const rows = Math.max(1, Math.ceil(count / perRow));
  const base = Math.floor(count / rows);
  const extra = count % rows;
  const spots: FanSpot[] = [];
  const dx = Math.max(FAN_ITEM.width, Math.min(step, room / (base + (extra > 0 ? 1 : 0))));
  let widest = 0;
  for (let r = 0; r < rows; r++) {
    // the first items stand in the upper row, as they are read
    const n = base + (r < extra ? 1 : 0);
    widest = Math.max(widest, n);
    const half = (n - 1) / 2;
    for (let i = 0; i < n; i++) {
      const t = half === 0 ? 0 : (i - half) / half;
      spots.push({ x: (i - half) * dx, y: (rows - 1 - r) * FAN_ITEM.height + LIFT * (1 - t * t) });
    }
  }
  return { spots, width: widest * dx, height: rows * FAN_ITEM.height + LIFT };
}
