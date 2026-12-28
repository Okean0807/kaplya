import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon } from "@/components/easy/icons";
import type { World } from "@/sim/world";
import { badgesOf, type Factor, pulseKey, readFactors } from "@/ui/drop-env";

/** The model is asked this often; React redraws only when the person would see a difference. */
const EVERY_MS = 400;

const CALM = "#3f9a4a";
const WARN = "#d58a1f";
const ALARM = "#cf3f4c";
const toneOf = (severity: number) => (severity >= 0.6 ? ALARM : severity > 0 ? WARN : CALM);

function usePulse(getWorld: () => World | null): readonly Factor[] {
  const [factors, setFactors] = useState<readonly Factor[]>([]);
  const last = useRef("");
  useEffect(() => {
    const look = () => {
      const world = getWorld();
      if (!world || document.hidden) return;
      const next = readFactors(world);
      const key = pulseKey(next);
      if (key === last.current) return;
      last.current = key;
      setFactors(next);
    };
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [getWorld]);
  return factors;
}

/**
 * The «pulse» of the drop in the «Чайник» mode: a calm green pill while all is well, a badge for each trouble, and
 * a small card with six scales. It hangs at the left edge under the header, away from the counter and the feedback.
 */
export function DropPulse({ getWorld, busy, onOpen, children }: { getWorld: () => World | null; /** A fan of tools is open and needs the room. */ busy: boolean; onOpen: () => void; /** Stands under the pulse and its badges. */ children?: ReactNode }) {
  const factors = usePulse(getWorld);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (busy) setOpen(false);
  }, [busy]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (factors.length === 0) return null;
  const badges = badgesOf(factors);
  const says = badges.length === 0 ? "Среда в норме" : `Среда: ${badges.map((b) => b.badge).join(", ")}`;
  return (
    <>
    <div className="pointer-events-none absolute left-2 top-1.5 z-10 flex flex-col items-start gap-1.5 short:flex-row sm:left-3">
      <button
        type="button"
        data-pulse=""
        aria-label={says}
        aria-expanded={open}
        title={says}
        onClick={() => {
          if (!open) onOpen();
          setOpen(!open);
        }}
        className={`kaplya-bubble-button pointer-events-auto flex flex-col items-start gap-1 ${busy ? "short:hidden" : ""}`}
      >
        <span className="flex items-center gap-1.5">
          <span className="kaplya-bubble size-10" style={{ "--tone": toneOf(badges[0]?.severity ?? 0) } as CSSProperties}>
            <DropMark ok={badges.length === 0} />
          </span>
          {badges.length === 0 ? <span className="kaplya-caption max-w-none max-sm:hidden">Среда в норме</span> : null}
        </span>
        {open
          ? null
          : badges.map((b, i) => (
              <span key={b.id} data-badge={b.id} className={`kaplya-pop flex h-6 items-center gap-1 rounded-full border border-white/25 pl-0.5 pr-2 text-[0.6875rem] font-semibold text-white ${i > 1 ? "short:hidden" : ""}`} style={{ background: `color-mix(in oklab, ${toneOf(b.severity)} 78%, #03131b)` }}>
                <Icon id={b.icon} className="size-5" />
                {b.badge}
              </span>
            ))}
      </button>
      {open ? null : children}
    </div>
    {open ? <PulseCard factors={factors} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DropMark({ ok }: { ok: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
      <path d="M16 3c5 7 9 11 9 16a9 9 0 0 1-18 0c0-5 4-9 9-16Z" fill="#fff" stroke="#10323e" strokeWidth="1.6" strokeLinejoin="round" />
      {ok ? (
        <path d="m11.8 18.6 3.1 3.2 5.6-6.4" fill="none" stroke="#2f8a3c" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M16 12.5v7M16 23.6v.1" fill="none" stroke="#c23a46" strokeWidth="3" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function PulseCard({ factors, onClose }: { factors: readonly Factor[]; onClose: () => void }) {
  return (
    <section aria-label="Что сейчас в капле" className="kaplya-panel pointer-events-auto absolute left-2 top-12 z-20 flex max-h-[calc(100%-3rem)] min-h-28 w-[min(20rem,calc(100vw-1rem))] flex-col p-2.5 sm:left-3">
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <h2 className="min-w-0 flex-1 font-display text-base leading-tight text-white">Что сейчас в капле</h2>
        <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть шкалы" onClick={onClose} />
      </div>
      <ul className="mt-1 min-h-0 overflow-y-auto overscroll-contain">
        {factors.map((f) => (
          <li key={f.id} data-factor={f.id} className="py-0.5">
            <div className="flex h-6 items-center gap-1.5">
              <Icon id={f.icon} className="size-5 shrink-0" />
              <span className="w-20 shrink-0 text-xs font-semibold text-white">{f.name}</span>
              <Gauge factor={f} />
              <span className="w-13 shrink-0 text-right text-xs text-mist">{f.word}</span>
            </div>
            {f.fix ? <p className="pl-6.5 text-xs font-medium leading-snug text-[#ffd98a]">{f.fix}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A thermometer lying on its side: the green part is fine, the marker is the drop. */
function Gauge({ factor: f }: { factor: Factor }) {
  const [low, high] = f.band.map((v) => `${Math.round(v * 100)}%`);
  return (
    <span role="img" aria-label={`${f.name}: ${f.word}`} className="relative h-2.5 min-w-0 flex-1 rounded-full" style={{ background: `linear-gradient(90deg, #d9573f, #d9a13f ${low}, #57b04a ${low}, #57b04a ${high}, #d9a13f ${high}, #d9573f)` }}>
      <span className="absolute top-1/2 h-4.5 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#10323e] bg-white transition-[left] duration-300" style={{ left: `${3 + f.at * 94}%` }} />
    </span>
  );
}
