import { useEffect, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import type { World } from "@/sim/world";
import { sampleNow, sampleOf, WATER_TINTS, waterNow, type WaterTint } from "@/ui/water-colors";

const EVERY_MS = 500;

function Drop({ css, big = false }: { css: string; big?: boolean }) {
  return <span aria-hidden="true" className={`shrink-0 rounded-full border-2 border-white/50 ${big ? "size-13" : "size-10"}`} style={{ backgroundImage: css }} />;
}

/** «Цвет воды»: what tints the water now, and the list of every tint the picture knows. Nothing in blood. */
export function WaterColors({ getWorld, flat, science, onClose }: { getWorld: () => World | null; /** The flat view: the volume one draws fewer tints. */ flat: boolean; science: boolean; onClose: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), EVERY_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  const world = getWorld();
  const now = world ? waterNow(world, flat) : null;
  if (!world || !now) return null;
  const n = science ? 1 : 0;
  const line = (t: WaterTint, live: boolean) => (
    <li key={t.id} data-tint={t.id} className={`flex gap-2.5 rounded-xl p-1.5 ${live ? "bg-white/10" : ""}`}>
      <Drop css={sampleOf(t)} />
      <div className="min-w-0 flex-1 text-xs leading-snug">
        <p className="font-semibold text-white">
          {t.name}
          {live && science && t.now ? <span className="font-medium tabular-nums text-mist"> · {t.now(world)}</span> : null}
        </p>
        <p className="text-mist">{t.why[n]}</p>
        <p className="font-medium text-[#ffd98a]">
          <span aria-hidden="true">→ </span>
          {((getWorld()?.brine ?? null) !== null ? t.lakeBack ?? t.back : t.back)[n]}
        </p>
        {t.flat && !live ? <p className="text-[0.6875rem] text-muted">Видно только в 2D</p> : null}
      </div>
    </li>
  );
  return (
    <section aria-label="Цвет воды" data-water-colors="" className="kaplya-panel pointer-events-auto absolute left-2 top-1.5 z-30 flex max-h-[calc(100%-0.75rem)] min-h-28 w-[min(22rem,calc(100vw-1rem))] flex-col p-2.5 sm:left-3">
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <h2 className="min-w-0 flex-1 font-display text-base leading-tight text-white">Цвет воды</h2>
        <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть таблицу" onClick={onClose} />
      </div>
      <div className="mt-1 min-h-0 overflow-y-auto overscroll-contain">
        <h3 className="px-1 font-sans text-xs font-semibold text-[#9fe6da]">Сейчас в воде</h3>
        <div className="mt-1 flex items-center gap-2.5 px-1.5">
          <Drop css={sampleNow(world, flat)} big />
          <p role="status" className="min-w-0 flex-1 text-xs font-medium leading-snug text-white">
            {now.length === 0 ? "Вода чистая, её ничего не красит" : "Так вода выглядит сейчас"}
          </p>
        </div>
        {now.length > 0 ? <ul className="mt-1 flex flex-col gap-1">{now.map((t) => line(t, true))}</ul> : null}
        <h3 className="mt-2.5 px-1 font-sans text-xs font-semibold text-[#9fe6da]">Все оттенки</h3>
        <ul className="mt-1 flex flex-col gap-1">{WATER_TINTS.map((t) => line(t, false))}</ul>
      </div>
    </section>
  );
}
