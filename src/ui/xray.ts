import type { DeathCause } from "../sim/chemistry/metabolism.ts";
import type { Organism } from "../sim/world/shared.ts";
import { deathCause } from "../sim/world/reproduction.ts";
import type { World } from "../sim/world.ts";

/** What the X-ray remembers about its cell, to tell what happened when the cell is gone. The world is only read. */
export type XrayWatch = { id: number; name: string; cell: Organism; lineDeaths: number; x: number; y: number };
export type XrayLoss = { name: string; reason: string | null; x: number; y: number };

/** Living cell nearest to a point. */
export function nearestCell(world: Pick<World, "orgs">, x: number, y: number, except: number | null = null): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (const o of world.orgs) {
    if (o.dead || o.id === except) continue;
    const d = Math.hypot(o.x - x, o.y - y);
    if (d < bestD) {
      bestD = d;
      best = o.id;
    }
  }
  return best;
}

/**
 * The cell the X-ray opens: the chosen one; without it, a cell of the kind chosen in the list (its nearest to the
 * point); only then the nearest of all.
 */
export function cellToOpen(world: World, x: number, y: number): number | null {
  const cell = world.selectedId == null ? undefined : world.find(world.selectedId);
  if (cell && !cell.dead) return cell.id;
  const line = world.highlightLineage;
  const kin = line == null ? null : nearestCell({ orgs: world.orgs.filter((o) => o.lineage === line) }, x, y);
  return kin ?? nearestCell(world, x, y);
}

export function watchCell(world: World, id: number | null): XrayWatch | null {
  const cell = id == null ? undefined : world.find(id);
  if (!cell || cell.dead) return null;
  const line = world.lineages.get(cell.lineage);
  return { id: cell.id, name: line?.name ?? "клетка", cell, lineDeaths: line?.deaths ?? 0, x: cell.x, y: cell.y };
}

const REASON: Record<DeathCause, [plain: string, science: string]> = {
  hypoxia: ["не хватило кислорода", "гипоксия"],
  osmoticStress: ["слишком солёная вода", "осмотический стресс"],
  temperature: ["жара или холод", "температурный стресс"],
  pH: ["едкая вода", "стресс pH"],
  oxidative: ["окисление", "окислительное повреждение"],
  toxicity: ["отравление", "токсичность"],
  predation: ["съели", "хищник"],
  lysis: ["вирус разорвал клетку", "лизис фагом"],
  age: ["старость", "предельный возраст"],
  starvation: ["голод", "истощение энергии"],
};

export const reasonText = (cause: DeathCause, science: boolean): string => REASON[cause][science ? 1 : 0];

/**
 * Why the watched cell died. The model keeps the last cause per species, in groups; the state of the cell itself makes it
 * exact. When the two disagree, or several cells of the species died since the last look, no reason is given.
 */
export function deathReason(world: World, w: XrayWatch): DeathCause | null {
  const line = world.lineages.get(w.cell.lineage);
  if (!line || !w.cell.dead || line.deaths - w.lineDeaths !== 1) return null;
  const burst = line.lastDeath === "predation" && w.cell.infection != null && !w.cell.infection.lysogenic;
  if (burst) return w.cell.wound > 0 ? null : "lysis";
  const cause = deathCause(world, w.cell);
  return cause && world.extinctionCause(cause, w.cell) === line.lastDeath ? cause : null;
}

/** Camera distance (in cell half-lengths) at which the section fills the free part of the screen. */
export function xrayDistance(fovRad: number, width: number, height: number, insets: { top: number; bottom: number }): number {
  const half = Math.tan(fovRad / 2);
  const free = Math.max(0.2, (height - insets.top - insets.bottom) / Math.max(1, height));
  return Math.max(1.22 / (half * (width / Math.max(1, height))), 1.02 / (half * free));
}
