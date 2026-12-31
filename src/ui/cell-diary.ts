/**
 * What the interface itself has seen of a few cells: the opened one and the favourites. Short curves, a feed of events and, for a
 * favourite, when and why it died. Everything is a comparison of two looks at the drop; the past before the first look is not made up.
 * Reads the world only: no random number, no lazy field, nothing in a save.
 */
import type { IconId } from "../components/easy/icons.tsx";
import { reserveReadiness } from "../sim/physiology/model.ts";
import { BLOOD_LIFESPAN } from "../sim/blood/blood.ts";
import { deathCause } from "../sim/world/reproduction.ts";
import { isBloodForm } from "../sim/world/species22.ts";
import type { Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import { type BloodLook, readBloodLook } from "./blood-look.ts";
import { energyShare } from "./cell-condition.ts";
import { type CellDetails, readCellDetails } from "./inspect.ts";
import { sleepReason } from "./drop-env.ts";
import { healthOf } from "./easy.ts";
import { type Dynasty, DynastyBook } from "./dynasty.ts";

/** Seconds of watching that a curve covers, and the least of them between two points. The drop itself lives ten times slower than the clock on the wall, so its own seconds would tell a person little here. */
export const CURVE_S = 30;
const POINT_GAP = 0.25;
export const MAX_EVENTS = 30;
export const MAX_FAVORITES = 8;
/** The same thing again within so many seconds is one line of the feed. */
const SAME_S = 6;
/** Between two looks the clock of the same drop never goes this far: another save was opened. */
const JUMP = 60;

export type VitalId = "energy" | "store" | "health";
export type Point = { /** Seconds of watching. */ t: number } & Record<VitalId, number>;

export type LifeKind = "ate" | "crumb" | "sip" | "bitten" | "leeched" | "sipped" | "divided" | "ill" | "well" | "asleep" | "awake" | "swallowed" | "alert" | "memory" | "clumped" | "freed" | "bent" | "straight" | "tied" | "tagged" | "emptied";
export const LIFE: Record<LifeKind, { text: string; icon: IconId; bad?: true }> = {
  ate: { text: "Напала на добычу и поела", icon: "feed" },
  crumb: { text: "Съела крошку еды", icon: "crumb" },
  sip: { text: "Попила сок соседки", icon: "nectar" },
  bitten: { text: "Её укусили", icon: "heart", bad: true },
  leeched: { text: "Паразит тянет из неё силы", icon: "heart", bad: true },
  sipped: { text: "Соседка пьёт её сок", icon: "nectar" },
  divided: { text: "Дала потомство", icon: "split" },
  ill: { text: "Заразилась", icon: "sick", bad: true },
  well: { text: "Избавилась от заразы", icon: "happy" },
  asleep: { text: "Уснула", icon: "sleepy" },
  awake: { text: "Проснулась", icon: "sun" },
  swallowed: { text: "Проглотила чужака", icon: "feed" },
  alert: { text: "Проснулась и ищет врага", icon: "whirl" },
  memory: { text: "Запомнила врага", icon: "happy" },
  clumped: { text: "Слиплась в комок", icon: "sad", bad: true },
  freed: { text: "Вырвалась из комка", icon: "happy" },
  bent: { text: "Изогнулась серпом", icon: "sad", bad: true },
  straight: { text: "Снова круглая", icon: "happy" },
  tied: { text: "Попала в сгусток", icon: "sad" },
  tagged: { text: "Её облепили метки", icon: "sad", bad: true },
  emptied: { text: "Выбросила гистамин", icon: "whirl" },
};
export type LifeEvent = { t: number; kind: LifeKind; /** Said instead of the usual text. */ note?: string };

/** «Погибла» is all that can be said when the drop does not tell more. */
export const UNKNOWN_END = "Погибла";
const REMOVED = "Её убрали из капли";

type Marks = {
  ill: boolean;
  asleep: boolean;
  children: number;
  ateAt: number;
  sipAt: number;
  load: number;
  state: BloodLook["state"];
  clumped: boolean;
  bent: boolean;
  tied: boolean;
  tagged: boolean;
  emptied: boolean;
  energy: number;
  stage: number | null;
  chemo: number;
  phage: boolean;
};

export type Diary = {
  id: number;
  /** The first look, in seconds of watching like every time here. */
  since: number;
  points: Point[];
  events: LifeEvent[];
  /** The body, kept because the model leaves the last state of a dead cell in it. */
  who: Organism;
  last: Marks;
  end: { t: number; why: string } | null;
};
export type Favorite = { id: number; name: string; hue: number };

const illNow = (w: World, o: Organism) => (o.infection !== null && !o.infection.lysogenic) || (w.blood !== null && (w.blood.disease.parasites.has(o.id) || w.blood.adaptive.infected.has(o.id)));

function marksOf(w: World, o: Organism, look: BloodLook | null): Marks {
  const f = w.activity?.read(o.id);
  return {
    ill: illNow(w, o),
    asleep: o.dormant,
    children: o.children,
    ateAt: f?.ateAt ?? -1,
    sipAt: f?.sipAt ?? -1,
    load: look?.load ?? 0,
    state: look?.state ?? null,
    clumped: Boolean(look?.stuck || look?.caught),
    bent: Boolean(look?.sickle),
    tied: Boolean(look?.tied),
    tagged: Boolean(look?.tagged),
    emptied: Boolean(look?.resting),
    energy: o.energy,
    stage: look?.stage ?? null,
    chemo: look?.damage ?? 0,
    phage: w.blood?.clinic?.lysis.has(o.id) ?? false,
  };
}

/** The most that a cell of the blood keeps (`stepBlood` in the model). */
const BLOOD_ENERGY = 60;

export function vitalsOf(o: Organism, look: BloodLook | null): Record<VitalId, number> {
  const one = (v: number) => Math.min(1, Math.max(0, v));
  return {
    energy: look ? one(o.energy / BLOOD_ENERGY) : energyShare(o.energy),
    // a red cell carries oxygen and not food
    store: look?.form === "erythrocyte" ? look.oxygen : look ? one(o.reduced / Math.max(1e-12, o.structuralC)) : one(reserveReadiness(Math.max(0, o.reduced), Math.max(0, o.reducedN), Math.max(0, o.reducedP), Math.max(1e-12, o.structuralC))),
    health: healthOf(o.phys?.damage ?? 0, o.infection !== null && !o.infection.lysogenic, look),
  };
}

/** Why a cell that is no more has died; only what its body or the last look proves. */
export function endOf(w: World, d: Pick<Diary, "who" | "last">): string {
  const o = d.who;
  if (!o.dead) return REMOVED;
  if (!isBloodForm(o.form)) {
    // the very rule by which the model ended it, asked again about the body as it was left
    const cause = deathCause(w, o);
    if (cause) return w.deathLine(cause);
    return d.last.ill ? "Вирус разорвал клетку" : UNKNOWN_END;
  }
  if (o.osmoticHurt > 1) return "Раздулась от воды и лопнула";
  // whoever is swallowed loses all its energy at once
  if (o.energy <= 0) return d.last.energy > 8 ? "Клетку съели" : d.last.energy < 3 ? "Клетка умерла от голода" : UNKNOWN_END;
  if (o.age > BLOOD_LIFESPAN[o.form]) return "Клетка умерла от старости";
  if (d.last.phage) return "Фаг разорвал клетку";
  if (d.last.stage === 2) return "Паразит разорвал клетку";
  if (d.last.chemo > 0.85) return "Клетку погубило лекарство";
  return d.last.ill ? "Погибла с заразой внутри" : UNKNOWN_END;
}

export class DiaryBook {
  readonly favorites: Favorite[] = [];
  private readonly pages = new Map<number, Diary>();
  /** Every way to another drop makes new chemistry (`World.genesis`), also in the same World. */
  private drop: object | null = null;
  private plasma: object | null = null;
  private time = 0;
  /** Seconds that the person has watched the drop live; it stands with the drop. */
  private watched = 0;
  private lookedAt = Number.NEGATIVE_INFINITY;
  private version = 0;
  private readonly lines = new DynastyBook();
  private readonly heard = new Set<() => void>();

  /** For `useSyncExternalStore`. */
  readonly subscribe = (fn: () => void) => {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  };
  readonly stamp = () => this.version;

  private changed() {
    this.version++;
    for (const fn of this.heard) fn();
  }

  clear() {
    if (this.pages.size === 0 && this.favorites.length === 0) return;
    this.pages.clear();
    this.favorites.length = 0;
    this.lines.clear();
    this.changed();
  }

  /** The time of this book, in seconds of watching. */
  get now(): number {
    return this.watched;
  }

  /** Is there anyone to watch? */
  get busy(): boolean {
    return this.pages.size > 0;
  }

  read(id: number): Diary | undefined {
    return this.pages.get(id);
  }

  isFavorite(id: number): boolean {
    return this.favorites.some((f) => f.id === id);
  }

  /** Living favourites: the ones with a mark in the drop. */
  marked(): Set<number> {
    return new Set(this.favorites.filter((f) => !this.pages.get(f.id)?.end).map((f) => f.id));
  }

  /** Living descendants and spores of a favourite. */
  dynasty(id: number): Dynasty {
    return this.lines.read(id);
  }

  /** The nearest descendants of all favourites, without the favourites themselves: the ones with a thin ring. */
  descendants(most: number): Set<number> {
    const ids = new Set(this.favorites.flatMap((f) => this.lines.read(f.id).living.map((o) => o.id)).filter((id) => !this.isFavorite(id)));
    return ids.size <= most ? ids : new Set([...ids].sort((a, b) => a - b).slice(0, most));
  }

  /** Bodies of the living favourites, if this is still the drop that they were chosen in. */
  bodies(w: Pick<World, "chemicals" | "blood">): Organism[] {
    if (this.drop !== w.chemicals || this.plasma !== w.blood) return [];
    return this.favorites.flatMap((f) => {
      const d = this.pages.get(f.id);
      return d && !d.end ? [d.who] : [];
    });
  }

  private kin(w: World) {
    // the blood names no mothers
    this.lines.look(w, w.blood ? [] : this.favorites.map((f) => f.id));
  }

  /** False when the list is full. */
  add(w: World, f: Favorite): boolean {
    this.sameDrop(w);
    if (this.isFavorite(f.id)) return true;
    const o = w.find(f.id);
    if (this.favorites.length >= MAX_FAVORITES || !o || o.dead) return false;
    this.favorites.push({ ...f });
    this.page(w, o);
    this.kin(w);
    this.changed();
    return true;
  }

  remove(id: number) {
    const at = this.favorites.findIndex((f) => f.id === id);
    if (at < 0) return;
    this.favorites.splice(at, 1);
    this.lines.forget(id);
    this.changed();
  }

  /** The person took this cell away: the model would call it a death from hunger. */
  taken(id: number) {
    const d = this.pages.get(id);
    if (!d || d.end) return;
    d.end = { t: this.watched, why: REMOVED };
    this.changed();
  }

  private sameDrop(w: World): boolean {
    const same = this.drop === w.chemicals && this.plasma === w.blood && w.time >= this.time && w.time - this.time <= JUMP;
    if (!same) {
      this.clear();
      this.time = w.time;
    }
    this.drop = w.chemicals;
    this.plasma = w.blood;
    return same;
  }

  private page(w: World, o: Organism): Diary {
    let d = this.pages.get(o.id);
    if (!d) {
      const look = readBloodLook(w, o.id);
      d = { id: o.id, since: this.watched, points: [{ t: this.watched, ...vitalsOf(o, look) }], events: [], who: o, last: marksOf(w, o, look), end: null };
      this.pages.set(o.id, d);
    }
    return d;
  }

  /** A look at the drop, on the poll of the interface. */
  look(w: World, nowMs = performance.now()) {
    // what a new drop did before this moment nobody has watched
    const before = this.sameDrop(w) ? this.time : w.time;
    this.time = w.time;
    // a sleeping tab adds no long gap
    if (w.time > before) this.watched += Math.min(1, Math.max(0, (nowMs - this.lookedAt) / 1000));
    this.lookedAt = nowMs;
    const chosen = w.selectedId;
    for (const id of this.pages.keys()) if (id !== chosen && !this.isFavorite(id)) this.pages.delete(id);
    const o = chosen === null ? undefined : w.find(chosen);
    if (o && !o.dead) this.page(w, o);
    if (this.pages.size === 0) return;
    const bites = new Map<number, LifeKind>();
    if (w.activity)
      for (const n of w.orgs) {
        const f = n.dead ? undefined : w.activity.read(n.id);
        if (!f) continue;
        if (f.sipAt > before && this.pages.has(f.giver) && !bites.has(f.giver)) bites.set(f.giver, n.latch > 0.5 ? "leeched" : "sipped");
        if (f.ateAt > before && this.pages.has(f.prey)) bites.set(f.prey, "bitten");
      }
    for (const d of this.pages.values()) if (!d.end) this.turn(w, d, bites.get(d.id), before);
    this.kin(w);
    this.changed();
  }

  private turn(w: World, d: Diary, bite: LifeKind | undefined, before: number) {
    const t = this.watched;
    if (bite) this.note(d, t, bite);
    const o = w.find(d.id);
    if (!o || o.dead) {
      d.end = { t, why: endOf(w, d) };
      return;
    }
    d.who = o;
    const look = readBloodLook(w, o.id);
    const was = d.last;
    const now = marksOf(w, o, look);
    d.last = now;
    if (now.ateAt > was.ateAt) this.note(d, t, (w.activity?.read(o.id)?.prey ?? -1) >= 0 ? "ate" : "crumb");
    if (now.sipAt > was.sipAt) this.note(d, t, "sip");
    if (now.load > was.load + 0.5) this.note(d, t, "swallowed");
    if (now.children > was.children || (w.blood && w.orgs.some((n) => n.parentId === o.id && n.age < w.time - before))) this.note(d, t, "divided");
    if (now.ill !== was.ill) this.note(d, t, now.ill ? "ill" : "well");
    if (now.asleep !== was.asleep) {
      const details = now.asleep && !w.blood ? readCellDetails(w, o.id) : null;
      this.note(d, t, now.asleep ? "asleep" : "awake", details ? sleepReason(details, w) : undefined);
    }
    if (now.state !== was.state && now.state === "activated") this.note(d, t, "alert");
    if (now.state !== was.state && now.state === "memory") this.note(d, t, "memory");
    if (now.clumped !== was.clumped) this.note(d, t, now.clumped ? "clumped" : "freed");
    if (now.bent !== was.bent) this.note(d, t, now.bent ? "bent" : "straight");
    if (now.tied && !was.tied && o.form !== "platelet") this.note(d, t, "tied");
    if (now.tagged && !was.tagged) this.note(d, t, "tagged");
    if (now.emptied && !was.emptied) this.note(d, t, "emptied");
    const last = d.points.at(-1);
    if (!last || t - last.t >= POINT_GAP) d.points.push({ t, ...vitalsOf(o, look) });
    while (d.points.length > 2 && d.points[1]!.t < t - CURVE_S) d.points.shift();
  }

  private note(d: Diary, t: number, kind: LifeKind, note?: string) {
    const same = d.events.find((e) => e.kind === kind);
    if (same && t - same.t < SAME_S) {
      same.t = Math.max(t, same.t);
      d.events.sort((a, b) => b.t - a.t);
      return;
    }
    d.events.unshift({ t, kind, ...(note ? { note } : {}) });
    if (d.events.length > MAX_EVENTS) d.events.pop();
  }
}

/** The one of the running app. */
export const diary = new DiaryBook();

export type Chip = { text: string; icon: IconId; bad?: true };
/** What is unusual about the cell now, all at once; the face of the card names only the first of them. */
export function stateChips(w: World, o: Organism, look: BloodLook | null): Chip[] {
  const m = marksOf(w, o, look);
  const all: (Chip | false)[] = [
    m.ill && { text: "Заражена", icon: "sick", bad: true },
    m.asleep && { text: "Спит", icon: "sleepy" },
    m.clumped && { text: "В комке", icon: "sad", bad: true },
    m.bent && { text: "Изогнута серпом", icon: "sad", bad: true },
    m.tied && { text: "В сгустке", icon: "sad" },
    m.tagged && { text: "Облеплена метками", icon: "sad", bad: true },
    o.wound > 0 && { text: "Ранена", icon: "heart", bad: true },
    m.load >= 0.5 && { text: "Переваривает чужака", icon: "feed" },
  ];
  return all.filter((c): c is Chip => c !== false);
}

export const ageText = (s: number): string => (s < 90 ? `${Math.round(s)} с` : `${Math.round(s / 60)} мин`);

/** «3 с назад», in seconds of watching. */
export const agoText = (now: number, t: number): string => {
  const s = Math.max(0, Math.round(now - t));
  return s < 1 ? "только что" : s < 90 ? `${s} с назад` : `${Math.round(s / 60)} мин назад`;
};

/** The line of a curve in a box of `wide` by `high`, the time running to the right edge. */
export function curvePath(points: readonly Point[], id: VitalId, wide: number, high: number): string {
  if (points.length < 2) return "";
  const end = points.at(-1)!.t;
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${((1 - (end - Math.max(p.t, end - CURVE_S)) / CURVE_S) * wide).toFixed(1)} ${((1 - p[id]) * (high - 4) + 2).toFixed(1)}`).join("");
}

type Gene = Exclude<CellDetails["traits"][number]["key"], "hue">;
export type GeneRow = { key: Gene; value: number; mean: number | null; /** Against the others: less, the same, more. */ side: -1 | 0 | 1; word: string };
export type Kin = { rows: GeneRow[]; count: number; by: "line" | "role" | "form" | null };

/** Fewer others than this make no average. */
export const ENOUGH_KIN = 3;
const WORD: Partial<Record<GeneRow["key"], readonly [less: string, more: string]>> = {
  speed: ["медленнее среднего", "быстрее среднего"],
  size: ["мельче среднего", "крупнее среднего"],
  armor: ["оболочка тоньше", "оболочка толще"],
  sense: ["чутьё слабее", "чутьё острее"],
  life: ["живёт меньше", "живёт дольше"],
  venom: ["яд слабее", "яд сильнее"],
};
/** Genes that do something in the blood step; the others lie idle there. */
const BLOOD_GENES: ReadonlySet<string> = new Set(["speed", "size"]);

/** The genes of a cell beside the average of its own kind in this drop: its species, or, if that is too small, its way of life. */
export function readKin(w: World, d: CellDetails, role: (o: Organism) => string): Kin {
  const me = w.find(d.id);
  const others = w.orgs.filter((o) => !o.dead && o.id !== d.id);
  const own = w.blood ? others.filter((o) => o.form === d.form) : others.filter((o) => o.lineage === d.lineageId);
  const wide = w.blood || own.length >= ENOUGH_KIN || !me ? own : others.filter((o) => role(o) === role(me));
  const kin = wide.length >= ENOUGH_KIN ? wide : [];
  const rows = d.traits
    .filter((t): t is { key: Gene; label: string; value: number } => t.key !== "hue" && (!w.blood || BLOOD_GENES.has(t.key)))
    .map(({ key, value }): GeneRow => {
      const mean = kin.length > 0 ? kin.reduce((s, o) => s + o[key], 0) / kin.length : null;
      const off = mean === null ? 0 : value - mean;
      const side = Math.abs(off) <= Math.max(0.03, (mean ?? 0) * 0.08) ? 0 : off > 0 ? 1 : -1;
      return { key, value, mean, side, word: mean === null ? "" : side === 0 ? "как у всех" : (WORD[key] ?? (["слабее среднего", "сильнее среднего"] as const))[side < 0 ? 0 : 1] };
    })
    .sort((a, b) => Math.abs(b.side) - Math.abs(a.side) || b.value - a.value);
  return { rows, count: kin.length, by: kin.length === 0 ? null : w.blood ? "form" : wide === own ? "line" : "role" };
}

/** What the model lets a cell live, seconds. */
export const lifespanOf = (d: Pick<CellDetails, "form" | "expectedLifespanS">): number => (isBloodForm(d.form) ? BLOOD_LIFESPAN[d.form] : d.expectedLifespanS);
