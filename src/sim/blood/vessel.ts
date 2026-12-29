import { bindSimRng, simRandom } from "../physics/rng.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import type { World } from "../world.ts";
import { addBloodCell, oxygenLoad, releaseCytokine, type BloodState } from "./blood.ts";
import { newClinic, type Clinic } from "./clinic.ts";

/**
 * Stage B2, «the vessel and the donor»: a small tear of the vessel wall (A068) and a transfusion that knows the ABO
 * groups (A069, A070). A teaching toy, not medical advice. `BloodState.wound` and `BloodState.groups` exist only after
 * the person has used these tools; a drop without them runs, and is saved, bit for bit as before.
 * Matter that enters through a tear (bacteria, platelets) is written in the books like any other arrival.
 */
export const BLOOD_GROUPS = ["O", "A", "B", "AB"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];
/** Red cells of these groups may be given to a recipient of the key (ABO only; the Rh factor is not modelled). */
export const ACCEPTS: Record<BloodGroup, readonly BloodGroup[]> = { O: ["O"], A: ["A", "O"], B: ["B", "O"], AB: ["AB", "A", "B", "O"] };
export const compatible = (recipient: BloodGroup, donor: BloodGroup) => ACCEPTS[recipient].includes(donor);

/** Where a tear can be made: the outer part of the drop. It is kept as an angle, so it rides the moving edge. */
export const TEAR = { from: 0.6, max: 3, apart: 0.4, inset: 14 } as const;
/**
 * A068. Platelets come from the bloodstream one by one while the tear is open and crawl to it; at the tear they are tied
 * with threads of fibrin, and the more of them sit there, the faster it closes. Germs of the outside slip in meanwhile.
 */
export const PLUG = { call: 0.9, need: 5, seconds: 14, most: 12, speed: 90, reach: 46, germEvery: 2.5, germs: 8, fade: 6 } as const;
/**
 * A069: donor cells of a wrong group stick together and carry no oxygen; they pull in cells of the drop that pass by.
 * The ceilings keep the drop smooth.
 */
export const CLUMP = { most: 8, size: 8, trapped: 2, reach: 110, pull: 34, signal: 0.012, engulf: 0.017, apart: 0.95 } as const;

export type Wound = {
  /** Angle on the edge. */
  a: number;
  /** 0 open .. 1 closed. */
  seal: number;
  /** Seconds since it closed; a closed tear fades and is gone. */
  healed: number;
  /** Seconds until the next platelet is called, and until the next germ may slip in. */
  call: number;
  germIn: number;
  /** Germs that have come in through this tear. */
  germs: number;
};
export type WoundState = { wounds: Wound[]; germsIn: number };

export type GroupState = {
  /** The group of the drop. */
  own: BloodGroup;
  /** Donor cells of a wrong group, and cells of the drop caught by them: id to the clump (0: not yet in one). */
  stuck: Map<number, number>;
  /** Those of `stuck` that are donor cells; the others were caught. */
  foreign: Set<number>;
  /** Red cells of the drop before the first transfusion that knew the groups: the measure of the oxygen reading. */
  before: number;
  /** Transfusions of a wrong group. */
  reactions: number;
};
export type GroupPack = { own: BloodGroup; stuck: [number, number][]; foreign: number[]; before: number; reactions: number };

export const packWound = (s: WoundState): WoundState => ({ wounds: s.wounds.map((w) => ({ ...w })), germsIn: s.germsIn });

const num = (v: unknown, or = 0) => (typeof v === "number" && Number.isFinite(v) ? v : or);

export function unpackWound(raw: Partial<WoundState>): WoundState {
  const wounds = Array.isArray(raw.wounds) ? raw.wounds : [];
  return {
    wounds: wounds.slice(0, TEAR.max).map((w) => ({ a: num(w.a), seal: num(w.seal), healed: num(w.healed), call: num(w.call), germIn: num(w.germIn), germs: num(w.germs) })),
    germsIn: num(raw.germsIn),
  };
}

export const packGroups = (g: GroupState): GroupPack => ({ own: g.own, stuck: [...g.stuck], foreign: [...g.foreign], before: g.before, reactions: g.reactions });

export function unpackGroups(raw: Partial<GroupPack>): GroupState {
  return {
    own: BLOOD_GROUPS.includes(raw.own as BloodGroup) ? (raw.own as BloodGroup) : "O",
    stuck: new Map(Array.isArray(raw.stuck) ? raw.stuck : []),
    foreign: new Set(Array.isArray(raw.foreign) ? raw.foreign : []),
    before: num(raw.before),
    reactions: num(raw.reactions),
  };
}

// ---------------------------------------------------------------- the tear

/** Where the tear stands now: a little inside the edge, which moves. */
export function woundPoint(w: World, a: number) {
  const r = w.membraneRadius(a) - TEAR.inset;
  return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r };
}

const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** A tear where the edge was touched. False away from the edge, next to another tear, or when there are enough. */
export function tear(w: World, x: number, y: number, stroke = false): boolean {
  const b = w.blood;
  if (!b || stroke || !Number.isFinite(x) || !Number.isFinite(y) || !w.contains(x, y, 0)) return false;
  const a = Math.atan2(y - CY, x - CX);
  if (Math.hypot(x - CX, y - CY) < w.membraneRadius(a) * TEAR.from) return false;
  const open = b.wound?.wounds.filter((o) => o.seal < 1) ?? [];
  if (open.length >= TEAR.max || open.some((o) => turn(o.a, a) < TEAR.apart)) return false;
  const s = (b.wound ??= { wounds: [], germsIn: 0 });
  if (s.wounds.length >= TEAR.max) s.wounds.shift();
  s.wounds.push({ a, seal: 0, healed: 0, call: 0, germIn: PLUG.germEvery, germs: 0 });
  // the plug is made of fibrin, whose threads live with the rest of the sandbox
  b.clinic ??= newClinic();
  return true;
}

export const openWounds = (b: BloodState) => b.wound?.wounds.filter((o) => o.seal < 1).length ?? 0;

function join(c: Clinic, p: Organism, q: Organism, most: number) {
  if (c.threads.length >= most || c.threads.some((t) => (t.a === p.id && t.b === q.id) || (t.a === q.id && t.b === p.id))) return;
  c.threads.push({ a: p.id, b: q.id, rest: p.radius + q.radius + 6, kind: "fibrin" });
}

function stepWounds(w: World, b: BloodState, cells: readonly Organism[], dt: number) {
  const s = b.wound;
  const c = b.clinic;
  if (!s || !c) return;
  const platelets = cells.filter((o) => o.form === "platelet");
  const taken = new Set<number>();
  for (const wound of s.wounds) {
    if (wound.seal >= 1) {
      wound.healed += dt;
      continue;
    }
    const at = woundPoint(w, wound.a);
    // platelets crawl to the tear; the ones that have arrived are the plug
    const plug: Organism[] = [];
    for (const o of platelets) {
      if (taken.has(o.id) || plug.length >= PLUG.most) continue;
      taken.add(o.id);
      const dx = at.x - o.x;
      const dy = at.y - o.y;
      const d = Math.hypot(dx, dy);
      if (d < PLUG.reach) {
        plug.push(o);
        continue;
      }
      const go = Math.min(PLUG.speed * dt, d - PLUG.reach * 0.5);
      o.x += (dx / d) * go;
      o.y += (dy / d) * go;
      w.contain(o);
    }
    for (let i = 1; i < plug.length; i++) join(c, plug[i - 1]!, plug[i]!, 150);
    if (plug.length >= 3) join(c, plug[plug.length - 1]!, plug[0]!, 150);
    wound.seal = Math.min(1, wound.seal + (Math.min(plug.length, PLUG.need) / PLUG.need) * (dt / PLUG.seconds));
    // what comes through the tear does not wait for the influx of the run: the tear is its own door
    if (wound.seal >= 1) continue;
    wound.call -= dt;
    if (wound.call <= 0 && plug.length < PLUG.need + 2 && platelets.length < PLUG.most * TEAR.max) {
      wound.call = PLUG.call;
      // one arrives from inside the drop, a way off the tear
      const r = w.membraneRadius(wound.a) * 0.55;
      const off = wound.a + (simRandom() - 0.5) * 1.4;
      addBloodCell(w, "platelet", CX + Math.cos(off) * r, CY + Math.sin(off) * r);
    }
    wound.germIn -= dt * (1 - wound.seal);
    if (wound.germIn <= 0 && wound.germs < PLUG.germs) {
      wound.germIn = PLUG.germEvery;
      const germ = addBloodCell(w, "bacterium", at.x + (simRandom() - 0.5) * 24, at.y + (simRandom() - 0.5) * 24);
      if (germ) {
        germ.angle = germ.wander = wound.a + Math.PI + (simRandom() - 0.5);
        wound.germs++;
        s.germsIn++;
        b.disease.active = true;
      }
    }
  }
  s.wounds = s.wounds.filter((o) => o.seal < 1 || o.healed < PLUG.fade);
  if (s.wounds.length === 0) b.wound = undefined;
}

// ---------------------------------------------------------------- the donor

/**
 * The group of this drop. Until a tool that knows the groups is used nothing is kept; the group is then read from the
 * state of the model's own dice (which are not thrown) and stays with the drop and its save.
 */
export function groupsOf(w: World, b: BloodState): GroupState {
  return (b.groups ??= {
    own: BLOOD_GROUPS[(w.rng.state >>> 7) % BLOOD_GROUPS.length]!,
    stuck: new Map(),
    foreign: new Set(),
    before: w.orgs.filter((o) => !o.dead && o.form === "erythrocyte").length,
    reactions: 0,
  });
}

/** The person takes the transfusion in hand: the drop gets its group. */
export function typeDrop(w: World): BloodGroup | null {
  const b = w.blood;
  if (!b) return null;
  bindSimRng(w.rng);
  return groupsOf(w, b).own;
}

/** Red cells of a donor have arrived. Those of a wrong group are marked, and the first of them begin to clump. */
export function receive(w: World, b: BloodState, donor: BloodGroup, cells: readonly Organism[]) {
  const g = groupsOf(w, b);
  if (compatible(g.own, donor)) return;
  g.reactions++;
  for (const o of cells) {
    g.stuck.set(o.id, 0);
    g.foreign.add(o.id);
  }
  gather(g, cells);
}

export const isStuck = (b: BloodState, id: number) => b.groups !== undefined && b.groups.stuck.has(id);
/** A phagocyte takes a clumped cell for something to clear, though it is a red cell. */
export const clumpedCell = (b: BloodState, o: Organism) => !o.dead && isStuck(b, o.id);

function sizes(g: GroupState) {
  const n = new Map<number, number>();
  for (const clump of g.stuck.values()) if (clump > 0) n.set(clump, (n.get(clump) ?? 0) + 1);
  return n;
}

/** Loose donor cells join the nearest clump with room, or start one. */
function gather(g: GroupState, cells: readonly Organism[]) {
  const size = sizes(g);
  const at = new Map<number, { x: number; y: number; n: number }>();
  for (const o of cells) {
    const k = g.stuck.get(o.id);
    if (!k) continue;
    const p = at.get(k) ?? { x: 0, y: 0, n: 0 };
    p.x += o.x;
    p.y += o.y;
    p.n++;
    at.set(k, p);
  }
  for (const o of cells) {
    if (o.dead || g.stuck.get(o.id) !== 0) continue;
    let best = 0;
    let bestD = Infinity;
    for (const [k, p] of at) {
      if ((size.get(k) ?? 0) >= CLUMP.size) continue;
      const d = Math.hypot(p.x / p.n - o.x, p.y / p.n - o.y);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if ((best === 0 || bestD > CLUMP.reach) && size.size < CLUMP.most) {
      let free = 1;
      while (size.has(free)) free++;
      best = free;
    }
    if (best === 0) continue;
    g.stuck.set(o.id, best);
    size.set(best, (size.get(best) ?? 0) + 1);
    const p = at.get(best) ?? { x: 0, y: 0, n: 0 };
    p.x += o.x;
    p.y += o.y;
    p.n++;
    at.set(best, p);
  }
}

function stepClumps(w: World, b: BloodState, cells: readonly Organism[], dt: number) {
  const g = b.groups;
  if (!g || g.stuck.size === 0) return;
  const alive = new Set<number>();
  for (const o of cells) alive.add(o.id);
  for (const id of g.stuck.keys())
    if (!alive.has(id)) {
      g.stuck.delete(id);
      g.foreign.delete(id);
    }
  const red = cells.filter((o) => o.form === "erythrocyte");
  gather(g, red);
  const clumps = new Map<number, Organism[]>();
  for (const o of red) {
    const k = g.stuck.get(o.id);
    if (!k) continue;
    const list = clumps.get(k);
    if (list) list.push(o);
    else clumps.set(k, [o]);
  }
  // cells of the drop that pass by are caught, a few for every donor cell
  let caught = g.stuck.size - g.foreign.size;
  const room = g.foreign.size * CLUMP.trapped;
  for (const [k, list] of clumps) {
    const x = list.reduce((n, o) => n + o.x, 0) / list.length;
    const y = list.reduce((n, o) => n + o.y, 0) / list.length;
    for (const o of red) {
      if (caught >= room || list.length >= CLUMP.size) break;
      if (g.stuck.has(o.id) || Math.hypot(o.x - x, o.y - y) > CLUMP.reach || simRandom() > 2 * dt) continue;
      g.stuck.set(o.id, k);
      list.push(o);
      caught++;
    }
    // the clump holds together and leaks signal of alarm from the reserve of its cells
    for (const o of list) {
      const dx = x - o.x;
      const dy = y - o.y;
      const d = Math.hypot(dx, dy);
      if (d > o.radius * 1.6) {
        const go = Math.min(CLUMP.pull * dt, d - o.radius * 1.6);
        o.x += (dx / d) * go;
        o.y += (dy / d) * go;
        w.contain(o);
      }
      releaseCytokine(w, o, b, o.reduced * CLUMP.signal * dt);
    }
    // and its cells lie side by side, not on top of each other
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const p = list[i]!;
        const q = list[j]!;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = Math.hypot(dx, dy);
        const apart = (p.radius + q.radius) * CLUMP.apart;
        if (d >= apart) continue;
        const ux = d > 1e-6 ? dx / d : Math.cos(q.id);
        const uy = d > 1e-6 ? dy / d : Math.sin(q.id);
        const half = (apart - d) / 2;
        p.x -= ux * half;
        p.y -= uy * half;
        q.x += ux * half;
        q.y += uy * half;
        w.contain(p);
        w.contain(q);
      }
  }
}

/** After the sandbox and before the adaptive part of a step. */
export function tickVessel(w: World, b: BloodState, dt: number) {
  if (!b.wound && !b.groups?.stuck.size) return;
  const cells = w.orgs.filter((o) => !o.dead);
  stepWounds(w, b, cells, dt);
  stepClumps(w, b, cells, dt);
}

/**
 * The reading «oxygen in working red cells»: what the red cells that are not stuck hold, against what the red cells of
 * the drop before the transfusion would hold at the free oxygen there is now. Read only. Null until the groups are used.
 */
export function workingOxygen(w: World): number | null {
  const b = w.blood;
  const g = b?.groups;
  if (!b || !g || g.before <= 0) return null;
  const full = g.before * oxygenLoad(w, w.chemicals.oxygen.mean());
  if (full <= 0) return 0;
  let held = 0;
  for (const [id, o2] of b.bound) if (!g.stuck.has(id)) held += o2;
  return held / full;
}
