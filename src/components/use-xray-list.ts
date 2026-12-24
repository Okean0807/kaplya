import { useEffect, useState } from "react";
import type { CellDetails } from "@/ui/inspect";
import type { PartId } from "@/ui/xray-parts";
import type { Thing } from "@/ui/xray-target";

const NONE: readonly PartId[] = [];

/** Parts of the opened object when there is no 3D picture to ask. They are fixed at opening, as the picture is. */
export function useXrayList(on: boolean, cell: CellDetails | null, thing: Thing | null): readonly PartId[] {
  const [got, setGot] = useState<{ of: number | Thing; parts: readonly PartId[] } | null>(null);
  const of = on ? (thing ?? cell?.id ?? null) : null;
  useEffect(() => {
    if (of === null) return;
    let stale = false;
    void import("@/view3d/xray/part-list").then((m) => {
      if (!stale) setGot({ of, parts: thing ? m.thingParts(thing) : m.cellParts(cell!) });
    });
    return () => {
      stale = true;
    };
    // the state of the cell changes many times a second, its anatomy does not
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of]);
  return got && got.of === of ? got.parts : NONE;
}
