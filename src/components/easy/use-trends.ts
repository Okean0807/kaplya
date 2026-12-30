import { useEffect, useRef, useState } from "react";
import type { World } from "@/sim/world";
import { type Factor, pulseKey, readFactors } from "@/ui/drop-env";
import { TrendBook, trendKey, type Trends } from "@/ui/drop-trend";

/** The model is asked this often; React redraws only when the person would see a difference. */
const EVERY_MS = 400;
type Pulse = { factors: readonly Factor[]; trends: Trends };
const NOTHING: Pulse = { factors: [], trends: {} };

/** The scales of the drop and their arrows. */
export function usePulse(getWorld: () => World | null): Pulse {
  const [pulse, setPulse] = useState(NOTHING);
  const last = useRef("");
  useEffect(() => {
    const book = new TrendBook();
    const look = () => {
      const world = getWorld();
      if (!world || document.hidden) return;
      const factors = readFactors(world);
      const trends = book.feed(world, factors);
      const key = `${pulseKey(factors)}#${trendKey(trends)}`;
      if (key === last.current) return;
      last.current = key;
      setPulse({ factors, trends });
    };
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld]);
  return pulse;
}
