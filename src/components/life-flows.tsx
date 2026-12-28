import { type CSSProperties, useEffect, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon } from "@/components/easy/icons";
import { useScience } from "@/components/science-context";
import type { World } from "@/sim/world";
import type { FxShape } from "@/ui/drop-fx";
import { paintFx } from "@/ui/fx-paint";
import { doingText, FLOWS, type FlowId, lifeFlows } from "@/ui/life-flows";

/** The card asks the drop about three times a second and is redrawn only when the words change. */
const EVERY_MS = 330;

/** «Делает прямо сейчас»: what the model says the cell did in its last step. Nothing in blood and before the first step. */
export function DoingNow({ getWorld, id }: { getWorld: () => World | null; id: number }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const look = () => {
      const world = getWorld();
      if (!world || document.hidden) return;
      lifeFlows.watch(world);
      setText(doingText(world, id));
    };
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld, id]);
  if (text === null) return null;
  return (
    <p data-doing="" className="mt-1 rounded-lg bg-white/10 px-2 py-1 text-xs font-medium leading-tight text-white">
      <span className="font-semibold text-[#9fe6da]">Делает прямо сейчас:</span> <span>{text}</span>
    </p>
  );
}

const SHAPE: Record<FlowId, FxShape> = { co2: "mote", o2: "bubble", food: "mote", mineral: "shard", drug: "tablet", slime: "ring" };

/** The very picture that swims in the drop. */
function Swatch({ id }: { id: FlowId }) {
  const tone = FLOWS.find((f) => f.id === id)!.tone;
  return (
    <canvas
      width={56}
      height={56}
      aria-hidden="true"
      className="size-6 shrink-0"
      ref={(c) => {
        const g = c?.getContext("2d");
        if (!g) return;
        g.setTransform(56, 0, 0, 56, 28, 28);
        g.clearRect(-0.5, -0.5, 1, 1);
        if (id === "slime") paintFx(g, "cloud", tone);
        paintFx(g, SHAPE[id], tone);
      }}
    />
  );
}

/** Six colours of the flows. */
export function FlowsLegend() {
  const science = useScience();
  return (
    <ul aria-label="Что значат точки" className="grid grid-cols-2 gap-x-2 gap-y-1">
      {FLOWS.map((f) => (
        <li key={f.id} data-flow={f.id} className="flex min-w-0 items-center gap-1.5 text-xs font-medium leading-tight text-white">
          <Swatch id={f.id} />
          <span className="min-w-0">
            {f.name}
            {science ? <span className="block text-[0.6875rem] text-mist">{f.formula}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** «Чайник»: a bubble under the pulse of the drop, and a small card with the switch and the colours. */
export function FlowsButton({ on, onToggle, open, onOpen, hidden }: { on: boolean; onToggle: () => void; open: boolean; onOpen: (open: boolean) => void; hidden: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpen]);
  return (
    <>
      <button
        type="button"
        data-flows=""
        aria-label="Потоки жизни"
        aria-expanded={open}
        title="Потоки жизни"
        onClick={() => onOpen(!open)}
        className={`kaplya-bubble-button pointer-events-auto flex items-center gap-1.5 ${hidden ? "short:hidden" : ""}`}
      >
        <span className="kaplya-bubble size-10" style={{ "--tone": on ? "#1fa890" : "#4a6570" } as CSSProperties}>
          <Icon id="flows" className="size-7" />
        </span>
      </button>
      {open ? (
        <section aria-label="Потоки жизни" className="kaplya-panel pointer-events-auto absolute left-0 top-0 z-20 w-[min(19rem,calc(100vw-1rem))] p-2.5">
          <div className="flex items-center gap-2 pl-1">
            <h2 className="min-w-0 flex-1 font-display text-base leading-tight text-white">Потоки жизни</h2>
            <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть потоки" onClick={() => onOpen(false)} />
          </div>
          <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="mt-1 flex h-10 w-full items-center gap-2 rounded-xl bg-white/10 px-2.5 text-left text-xs font-semibold text-white">
            <span className="flex-1">{on ? "Показаны в капле" : "Скрыты"}</span>
            <span aria-hidden="true" className={`flex h-6 w-10 items-center rounded-full p-0.5 transition-colors ${on ? "justify-end bg-[#1fa890]" : "justify-start bg-[#4a6570]"}`}>
              <span className="size-5 rounded-full bg-white" />
            </span>
          </button>
          <p className="my-1.5 px-1 text-xs leading-snug text-mist">Приблизь каплю или выбери клетку: видно, что она берёт из воды и что отдаёт.</p>
          <FlowsLegend />
        </section>
      ) : null}
    </>
  );
}
