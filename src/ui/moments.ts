import type { SimEvent, WorldEvent } from "../sim/world/shared.ts";

/** What the moment detector reads. A World satisfies it; nothing is ever written. */
export type MomentSource = {
  time: number;
  living: number;
  pH: number;
  volumeUl: number;
  journal: readonly SimEvent[];
  events: readonly WorldEvent[];
};

export type MomentKind = "division" | "lysis" | "phSpike" | "drying" | "bloom";
export type Moment = { kind: MomentKind; count: number };

export type MomentState = {
  time: number;
  eventId: number;
  /** Slow references: a moment is a departure from them. */
  pH: number;
  volumeUl: number;
  living: number;
  refTime: number;
};

/** Model seconds after which the references are taken anew. */
export const MOMENT_WINDOW = 12;
export const PH_SPIKE = 0.5;
export const BLOOM_FACTOR = 1.6;
export const BLOOM_MIN_CELLS = 40;
export const DRYING_SHARE = 0.85;

function lastEventId(events: readonly WorldEvent[]): number {
  return events[events.length - 1]?.id ?? 0;
}

function anchor(s: MomentSource): MomentState {
  return { time: s.time, eventId: lastEventId(s.events), pH: s.pH, volumeUl: s.volumeUl, living: s.living, refTime: s.time };
}

/** Pure: compares the drop with the previous look. A jump back in time (reset, bookmark) only re-anchors. */
export function detectMoments(prev: MomentState | null, s: MomentSource): { state: MomentState; moments: Moment[] } {
  if (!prev || s.time < prev.time || lastEventId(s.events) < prev.eventId) return { state: anchor(s), moments: [] };
  const moments: Moment[] = [];
  let births = 0;
  for (let i = s.journal.length - 1; i >= 0; i--) {
    const e = s.journal[i]!;
    if (e.time <= prev.time) break;
    if (e.type === "birth") births++;
  }
  if (births > 0) moments.push({ kind: "division", count: births });
  let lysis = 0;
  for (let i = s.events.length - 1; i >= 0; i--) {
    const e = s.events[i]!;
    if (e.id <= prev.eventId) break;
    if (e.text.startsWith("Фаг разорвал")) lysis++;
  }
  if (lysis > 0) moments.push({ kind: "lysis", count: lysis });

  let { pH, volumeUl, living, refTime } = prev;
  const reference = () => {
    pH = s.pH;
    volumeUl = s.volumeUl;
    living = s.living;
    refTime = s.time;
  };
  const found: MomentKind[] = [];
  if (Math.abs(s.pH - pH) >= PH_SPIKE) found.push("phSpike");
  if (s.volumeUl <= volumeUl * DRYING_SHARE) found.push("drying");
  if (s.living >= BLOOM_MIN_CELLS && s.living >= living * BLOOM_FACTOR) found.push("bloom");
  for (const kind of found) moments.push({ kind, count: 1 });
  if (found.length > 0 || s.time - refTime >= MOMENT_WINDOW) reference();
  return { state: { time: s.time, eventId: lastEventId(s.events), pH, volumeUl, living, refTime }, moments };
}

export const MOMENT_LABEL: Record<MomentKind, string> = {
  division: "Деление",
  lysis: "Вспышка фагов",
  phSpike: "Скачок pH",
  drying: "Высыхание",
  bloom: "Цветение",
};
