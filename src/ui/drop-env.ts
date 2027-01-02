/**
 * What the drop itself is like now: the «pulse» of the playful screen, the reason why a cell sleeps, and the soft look
 * of the water that both views share. Reads the world only: no field is made (`anyField`, never `ensureLazy`), no random
 * number is drawn, nothing is written to it.
 */
import { LAKE_FLOOR } from "./lake.ts";
import type { IconId } from "../components/easy/icons.tsx";
import { countForm, cytokineTotal } from "../sim/blood/blood.ts";
import { chemoTotal } from "../sim/blood/leukemia.ts";
import { STORM_THRESHOLD } from "../sim/blood/profile.ts";
import { ABX_IC50 } from "../sim/chemistry/phase11.ts";
import type { World } from "../sim/world.ts";
import { energyShare } from "./cell-condition.ts";
import type { CellDetails } from "./inspect.ts";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const share = (v: number, from: number, to: number) => clamp01((v - from) / (to - from));

/** Concentrations at which a substance is felt by the cells. */
const POISON_REF = { antibiotic: ABX_IC50, copper: 0.05, peroxide: 0.1 } as const;
type Poison = keyof typeof POISON_REF;
const POISONS = Object.keys(POISON_REF) as Poison[];

/** The model sends cells to rest beyond these values (`tickMicrobes`, `stepOrganism`). */
const COLD_C = 11.5;
const HOT_C = 28;
const isFrosty = (weather: string) => weather === "frost" || weather === "snow";

export type FactorId = "salt" | "heat" | "ph" | "oxygen" | "poison" | "food" | "storm" | "redcells";
export type Factor = {
  id: FactorId;
  /** Name on the scale. */
  name: string;
  icon: IconId;
  /** Place of the marker and the green zone on the scale, 0..1. */
  at: number;
  band: readonly [number, number];
  /** The same place, not cut off at the ends of the scale: the arrow of the scale is taken from it. */
  level: number;
  /** Too little, fine, too much. */
  side: -1 | 0 | 1;
  /** 0 in the green zone, up to 1. */
  severity: number;
  /** One word about the marker. */
  word: string;
  /** Short name of the trouble and the way out of it; null while all is well. */
  badge: string | null;
  fix: string | null;
  /** The salt of the salt lake, where a brine is the usual water. */
  lake?: boolean;
};

type Trouble = { badge: string; word: string; icon: IconId; fix: string };
type Scale = {
  id: FactorId;
  name: string;
  icon: IconId;
  value: number;
  /** Ends of the scale. */
  from: number;
  to: number;
  /** The green zone; an open side reaches the end of the scale. */
  low?: number;
  high?: number;
  /** Here the trouble is at its worst. */
  worstLow?: number;
  worstHigh?: number;
  tooLow?: Trouble;
  tooHigh?: Trouble;
};

function factor(s: Scale): Factor {
  const low = s.low ?? s.from;
  const high = s.high ?? s.to;
  const place = (v: number) => share(v, s.from, s.to);
  const side = s.tooLow && s.value < low ? -1 : s.tooHigh && s.value > high ? 1 : 0;
  const trouble = side < 0 ? s.tooLow! : side > 0 ? s.tooHigh! : null;
  const far = side < 0 ? share(low - s.value, 0, low - (s.worstLow ?? s.from)) : side > 0 ? share(s.value - high, 0, (s.worstHigh ?? s.to) - high) : 0;
  return {
    id: s.id,
    name: s.name,
    icon: trouble?.icon ?? s.icon,
    at: place(s.value),
    band: [place(low), place(high)],
    level: (s.value - s.from) / (s.to - s.from),
    side,
    severity: trouble ? 0.2 + 0.8 * far : 0,
    word: trouble?.word ?? "норма",
    badge: trouble?.badge ?? null,
    fix: trouble?.fix ?? null,
  };
}

function poisonOf(w: World): { load: number; main: Poison | null } {
  let load = 0;
  let most = 0;
  let main: Poison | null = null;
  for (const id of POISONS) {
    const part = (w.chemicals.anyField(id)?.mean() ?? 0) / POISON_REF[id];
    load += part;
    if (part > most) {
      most = part;
      main = id;
    }
  }
  return { load, main };
}

function waterFactors(w: World): Factor[] {
  const env = w.chemicals;
  const poison = poisonOf(w);
  // weather of frost puts cells to sleep even while the water itself is still mild
  const frosty = isFrosty(w.weather);
  const warmth = frosty ? Math.min(w.temperature.celsius, COLD_C - 2) : w.temperature.celsius;
  const minerals = Math.min(env.nitrogenMean() / 0.4, env.phosphate.mean() / 0.3);
  const sugar = (env.doc.mean() + (env.anyField("glucose")?.mean() ?? 0)) / 0.24;
  const drug = poison.main === "antibiotic";
  return [
    w.brine !== null
      ? { ...factor({ id: "salt", name: "Соль", icon: "salt", value: w.salt, from: 0, to: 1, low: LAKE_FLOOR, worstLow: 0.25, tooLow: { badge: "Пресно", word: "мало", icon: "salt", fix: "Пресновато: брось Кристалл соли из Игрушек" } }), lake: true }
      : factor({ id: "salt", name: "Соль", icon: "salt", value: w.salt, from: 0, to: 0.9, high: 0.4, worstHigh: 0.7, tooHigh: { badge: "Соль", word: "много", icon: "salt", fix: "Слишком солёно: добавь Дождь в Погоде" } }),
    factor({
      id: "heat", name: "Температура", icon: "sun", value: warmth, from: 0, to: 40, low: COLD_C, high: HOT_C, worstLow: 4, worstHigh: 36,
      tooLow: { badge: "Мороз", word: "мороз", icon: "frost", fix: frosty ? "На улице мороз: нажми Жару в Погоде или подожди, пока он пройдёт" : "Слишком холодно: выключи Мороз в Погоде" },
      tooHigh: { badge: "Жара", word: "жара", icon: "fire", fix: "Слишком жарко: выключи Жару в Погоде" },
    }),
    factor({
      id: "ph", name: "Кислотность", icon: "lemon", value: env.pHMean(), from: 4.4, to: 10.4, low: 6.2, high: 8.6, worstLow: 4.8, worstHigh: 10,
      tooLow: { badge: "Кисло", word: "кисло", icon: "lemon", fix: "Слишком кисло: капни Щёлочь из Колб" },
      tooHigh: { badge: "Щёлочь", word: "щёлочь", icon: "soap", fix: "Слишком много щёлочи: капни Кислоту из Колб" },
    }),
    factor({ id: "oxygen", name: "Кислород", icon: "bubbles", value: env.oxygen.mean(), from: 0, to: 1, low: 0.16, worstLow: 0.04, tooLow: { badge: "Мало O₂", word: "мало", icon: "bubbles", fix: "Добавь Водоросли и включи Свет (или встряхни каплю)" } }),
    factor({
      id: "poison", name: "Яд", icon: "skull", value: poison.load, from: 0, to: 3, high: 0.4, worstHigh: 2.4,
      tooHigh: { badge: drug ? "Антибиотик" : "Яд", word: "много", icon: drug ? "pill" : "skull", fix: drug ? "Подсели Санитаров, включи Свет/УФ или разбавь Дождём" : "В воде яд: разбавь Дождём в Погоде" },
    }),
    factor({ id: "food", name: "Еда", icon: "feed", value: (minerals + sugar) / 2, from: 0, to: 1.3, low: 0.28, worstLow: 0.05, tooLow: { badge: "Мало еды", word: "мало", icon: "feed", fix: "Мало еды: нажми Покормить и веди по капле" } }),
  ];
}

function bloodFactors(w: World, b: NonNullable<World["blood"]>): Factor[] {
  let clouds = 0;
  for (const p of b.clinic?.patches ?? []) if (p.kind === "toxin" || p.kind === "chemo") clouds++;
  return [
    factor({ id: "heat", name: "Температура", icon: "sun", value: b.clinic?.fever ?? 0, from: -0.4, to: 1, high: 0.2, tooHigh: { badge: "Лихорадка", word: "жар", icon: "fire", fix: "Лихорадка: дай «От жара» из Аптечки" } }),
    factor({ id: "ph", name: "Кислотность", icon: "lemon", value: w.chemicals.pHMean(), from: 7.05, to: 7.65, low: 7.35, worstLow: 7.1, tooLow: { badge: "Закисление", word: "кисло", icon: "lemon", fix: "Кровь закисла: дай «От жара» или Фильтр крови" } }),
    factor({ id: "storm", name: "Тревога", icon: "whirl", value: cytokineTotal(b) / STORM_THRESHOLD, from: 0, to: 6, high: 1, worstHigh: 5, tooHigh: { badge: "Шторм", word: "буря", icon: "whirl", fix: "Шторм защиты: дай Успокоитель из Аптечки" } }),
    factor({ id: "oxygen", name: "Кислород", icon: "bubbles", value: w.chemicals.oxygen.mean(), from: 0, to: 1, low: 0.35, worstLow: 0.08, tooLow: { badge: "Мало O₂", word: "мало", icon: "bubbles", fix: "Мало кислорода: поставь Капельницу из Процедур" } }),
    factor({ id: "redcells", name: "Эритроциты", icon: "redcell", value: countForm(w, "erythrocyte"), from: 0, to: 60, low: 20, worstLow: 4, tooLow: { badge: "Мало эритроцитов", word: "мало", icon: "redcell", fix: "Мало красных клеток: Переливание в Биотехе" } }),
    factor({ id: "poison", name: "Токсины", icon: "skull", value: clouds + 4 * chemoTotal(b.leukemia), from: 0, to: 8, high: 1.5, worstHigh: 7, tooHigh: { badge: "Токсины", word: "много", icon: "skull", fix: "В крови токсины: проведи Фильтром крови" } }),
  ];
}

/** Six scales of the drop, always in the same order. */
export const readFactors = (w: World): Factor[] => (w.blood ? bloodFactors(w, w.blood) : waterFactors(w));

export type WaterState = { id: "usual" | "thick" | "salty"; text: string; icon: IconId; severity: number };
/** The water in one word, from the scale of salt; blood has none. «Солёная» begins where the scale turns red. */
export function waterState(factors: readonly Factor[]): WaterState | null {
  const salt = factors.find((f) => f.id === "salt");
  if (!salt) return null;
  if (salt.lake) return salt.side < 0 ? { id: "usual", text: "Вода пресная", icon: "drop", severity: salt.severity } : { id: "salty", text: "Крепкий рассол", icon: "salt", severity: 0 };
  if (salt.side <= 0) return { id: "usual", text: "Вода обычная", icon: "drop", severity: 0 };
  return salt.severity < 0.6
    ? { id: "thick", text: "Вода густеет", icon: "salt", severity: salt.severity }
    : { id: "salty", text: "Вода солёная", icon: "salt", severity: salt.severity };
}

export const MAX_BADGES = 4;
/** What hurts faster goes first when two troubles are equally strong. */
const URGENT: Record<FactorId, number> = { poison: 1, storm: 1, heat: 0.95, oxygen: 0.95, salt: 0.9, redcells: 0.9, ph: 0.85, food: 0.75 };
/** The troubles that get a badge, the most dangerous first. */
export const badgesOf = (factors: readonly Factor[]): Factor[] =>
  factors
    .filter((f) => f.side !== 0)
    .sort((a, b) => b.severity * URGENT[b.id] - a.severity * URGENT[a.id])
    .slice(0, MAX_BADGES);

/** Changes only when the person would see a difference: the interface is redrawn on this alone. */
export const pulseKey = (factors: readonly Factor[]): string => factors.map((f) => `${f.id}${f.side}${Math.round(f.at * 40)}${Math.round(f.severity * 10)}${f.badge}${f.fix}`).join("|");

export type Sky = { weather: string; salt: number };

/** Why this cell of the water sleeps, from the water right around it. The order follows `restPressure` of the model. */
export function sleepReason(d: Pick<CellDetails, "physio" | "energy" | "physiology" | "stresses" | "medium"> & Partial<Pick<CellDetails, "form">>, sky: Sky = { weather: "clear", salt: d.medium.solids }): string {
  const m = d.medium;
  const s = d.stresses;
  const salt = Math.max(m.solids, sky.salt);
  if (isFrosty(sky.weather) || m.temperatureC < COLD_C) return "Спит: слишком холодно";
  const halo = d.form === "halo";
  if (!halo && (salt > 0.62 || (sky.weather === "drought" && salt > 0.4))) return "Спит: слишком солёно — разбавь дождём";
  const settled = "Спит: среда наладилась, скоро проснётся";
  // a waking cell does not look at the water any more
  if (d.physio === "reviving") return settled;
  const poison = POISONS.reduce((sum, id) => sum + (m[id] ?? 0) / POISON_REF[id], 0);
  if (d.physiology.drugHold || s.toxin > 0.55 || poison > 0.5) return "Спит: в воде яд или лекарство";
  if (d.physiology.hungrySleep) return "Спит: мало еды — покорми каплю";
  const worst = Math.max(s.hypoxia, s.osmotic, s.heat, s.ph, s.nutrient);
  if (worst > 0.5) {
    if (worst === s.osmotic) return halo ? "Спит: ей пресно, нужна соль" : "Спит: слишком солёно — разбавь дождём";
    if (worst === s.hypoxia) return "Спит: не хватает кислорода";
    if (worst === s.nutrient) return "Спит: мало еды — покорми каплю";
    if (worst === s.heat) return m.temperatureC < 20 ? "Спит: слишком холодно" : "Спит: слишком жарко";
    return m.pH < 7 ? "Спит: слишком кисло" : "Спит: слишком много щёлочи";
  }
  return energyShare(d.energy) < 0.05 ? "Спит: мало еды — покорми каплю" : settled;
}

type Tone = readonly [number, number, number];
export const HAZE_TONE: Record<Poison | "storm" | "chemo", Tone> = {
  antibiotic: [255, 120, 140],
  copper: [52, 224, 206],
  peroxide: [232, 246, 255],
  storm: [255, 146, 60],
  chemo: [190, 120, 255],
};
export const HAZE_SIDE = 16;
const HAZE_MOST = 0.5;
/** Share of a felt dose from which a poison is seen. */
const HAZE_FROM = 0.4;

type Look = { acid: number; base: number; dim: number; air: number };
const PLAIN: Look = { acid: 0, base: 0, dim: 0, air: 0 };

/** Acid, base, lack and wealth of oxygen of the drop, 0..1 each. */
export function lookOf(w: World): Look {
  const pH = w.chemicals.pHMean();
  const o2 = w.chemicals.oxygen.mean();
  if (w.blood) return { acid: share(-pH, -7.36, -7.12), base: 0, dim: share(-o2, -0.4, -0.1), air: share(o2, 0.45, 1.2) };
  return { acid: share(-pH, -6.5, -5), base: share(pH, 8.4, 9.8), dim: share(-o2, -0.18, -0.05), air: share(o2, 0.3, 1.3) };
}

/** The thickest place of one haze, 0..0.5, by the rule of `sampleHaze`; 0 while the drop has never met the substance. */
export function hazePeak(w: World, id: Poison): number {
  const env = w.chemicals;
  const f = env.anyField(id);
  if (!f) return 0;
  const plane = env.nx * env.ny;
  let most = 0;
  for (let i = 0; i < plane; i++) {
    let load = 0;
    for (let k = i; k < f.values.length; k += plane) load += f.values[k] ?? 0;
    most = Math.max(most, load);
  }
  return HAZE_MOST * (1 - Math.exp(-Math.max(0, most / (env.nz * POISON_REF[id]) - HAZE_FROM) / 6));
}

/** The grid is coarse: neighbours are mixed, so that the haze has no corners. */
function soften(field: Float32Array, spare: Float32Array) {
  const n = HAZE_SIDE;
  for (const [from, to, step] of [[field, spare, 1], [spare, field, n]] as const)
    for (let i = 0; i < n * n; i++) {
      const at = step === 1 ? i % n : Math.floor(i / n);
      const before = from[at > 0 ? i - step : i]!;
      const after = from[at < n - 1 ? i + step : i]!;
      to[i] = before * 0.25 + from[i]! * 0.5 + after * 0.25;
    }
}

const SAMPLE_MS = 250;

/**
 * The look of the medium for the flat and the 3D view. The model is asked four times a second; between the
 * samples the numbers only glide, so a frame costs next to nothing.
 */
export class EnvLook implements Look {
  acid = 0;
  base = 0;
  /** Darker water for lack of oxygen. */
  dim = 0;
  /** Small bubbles of a water rich in oxygen. */
  air = 0;
  /** Haze over the plane of the drop: red, green, blue, opacity for each column of the grid. */
  readonly haze = new Uint8ClampedArray(HAZE_SIDE * HAZE_SIDE * 4);
  hazy = false;
  /** Grows with each new sample of the haze. */
  stamp = 0;
  private readonly loads = [0, 1, 2, 3].map(() => new Float32Array(HAZE_SIDE * HAZE_SIDE));
  private readonly spare = new Float32Array(HAZE_SIDE * HAZE_SIDE);
  private goal: Look = PLAIN;
  private sampledAt = Number.NEGATIVE_INFINITY;
  private easedAt = 0;
  private blood = false;
  private of: World | null = null;

  update(w: World, now: number, quick = false) {
    const fresh = this.of !== w || this.blood !== (w.blood !== null) || now < this.easedAt;
    if (fresh || now - this.sampledAt >= SAMPLE_MS) {
      this.of = w;
      this.blood = w.blood !== null;
      this.sampledAt = now;
      this.goal = lookOf(w);
      this.sampleHaze(w);
    }
    const k = fresh || quick ? 1 : 1 - Math.exp(-Math.min(200, now - this.easedAt) / 400);
    this.easedAt = now;
    for (const key of ["acid", "base", "dim", "air"] as const) {
      const to = this.goal[key];
      this[key] = Math.abs(to - this[key]) < 0.004 ? to : this[key] + (to - this[key]) * k;
    }
  }

  private sampleHaze(w: World) {
    const env = w.chemicals;
    const layers: { values: ArrayLike<number>; per: number; from: number; tone: Tone }[] = [];
    for (const id of POISONS) {
      const f = env.anyField(id);
      if (f) layers.push({ values: f.values, per: 1 / (env.nz * POISON_REF[id]), from: HAZE_FROM, tone: HAZE_TONE[id] });
    }
    if (w.blood) {
      const columns = HAZE_SIDE * HAZE_SIDE;
      layers.push({ values: w.blood.cyto.values, per: columns / STORM_THRESHOLD, from: 0.8, tone: HAZE_TONE.storm });
      const chemo = w.blood.leukemia.chemo;
      if (chemo) layers.push({ values: chemo.values, per: columns * 4, from: 0.4, tone: HAZE_TONE.chemo });
    }
    const out = this.haze;
    const had = this.hazy;
    this.hazy = false;
    if (layers.length === 0 && !had) return;
    const plane = env.nx * env.ny;
    const [red, green, blue, all] = this.loads as [Float32Array, Float32Array, Float32Array, Float32Array];
    for (let i = 0; i < plane; i++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let sum = 0;
      for (const l of layers) {
        let load = 0;
        for (let k = i; k < l.values.length; k += plane) load += l.values[k] ?? 0;
        const part = Math.max(0, load * l.per - l.from);
        r += l.tone[0] * part;
        g += l.tone[1] * part;
        b += l.tone[2] * part;
        sum += part;
      }
      // the opacity is found first and the colour is weighed with it, so that one strong cell does not bleed after the blur
      const a = sum > 0 ? HAZE_MOST * (1 - Math.exp(-sum / 6)) : 0;
      red[i] = sum > 0 ? (r / sum) * a : 0;
      green[i] = sum > 0 ? (g / sum) * a : 0;
      blue[i] = sum > 0 ? (b / sum) * a : 0;
      all[i] = a;
    }
    for (const field of this.loads) soften(field, this.spare);
    for (let i = 0; i < plane; i++) {
      const a = all[i]!;
      out[i * 4] = a > 0 ? red[i]! / a : 0;
      out[i * 4 + 1] = a > 0 ? green[i]! / a : 0;
      out[i * 4 + 2] = a > 0 ? blue[i]! / a : 0;
      out[i * 4 + 3] = a * 255;
      if (a > 0.01) this.hazy = true;
    }
    this.stamp++;
  }
}
