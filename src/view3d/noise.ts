/** Deterministic noise for animation and visual placement. Never touches the simulation RNG. */

/** Integer hash → [0, 1). */
export function hash01(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

/** Smooth value noise on a 2D lattice, in [0, 1). Continuous in (x, y). */
export function valueNoise2(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const h = (i: number, j: number) => hash01(i * 73856093 + j * 19349663 + seed * 83492791);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** Gentle per-cell shimmer in [-1, 1], from the cell id and time only. */
export function shimmer(id: number, t: number, rate = 1): number {
  const phase = hash01(id) * Math.PI * 2;
  return Math.sin(t * rate * (1.3 + hash01(id + 7) * 1.1) + phase);
}
