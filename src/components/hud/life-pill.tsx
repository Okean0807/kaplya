import { useEffect, useRef } from "react";
import { Icon } from "@/components/easy/icons";
import { tr } from "@/i18n/lang";
import { useLang } from "@/i18n/use-lang";
import type { World } from "@/sim/world";
import { paceOf } from "@/ui/live-clock";
import { codeIsSlow, fpsMeter, meterText, workText } from "@/ui/fps-meter";

const EVERY_MS = 400;

/** Living cells and frames a second. It writes its text by itself, so React draws it only once. */
export function LifePill({ getWorld, detail, shelf = false }: { getWorld: () => World | null; detail: boolean; /** A shelf is open: a low screen has no room for the counter over its first row. */ shelf?: boolean }) {
  // the text is written past React, so a new language has to ask for it at once
  const lang = useLang();
  const text = useRef<HTMLSpanElement>(null);
  const more = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      const world = getWorld();
      const el = text.current;
      if (!world || !el) return;
      const next = tr(meterText(world.living(), fpsMeter.read(performance.now()), world.paused || world.experimentHold));
      if (el.textContent !== next) el.textContent = next;
      const line = more.current;
      if (!line) return;
      const still = world.paused || world.experimentHold;
      const work = still ? "" : tr(workText(fpsMeter.readWork(), paceOf(world.speed)) + (codeIsSlow() ? " · JS без ускорения" : ""));
      if (line.textContent !== work) line.textContent = work;
    };
    show();
    const timer = window.setInterval(show, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld, detail, lang]);
  return (
    <div role="img" aria-label="Число живых клеток и кадров в секунду" className={`pointer-events-none kaplya-layer flex min-h-7 max-w-full flex-wrap items-center justify-center gap-x-1.5 rounded-2xl border border-white/20 bg-ink/80 pl-1.5 pr-3 ${shelf ? "short:hidden" : ""}`}>
      <Icon id="petri" className="size-5 max-sm:size-4" />
      <span ref={text} className="whitespace-nowrap text-xs font-semibold tabular-nums text-white" />
      {detail ? <span ref={more} className="min-w-0 text-center text-xs tabular-nums text-mist max-sm:text-[0.6875rem] max-sm:leading-[0.8125rem]" /> : null}
    </div>
  );
}
