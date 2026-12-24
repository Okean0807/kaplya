import { launchSpore } from "../sim/world/reproduction.ts";
import { cloneGenome, CX, CY, PRESETS } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import { readCellDetails } from "../ui/inspect.ts";
import { nearestCell } from "../ui/xray.ts";
import { kindOf } from "../ui/xray-kind.ts";
import { nearestThing, type Thing } from "../ui/xray-target.ts";

/** What the test opens in the X-ray: `&xray=1` is the nearest cell. */
export const SUBJECTS = ["1", "virus", "spore", "amoeba", "shelled", "ciliate", "diatom"] as const;
export type Subject = (typeof SUBJECTS)[number];
export const subjectOf = (v: string | null): Subject | null => SUBJECTS.find((s) => s === v) ?? null;

const PRESET = { amoeba: "hunter", shelled: "ambush", ciliate: "filter", diatom: "algae" } as const;

/** Selects the subject in the world of the test, and adds it if there is none. */
export function pickSubject(world: World, s: Subject): Thing | null {
  if (s === "1") {
    world.selectedId = nearestCell(world, CX, CY);
    return null;
  }
  if (s === "virus") {
    const now = () => nearestThing(world, "phage", CX, CY);
    if (!now()) world.releasePhages(4, CX, CY, 1);
    return now();
  }
  const alive = () => world.orgs.filter((o) => !o.dead);
  if (s === "spore") {
    const now = () => nearestThing(world, "spore", CX, CY);
    const o = alive()[0];
    if (!now() && o) launchSpore(world, o, cloneGenome(o), o.genes);
    return now();
  }
  const find = () => alive().find((o) => kindOf(readCellDetails(world, o.id)!) === s);
  if (!find()) world.sow(PRESETS[PRESET[s]]!, CX, CY);
  world.selectedId = find()?.id ?? null;
  return null;
}
