import { useEffect, useState } from "react";
import type { World } from "@/sim/world";
import { readBloodLook } from "@/ui/blood-look";
import type { CellDetails } from "@/ui/inspect";
import { readThingFacts } from "@/ui/xray-things";
import type { Anatomy } from "@/view3d/xray/part-list";
import type { Thing } from "@/ui/xray-target";

const NONE: Anatomy = { parts: [], pieces: {} };

/** Parts of the opened object when there is no 3D picture to ask. They are fixed at opening, as the picture is. */
export function useXrayList(on: boolean, cell: CellDetails | null, thing: Thing | null, world: World | null = null): Anatomy {
  const [got, setGot] = useState<{ of: number | Thing; list: Anatomy } | null>(null);
  const of = on ? (thing ?? cell?.id ?? null) : null;
  useEffect(() => {
    if (of === null) return;
    let stale = false;
    void import("@/view3d/xray/part-list").then((m) => {
      if (stale) return;
      const blood = world?.blood && cell ? readBloodLook(world, cell.id) : null;
      const facts = world?.blood && thing ? readThingFacts(world, thing) : undefined;
      setGot({ of, list: thing ? { parts: m.thingParts(thing, facts), pieces: {} } : m.cellAnatomy(cell!, blood) });
    });
    return () => {
      stale = true;
    };
    // the state of the cell changes many times a second, its anatomy does not
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of]);
  return got && got.of === of ? got.list : NONE;
}
