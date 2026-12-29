/**
 * What stands left of the name on an inspection card: a drawn sign for a thing that is not a cell, and for a cell a
 * small picture painted by the same brush that paints it close up in the drop. Pictures only: nothing is written here.
 */
import type { IconId } from "../components/easy/icons.tsx";
import type { World } from "../sim/world.ts";
import { DISC, lookOfRed, paintRedCell, paintSickle } from "./blood-2d.ts";
import type { Target } from "./hit-list.ts";
import { liveKindOf, paintLive, REST, type LiveBody, type Looks } from "./live-body.ts";

export type Art = { icon: IconId; tone: string };

const SPECK_ART: Record<Extract<Target, { type: "speck" }>["speck"]["kind"], Art> = {
  mineral: { icon: "grain", tone: "#2b7f97" },
  plankton: { icon: "algae", tone: "#2f7d4f" },
  nectar: { icon: "nectar", tone: "#9a6a1c" },
  detritus: { icon: "crumb", tone: "#6b5640" },
  toxin: { icon: "skull", tone: "#1f7a6e" },
  puff: { icon: "skull", tone: "#1f7a6e" },
};

/** The sign of a free thing or a speck; cells have pictures instead. */
export function artOf(target: Exclude<Target, { type: "cell" }>): Art {
  if (target.type === "speck") return SPECK_ART[target.speck.kind];
  const thing = target.thing;
  if (thing.kind === "particle") return { icon: thing.item.kind === "helperVirus" ? "helperVirus" : "macrophageVirus", tone: "#8a3a55" };
  if (thing.kind === "spore") return { icon: "spore", tone: "#6b5630" };
  if (thing.kind === "vesicle") return { icon: "vesicle", tone: "#2b7f97" };
  if (thing.kind === "dna") return { icon: "dna", tone: "#3f5a9a" };
  return { icon: "virus", tone: "#7a3f86" };
}

export type Portrait = Looks & LiveBody;

/** Paints a cell at rest into a square of `size` canvas pixels. `stage`: the parasite inside a red cell; `sickle`: it has bent. */
export function paintPortrait(g: CanvasRenderingContext2D, size: number, cell: Portrait, stage: number | null, sickle = false) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  g.translate(size / 2, size / 2);
  const kind = liveKindOf(cell);
  if (!kind) {
    (sickle ? paintSickle : paintRedCell)(g, size * 0.3 * DISC, lookOfRed(cell.id), 2, stage);
    return;
  }
  // the body is painted at one size for every cell: a portrait shows the look, not how big the cell is; the big eater is wider than its radius
  const radius = size * (kind === "macrophage" ? 0.23 : 0.29);
  paintLive(g, kind, { id: cell.id, radius, hue: cell.hue, dormant: cell.dormant, form: cell.form, lost: cell.lost }, REST, size / 44, -0.5, false);
}

/** The parasite stage of a red cell, read only. */
export const stageInside = (world: World, id: number) => world.blood?.disease.parasites.get(id)?.stage ?? null;
/** A red cell of the sickle trait that has bent now, read only (A073). */
export const bentInside = (world: World, id: number) => world.blood?.traits?.sickled.has(id) ?? false;
