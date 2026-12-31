/**
 * Descendants of the favourites, seen by the interface alone. A cell that comes from a division names its mother (`parentId`). A
 * spore names nobody, but it keeps an exact copy of the traits of its mother (`origin`), and the cell that comes out of it gets
 * the very object of genes that the spore held. The second parent of a cross is written nowhere, so its line is not counted.
 * Whoever cannot be told for certain is left out. Reads the world only.
 */
import type { PackedGenome } from "../sim/genetics/genome.ts";
import { cloneGenome, type Organism, type Spore } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";

type Drop = Pick<World, "orgs" | "spores">;
type Line = {
  /** Everyone who ever belonged to it, the founder too. */
  ids: Set<number>;
  spores: Set<Spore>;
  genes: WeakSet<PackedGenome>;
  living: Organism[];
};
export type Dynasty = { /** Living descendants, the eldest first. */ living: readonly Organism[]; spores: number };

const NOBODY: Dynasty = { living: [], spores: 0 };
const traits = (o: Organism) => JSON.stringify(cloneGenome(o));

export class DynastyBook {
  private readonly lines = new Map<number, Line>();
  /** The drop at the last look. A cell that died since then is still in here, and it may have left a spore. */
  private orgs: readonly Organism[] = [];
  private ids = new Set<number>();
  private spores = new WeakSet<Spore>();

  clear() {
    this.lines.clear();
    this.orgs = [];
    this.ids = new Set();
    this.spores = new WeakSet();
  }

  forget(id: number) {
    this.lines.delete(id);
  }

  read(id: number): Dynasty {
    const line = this.lines.get(id);
    return line ? { living: line.living, spores: line.spores.size } : NOBODY;
  }

  /** `roots`: the favourites. Called on every look at the drop. */
  look(w: Drop, roots: readonly number[]) {
    for (const id of this.lines.keys()) if (!roots.includes(id)) this.lines.delete(id);
    if (roots.length === 0) {
      if (this.orgs.length > 0) this.clear();
      return;
    }
    let anew = false;
    for (const id of roots)
      if (!this.lines.has(id)) {
        this.lines.set(id, { ids: new Set([id]), spores: new Set(), genes: new WeakSet(), living: [] });
        anew = true;
      }
    // a new favourite may have children and spores already
    if (anew) this.spores = new WeakSet();
    this.join(anew ? w.orgs : w.orgs.filter((o) => !this.ids.has(o.id)));
    this.sow(w);
    const alive = new Set(w.spores);
    for (const [id, line] of this.lines) {
      line.living = w.orgs.filter((o) => !o.dead && o.id !== id && line.ids.has(o.id)).sort((a, b) => a.id - b.id);
      for (const s of line.spores) if (s.life <= 0 || !alive.has(s)) line.spores.delete(s);
    }
    this.orgs = w.orgs.slice();
    this.ids = new Set(w.orgs.map((o) => o.id));
  }

  /** Mothers have smaller numbers than their daughters. */
  private join(fresh: readonly Organism[]) {
    for (const o of [...fresh].sort((a, b) => a.id - b.id))
      for (const line of this.lines.values()) if (o.parentId >= 0 ? line.ids.has(o.parentId) : o.genes && line.genes.has(o.genes)) line.ids.add(o.id);
  }

  private sow(w: Drop) {
    const fresh = w.spores.filter((s) => !this.spores.has(s));
    if (fresh.length === 0) return;
    const known = [...new Set([...this.orgs, ...w.orgs])];
    const keys = new Map<Organism, string>();
    const keyOf = (o: Organism) => {
      let k = keys.get(o);
      if (k === undefined) keys.set(o, (k = traits(o)));
      return k;
    };
    for (const s of fresh) {
      this.spores.add(s);
      const kin = known.filter((o) => o.lineage === s.lineage);
      if (!kin.some((o) => this.belongs(o.id))) continue;
      const key = JSON.stringify(s.origin);
      const mothers = kin.filter((o) => keyOf(o) === key);
      if (mothers.length === 0) continue;
      // twins cannot be told apart, so the spore counts only where all of them belong
      for (const line of this.lines.values())
        if (mothers.every((o) => line.ids.has(o.id))) {
          line.spores.add(s);
          if (s.genes) line.genes.add(s.genes);
        }
    }
  }

  private belongs(id: number): boolean {
    for (const line of this.lines.values()) if (line.ids.has(id)) return true;
    return false;
  }
}


/** «живых потомков 5 · спор 2» */
export const dynastyText = (d: Dynasty): string => `живых потомков ${d.living.length} · спор ${d.spores}`;
/** Said where the dynasty is counted. */
export const DYNASTY_NOTE = "Потомки по второму родителю не считаются";
export const SPORE_WAIT = "Ждём, спора прорастёт";
