import { useRef, useState, type RefObject } from "react";
import type { World } from "@/sim/world";
import { choicesOf, type Hit, type Target } from "@/ui/hit-list";
import type { Thing } from "@/ui/xray-target";

/** The picture may move when a card opens, so a quick second tap means the objects of the first one. */
const TWICE_MS = 700;

/** What a tap with an empty hand means. Only the selected cell is told to the World, the same way as before. */
export function useObjectPick(worldRef: RefObject<World | null>, on: { openCell: () => void; openThing: (t: Thing) => void; changed: () => void }) {
  const [choices, setChoices] = useState<readonly Target[]>([]);
  const [card, setCard] = useState<Target | null>(null);
  const last = useRef<{ hits: readonly Hit[]; at: number }>({ hits: [], at: -Infinity });

  function clear() {
    setChoices([]);
    setCard(null);
  }

  function pick(t: Target | null) {
    const world = worldRef.current;
    if (!world) return;
    clear();
    world.selectedId = t?.type === "cell" ? (world.find(t.id)?.id ?? null) : null;
    if (t && t.type !== "cell") setCard(t);
    on.changed();
  }

  function open(t: Target | null) {
    if (!t || t.type === "speck") {
      pick(t);
      return;
    }
    clear();
    if (t.type === "thing") on.openThing(t.thing);
    else {
      pick(t);
      if (worldRef.current?.selectedId != null) on.openCell();
    }
  }

  return {
    choices,
    card,
    busy: choices.length > 0 || card !== null,
    clear,
    pick,
    open,
    tap(hits: readonly Hit[], twice: boolean) {
      const now = performance.now();
      const again = now - last.current.at < TWICE_MS;
      if (twice) {
        open((again ? last.current.hits : hits)[0]?.target ?? null);
        last.current = { hits: [], at: -Infinity };
        return;
      }
      if (!again) last.current = { hits, at: now };
      const list = choicesOf(hits);
      if (list.length === 0) pick(hits[0]?.target ?? null);
      else {
        pick(null);
        setChoices(list.map((h) => h.target));
      }
    },
  };
}
