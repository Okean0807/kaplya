/**
 * «Хроника боя» and «Тест-полоска»: what has just happened in the plasma, and three signals of its state. Both read
 * the world only: no field is made, no random number of the model is drawn and nothing is written into the drop.
 */
import { antibodyTotal } from "../sim/blood/adaptive.ts";
import { BLOOD_LIFESPAN, cytokineTotal } from "../sim/blood/blood.ts";
import { SHOCK } from "../sim/blood/clinic.ts";
import { HIS, histamineTotal } from "../sim/blood/allergy.ts";
import { openWounds } from "../sim/blood/vessel.ts";
import { proteinTotal, THICK } from "../sim/blood/traits.ts";
import { STORM_THRESHOLD } from "../sim/blood/profile.ts";
import type { World } from "../sim/world.ts";

export const WATCH_LIMIT = {
  /** pH and free oxygen under which the plasma is called sour and short of air. */
  ph: 7.3,
  phBad: 7.1,
  oxygen: 0.35,
  oxygenBad: 0.1,
  fever: 0.5,
  /** So many full doses of histamine in the plasma are a cloud; the reaction is called over when it falls to a fifth of that. */
  cloud: 2,
  /** So many bent red cells are a sickle crisis; the M protein (in the amounts that halve the pace) that makes thick plasma. */
  crisis: 4,
  thick: 0.5,
  antibodies: 1e-6,
  /** So many red cells lost within this many model seconds are a mass loss. */
  lysis: 4,
  window: 12,
  /** A red cell this far into its life dies of age, not of the fight. */
  old: BLOOD_LIFESPAN.erythrocyte * 0.95,
  /** Milliseconds between two lines, and before the same line comes again. */
  gap: 4000,
  again: 45000,
} as const;

export type Watch = {
  time: number;
  /** Red cells alive, id to age. */
  red: ReadonlyMap<number, number>;
  storm: number;
  fever: number;
  antibodies: number;
  /** Blasts that have lost their marker. */
  unmarked: number;
  ph: number;
  oxygen: number;
  /** Clouds of poison left by germs torn open in a heap (A066). */
  shock: number;
  /** A steroid holds the guards (A065). */
  damped: boolean;
  /** The sugar of a drip is in the blood (A067); `fed` when there are blasts it drives. */
  sugar: boolean;
  fed: boolean;
  /** Tears of the vessel wall still open (A068). */
  wounds: number;
  /** Red cells stuck in clumps after a wrong group (A069). */
  clumped: number;
  /** Mast cells that have emptied their granules so far (A071), and the histamine in the plasma in full doses. */
  bursts: number;
  histamine: number;
  /** Bent red cells and the links of their microclot (A073), the M protein (A074), the attack of over-eager guards (A076). */
  sickled: number;
  links: number;
  protein: number;
  rage: boolean;
};

export function readWatch(w: World): Watch {
  const b = w.blood!;
  const red = new Map<number, number>();
  for (const o of w.orgs) if (!o.dead && o.form === "erythrocyte") red.set(o.id, o.age);
  let unmarked = 0;
  for (const o of w.orgs) if (!o.dead && o.form === "blast" && (b.leukemia.blasts.get(o.id)?.marker ?? 1) <= 0) unmarked++;
  const patches = b.clinic?.patches ?? [];
  const sugar = patches.some((p) => p.kind === "drip");
  return {
    time: w.time, red, storm: cytokineTotal(b) / STORM_THRESHOLD, fever: b.clinic?.fever ?? 0, antibodies: antibodyTotal(b.adaptive), unmarked, ph: w.chemicals.pHMean(), oxygen: w.chemicals.oxygen.mean(),
    shock: patches.filter((p) => p.kind === "toxin" && p.r === SHOCK.r).length,
    damped: patches.some((p) => p.kind === "steroid"),
    sugar,
    fed: sugar && b.leukemia.blasts.size > 0,
    wounds: openWounds(b),
    clumped: b.groups?.stuck.size ?? 0,
    bursts: b.allergy?.books.bursts ?? 0,
    histamine: histamineTotal(b.allergy) / HIS.ref,
    sickled: b.traits?.sickled.size ?? 0,
    links: b.traits?.links.length ?? 0,
    protein: proteinTotal(b.traits) / THICK.half,
    rage: (b.traits?.rage ?? 0) > 0,
  };
}

export type EventId = "lysis" | "shock" | "storm" | "antibody" | "escape" | "acid" | "oxygen" | "fever" | "damped" | "fed" | "sugar" | "wound" | "sealed" | "clumps" | "histamine" | "calmed" | "sickle" | "microclot" | "thick" | "thinned" | "misfire";
/** The most urgent first. */
const ORDER: readonly EventId[] = ["lysis", "shock", "clumps", "wound", "histamine", "misfire", "microclot", "sickle", "thick", "storm", "escape", "fed", "acid", "fever", "oxygen", "damped", "sugar", "sealed", "calmed", "thinned", "antibody"];

/** `open` is said when the diagnosis is known; `hidden` never names an illness or a kind of cell that would give it away. */
export const EVENT_TEXT: Record<EventId, { open: string; hidden: string }> = {
  lysis: { open: "Красные клетки массово гибнут", hidden: "Красные клетки массово гибнут" },
  storm: { open: "Буря тревоги в крови", hidden: "Буря тревоги в крови" },
  antibody: { open: "В крови появились антитела", hidden: "В крови появились антитела" },
  escape: { open: "Часть бластов потеряла метку: обученные защитники их почти не видят", hidden: "Часть клеток потеряла метку поверхности" },
  acid: { open: "Кровь закисает", hidden: "Кровь закисает" },
  oxygen: { open: "Кислорода стало мало", hidden: "Кислорода стало мало" },
  fever: { open: "Поднялся жар", hidden: "Поднялся жар" },
  shock: { open: "Много бактерий распалось разом: в крови яд", hidden: "В крови прибавилось яда" },
  damped: { open: "Защита придавлена успокоителем", hidden: "Защита придавлена успокоителем" },
  // the blind line of the two is the same: it must not tell whether there is anything for the sugar to feed
  fed: { open: "Сахар из капельницы разогнал незрелые клетки", hidden: "В крови прибавилось сахара" },
  sugar: { open: "В крови прибавилось сахара", hidden: "В крови прибавилось сахара" },
  wound: { open: "Рана в стенке, спешат тромбоциты", hidden: "Стенка сосуда надорвана" },
  sealed: { open: "Фибрин закрыл брешь", hidden: "Брешь в стенке затянулась" },
  clumps: { open: "Не та группа, клетки слипаются", hidden: "Красные клетки слипаются в комки" },
  histamine: { open: "Тучные клетки выбросили гистамин", hidden: "Клетки выбросили свои зёрна" },
  calmed: { open: "Выброс гистамина стих", hidden: "Выброс стих" },
  sickle: { open: "Красные клетки гнутся серпами", hidden: "Часть клеток изменила форму" },
  microclot: { open: "Серпы слиплись в микротромб", hidden: "Клетки слиплись в комок" },
  thick: { open: "Плазма густеет от лишнего белка", hidden: "Плазма загустела" },
  thinned: { open: "Плазма снова жидкая", hidden: "Плазма снова жидкая" },
  misfire: { open: "Защита перестаралась и бьёт своих", hidden: "Свои бьют своих" },
};

/** Lines for the changes between two readings, one at a time. The first reading only sets the start. */
export class Chronicle {
  private prev: Watch | null = null;
  private lost: { time: number; n: number }[] = [];
  private waiting: EventId[] = [];
  private said = new Map<EventId, number>();
  private cloudy = false;
  private stiff = false;
  private last = Number.NEGATIVE_INFINITY;

  reset() {
    this.prev = null;
    this.lost = [];
    this.waiting = [];
    this.said.clear();
    this.cloudy = false;
    this.stiff = false;
    this.last = Number.NEGATIVE_INFINITY;
  }

  /** `now` in wall milliseconds. Returns the line to show now, or null. */
  feed(cur: Watch, now: number): EventId | null {
    const was = this.prev;
    this.prev = cur;
    if (!was || cur.time < was.time) return null;
    const L = WATCH_LIMIT;
    let n = 0;
    for (const [id, age] of was.red) if (!cur.red.has(id) && age + (cur.time - was.time) < L.old) n++;
    if (n) this.lost.push({ time: cur.time, n });
    this.lost = this.lost.filter((l) => cur.time - l.time <= L.window);
    const seen: EventId[] = [];
    if (this.lost.reduce((sum, l) => sum + l.n, 0) >= L.lysis) {
      seen.push("lysis");
      this.lost = [];
    }
    if (was.storm < 1 && cur.storm >= 1) seen.push("storm");
    if (was.antibodies < L.antibodies && cur.antibodies >= L.antibodies) seen.push("antibody");
    if (was.unmarked === 0 && cur.unmarked > 0) seen.push("escape");
    if (was.ph >= L.ph && cur.ph < L.ph) seen.push("acid");
    if (was.oxygen >= L.oxygen && cur.oxygen < L.oxygen) seen.push("oxygen");
    if (was.fever < L.fever && cur.fever >= L.fever) seen.push("fever");
    if (was.shock === 0 && cur.shock > 0) seen.push("shock");
    if (!was.damped && cur.damped) seen.push("damped");
    if (!was.fed && cur.fed) seen.push("fed");
    else if (!was.sugar && cur.sugar) seen.push("sugar");
    if (cur.wounds > was.wounds) seen.push("wound");
    if (was.wounds > 0 && cur.wounds === 0) seen.push("sealed");
    if (was.clumped === 0 && cur.clumped > 0) seen.push("clumps");
    if (cur.bursts > was.bursts) seen.push("histamine");
    // a cloud is told over only after it was a cloud, and a reading that drops under a fifth of it calls the reaction over
    if (cur.histamine >= L.cloud) this.cloudy = true;
    else if (this.cloudy && cur.histamine < L.cloud / 5) {
      this.cloudy = false;
      seen.push("calmed");
    }
    if (was.sickled < L.crisis && cur.sickled >= L.crisis) seen.push("sickle");
    if (was.links === 0 && cur.links > 0) seen.push("microclot");
    // thick and thin again, with a gap between so that the line does not flicker
    if (!this.stiff && cur.protein >= L.thick) {
      this.stiff = true;
      seen.push("thick");
    } else if (this.stiff && cur.protein < L.thick / 2) {
      this.stiff = false;
      seen.push("thinned");
    }
    if (!was.rage && cur.rage) seen.push("misfire");
    for (const id of seen) if (!this.waiting.includes(id) && now - (this.said.get(id) ?? Number.NEGATIVE_INFINITY) >= L.again) this.waiting.push(id);
    if (now - this.last < L.gap || this.waiting.length === 0) return null;
    this.waiting.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const id = this.waiting.shift()!;
    this.said.set(id, now);
    this.last = now;
    return id;
  }
}

export type SignalId = "acid" | "storm" | "hidden";
export type Level = 0 | 1 | 2;
export type Signal = { id: SignalId; level: Level; /** What the signal saw; told only when the diagnosis is known. */ details: string[] };

export const SIGNAL_NAME: Record<SignalId, string> = { acid: "Кислотность и кислород", storm: "Воспаление и буря", hidden: "Скрытая угроза" };
export const SIGNAL_WORD: Record<SignalId, readonly [string, string, string]> = {
  acid: ["в норме", "есть нагрузка", "опасно"],
  storm: ["тихо", "есть тревога", "буря или сильный жар"],
  hidden: ["не видна", "обнаружена скрытая нагрузка", "большая скрытая нагрузка"],
};

export function testStrip(w: World): Signal[] {
  const b = w.blood;
  if (!b) return [];
  const L = WATCH_LIMIT;
  const ph = w.chemicals.pHMean();
  const o2 = w.chemicals.oxygen.mean();
  const acid: Signal = { id: "acid", level: ph < L.phBad || o2 < L.oxygenBad ? 2 : ph < L.ph || o2 < L.oxygen ? 1 : 0, details: [] };
  if (ph < L.ph) acid.details.push("Кровь закисает");
  if (o2 < L.oxygen) acid.details.push("Кислорода стало мало");

  const storm = cytokineTotal(b) / STORM_THRESHOLD;
  const fever = b.clinic?.fever ?? 0;
  const rage = b.clinic?.rage ?? 0;
  const inflamed: Signal = { id: "storm", level: storm >= 1 || fever > 0.6 ? 2 : storm >= 0.05 || fever > 0.2 || rage > 0 ? 1 : 0, details: [] };
  if (storm >= 0.05) inflamed.details.push("Защитники подают сигналы тревоги");
  if (fever > 0.2) inflamed.details.push("Поднялся жар");
  if (rage > 0) inflamed.details.push("Свои бьют своих");

  let young = b.disease.free.reduce((n, f) => n + (f.n > 0 ? 1 : 0), 0);
  for (const p of b.disease.parasites.values()) if (p.stage === 0) young++;
  let asleep = 0;
  for (const inf of b.adaptive.infected.values()) if (inf.hidden) asleep++;
  let unmarked = 0;
  let stem = 0;
  for (const o of w.orgs) {
    const st = o.dead ? undefined : b.leukemia.blasts.get(o.id);
    if (!st) continue;
    if (st.marker <= 0) unmarked++;
    if (st.stem) stem++;
  }
  const resistant = b.clinic?.resistant.size ?? 0;
  const count = young + asleep + unmarked + stem + resistant;
  const hidden: Signal = { id: "hidden", level: count >= 5 ? 2 : count > 0 ? 1 : 0, details: [] };
  if (young) hidden.details.push("Молодые паразиты");
  if (asleep) hidden.details.push("Вирус, спрятавшийся в клетках");
  if (unmarked) hidden.details.push("Бласты без метки");
  if (stem) hidden.details.push("Спящие стволовые бласты");
  if (resistant) hidden.details.push("Бактерии, стойкие к антибиотику");
  return [acid, inflamed, hidden];
}
