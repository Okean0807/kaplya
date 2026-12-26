import { num } from "./num.ts";
import type { World } from "../sim/world.ts";
import { ABX_IC50 } from "../sim/chemistry/phase11.ts";
import { CX, CY } from "../sim/world/shared.ts";

export type Stressor = "antibiotic" | "copper" | "peroxide";

/** Local concentration from which a cell counts as living under the stressor. */
export const EXPOSURE_THRESHOLD: Record<Stressor, number> = { antibiotic: ABX_IC50, copper: 0.02, peroxide: 0.05 };
export const STRESSORS: readonly Stressor[] = ["antibiotic", "copper", "peroxide"];
export const STRESSOR_LABEL: Record<Stressor, string> = { antibiotic: "антибиотиком", copper: "медью", peroxide: "H₂O₂" };
/** Births a line needs before its rate means anything. */
export const MIN_BIRTHS = 3;

export type ExposureRecord = { cellId: number; lineage: number; name: string; seconds: number };

export type RecordRow = {
  id: "dynasty" | "divider" | Stressor;
  title: string;
  holder: string;
  value: string;
  /** Living cell to show; null when the holder is gone. */
  cellId: number | null;
};

/**
 * Time every living cell has spent under a stressor. Kept on the UI side: the model does not know about it,
 * so it starts when the page opens and starts again when the drop jumps back in time.
 */
export class ExposureLog {
  private time: number | null = null;
  private seconds: Record<Stressor, Map<number, number>> = { antibiotic: new Map(), copper: new Map(), peroxide: new Map() };
  readonly best: Record<Stressor, ExposureRecord | null> = { antibiotic: null, copper: null, peroxide: null };

  clear() {
    this.time = null;
    for (const s of STRESSORS) {
      this.seconds[s].clear();
      this.best[s] = null;
    }
  }

  /** Only reads the world. */
  update(world: World) {
    const now = world.time;
    if (this.time != null && now < this.time) this.clear();
    const dt = this.time == null ? 0 : now - this.time;
    this.time = now;
    const fields = world.chemicals.lazy?.fields;
    if (!fields || dt <= 0) return;
    for (const s of STRESSORS) {
      const field = fields[s];
      if (!field) continue;
      const next = new Map<number, number>();
      for (const o of world.orgs) {
        if (o.dead) continue;
        const c = world.chemicals.coords(o.x, o.y, o.z, CX, CY, world.geometry.footprintRadiusWorld, world.geometry.heightUm);
        const had = this.seconds[s].get(o.id) ?? 0;
        const total = field.sample(c.u, c.v, c.w) >= EXPOSURE_THRESHOLD[s] ? had + dt : had;
        if (total <= 0) continue;
        next.set(o.id, total);
        if (total > (this.best[s]?.seconds ?? 0)) {
          this.best[s] = { cellId: o.id, lineage: o.lineage, name: world.lineages.get(o.lineage)?.name ?? "без имени", seconds: total };
        }
      }
      this.seconds[s] = next;
    }
  }
}

function eldest(world: World, lineage: number): number | null {
  let best: { id: number; age: number } | null = null;
  for (const o of world.orgs) if (!o.dead && o.lineage === lineage && (!best || o.age > best.age)) best = { id: o.id, age: o.age };
  return best?.id ?? null;
}

export function readRecords(world: World, log: ExposureLog): RecordRow[] {
  const rows: RecordRow[] = [];
  const alive = new Set<number>();
  for (const o of world.orgs) if (!o.dead) alive.add(o.lineage);
  let old: { id: number; name: string; age: number; generation: number } | null = null;
  let fast: { id: number; name: string; rate: number; births: number } | null = null;
  for (const id of alive) {
    const line = world.lineages.get(id);
    if (!line) continue;
    const age = Math.max(0, world.time - line.born);
    if (!old || age > old.age) old = { id, name: line.name, age, generation: line.generation };
    const rate = (line.births / Math.max(10, age)) * 60;
    if (line.births >= MIN_BIRTHS && (!fast || rate > fast.rate)) fast = { id, name: line.name, rate, births: line.births };
  }
  if (old) {
    rows.push({ id: "dynasty", title: "Самая старая династия", holder: old.name, value: `${Math.round(old.age)} с · поколение ${old.generation}`, cellId: eldest(world, old.id) });
  }
  if (fast) {
    rows.push({ id: "divider", title: "Самый быстрый на деление род", holder: fast.name, value: `${num(fast.rate, 1)} рожд./мин · всего ${fast.births}`, cellId: eldest(world, fast.id) });
  }
  for (const s of STRESSORS) {
    const r = log.best[s];
    if (!r || r.seconds < 1) continue;
    const cell = world.orgs.find((o) => o.id === r.cellId && !o.dead);
    rows.push({ id: s, title: `Дольше всех под ${STRESSOR_LABEL[s]}`, holder: r.name, value: `${Math.round(r.seconds)} с${cell ? "" : " · уже погибла"}`, cellId: cell?.id ?? null });
  }
  return rows;
}
