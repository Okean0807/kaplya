import type { SimEvent, WorldEvent } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";

export type EventCategory = "all" | "ecology" | "genetics" | "environment" | "lab";
export type EventFeedMode = "chronicle" | "journal";

export type EventFeedItem = {
  key: string;
  source: EventFeedMode;
  category: Exclude<EventCategory, "all">;
  text: string;
  time: number | null;
  day: number | null;
  count: number;
};

export const EVENT_CATEGORIES: readonly { id: EventCategory; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "ecology", label: "Биология" },
  { id: "genetics", label: "Гены и виды" },
  { id: "environment", label: "Среда" },
  { id: "lab", label: "Опыт и пипетка" },
];

export function classifyEventText(text: string): Exclude<EventCategory, "all"> {
  const s = text.toLowerCase();
  if (
    s.includes("трансформац") ||
    s.includes("конъюгац") ||
    s.includes("трансдукц") ||
    s.includes("везикул") ||
    s.includes("с хозяина") ||
    s.includes("новый вид") ||
    s.includes("сменил облик") ||
    s.includes("скрещиван") ||
    s.includes("гибрид") ||
    s.includes("циста не скрещивается")
  ) {
    return "genetics";
  }
  if (
    s.includes("снаружи") ||
    s.includes("снег") ||
    s.includes("пыль") ||
    s.includes("дождь") ||
    s.includes("вода ") ||
    s.includes("капля выросла") ||
    s.includes("капля зародилась") ||
    s.includes("сухой воздух") ||
    s.includes("добавили воду")
  ) {
    return "environment";
  }
  if (
    s.includes("пипетк") ||
    s.includes("лаборатор") ||
    s.includes("протокол") ||
    s.includes("доза") ||
    s.includes("возмущ")
  ) {
    return "lab";
  }
  return "ecology";
}

export function classifyJournalType(type: string): Exclude<EventCategory, "all"> {
  const t = type.toLowerCase();
  if (t === "pipette" || t === "lab" || t === "disturbance") return "lab";
  if (t === "hgt" || t === "speciation" || t === "cross") return "genetics";
  if (t === "drying" || t === "rehydration" || t === "climate" || t === "weather") {
    return "environment";
  }
  return "ecology";
}

export function formatSimTime(timeSec: number): { day: number; label: string } {
  const t = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const day = Math.floor(t / 48) + 1;
  return {
    day,
    label: `день ${day}, ${t.toFixed(0)} с`,
  };
}

export function formatJournalEntry(ev: SimEvent): string {
  const t = ev.type;
  const d = ev.detail;
  if (t === "birth") return d ? `Размножение: ${d}` : "Размножение";
  if (t === "death") return d ? `Гибель (${d})` : "Гибель клетки";
  if (t === "hgt") return d ? `Горизонтальный перенос: ${d}` : "Горизонтальный перенос";
  if (t === "speciation") return d ? `Новый вид: ${d}` : "Видообразование";
  if (t === "pipette") return d ? `Пипетка: ${d}` : "Внесение вещества";
  if (t === "disturbance") return d ? `Возмущение: ${d}` : "Возмущение среды";
  if (t === "invasion") return d ? `Внешний занос: ${d}` : "Внешний занос";
  if (t === "dormancy") return d || "Переход в цисту";
  if (t === "bottleneck") return d ? `Бутылочное горлышко: ${d}` : "Бутылочное горлышко";
  return d ? `${t}: ${d}` : t;
}

export function buildEventFeed(
  events: readonly WorldEvent[],
  journal: readonly SimEvent[],
  opts?: { mode?: EventFeedMode; category?: EventCategory; limit?: number },
): EventFeedItem[] {
  const mode: EventFeedMode = opts?.mode ?? "chronicle";
  const category: EventCategory = opts?.category ?? "all";
  const defaultLimit = mode === "chronicle" ? 30 : 40;
  const limit = Math.max(1, opts?.limit ?? defaultLimit);

  if (mode === "chronicle") {
    const out: EventFeedItem[] = [];
    for (let i = events.length - 1; i >= 0 && out.length < limit; i--) {
      const ev = events[i]!;
      const cat = classifyEventText(ev.text);
      if (category !== "all" && cat !== category) continue;
      out.push({
        key: `ev-${ev.id}`,
        source: "chronicle",
        category: cat,
        text: ev.text,
        time: null,
        day: null,
        count: 1,
      });
    }
    return out;
  }

  const grouped: {
    key: string;
    type: string;
    detail: string;
    category: Exclude<EventCategory, "all">;
    baseText: string;
    latestTime: number;
    day: number;
    count: number;
  }[] = [];

  for (let i = journal.length - 1; i >= 0; i--) {
    const ev = journal[i]!;
    const cat = classifyJournalType(ev.type);
    if (category !== "all" && cat !== category) continue;
    const prev = grouped[grouped.length - 1];
    if (
      prev &&
      prev.type === ev.type &&
      prev.detail === ev.detail &&
      Math.abs(prev.latestTime - ev.time) <= 4
    ) {
      prev.count++;
      continue;
    }
    if (grouped.length >= limit) break;
    grouped.push({
      key: `jr-${i}-${ev.time.toFixed(2)}-${ev.type}`,
      type: ev.type,
      detail: ev.detail,
      category: cat,
      baseText: formatJournalEntry(ev),
      latestTime: ev.time,
      day: formatSimTime(ev.time).day,
      count: 1,
    });
  }

  return grouped.map((g) => ({
    key: g.key,
    source: "journal",
    category: g.category,
    text: g.count > 1 ? `${g.baseText} ×${g.count}` : g.baseText,
    time: g.latestTime,
    day: g.day,
    count: g.count,
  }));
}

/** What genesis() writes about a new pond drop. Plasma is born through the same genesis, so its journal leaves these out. */
export const POND_BIRTH_LINES: ReadonlySet<string> = new Set(["Капля зародилась. В воде планктон, нектар и споры", "Снаружи: весна, ясно"]);

export function readWorldEventFeed(
  world: Pick<World, "events" | "journal"> & { blood?: World["blood"] },
  opts?: { mode?: EventFeedMode; category?: EventCategory; limit?: number },
): EventFeedItem[] {
  const events = world.blood ? world.events.filter((e) => !POND_BIRTH_LINES.has(e.text)) : world.events;
  return buildEventFeed(events, world.journal, opts);
}

export function eventFeedEqual(
  a: readonly EventFeedItem[],
  b: readonly EventFeedItem[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.key !== y.key ||
      x.count !== y.count ||
      x.text !== y.text ||
      x.time !== y.time ||
      x.category !== y.category ||
      x.source !== y.source
    ) {
      return false;
    }
  }
  return true;
}
