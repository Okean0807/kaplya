import { useRef, useState, type RefObject } from "react";
import type { World } from "@/sim/world";
import { CX, CY } from "@/sim/world/shared";
import { countThings, groupOf, lookOf, nearestThing, thingFate, watchThing, type Thing, type ThingGroup, type ThingWatch } from "@/ui/xray-target";
import { fateText, readThingFacts, type ThingFacts } from "@/ui/xray-things";

export type ThingGone = { text: string; /** Cell that the thing became or got into. */ cellId: number | null };
export type OpenThing = { thing: Thing; facts: ThingFacts; gone: ThingGone | null };

/** The virus, spore, DNA or vesicle opened in the X-ray. The choice is kept here and never in the World. */
export function useXrayThing(worldRef: RefObject<World | null>) {
  const [open, setOpen] = useState<OpenThing | null>(null);
  const [counts, setCounts] = useState<Record<ThingGroup, number>>({ phage: 0, spore: 0, vesicle: 0, dna: 0 });
  const watch = useRef<ThingWatch | null>(null);
  const shown = useRef<OpenThing | null>(null);
  const show = (next: OpenThing | null) => setOpen((shown.current = next));

  return {
    open,
    counts,
    isOpen: () => shown.current !== null,
    start(thing: Thing) {
      const world = worldRef.current;
      watch.current = world && watchThing(world, thing);
      show(world && watch.current ? { thing, facts: readThingFacts(world, thing), gone: null } : null);
      return watch.current !== null;
    },
    stop() {
      watch.current = null;
      if (shown.current) show(null);
    },
    /** Nearest of a kind; for a thing that is gone, nearest to its last place. */
    find(group: ThingGroup): Thing | null {
      const world = worldRef.current;
      const from = shown.current?.thing.item ?? world?.find(world.selectedId ?? null);
      return world ? nearestThing(world, group, from?.x ?? CX, from?.y ?? CY) : null;
    },
    group: () => (shown.current ? groupOf(shown.current.thing.kind) : null),
    /** Called a few times a second. Tells how the picture must end, once. */
    tick(science: boolean, drawn: boolean): "sting" | "fade" | "reloaded" | null {
      const world = worldRef.current;
      if (!world) return null;
      const now = countThings(world);
      setCounts((was) => (Object.keys(now).every((k) => now[k as ThingGroup] === was[k as ThingGroup]) ? was : now));
      const w = watch.current;
      const s = shown.current;
      if (!w || !s || s.gone) return null;
      const next = watchThing(world, w.thing);
      if (next) {
        watch.current = next;
        show({ thing: w.thing, facts: readThingFacts(world, w.thing), gone: null });
        return null;
      }
      const fate = thingFate(world, w);
      if (fate.type === "reloaded") return "reloaded";
      const cellId = "cellId" in fate ? fate.cellId : null;
      const cell = world.find(cellId);
      const look = lookOf(w.thing);
      show({ ...s, gone: { text: fateText(look, fate, cell ? (world.lineages.get(cell.lineage)?.name ?? null) : null, science, drawn && look === "phage"), cellId } });
      return fate.type === "infected" && look === "phage" ? "sting" : "fade";
    },
  };
}
