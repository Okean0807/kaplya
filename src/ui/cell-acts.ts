import { isForeign } from "../sim/blood/blood.ts";
import { poolCarbon } from "../sim/chemistry/environment.ts";
import { reserveReadiness } from "../sim/physiology/model.ts";
import { isBloodForm } from "../sim/world/species22.ts";
import type { Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";

/**
 * What the cells do to each other, for the flat picture: a division, a bite, a blow of a killer, a burst, and the bonds
 * that last. All of it is read from the state of the drop by comparing two looks. Nothing here writes to World and no
 * random numbers are used; the clock is the one of the page.
 */
export type ActKind = "birth" | "bite" | "hit" | "burst" | "swallow";
/** `a` acts, `b` is acted on; the places are kept too, because one of the two may be gone. */
export type Act = { kind: ActKind; a: number; b: number; ax: number; ay: number; x: number; y: number; r: number; hue: number; at: number; /** The swallowed cell as it was; its look only. */ who?: Organism };
/** `reach`: a process toward the prey; `eat`: the prey is in the mouth; `drain`: a parasite on its host; `share`: exchange of food or genes; `attack`: a killer holds its target. */
export type BondKind = "attack" | "drain" | "share" | "reach" | "eat";
/** `ends`: fixed places instead of cells, for a bridge of genes that the model keeps by its ends. */
export type Bond = { kind: BondKind; a: number; b: number; hue: number; ends?: readonly [{ x: number; y: number; r: number }, { x: number; y: number; r: number }] };

/** Everything on the screen at once, events and bonds together. */
export const MAX_ACTS = 40;
export const ACT_MS: Record<ActKind, number> = { birth: 1100, bite: 620, hit: 520, burst: 1000, swallow: 2800 };
export const LOOK_MS = 100;
/** In a crowd everybody bites: more flashes than this would hide the births and the bonds. */
export const MAX_BITES = 14;

type Trace = { x: number; y: number; r: number; hue: number; wound: number; ill: boolean; load: number; energy: number; who: Organism };

/** A cell that dies in a mouth has nothing left; one that the person takes away or bursts still has. */
const SPENT = 16;

const isIll = (w: World, o: Organism): boolean => (o.infection !== null && !o.lysogenic) || (w.blood !== null && (w.blood.adaptive.infected.has(o.id) || w.blood.disease.parasites.has(o.id)));
const eats = (o: Organism) => o.form === "macrophage" || o.form === "neutrophil";
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Cells by squares of the plane, built once a look. */
class Squares {
  private readonly map = new Map<number, Organism[]>();
  private static readonly SIDE = 48;
  constructor(orgs: readonly Organism[]) {
    for (const o of orgs) {
      if (o.dead) continue;
      const k = Squares.key(Math.floor(o.x / Squares.SIDE), Math.floor(o.y / Squares.SIDE));
      const list = this.map.get(k);
      if (list) list.push(o);
      else this.map.set(k, [o]);
    }
  }
  private static key(i: number, j: number) {
    return i * 4096 + j;
  }
  each(at: { x: number; y: number }, reach: number, visit: (o: Organism, d: number) => void) {
    const s = Squares.SIDE;
    for (let i = Math.floor((at.x - reach) / s); i <= Math.floor((at.x + reach) / s); i++) {
      for (let j = Math.floor((at.y - reach) / s); j <= Math.floor((at.y + reach) / s); j++) {
        for (const o of this.map.get(Squares.key(i, j)) ?? []) {
          const d = gap(o, at);
          if (d <= reach) visit(o, d);
        }
      }
    }
  }
  nearest(at: { x: number; y: number }, reach: number, fits: (o: Organism, d: number) => boolean): Organism | null {
    let best: Organism | null = null;
    let bestD = Infinity;
    this.each(at, reach, (o, d) => {
      if (d < bestD && fits(o, d)) {
        best = o;
        bestD = d;
      }
    });
    return best;
  }
}

/** How close a cell is to dividing, 0..1; the last gate that is still shut decides. A mirror of `reproduce`, reads only. */
export function ripeness(o: Organism, neighbors: number, producers: number): number {
  const from = (ratio: number, start: number) => Math.min(1, Math.max(0, (ratio - start) / (1 - start)));
  if (o.dormant || (o.phys?.damage ?? 0) > 1) return 0;
  if (isBloodForm(o.form)) return o.form === "bacterium" || o.form === "candida" || o.form === "blast" ? (o.energy > 8 ? from(o.reduced / Math.max(1e-12, o.structuralC), 0.7) : 0) : 0;
  if (o.physio === "persister" || o.nutrientStress > 0.85) return 0;
  const onHost = o.host >= 0;
  const scarce = producers < 48 && o.photo >= 0.5;
  const latch = o.latch > 0.55;
  if (!onHost && neighbors > (latch ? 12 : 7) + (scarce ? 5 : 0)) return 0;
  const energy = (24 + o.size * 12 + (onHost ? Math.min(3, neighbors) : neighbors) * 4.5) * (scarce ? 0.55 : 1) * (latch ? (onHost ? 0.8 : 1.12) : 1);
  const body = Math.max(1e-12, o.structuralC);
  return Math.min(
    from(o.energy / energy, 0.75),
    from(o.age / (latch ? 6.5 : 5.5), 0.8),
    from(o.structuralC / Math.max(1e-12, poolCarbon(o.biomass) * 0.95), 0.9),
    from(reserveReadiness(o.reduced, o.reducedN, o.reducedP, body) / (o.genes?.mode === "fission" ? 0.46 : 0.34), 0.7),
  );
}

export class CellActs {
  acts: Act[] = [];
  bonds: Bond[] = [];
  /** Cells on the way to a division, 0..1. */
  readonly ripe = new Map<number, number>();
  private traces = new Map<number, Trace>();
  /** Who eats whom: prey, then eater. */
  private readonly mouths = new Map<number, number>();
  private lastId = -1;
  private time = Number.NEGATIVE_INFINITY;
  private blood = false;
  private lookedAt = Number.NEGATIVE_INFINITY;

  clear() {
    this.acts = [];
    this.bonds = [];
    this.ripe.clear();
    this.traces.clear();
    this.mouths.clear();
    this.lastId = -1;
    this.time = Number.NEGATIVE_INFINITY;
    this.lookedAt = Number.NEGATIVE_INFINITY;
  }

  /** True while an event is on the screen. */
  busy(now: number): boolean {
    return this.acts.some((e) => now - e.at < ACT_MS[e.kind]);
  }

  /** Call every frame; it looks at the drop ten times a second. */
  look(w: World, now: number) {
    if (now - this.lookedAt < LOOK_MS && now >= this.lookedAt) return;
    this.lookedAt = now;
    this.acts = this.acts.filter((e) => now - e.at < ACT_MS[e.kind] && now >= e.at);
    const known = this.lastId >= 0 && w.time >= this.time && this.blood === (w.blood !== null);
    if (!known) {
      this.acts = [];
      this.mouths.clear();
    }
    const squares = new Squares(w.orgs);
    const next = new Map<number, Trace>();
    let lastId = -1;
    this.ripe.clear();
    const full = w.living() >= w.birthCap;
    const bonds: Record<BondKind, Bond[]> = { attack: [], drain: [], share: [], reach: [], eat: [] };

    for (const o of w.orgs) {
      if (o.dead) continue;
      lastId = Math.max(lastId, o.id);
      const load = w.blood?.load.get(o.id) ?? 0;
      next.set(o.id, { x: o.x, y: o.y, r: o.radius, hue: o.hue, wound: o.wound, ill: isIll(w, o), load, energy: o.energy, who: o });
      if (known) this.events(w, o, load, squares, now);
      const eater = this.mouths.has(o.id) ? w.find(this.mouths.get(o.id)!) : undefined;
      if (eater && !eater.dead && o.wound > 0 && gap(eater, o) < (eater.radius + o.radius) * 1.3) bonds.eat.push({ kind: "eat", a: eater.id, b: o.id, hue: eater.hue });
      else if (this.mouths.has(o.id)) this.mouths.delete(o.id);
      this.bondsOf(w, o, squares, bonds);
      if (full) continue;
      let near = -1;
      squares.each(o, 42, () => near++);
      const k = ripeness(o, near, w.producers);
      if (k > 0.02) this.ripe.set(o.id, k);
    }
    for (const p of w.pili) bonds.share.unshift({ kind: "share", a: -1, b: -1, hue: p.hue, ends: [{ x: p.x1, y: p.y1, r: 0 }, { x: p.x2, y: p.y2, r: 0 }] });
    if (known) for (const [id, t] of this.traces) if (!next.has(id)) this.gone(w, id, t, squares, now);
    this.traces = next;
    this.lastId = lastId;
    this.time = w.time;
    this.blood = w.blood !== null;
    // the events come first, then the bonds, the rare kinds before the usual ones
    this.bonds = [...bonds.attack, ...bonds.eat, ...bonds.drain, ...bonds.share, ...bonds.reach.filter((b) => !bonds.eat.some((e) => e.a === b.a))].slice(0, Math.max(0, MAX_ACTS - this.acts.length));
  }

  private add(act: Act) {
    if (act.kind === "bite" && this.acts.reduce((n, e) => n + Number(e.kind === "bite"), 0) >= MAX_BITES) return;
    if (this.acts.length >= MAX_ACTS) {
      // a birth or a burst may take the place of an old bite, never the other way round
      const old = act.kind === "bite" || act.kind === "hit" ? -1 : this.acts.findIndex((e) => e.kind === "bite" || e.kind === "hit");
      if (old < 0) return;
      this.acts.splice(old, 1);
    }
    this.acts.push(act);
  }

  private events(w: World, o: Organism, load: number, squares: Squares, now: number) {
    const before = this.traces.get(o.id);
    if (!before) {
      if (o.id <= this.lastId) return;
      const parent = o.parentId >= 0 ? w.find(o.parentId) : isBloodForm(o.form) ? squares.nearest(o, o.radius * 2 + 16, (n) => n.id !== o.id && n.form === o.form && n.lineage === o.lineage && n.id < o.id && this.traces.has(n.id)) : null;
      if (parent && gap(parent, o) < 90) this.add({ kind: "birth", a: parent.id, b: o.id, ax: parent.x, ay: parent.y, x: o.x, y: o.y, r: Math.max(o.radius, parent.radius), hue: o.hue, at: now });
      return;
    }
    // every mouthful sets the wound of the prey anew
    if (o.wound > before.wound + 0.03 && o.wound > 1) {
      const eater = squares.nearest(o, o.radius + 40, (n, d) => n.id !== o.id && d < (n.radius + o.radius) * 1.25 && (n.focus === o.id || n.sated > 0.2 || n.venom > 0.6));
      if (eater) this.mouths.set(o.id, eater.id);
      if (eater) this.add({ kind: "bite", a: eater.id, b: o.id, ax: eater.x, ay: eater.y, x: o.x, y: o.y, r: o.radius, hue: o.hue, at: now });
    }
    if (load > before.load + 0.5) {
      const prey = this.eaten(o, w);
      this.add({ kind: "bite", a: o.id, b: prey?.id ?? -1, ax: o.x, ay: o.y, x: prey?.x ?? o.x, y: prey?.y ?? o.y, r: prey?.r ?? o.radius, hue: prey?.hue ?? o.hue, at: now });
      if (prey) this.add({ kind: "swallow", a: o.id, b: prey.id, ax: o.x, ay: o.y, x: prey.x, y: prey.y, r: prey.r, hue: prey.hue, at: now, who: prey.who });
    }
  }

  /** The cell that a phagocyte has just taken in: it was beside it at the last look and it is no more. */
  private eaten(o: Organism, w: World): (Trace & { id: number }) | null {
    let best: (Trace & { id: number }) | null = null;
    let bestD = o.radius * 2 + 24;
    const alive = new Set(w.orgs.filter((n) => !n.dead).map((n) => n.id));
    for (const [id, t] of this.traces) {
      const d = gap(t, o);
      if (d < bestD && !alive.has(id)) {
        best = { ...t, id };
        bestD = d;
      }
    }
    return best;
  }

  private gone(w: World, id: number, t: Trace, squares: Squares, now: number) {
    if (this.acts.some((e) => e.kind === "bite" && e.b === id && e.at === now)) return;
    const mouth = this.mouths.get(id);
    this.mouths.delete(id);
    const eater = mouth === undefined ? undefined : w.find(mouth);
    if (eater && !eater.dead && t.energy < SPENT) this.add({ kind: "swallow", a: eater.id, b: id, ax: eater.x, ay: eater.y, x: t.x, y: t.y, r: t.r, hue: t.hue, at: now, who: t.who });
    const killer = w.blood ? squares.nearest(t, t.r + 40, (n, d) => n.form === "killer" && d < n.radius + t.r + 14) : null;
    if (!t.ill && !killer) return;
    if (killer) this.add({ kind: "hit", a: killer.id, b: id, ax: killer.x, ay: killer.y, x: t.x, y: t.y, r: t.r, hue: t.hue, at: now });
    this.add({ kind: "burst", a: id, b: -1, ax: t.x, ay: t.y, x: t.x, y: t.y, r: t.r, hue: t.hue, at: now });
  }

  private bondsOf(w: World, o: Organism, squares: Squares, out: Record<BondKind, Bond[]>) {
    const add = (kind: BondKind, b: Organism) => out[kind].push({ kind, a: o.id, b: b.id, hue: o.hue });
    if (o.dormant) return;
    const blood = w.blood;
    if (blood) {
      if (eats(o)) {
        const prey = squares.nearest(o, o.radius + 34, (n) => isForeign(n));
        if (prey) add("reach", prey);
      } else if (o.form === "killer") {
        const engineered = blood.leukemia.carT > 0 || blood.clinic?.cart.has(o.id) === true;
        const target = squares.nearest(o, o.radius + 40, (n, d) => {
          if (n.id === o.id || d > o.radius + n.radius + 12) return false;
          const virus = blood.adaptive.infected.get(n.id);
          return (virus !== undefined && !virus.hidden) || (engineered && (blood.leukemia.blasts.get(n.id)?.marker ?? 0) > 0);
        });
        if (target) add("attack", target);
      }
      return;
    }
    if (o.host >= 0) {
      const host = w.find(o.host);
      if (host) add("drain", host);
      return;
    }
    if (o.focus >= 0 && Math.max(o.hunt, o.graze, o.venom) > 0.4) {
      const prey = w.find(o.focus);
      if (prey && gap(prey, o) < (o.radius + prey.radius) * 1.15 + 16) add("reach", prey);
    }
    if (o.sip >= 0.45 && o.photo <= 0.48) {
      const host = squares.nearest(o, (o.radius + 20) * 1.15, (n, d) => n.id !== o.id && n.photo >= 0.45 && n.energy >= 16 && d <= (n.radius + o.radius) * 1.15);
      if (host) add("share", host);
    }
  }
}

/** One for the page, like `dropFx`. */
export const cellActs = new CellActs();
