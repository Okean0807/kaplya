import { useEffect, useRef } from "react";
import { Icon } from "@/components/easy/icons";
import type { World } from "@/sim/world";
import { fpsMeter, meterText } from "@/ui/fps-meter";

const EVERY_MS = 400;

/** Living cells and frames a second. It writes its text by itself, so React draws it only once. */
export function LifePill({ getWorld }: { getWorld: () => World | null }) {
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      const world = getWorld();
      const el = text.current;
      if (!world || !el) return;
      const next = meterText(world.living(), fpsMeter.read(performance.now()), world.paused || world.experimentHold);
      if (el.textContent !== next) el.textContent = next;
    };
    show();
    const timer = window.setInterval(show, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld]);
  return (
    <div role="img" aria-label="Число живых клеток и кадров в секунду" className="pointer-events-none flex h-7 items-center gap-1.5 rounded-full border border-white/20 bg-ink/65 pl-1.5 pr-3 shadow-lg">
      <Icon id="petri" className="size-5" />
      <span ref={text} className="whitespace-nowrap text-xs font-semibold tabular-nums text-white" />
    </div>
  );
}
