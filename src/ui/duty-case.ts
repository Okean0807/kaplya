/**
 * «Дежурный врач»: a blind case in the plasma. A number gives one and the same case; the drop is built on a fresh world
 * with the public actions that the scenarios and the hand of «Чайник» use, then handed to the drop on the screen.
 * The verdict is read from live counters of the model; nothing here changes the model or draws a random number of it.
 */
import { addLymph, type VirusKind } from "../sim/blood/adaptive.ts";
import { addBloodCell, countForm, enableBlood } from "../sim/blood/blood.ts";
import { DISEASE_IDS, type DiseaseId } from "../sim/blood/clinic.ts";
import { countBlasts } from "../sim/blood/leukemia.ts";
import { PLASMA } from "../sim/blood/profile.ts";
import { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";

export type CaseCondition = "anemia" | "lowSugar" | "lowOxygen";
export type DutyCase = { seed: number; threats: readonly DiseaseId[]; conditions: readonly CaseCondition[] };

/** Rules of the verdict, in model seconds and shares of the start. The card of the case shows the same numbers. */
export const CASE_RULES = {
  /** A threat counts as beaten after it has been absent for so long. */
  clearSeconds: 30,
  /** Not beaten by then: the case is lost. Macrophages live 600 s, so the limit stays under it. */
  deadline: 480,
  /** Full remission keeps at least these shares of the red cells and of the defenders, and this pH. */
  keepRed: 0.7,
  keepDefenders: 0.8,
  keepPh: 7.3,
  /** Below these the case is lost at once. */
  lostRed: 0.25,
  lostPh: 7.1,
} as const;

const RED = 40;
const RED_ANEMIC = 26;
/** With little sugar germs and blasts grow slower: this is a real effect of the model. */
const LOW_SUGAR = 0.5;
/** A clue only: the cells of the model do not die of it. */
const LOW_OXYGEN = 0.4;

/** Its own small generator: the choice of a case must not move the generator of the model. */
function dice(seed: number): () => number {
  let a = (seed >>> 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two illnesses that both take the red cells would leave no time to treat. */
const TAKES_RED: ReadonlySet<DiseaseId> = new Set(["sepsis", "malaria", "autoimmune"]);

export function dutyCase(seed: number): DutyCase {
  const roll = dice(seed);
  const pick = <T>(list: readonly T[]) => list[Math.floor(roll() * list.length)]!;
  const first = pick(DISEASE_IDS);
  const threats: DiseaseId[] = [first];
  if (roll() < 0.45) threats.push(pick(DISEASE_IDS.filter((d) => d !== first && !(TAKES_RED.has(d) && TAKES_RED.has(first)))));
  const conditions: CaseCondition[] = [];
  // fewer red cells together with an illness that eats them would decide the case before the first touch
  if (!threats.some((d) => TAKES_RED.has(d)) && roll() < 0.4) conditions.push("anemia");
  if (roll() < 0.3) conditions.push("lowSugar");
  if (roll() < 0.3) conditions.push("lowOxygen");
  return { seed: seed >>> 0, threats, conditions };
}

/** The drop of the case as a capture, ready for `applyCapture`. It stands paused at the speed of the model. */
export function buildCase(c: DutyCase): string {
  const w = new World(c.seed);
  const has = (k: CaseCondition) => c.conditions.includes(k);
  enableBlood(w, PLASMA.glucose * (has("lowSugar") ? LOW_SUGAR : 1));
  w.experimentHold = false;
  if (has("lowOxygen")) w.chemicals.oxygen.scaleToMean(w.chemicals.oxygen.mean() * LOW_OXYGEN);
  for (let i = 0; i < (has("anemia") ? RED_ANEMIC : RED); i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < 3; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < 4; i++) addBloodCell(w, "neutrophil");
  for (const form of ["helper", "killer", "bcell"] as const) for (let i = 0; i < 3; i++) addLymph(w, form);
  const turn = dice(c.seed ^ 0x51ed)() * Math.PI * 2;
  c.threats.forEach((id, i) => {
    const a = turn + i * Math.PI;
    w.treat(id, CX + Math.cos(a) * 90, CY + Math.sin(a) * 90);
  });
  w.markBooks();
  w.speed = 1;
  w.paused = true;
  return JSON.stringify(w.capture());
}

const virusOf = (w: World, kind: VirusKind) => {
  const a = w.blood!.adaptive;
  let n = a.particles.filter((p) => p.kind === kind).length;
  for (const inf of a.infected.values()) if (inf.kind === kind) n++;
  return n;
};

/** What is left of one illness; zero when it is gone. */
export function threatLeft(w: World, id: DiseaseId): number {
  const b = w.blood;
  if (!b) return 0;
  switch (id) {
    case "sepsis":
      return countForm(w, "bacterium");
    case "malaria":
      return b.disease.parasites.size + b.disease.free.reduce((n, f) => n + (f.n > 0 ? 1 : 0), 0);
    case "spyVirus":
      return virusOf(w, "helperVirus");
    case "stormVirus":
      return virusOf(w, "macrophageVirus");
    case "blasts":
      return countBlasts(w);
    case "candida":
      return countForm(w, "candida");
    case "clot":
      return (b.clinic?.threads.filter((t) => t.kind === "fibrin").length ?? 0) + (b.clinic?.sticky.size ?? 0);
    default:
      return b.clinic && b.clinic.rage > 0 ? 1 : 0;
  }
}

/** Neutrophils live 120 s, so they are not counted among the defenders. */
const defenders = (w: World) => countForm(w, "macrophage") + countForm(w, "helper") + countForm(w, "killer") + countForm(w, "bcell");

export type CaseReading = { time: number; red: number; defenders: number; ph: number; left: number };
export const readCase = (w: World, c: DutyCase): CaseReading => ({
  time: w.time,
  // red cells stuck in a clump of a wrong group carry nothing, so they do not count (A069)
  red: countForm(w, "erythrocyte") - (w.blood?.groups?.stuck.size ?? 0),
  defenders: defenders(w),
  ph: w.chemicals.pHMean(),
  left: c.threats.reduce((n, id) => n + threatLeft(w, id), 0),
});

export type Verdict = "remission" | "pyrrhic" | "faded" | "relapse";
export type LossReason = "red" | "acid" | "time" | "returned";
export type CaseState = {
  startRed: number;
  startDefenders: number;
  /** The player has used a remedy. */
  acted: boolean;
  /** Model time since which no threat is left; null while one is there. */
  clearSince: number | null;
  /** Whether a remedy was used before the threat vanished. */
  helped: boolean;
  verdict: Verdict | null;
  reason: LossReason | null;
  /** The limit of time has passed: the verdict does not change any more. */
  closed: boolean;
};

export const startCase = (r: CaseReading): CaseState => ({ startRed: r.red, startDefenders: r.defenders, acted: false, clearSince: null, helped: false, verdict: null, reason: null, closed: false });

/** One reading of the drop. Returns the same object while nothing has changed. */
export function judge(s: CaseState, r: CaseReading): CaseState {
  if (s.closed) return s;
  const lost = (reason: LossReason): CaseState => ({ ...s, verdict: "relapse", reason, closed: true });
  if (r.red < s.startRed * CASE_RULES.lostRed) return lost("red");
  if (r.ph < CASE_RULES.lostPh) return lost("acid");
  if (r.left > 0) {
    if (s.verdict) return lost("returned");
    if (r.time >= CASE_RULES.deadline) return lost("time");
    return s.clearSince === null ? s : { ...s, clearSince: null };
  }
  if (s.clearSince === null) return { ...s, clearSince: r.time, helped: s.acted };
  if (!s.verdict && r.time - s.clearSince >= CASE_RULES.clearSeconds) {
    const whole = r.red >= s.startRed * CASE_RULES.keepRed && r.defenders >= s.startDefenders * CASE_RULES.keepDefenders && r.ph >= CASE_RULES.keepPh;
    return { ...s, verdict: !s.helped ? "faded" : whole ? "remission" : "pyrrhic" };
  }
  return s.verdict && r.time >= CASE_RULES.deadline ? { ...s, closed: true } : s;
}

/** A case on the screen. `drop` is the plasma it was built in: another plasma ends the case. */
export type Duty = { c: DutyCase; s: CaseState; revealed: boolean; drop: object };

export const VERDICT_TEXT: Record<Verdict, { title: string; note: string }> = {
  remission: { title: "Полная ремиссия", note: "Угроза подавлена, здоровые клетки сохранены." },
  pyrrhic: { title: "Пиррова победа", note: "Угроза подавлена, но потери здоровых клеток велики." },
  faded: { title: "Угасло само (без лечения)", note: "Угроза пропала без единого лечения, это не ваша победа." },
  relapse: { title: "Рецидив или срыв", note: "" },
};
export const LOSS_TEXT: Record<LossReason, string> = {
  red: "Красных клеток осталось меньше четверти.",
  acid: "Кровь закисла ниже pH 7,10.",
  time: "Угрозу не успели подавить за отведённое время.",
  returned: "Угроза вернулась.",
};
export const CONDITION_TEXT: Record<CaseCondition, string> = {
  anemia: "Красных клеток с самого начала мало",
  lowSugar: "Мало сахара: бактерии и бласты растут медленнее",
  lowOxygen: "Мало кислорода: это улика, клетки от этого не гибнут",
};
/** The rules of the verdict as the card tells them; the numbers are those of `CASE_RULES`. */
export const RULE_TEXT: readonly string[] = [
  "Угроза подавлена, когда её нет 30 секунд модели подряд.",
  "Полная ремиссия: подавлена после лечения, красных клеток не меньше 70 %, защитников не меньше 80 %, pH не ниже 7,30.",
  "Пиррова победа: подавлена после лечения, но потери больше.",
  "Угасло само: угроза пропала без единого лечения.",
  "Рецидив или срыв: угроза вернулась, красных клеток меньше 25 %, pH ниже 7,10 или не успели за 480 секунд.",
  "Быстрые пожиратели не считаются: они живут 120 секунд.",
];
