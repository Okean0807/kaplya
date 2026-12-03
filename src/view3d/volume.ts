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

export type FieldMeta = { label: string; unit: string; lo: number; hi: number; digits: number };

/**
 * Fixed colour ranges for each field, so the colour means the same thing from moment to moment (the 2D view
 * rescales to the current min and max every frame; a nearly uniform field then looks like noise or a flat fill).
 * Ranges cover what the model produces in normal play (checked on a sandbox world); values outside are clamped.
 */
export const FIELD_META: Record<string, FieldMeta> = {
  oxygen: { label: "O₂", unit: "отн. ед.", lo: 0.3, hi: 1.0, digits: 2 },
  co2: { label: "CO₂", unit: "отн. ед.", lo: 0, hi: 0.6, digits: 2 },
  ph: { label: "pH", unit: "pH", lo: 6.5, hi: 8.5, digits: 1 },
  doc: { label: "DOC", unit: "отн. ед.", lo: 0, hi: 0.5, digits: 2 },
  nutrient: { label: "N/P", unit: "отн. ед. (меньшее из N и P)", lo: 0, hi: 0.6, digits: 2 },
  eps: { label: "EPS", unit: "отн. ед.", lo: 0, hi: 0.05, digits: 3 },
  signal: { label: "Сигнал", unit: "отн. ед.", lo: 0, hi: 0.02, digits: 3 },
  phage: { label: "Фаги", unit: "доля", lo: 0, hi: 1, digits: 2 },
  temp: { label: "Температура", unit: "°C", lo: 5, hi: 35, digits: 0 },
  evap: { label: "Испарение", unit: "отн. ед.", lo: 0, hi: 0.004, digits: 4 },
  tension: { label: "Натяжение γ", unit: "мН/м", lo: 60, hi: 80, digits: 0 },
  deposit: { label: "Осаждение у края", unit: "вероятность", lo: 0, hi: 1, digits: 2 },
};

export function fieldMeta(kind: string): FieldMeta {
  return FIELD_META[kind] ?? { label: kind, unit: "", lo: 0, hi: 1, digits: 2 };
}

/** Value → 0..1 on the fixed range of its field. */
export function normalizeField(kind: string, v: number): number {
  const m = fieldMeta(kind);
  return Math.min(1, Math.max(0, (v - m.lo) / (m.hi - m.lo)));
}

/** Number of isoline intervals across the fixed range. */
export const ISO_STEPS = 8;

/** Legend stops (value, colour css) from low to high. */
export function legendStops(kind: string, n = 5): { value: number; color: string }[] {
  const m = fieldMeta(kind);
  const out: { value: number; color: string }[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const [r, g, b] = sliceColor(kind, t);
    out.push({ value: m.lo + (m.hi - m.lo) * t, color: `rgb(${r},${g},${b})` });
  }
  return out;
}

/**
 * Transfer function of the volume rendering: a colour ramp and an opacity curve per field.
 * `diverging` fields (pH) are transparent in the middle and strong at both ends.
 */
export type Transfer = { low: [number, number, number]; high: [number, number, number]; gain: number; curve: number; diverging: boolean; cloud: number };

export function transferOf(kind: string): Transfer {
  switch (kind) {
    case "oxygen":
      return { low: [0.1, 0.25, 0.4], high: [0.35, 0.85, 1.0], gain: 2.3, curve: 1.6, diverging: false, cloud: 0.25 };
    case "doc":
      return { low: [0.5, 0.3, 0.05], high: [1.0, 0.72, 0.18], gain: 3.2, curve: 1.3, diverging: false, cloud: 0.7 };
    case "ph":
      return { low: [0.2, 0.35, 1.0], high: [1.0, 0.3, 0.25], gain: 2.2, curve: 1.2, diverging: true, cloud: 0.3 };
    case "co2":
      return { low: [0.3, 0.3, 0.1], high: [0.85, 0.6, 0.2], gain: 2.6, curve: 1.4, diverging: false, cloud: 0.5 };
    case "temp":
      return { low: [0.15, 0.3, 0.9], high: [1.0, 0.35, 0.15], gain: 1.8, curve: 1.0, diverging: true, cloud: 0.1 };
    case "signal":
      return { low: [0.5, 0.2, 0.7], high: [1.0, 0.45, 0.95], gain: 3.2, curve: 1.2, diverging: false, cloud: 0.6 };
    default:
      return { low: [0.2, 0.4, 0.3], high: [0.75, 0.9, 0.45], gain: 2.2, curve: 1.3, diverging: false, cloud: 0.4 };
  }
}
