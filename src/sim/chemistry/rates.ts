/** Q10 with a floor and a ceiling so a hot puddle cannot run away. */
export function temperatureResponse(temperatureC: number, q10 = 2, refC = 20): number {
  const raw = Math.pow(q10, (temperatureC - refC) / 10);
  if (!Number.isFinite(raw)) return 1;
  return Math.min(3.2, Math.max(0.12, raw));
}

export function monod(concentration: number, half: number): number {
  const c = Math.max(0, concentration);
  const k = Math.max(1e-6, half);
  return c / (c + k);
}

/** 1 at the reference concentration, 0 when the pool is empty. */
export function relativeMonod(concentration: number, half: number, reference: number): number {
  const base = monod(reference, half);
  if (base <= 1e-8) return 0;
  return monod(concentration, half) / base;
}

/**
 * Smith-like saturation plus a mild photoinhibition above I = 1.15.
 * Light is the existing 0–~1.4 beam, not µmol m⁻² s⁻¹.
 */
export function photoResponse(light: number): number {
  const i = Math.max(0, light);
  const sat = 1 - Math.exp(-i / 0.45);
  const inhib = Math.exp(-0.22 * Math.max(0, i - 1.15));
  return sat * inhib;
}

export const PHOTO_REF = photoResponse(0.62);

export function photoFactor(light: number): number {
  return PHOTO_REF > 0 ? photoResponse(light) / PHOTO_REF : 0;
}

/** 0 at the surface, 1 on the substrate. k includes turbidity. */
export function lightAtDepth(surface: number, zUm: number, heightUm: number, turbidity: number): number {
  const height = Math.max(1, heightUm);
  const depth = Math.min(1, Math.max(0, 1 - zUm / height));
  const k = 0.28 + Math.max(0, turbidity);
  return Math.max(0, surface) * Math.exp(-k * depth);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

/** 0 in fresh water, rises toward brine. Armor lowers it. */
export function osmoticStress(dissolvedSolids: number, armor: number): number {
  const raw = smoothstep(0.08, 0.92, dissolvedSolids);
  return Math.min(1, Math.max(0, raw * (1 - Math.min(1, armor) * 0.6)));
}

export function temperatureStress(temperatureC: number, hotC = 28): number {
  if (temperatureC < 8) return Math.min(1, (8 - temperatureC) / 16);
  if (temperatureC > hotC) return Math.min(1, (temperatureC - hotC) / 12);
  return 0;
}

/**
 * Simplified carbonate buffer. Reference: CO₂ 0.30 and alkalinity 1 → pH 7.6.
 * [H+] scales with CO₂^0.62 / √alkalinity. pH = −log10[H+].
 */
export function phFromCo2(co2: number, alkalinity = 1): number {
  const alk = Math.max(0.25, alkalinity);
  const h = 10 ** -7.6 * (Math.max(0.02, co2) / 0.3) ** 0.62 / Math.sqrt(alk);
  return -Math.log10(Math.max(1e-12, h));
}

export function phFactor(pH: number, low = 6.2, high = 8.6): number {
  if (pH >= low && pH <= high) return 1;
  const d = pH < low ? low - pH : pH - high;
  return Math.min(1, Math.max(0.12, 1 - d * 0.45));
}

/**
 * Relative saturation of O₂. 20 °C and no dissolved solids → 0.78.
 * Warmer water and salt both hold less oxygen.
 */
export function oxygenSolubility(temperatureC: number, dissolvedSolids: number): number {
  const thermal = Math.exp(-0.023 * (temperatureC - 20));
  const salt = 1 - 0.32 * Math.min(1, Math.max(0, dissolvedSolids));
  return Math.max(0.05, 0.78 * thermal * salt);
}

export function co2Solubility(temperatureC: number, dissolvedSolids: number): number {
  const thermal = Math.exp(-0.018 * (temperatureC - 20));
  const salt = 1 - 0.12 * Math.min(1, Math.max(0, dissolvedSolids));
  return Math.max(0.04, 0.32 * thermal * salt);
}

export type LimitationMode = "minimum" | "multiplicative";

export function combineLimits(parts: number[], mode: LimitationMode): number {
  if (parts.length === 0) return 1;
  if (mode === "minimum") {
    let m = parts[0] ?? 0;
    for (const p of parts) m = Math.min(m, p);
    return Math.max(0, m);
  }
  let m = 1;
  for (const p of parts) m *= Math.min(1.8, Math.max(0, p));
  return Math.max(0, m);
}
