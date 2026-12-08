import type { DisturbanceKind } from "../sim/ecology/disturbance.ts";
import type { LabControls } from "../sim/lab/controls.ts";
import type { SubstanceId } from "../sim/chemistry/substances.ts";
import type { World } from "../sim/world.ts";
import {
  applyEnvironmentProfile,
  type EnvironmentProfileId,
  type PondSubmode,
} from "./environment-profiles.ts";

/**
 * Challenge scenarios and "what if…" micro-catastrophes (v1.2).
 *
 * A scenario is plain data: a starting environment (an existing profile, optionally with
 * a few starting concentrations) and a timeline of existing public actions on `World`
 * (`disturb`, `addSubstanceUniform`). Nothing new is added to the model. The schedule is
 * keyed to simulated time, never to wall-clock time or randomness, and progress is read
 * from plain numbers (`alive`, `time`). Goals are game goals, not scientific claims.
 */

export type ScenarioMode = "survival" | "crisis" | "whatif";

export type ScenarioDose = Extract<SubstanceId, "antibiotic" | "copper" | "glucose">;

export type ScenarioAction =
  | { kind: "disturb"; disturbance: DisturbanceKind }
  | { kind: "dose"; substance: ScenarioDose; amount: number };

export type ScenarioEvent = {
  /** Simulated seconds since the scenario started. */
  atS: number;
  action: ScenarioAction;
  /** Short Russian label shown in the progress panel. */
  label: string;
};

export type ScenarioGoal = { kind: "survive"; minFraction: number } | { kind: "observe" };

export type Scenario = {
  id: string;
  mode: ScenarioMode;
  title: string;
  summary: string;
  profile: EnvironmentProfileId;
  pondSubmode?: PondSubmode;
  /** Optional starting concentrations applied after the profile (public `applyLabControls`). */
  setup?: Pick<LabControls, "organic" | "mineral" | "nitrogen" | "phosphorus">;
  /** Simulated seconds. */
  durationS: number;
  events: readonly ScenarioEvent[];
  goal: ScenarioGoal;
};

export const SCENARIO_MODE_LABELS: Record<ScenarioMode, string> = {
  survival: "Выживание",
  crisis: "Кризис",
  whatif: "Что если…",
};

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "poor-drop",
    mode: "survival",
    title: "Бедная капля",
    summary:
      "Корма мало. Продержитесь до конца таймера: не меньше 40% клеток от стартовой численности.",
    profile: "glass-slide",
    setup: { organic: 0.05, nitrogen: 0.1, phosphorus: 0.08 },
    durationS: 90,
    events: [],
    goal: { kind: "survive", minFraction: 0.4 },
  },
  {
    id: "heat-drying",
    mode: "crisis",
    title: "Жара и высыхание",
    summary:
      "Тепловой удар, затем высыхание и позже увлажнение. Сохраните хотя бы четверть клеток.",
    profile: "glass-slide",
    durationS: 100,
    events: [
      {
        atS: 20,
        action: { kind: "disturb", disturbance: "temperatureShock" },
        label: "Тепловой удар",
      },
      { atS: 40, action: { kind: "disturb", disturbance: "drying" }, label: "Высыхание" },
      { atS: 70, action: { kind: "disturb", disturbance: "rehydration" }, label: "Увлажнение" },
    ],
    goal: { kind: "survive", minFraction: 0.25 },
  },
  {
    id: "antibiotic-wave",
    mode: "crisis",
    title: "Волна антибиотика",
    summary: "Две дозы условного бактериостатика. Сохраните не меньше 30% клеток к концу.",
    profile: "glass-slide",
    durationS: 100,
    events: [
      {
        atS: 15,
        action: { kind: "dose", substance: "antibiotic", amount: 0.08 },
        label: "Доза антибиотика 1",
      },
      {
        atS: 45,
        action: { kind: "dose", substance: "antibiotic", amount: 0.05 },
        label: "Доза антибиотика 2",
      },
    ],
    goal: { kind: "survive", minFraction: 0.3 },
  },
  {
    id: "copper-biofilm",
    mode: "crisis",
    title: "Медь и биоплёнка",
    summary: "Соль меди попадает в солоноватую каплю с биоплёнкой. Сохраните не меньше 30% клеток.",
    profile: "brackish-biofilm",
    durationS: 100,
    events: [
      {
        atS: 20,
        action: { kind: "dose", substance: "copper", amount: 0.03 },
        label: "Внесена медь",
      },
    ],
    goal: { kind: "survive", minFraction: 0.3 },
  },
  {
    id: "poor-drop-copper",
    mode: "whatif",
    title: "Что если: бедная капля и медь",
    summary: "Мало корма и доза меди. Без цели: наблюдайте и сравнивайте с другими запусками.",
    profile: "glass-slide",
    setup: { organic: 0.05, nitrogen: 0.1, phosphorus: 0.08 },
    durationS: 90,
    events: [
      {
        atS: 15,
        action: { kind: "dose", substance: "copper", amount: 0.03 },
        label: "Внесена медь",
      },
    ],
    goal: { kind: "observe" },
  },
  {
    id: "rain-after-drought",
    mode: "whatif",
    title: "Что если: дождь после засухи",
    summary: "Высыхание, затем увлажнение и разбавление. Без цели: наблюдайте за восстановлением.",
    profile: "stone-puddle",
    durationS: 90,
    events: [
      { atS: 15, action: { kind: "disturb", disturbance: "drying" }, label: "Засуха" },
      { atS: 45, action: { kind: "disturb", disturbance: "rehydration" }, label: "Увлажнение" },
      { atS: 60, action: { kind: "disturb", disturbance: "dilution" }, label: "Разбавление" },
    ],
    goal: { kind: "observe" },
  },
];

export function scenarioOf(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

export type ScenarioStatus = "running" | "won" | "lost" | "finished";

export const SCENARIO_STATUS_LABELS: Record<ScenarioStatus, string> = {
  running: "Идёт",
  won: "Цель выполнена",
  lost: "Популяция не удержалась",
  finished: "Наблюдение завершено",
};

export type ScenarioReading = { time: number; alive: number };

export type ScenarioRun = {
  scenarioId: string;
  startTime: number;
  startAlive: number;
  /** Index of the next event that has not fired yet. */
  nextEvent: number;
  seed?: number;
  settled?: {
    status: Exclude<ScenarioStatus, "running">;
    elapsedS: number;
    aliveFraction: number;
  };
};

export type ScenarioProgress = {
  status: ScenarioStatus;
  elapsedS: number;
  /** 0..1 share of the timer that has passed. */
  timeFraction: number;
  /** alive / startAlive, 0 when there was nobody at the start. */
  aliveFraction: number;
  /** Events that have fired so far. */
  firedLabels: string[];
  nextLabel: string | null;
};

export function createRun(scenario: Scenario, reading: ScenarioReading): ScenarioRun {
  return {
    scenarioId: scenario.id,
    startTime: reading.time,
    startAlive: Math.max(0, Math.trunc(reading.alive)),
    nextEvent: 0,
  };
}

/** Events whose time has come and that have not fired yet (in order). Pure. */
export function dueEvents(
  scenario: Scenario,
  run: ScenarioRun,
  time: number,
): { events: ScenarioEvent[]; nextEvent: number } {
  const elapsed = time - run.startTime;
  const events: ScenarioEvent[] = [];
  let i = run.nextEvent;
  while (i < scenario.events.length && scenario.events[i].atS <= elapsed) {
    events.push(scenario.events[i]);
    i++;
  }
  return { events, nextEvent: i };
}

export function evaluate(
  scenario: Scenario,
  run: ScenarioRun,
  reading: ScenarioReading,
): ScenarioProgress {
  const firedLabels = scenario.events.slice(0, run.nextEvent).map((e) => e.label);
  if (run.settled) {
    return {
      status: run.settled.status,
      elapsedS: run.settled.elapsedS,
      timeFraction:
        scenario.durationS > 0 ? Math.min(1, run.settled.elapsedS / scenario.durationS) : 1,
      aliveFraction: run.settled.aliveFraction,
      firedLabels,
      nextLabel: null,
    };
  }
  const elapsedS = Math.max(0, reading.time - run.startTime);
  const timeFraction = scenario.durationS > 0 ? Math.min(1, elapsedS / scenario.durationS) : 1;
  const aliveFraction = run.startAlive > 0 ? reading.alive / run.startAlive : 0;
  const ended = elapsedS >= scenario.durationS;
  let status: ScenarioStatus = "running";
  if (scenario.goal.kind === "survive") {
    if (reading.alive <= 0) status = "lost";
    else if (ended) status = aliveFraction >= scenario.goal.minFraction ? "won" : "lost";
  } else if (ended) {
    status = "finished";
  }
  return {
    status,
    elapsedS,
    timeFraction,
    aliveFraction,
    firedLabels,
    nextLabel: scenario.events[run.nextEvent]?.label ?? null,
  };
}

export function scenarioProgressEqual(
  a: ScenarioProgress | null,
  b: ScenarioProgress | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.status === b.status &&
    Math.round(a.elapsedS * 2) === Math.round(b.elapsedS * 2) &&
    Math.round(a.aliveFraction * 1000) === Math.round(b.aliveFraction * 1000) &&
    a.firedLabels.length === b.firedLabels.length &&
    a.nextLabel === b.nextLabel
  );
}

/** Plain reading from a live world. Read-only: only `time` and `orgs[].dead`. */
export function readScenarioReading(world: Pick<World, "time" | "orgs">): ScenarioReading {
  let alive = 0;
  for (const o of world.orgs) if (!o.dead) alive++;
  return { time: world.time, alive };
}

/** Existing public world operations only: the same thing a player can do by hand. */
export function applyScenarioAction(world: World, action: ScenarioAction): void {
  if (action.kind === "disturb") world.disturb(action.disturbance);
  else world.addSubstanceUniform(action.substance, action.amount);
}

/** Puts the world into the scenario's starting state and returns the run. */
export function startScenario(world: World, scenario: Scenario, seed?: number): ScenarioRun {
  const normalizedSeed = typeof seed === "number" && Number.isFinite(seed) ? seed >>> 0 : undefined;
  if (normalizedSeed !== undefined) {
    world.reseed(normalizedSeed);
  }
  applyEnvironmentProfile(world, scenario.profile, {
    resetCommunity: true,
    pondSubmode: scenario.pondSubmode,
  });
  if (scenario.setup) world.applyLabControls({ ...scenario.setup, book: false });
  return {
    ...createRun(scenario, readScenarioReading(world)),
    seed: normalizedSeed,
  };
}

/**
 * Advances one scenario: fires due events and returns the new run and progress.
 * Call after each UI sync; it does nothing to the world when nothing is due.
 */
export function tickScenario(
  world: World,
  scenario: Scenario,
  run: ScenarioRun,
): { run: ScenarioRun; progress: ScenarioProgress } {
  if (run.settled) {
    return { run, progress: evaluate(scenario, run, readScenarioReading(world)) };
  }
  const due = dueEvents(scenario, run, world.time);
  for (const event of due.events) applyScenarioAction(world, event.action);
  let next: ScenarioRun = due.events.length > 0 ? { ...run, nextEvent: due.nextEvent } : run;
  const progress = evaluate(scenario, next, readScenarioReading(world));
  if (progress.status !== "running") {
    next = {
      ...next,
      settled: {
        status: progress.status,
        elapsedS: progress.elapsedS,
        aliveFraction: progress.aliveFraction,
      },
    };
  }
  return { run: next, progress };
}
