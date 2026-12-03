/** Trilinear sampling of a regular grid, same convention as ScalarField.sample (index = i + nx*(j + ny*k)). */
export function sampleVolume(
  values: ArrayLike<number>,
  nx: number,
  ny: number,
  nz: number,
  u: number,
  v: number,
  w: number,
): number {
  const x = Math.min(nx - 1.001, Math.max(0, u * nx));
  const y = Math.min(ny - 1.001, Math.max(0, v * ny));
  const z = Math.min(nz - 1.001, Math.max(0, w * nz));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const tx = x - i;
  const ty = y - j;
  const tz = z - k;
  const i1 = Math.min(nx - 1, i + 1);
  const j1 = Math.min(ny - 1, j + 1);
  const k1 = Math.min(nz - 1, k + 1);
  const at = (a: number, b: number, c: number) => values[a + nx * (b + ny * c)] ?? 0;
  const c00 = at(i, j, k) * (1 - tx) + at(i1, j, k) * tx;
  const c10 = at(i, j1, k) * (1 - tx) + at(i1, j1, k) * tx;
  const c01 = at(i, j, k1) * (1 - tx) + at(i1, j, k1) * tx;
  const c11 = at(i, j1, k1) * (1 - tx) + at(i1, j1, k1) * tx;
  const c0 = c00 * (1 - ty) + c10 * ty;
  const c1 = c01 * (1 - ty) + c11 * ty;
  return c0 * (1 - tz) + c1 * tz;
}

/** Slider value 1..nz (layer number, continuous) → w in [0, 1] for sampleVolume. Layer n sits at its cell centre. */
export function layerToW(layer: number, nz: number): number {
  const l = Math.min(nz, Math.max(1, layer));
  return (l - 0.5) / nz;
}

/** Slice colour ramp; mirrors the 2D palette in render.ts (RGB 0–255, alpha 0–1). */
export function sliceColor(kind: string, t: number): [number, number, number, number] {
  const a = 0.45 + t * 0.35;
  const r = Math.round;
  switch (kind) {
    case "oxygen":
      return [r(80 + 40 * (1 - t)), r(40 + 150 * t), r(70 + 140 * t), a];
    case "co2":
      return [r(120 + 100 * t), r(110 - 40 * t), r(40 + 20 * (1 - t)), a];
    case "ph":
      return [r(210 - 120 * t), r(90 + 110 * (1 - Math.abs(t - 0.5) * 2)), r(40 + 160 * t), a];
    case "doc":
      return [r(70 + 40 * t), r(90 + 120 * t), r(40 + 20 * t), a];
    case "eps":
      return [r(40 + 30 * t), r(90 + 80 * t), r(70 + 40 * t), a];
    case "signal":
      return [r(180 + 40 * t), r(80 + 60 * (1 - t)), 210, a];
    case "phage":
      return [210, r(70 + 40 * t), 120, a];
    case "temp":
      return [r(40 + 200 * t), r(120 - 40 * t), r(200 - 150 * t), a];
    case "evap":
      return [r(180 + 40 * t), 210, 230, a];
    case "tension":
      return [r(150 + 40 * t), r(170 + 30 * t), 190, a];
    case "deposit":
      return [r(180 + 50 * t), 140, 60, a];
    default:
      return [r(180 + 40 * t), r(120 + 80 * t), 40, a];
  }
}
