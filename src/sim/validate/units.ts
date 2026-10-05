import { UM_PER_WORLD } from "../physics/units.ts";

/** Internal length is micrometres. Conversions are explicit; nothing is guessed. */
const LENGTH_UM: Record<string, number> = {
  µm: 1,
  um: 1,
  mm: 1e3,
  m: 1e6,
  world: UM_PER_WORLD,
};

const TIME_S: Record<string, number> = {
  s: 1,
  min: 60,
  h: 3600,
  day: 86400,
  simDay: 48,
};

const VOLUME_UL: Record<string, number> = {
  µL: 1,
  uL: 1,
  mL: 1e3,
  L: 1e6,
};

const PRESSURE_PA: Record<string, number> = {
  Pa: 1,
  kPa: 1e3,
};

const AMOUNT_MOL: Record<string, number> = {
  mol: 1,
  mmol: 1e-3,
  µmol: 1e-6,
  umol: 1e-6,
};

const TEMPERATURE = new Set(["K", "°C", "C"]);

export type UnitFamily = "length" | "time" | "volume" | "pressure" | "amount" | "temperature";

const TABLES: Record<Exclude<UnitFamily, "temperature">, Record<string, number>> = {
  length: LENGTH_UM,
  time: TIME_S,
  volume: VOLUME_UL,
  pressure: PRESSURE_PA,
  amount: AMOUNT_MOL,
};

export function unitFamily(unit: string): UnitFamily | null {
  if (unit in LENGTH_UM) return "length";
  if (unit in TIME_S) return "time";
  if (unit in VOLUME_UL) return "volume";
  if (unit in PRESSURE_PA) return "pressure";
  if (unit in AMOUNT_MOL) return "amount";
  if (TEMPERATURE.has(unit)) return "temperature";
  return null;
}

function toKelvin(unit: string, value: number): number | null {
  if (unit === "K") return value;
  if (unit === "°C" || unit === "C") return value + 273.15;
  return null;
}

function fromKelvin(unit: string, kelvin: number): number | null {
  if (unit === "K") return kelvin;
  if (unit === "°C" || unit === "C") return kelvin - 273.15;
  return null;
}

/** Convert within one family. Cross-family calls return null instead of a silent factor. */
export function convert(value: number, from: string, to: string): number | null {
  const family = unitFamily(from);
  if (!family || unitFamily(to) !== family) return null;
  if (family === "temperature") {
    const kelvin = toKelvin(from, value);
    if (kelvin == null) return null;
    return fromKelvin(to, kelvin);
  }
  const table = TABLES[family];
  const a = table[from];
  const b = table[to];
  if (a == null || b == null || b === 0) return null;
  return (value * a) / b;
}
