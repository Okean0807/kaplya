import type { Organism, World } from "../sim/world.ts";
import { ActivityBook, type CellFlow } from "../sim/world/activity.ts";
import type { FxShape, Rgb } from "./drop-fx.ts";

/**
 * «Потоки жизни»: what each cell gives to the water and takes from it, as moving dots. Every picture stands on a number of the last
 * step of the model (`ActivityBook`); a cell that does nothing shows nothing. Reads the world only: no random numbers, no physics,
 * nothing in a save. A dot has no state of its own, its place is a function of the clock, so a frame makes no objects.
 */
export type FlowId = "co2" | "o2" | "food" | "mineral" | "drug" | "slime";
export const FLOWS: readonly { id: FlowId; name: string; formula: string; tone: Rgb }[] = [
  { id: "co2", name: "Углекислый газ", formula: "CO₂", tone: [176, 190, 204] },
  { id: "o2", name: "Кислород", formula: "O₂", tone: [92, 208, 255] },
  { id: "food", name: "Растворённая еда", formula: "DOC", tone: [255, 190, 74] },
  { id: "mineral", name: "Минералы", formula: "NH₄⁺, PO₄³⁻", tone: [120, 230, 110] },
  { id: "drug", name: "Антибиотик", formula: "ABX", tone: [255, 104, 150] },
  { id: "slime", name: "Слизь", formula: "EPS", tone: [196, 164, 255] },
];
const TONE = Object.fromEntries(FLOWS.map((f) => [f.id, f.tone])) as Record<FlowId, Rgb>;
const CLEAN: Rgb = [64, 232, 208];
const PULSE: Rgb = [255, 92, 120];
const WHITE: Rgb = [255, 255, 255];

/** Below this light the drop is dark: the model leaves phototrophs a small rest of their work there, and it is not shown. */
export const DARK = 0.35;
/** Pool units a second (`CellFlow`) from which a flow is worth a picture, and at which it is at its strongest. */
const O2: Span = [5e-6, 6e-5];
const MINERALS: Span = [4e-7, 6e-6];
const DRUG: Span = [1e-6, 2.5e-4];
const SLIME: Span = [1e-7, 8e-7];
const FOOD: Span = [0.04, 0.6];
type Span = readonly [from: number, full: number];
const force = (v: number, [from, full]: Span) => (v < from ? 0 : 0.45 + 0.55 * Math.min(1, v / full));
/** Seconds of the drop after a mouthful in which the food is still seen, and the share after which its waste comes back. */
export const DIGEST_S = 3;
const WASTE_FROM = 0.45;
const SIP_S = 0.4;

export type Doing = "rest" | "ill" | "photo" | "dark" | "clean" | "recycle" | "copper" | "slime" | "digest" | "crumb" | "leech" | "sip" | "feed" | "hunt" | "search";
export const DOING_TEXT: Record<Doing, string> = {
  rest: "Спит — экономит силы",
  ill: "Вирус внутри забирает её силы",
  photo: "Собирает CO₂ и выделяет O₂ на свету",
  dark: "Ждёт света и тихо дышит",
  clean: "Разлагает антибиотик и чистит воду",
  recycle: "Перерабатывает остатки в питание для водорослей",
  copper: "Строит защитную слизь против меди",
  slime: "Строит защитную слизь",
  digest: "Переваривает добычу",
  crumb: "Ест крошки еды",
  leech: "Тянет силы из хозяина",
  sip: "Мирно пьёт сок соседки",
  feed: "Впитывает растворённую еду",
  hunt: "Охотится: высматривает добычу",
  search: "Плавает и ищет еду",
};

type Seen = Pick<World, "time" | "lightPower">;
const asleep = (o: Organism) => o.dormant || o.physio === "dormant" || o.physio === "persister";
const lately = (at: number, time: number, long: number) => at >= 0 && time - at >= 0 && time - at < long;

/** The most telling thing that the cell did in the last step. */
export function doingOf(w: Seen, o: Organism, f: CellFlow): Doing {
  if (o.infection && !o.infection.lysogenic) return "ill";
  if (asleep(o)) return "rest";
  if (f.drug > DRUG[0]) return "clean";
  if (lately(f.ateAt, w.time, DIGEST_S) && f.prey >= 0) return "digest";
  if (f.slime > SLIME[0] && (f.copper > 0 || f.shield)) return "copper";
  if (o.photo >= 0.4) {
    if (w.lightPower < DARK) return "dark";
    if (f.oxygen > O2[0]) return "photo";
  }
  if (lately(f.sipAt, w.time, SIP_S)) return o.latch > 0.5 ? "leech" : "sip";
  if (f.minerals > MINERALS[0]) return "recycle";
  if (f.slime > SLIME[0]) return "slime";
  if (o.hunt > 0.5) return "hunt";
  if (lately(f.ateAt, w.time, 1)) return "crumb";
  return f.food > FOOD[0] ? "feed" : "search";
}

/** The line «Делает прямо сейчас» of the card; null in blood, for a cell that is gone and before the first step. */
export function doingText(w: World, id: number): string | null {
  const o = w.blood ? null : w.find(id);
  const f = w.activity?.read(id);
  return o && f && f.at >= 0 ? DOING_TEXT[doingOf(w, o, f)] : null;
}

const LANES = ["co2In", "o2Out", "foodIn", "mineralOut", "drugIn", "slime", "sipIn", "biteIn", "wasteOut", "o2In", "co2Out", "rest", "ill"] as const;
export type Lane = (typeof LANES)[number];
const LANE = Object.fromEntries(LANES.map((l, i) => [l, i])) as Record<Lane, number>;

/** Fills `goal` with the strength of each flow, 0..1. */
export function lanesOf(w: Seen, o: Organism, f: CellFlow, goal: Float32Array) {
  goal.fill(0);
  if (o.infection && !o.infection.lysogenic) goal[LANE.ill] = Math.min(1, 0.25 + 0.75 * (o.infection.elapsed / Math.max(0.35, o.infection.genome.latent)));
  if (asleep(o)) {
    goal[LANE.rest] = 1;
    return;
  }
  const lit = o.photo >= 0.4 && w.lightPower >= DARK && f.carbon < 0 ? force(f.oxygen, O2) : 0;
  goal[LANE.co2In] = goal[LANE.o2Out] = lit;
  goal[LANE.drugIn] = force(f.drug, DRUG);
  goal[LANE.mineralOut] = force(f.minerals, MINERALS);
  goal[LANE.slime] = force(f.slime, SLIME);
  if (lit === 0) {
    goal[LANE.foodIn] = force(f.food, FOOD);
    // a quiet breath; only the chosen cell shows it
    if (f.oxygen < 0 && f.carbon > 0) goal[LANE.o2In] = goal[LANE.co2Out] = 0.4;
  }
  if (lately(f.sipAt, w.time, SIP_S)) goal[LANE.sipIn] = 1;
  if (lately(f.ateAt, w.time, DIGEST_S) && f.prey >= 0) {
    goal[LANE.biteIn] = 1 - (w.time - f.ateAt) / DIGEST_S;
    if (w.time - f.ateAt > DIGEST_S * WASTE_FROM) goal[LANE.wasteOut] = 0.7;
  }
}

/** Compact equation over a cell in «Наука»; the same in every language. */
const FORMULA: Partial<Record<Doing, FxShape>> = { photo: "f-photo", clean: "f-clean", recycle: "f-recycle", copper: "f-copper", slime: "f-slime", feed: "f-feed" };

type Track = {
  goal: Float32Array;
  now: Float32Array;
  doing: Doing;
  /** Chosen for a rare accent of the overview; near the selected cell. */
  pick: boolean;
  focus: number;
  /** Direction to the neighbour that is drunk from, rad in the plane of the world. */
  from: number;
  /** Eased part of the picture that is shown, 0..1. */
  shown: number;
  /** Looks since the cell was last seen. */
  stale: number;
};
const newTrack = (): Track => ({ goal: new Float32Array(LANES.length), now: new Float32Array(LANES.length), doing: "search", pick: false, focus: 0, from: 0, shown: 0, stale: 0 });

const LOOK_MS = 120;
/** Accents change their owners rarely, so the overview stays quiet. */
const PICK_MS = 2600;
const PICKS = 4;
const NEAR_CELLS = 6;
const NEAR_REACH = 7;
/** All sprites of one frame; the 3D layer keeps room for them. */
export const MAX_FLOW_SPRITES = 480;
/** From here a cell is painted with all its dots. */
const CLOSE = 0.75;
const MOST_FORMULAS = 5;
const PICK_LANES = [LANE.o2Out, LANE.drugIn, LANE.mineralOut, LANE.slime] as const;

/** One sprite, in the radii of the cell. `dx`, `dy` lie in the plane of the drop, `up` is the height over the cell. */
export type PutFlow = (shape: FxShape, dx: number, dy: number, up: number, size: number, tone: Rgb, alpha: number) => void;

const frac = (v: number) => v - Math.floor(v);
const noise = (i: number, salt: number) => frac(Math.sin(i * 127.1 + salt * 311.7) * 43758.5453);

export class LifeFlows {
  on = true;
  /** Equations over the cells, for «Наука». */
  formulas = false;
  private readonly tracks = new Map<number, Track>();
  private readonly spare: Track[] = [];
  private lookedAt = Number.NEGATIVE_INFINITY;
  private pickedAt = Number.NEGATIVE_INFINITY;
  private easedAt = 0;
  private left = 0;
  private words = 0;
  private world: World | null = null;
  private readonly best = new Array<Track | null>(PICKS).fill(null);

  /** The world starts to write down what its cells do. Blood has a picture of its own. */
  watch(w: World) {
    if (!w.blood && !w.activity) w.activity = new ActivityBook();
  }

  clear() {
    for (const t of this.tracks.values()) this.spare.push(t);
    this.tracks.clear();
    this.lookedAt = this.pickedAt = Number.NEGATIVE_INFINITY;
  }

  get size() {
    return this.tracks.size;
  }

  /** Once a frame before the cells are painted. */
  frame(w: World, now: number) {
    this.left = MAX_FLOW_SPRITES;
    this.words = MOST_FORMULAS;
    if (this.world !== w) {
      this.world = w;
      this.clear();
    }
    if (this.on) this.watch(w);
    if (!this.on || w.blood || !w.activity) {
      if (this.tracks.size > 0) this.clear();
      return;
    }
    if (now - this.lookedAt >= LOOK_MS || now < this.lookedAt) {
      this.lookedAt = now;
      this.look(w, now);
    }
    const k = 1 - Math.exp(-Math.min(200, Math.max(0, now - this.easedAt)) / 260);
    this.easedAt = now;
    for (const t of this.tracks.values()) {
      for (let i = 0; i < t.now.length; i++) t.now[i] = t.now[i]! + (t.goal[i]! - t.now[i]!) * k;
      const goal = Math.max(t.focus, t.pick ? 0.5 : 0);
      t.shown += (goal - t.shown) * k;
    }
  }

  private look(w: World, now: number) {
    for (const t of this.tracks.values()) t.stale++;
    const chosen = w.selectedId === null ? null : w.find(w.selectedId);
    let neighbours = NEAR_CELLS;
    for (const o of w.orgs) {
      const f = o.dead ? undefined : w.activity!.read(o.id);
      if (!f || f.at < 0) continue;
      let t = this.tracks.get(o.id);
      if (!t) {
        t = this.spare.pop() ?? newTrack();
        t.now.fill(0);
        t.shown = 0;
        t.pick = false;
        this.tracks.set(o.id, t);
      }
      t.stale = 0;
      t.doing = doingOf(w, o, f);
      lanesOf(w, o, f, t.goal);
      t.focus = o === chosen ? 1 : 0;
      if (chosen && o !== chosen && neighbours > 0 && Math.hypot(o.x - chosen.x, o.y - chosen.y) < chosen.radius * NEAR_REACH) {
        neighbours--;
        t.focus = 0.8;
      }
      if (t.goal[LANE.sipIn]! > 0) {
        const giver = w.find(f.giver);
        if (giver) t.from = Math.atan2(giver.y - o.y, giver.x - o.x);
      }
    }
    for (const [id, t] of this.tracks)
      if (t.stale > 0) {
        this.tracks.delete(id);
        this.spare.push(t);
      }
    if (now - this.pickedAt >= PICK_MS || now < this.pickedAt) {
      this.pickedAt = now;
      this.pick(Math.floor(now / PICK_MS));
    }
  }

  /** A few of the busiest cells of each kind of work get an accent in the overview; the turn goes round among them. */
  private pick(turn: number) {
    for (const t of this.tracks.values()) t.pick = false;
    for (const lane of PICK_LANES) {
      this.best.fill(null);
      const score = (id: number, t: Track) => t.goal[lane]! * (0.6 + 0.4 * noise(id, turn));
      const marks = [0, 0, 0, 0];
      for (const [id, t] of this.tracks) {
        if (t.goal[lane]! <= 0) continue;
        const s = score(id, t);
        for (let i = 0; i < PICKS; i++) {
          if (s <= marks[i]!) continue;
          marks.splice(i, 0, s);
          marks.length = PICKS;
          this.best.splice(i, 0, t);
          this.best.length = PICKS;
          break;
        }
      }
      for (const t of this.best) if (t) t.pick = true;
    }
  }

  // the cell that is being painted; kept here so that a frame makes no closures
  private put: PutFlow = () => {};
  private track: Track = newTrack();
  private cell = 0;
  private k = 0;
  private unit = 0;
  private clock = 0;

  private sprite(shape: FxShape, dx: number, dy: number, up: number, size: number, tone: Rgb, alpha: number) {
    if (alpha < 0.02 || this.left <= 0) return;
    this.left--;
    this.put(shape, dx, dy, up, size, tone, alpha);
  }

  /** Dots of one flow. `narrow`: they come from this side only, not from all around. */
  private dots(l: Lane, shape: FxShape, tone: Rgb, period: number, inward: boolean, scale: number, most: number, narrow?: number) {
    const s = this.track.now[LANE[l]]!;
    if (s < 0.05) return;
    const n = this.k > CLOSE ? most : 1;
    const size = Math.min(1, Math.max(0.5 * scale, 8 * scale * this.unit));
    const salt = LANE[l];
    for (let i = 0; i < n; i++) {
      const run = this.clock / period + noise(this.cell, salt) + i / n;
      const u = frac(run);
      const round = Math.floor(run);
      // each round starts at another side of the cell
      const a = narrow !== undefined ? narrow + (noise(this.cell + i, round) - 0.5) * 0.5 : (noise(this.cell + i * 7, round + salt * 13) + i / n) * Math.PI * 2 + (inward ? u * 0.7 : -u * 0.4);
      const far = inward ? 2.9 - 2.05 * u * (2 - u) : 0.95 + 1.95 * u;
      // what is taken in melts at the skin
      const fade = Math.sin(Math.PI * u) ** 0.7;
      this.sprite(shape, Math.cos(a) * far, Math.sin(a) * far, inward ? 0.5 * (1 - u) : 0.2 + 1.3 * u, size * (inward ? 1.1 - 0.5 * u : 0.7 + 0.45 * u), tone, this.k * s * fade * 0.95);
    }
  }

  /**
   * The flows of one cell. `detail`: how close the picture is, 0..1; `unit`: one screen pixel in radii of the cell; `clock`: ms, it
   * stands while the drop stands.
   */
  paint(id: number, detail: number, unit: number, clock: number, put: PutFlow) {
    const t = this.tracks.get(id);
    if (!t) return;
    const k = Math.max(detail, t.shown);
    if (k < 0.03) return;
    this.put = put;
    this.track = t;
    this.cell = id;
    this.k = k;
    this.unit = unit;
    this.clock = clock;
    const close = k > CLOSE;
    const beat = Math.sin(clock * 0.003 + id);
    // glow of the water that is being cleaned, and the rim of slime
    const clean = t.now[LANE.drugIn]!;
    if (clean > 0.05) this.sprite("cloud", 0, 0, 0, 4.6 + 0.3 * beat, CLEAN, k * clean * 0.55);
    const slime = t.now[LANE.slime]!;
    if (slime > 0.05) {
      const grow = frac(clock / 3600 + noise(id, 3));
      this.sprite("cloud", 0, 0, 0, 3.9 + 0.2 * beat, TONE.slime, k * slime * 0.38);
      this.sprite("ring", 0, 0, 0, 2.5 + 1.2 * grow, TONE.slime, k * slime * 0.75 * Math.sin(Math.PI * grow));
    }
    const ill = t.now[LANE.ill]!;
    if (ill > 0.05) {
      // the nearer the burst, the wider the pulse
      this.sprite("ring", 0, 0, 0, 2.2 + (0.6 + 1.2 * ill) * frac(clock / 1100 + noise(id, 5)), PULSE, k * ill * (1 - frac(clock / 1100 + noise(id, 5))) * 0.9);
      if (close) this.sprite("cloud", 0, 0, 0, 2.6 + 0.5 * ill * beat, PULSE, k * ill * 0.3);
    }
    this.dots("co2In", "mote", TONE.co2, 2300, true, 1, 3);
    this.dots("o2Out", "bubble", TONE.o2, 2600, false, 1.15, 3);
    this.dots("drugIn", "tablet", TONE.drug, 2100, true, 1.25, 4);
    this.dots("mineralOut", "shard", TONE.mineral, 2700, false, 1.1, 3);
    this.dots("sipIn", "mote", TONE.food, 900, true, 0.9, 4, t.from);
    this.dots("wasteOut", "shard", TONE.mineral, 1900, false, 0.9, 2);
    if (close || t.now[LANE.mineralOut]! > 0.05) this.dots("foodIn", "mote", TONE.food, 2400, true, 0.95, 3);
    if (t.focus === 1) {
      this.dots("o2In", "bubble", TONE.o2, 3800, true, 0.7, 1);
      this.dots("co2Out", "mote", TONE.co2, 3800, false, 0.7, 1);
    }
    const bite = t.now[LANE.biteIn]!;
    if (bite > 0.05 && close) this.sprite("bubble", 0, 0, 0.3, 0.95 * (0.35 + 0.65 * bite), TONE.food, k * Math.min(1, bite * 1.6) * 0.9);
    const rest = t.now[LANE.rest]!;
    if (rest > 0.05 && close) this.sprite("sleep", 0.95, -1.05 - 0.08 * beat, 1.1, Math.min(1.1, Math.max(0.6, 13 * unit)), WHITE, k * rest * 0.85);
    const word = this.formulas && close && t.focus > 0 && this.words > 0 ? FORMULA[t.doing] : undefined;
    if (word) {
      this.words--;
      this.sprite(word, 0, -2.1, 2.1, Math.min(9, Math.max(3, 76 * unit)), WHITE, k);
    }
  }
}

/** The one of the drop on the screen. */
export const lifeFlows = new LifeFlows();

const KEY = { easy: "kaplya-flows", science: "kaplya-flows-science" } as const;
export type FlowMode = keyof typeof KEY;
type Store = Pick<Storage, "getItem" | "setItem">;
/** Shown from the start in «Чайник»; in «Наука» it is a layer that the person turns on. */
export function loadFlows(store: Store, mode: FlowMode): boolean {
  try {
    const kept = store.getItem(KEY[mode]);
    return kept === null ? mode === "easy" : kept === "1";
  } catch {
    return mode === "easy";
  }
}
export function saveFlows(store: Store, mode: FlowMode, on: boolean) {
  try {
    store.setItem(KEY[mode], on ? "1" : "0");
  } catch {
    // private mode: the choice lives until the page is closed
  }
}
