import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { Bubble } from "@/components/easy/bubble";
import { Icon } from "@/components/easy/icons";
import { TrendArrow } from "@/components/easy/trend-arrow";
import { usePulse } from "@/components/easy/use-trends";
import type { World } from "@/sim/world";
import { badgesOf, type Factor, MAX_BADGES, waterState } from "@/ui/drop-env";
import { STILL, type Trend, type Trends, trendWord } from "@/ui/drop-trend";
import { loadPin, savePin } from "@/ui/pulse-pin";
import { safeStorage } from "@/ui/safe-storage";

const WATER = "#2b7f97";
const CALM = "#3f9a4a";
const WARN = "#d58a1f";
const ALARM = "#cf3f4c";
const CHIP = "kaplya-pop flex h-6 items-center gap-1 rounded-full border border-white/25 pl-0.5 pr-2 text-[0.6875rem] font-semibold text-white";
const chipTone = (tone: string): CSSProperties => ({ background: `color-mix(in oklab, ${tone} 78%, #03131b)` });
const toneOf = (severity: number) => (severity >= 0.6 ? ALARM : severity > 0 ? WARN : CALM);

/**
 * The «pulse» of the drop in the «Чайник» mode: a calm green pill while all is well, a badge for each trouble, and
 * a small card with six scales, which can be pinned as a strip of pictures and scales. It hangs at the left edge under the header, away from the counter and the feedback.
 */
export function DropPulse({ getWorld, busy, onOpen, onWater, children, below, compact = false }: { getWorld: () => World | null; /** A fan of tools is open and needs the room. */ busy: boolean; onOpen: () => void; /** «Цвет воды». */ onWater: () => void; /** Stands under the pulse and its badges. */ children?: ReactNode; /** The same place, but it lives on, out of sight, while the card of the pulse is open. */ below?: ReactNode; /** A drop of blood has its own row under the pulse: the badges stand side by side and leave the drop free. */ compact?: boolean }) {
  const { factors, trends } = usePulse(getWorld);
  const [open, setOpen] = useState(false);
  // nothing is drawn before the first look at the drop, so the server and the browser agree
  const [pinned, setPinned] = useState(() => typeof window !== "undefined" && loadPin(safeStorage));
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
  // the state of the water is always there and speaks for the salt, so salt has no second badge
  const water = waterState(factors);
  const chips = badges.filter((b) => !water || b.id !== "salt").slice(0, MAX_BADGES - (water ? 1 : 0));
  const says = badges.length === 0 ? "Среда в норме" : `Среда: ${badges.map((b) => b.badge).join(", ")}`;
  const show = () => {
    onOpen();
    setOpen(true);
  };
  const togglePin = () => {
    savePin(safeStorage, !pinned);
    setPinned(!pinned);
    if (!pinned) setOpen(false);
  };
  return (
    <>
    {pinned && !open && !compact ? <PulseMini factors={factors} trends={trends} onOpen={show} /> : null}
    {/* after the strip, so that the card of the flows opens over it. The counter over the drop may take the whole row beside the pulse, so on a tall screen nothing else stands there */}
    <div className="pointer-events-none absolute left-2 top-1.5 z-10 flex flex-col items-start gap-1.5 short:flex-row sm:left-3">
      <button
        type="button"
        data-pulse=""
        aria-label={says}
        aria-expanded={open}
        title={says}
        onClick={() => {
          if (open) setOpen(false);
          else show();
        }}
        className={`kaplya-bubble-button pointer-events-auto flex flex-col items-start gap-1 ${busy && !pinned ? "short:hidden" : ""}`}
      >
        <span className="flex items-center gap-1.5">
          <span className="kaplya-bubble size-10" style={{ "--tone": toneOf(badges[0]?.severity ?? 0) } as CSSProperties}>
            <DropMark ok={badges.length === 0} />
          </span>
          {badges.length === 0 && !pinned ? <span className={`kaplya-caption max-w-none max-sm:hidden ${compact ? "short:hidden" : ""}`}>Среда в норме</span> : null}
        </span>
        {open || pinned ? null : (
          <span className={compact ? "flex max-w-[calc(100vw-1rem)] flex-wrap gap-1 short:contents" : "contents"}>
            {chips.map((b, i) => (
              <span key={b.id} data-badge={b.id} className={`${CHIP} ${i > (water ? 0 : 1) ? "short:hidden" : ""}`} style={chipTone(toneOf(b.severity))}>
                <Icon id={b.icon} className="size-5" />
                <span className={compact ? "short:hidden" : ""}>{b.badge}</span>
              </span>
            ))}
          </span>
        )}
      </button>
      {water && !open && !pinned ? (
        <button
          type="button"
          data-badge="water"
          data-water={water.id}
          title="Почему вода такого цвета"
          onClick={() => {
            onOpen();
            onWater();
          }}
          className={`${CHIP} pointer-events-auto ${busy ? "short:hidden" : ""}`}
          style={chipTone(water.severity > 0 ? toneOf(water.severity) : WATER)}
        >
          <Icon id={water.icon} className="size-5" />
          {water.text}
          <span aria-hidden="true" className="-mr-0.5 text-sm leading-none">›</span>
        </button>
      ) : null}
      {open || !children ? null : pinned && !compact ? <div className={`mt-38 short:mt-0 ${busy ? "max-sm:hidden" : ""}`}>{children}</div> : children}
      {/* on a low screen the pinned strip hangs under the pulse, so the row of the blood stands to the right of both */}
      {below ? <div className={open ? "hidden" : pinned && compact ? "short:pl-9 short:**:data-narrow:max-w-44 short:**:data-rhythm-name:hidden" : "contents"}>{below}</div> : null}
      {/* a drop of blood: under its row, however many lines that has */}
      {pinned && !open && compact ? <PulseMini factors={factors} trends={trends} onOpen={show} low /> : null}
    </div>
    {open ? <PulseCard factors={factors} trends={trends} pinned={pinned} onPin={togglePin} onClose={() => setOpen(false)} onWater={water ? () => { setOpen(false); onWater(); } : undefined} /> : null}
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

/**
 * The pinned strip: pictures and scales only. A tap opens the whole card, where it can be unpinned. It stays while a fan or a
 * shelf of the dock is open: to see what the tools do is what it is for. On a low screen it is a narrow column left of them.
 */
export function PulseMini({ factors, trends = {}, onOpen, low = false }: { factors: readonly Factor[]; trends?: Trends; onOpen: () => void; /** In the column of the blood, under its row. */ low?: boolean }) {
  return (
    <button
      type="button"
      data-pulse-mini=""
      aria-label="Открыть шкалы среды"
      title="Открыть шкалы среды"
      onClick={onOpen}
      className={`kaplya-panel pointer-events-auto grid ${low ? "short:absolute short:-left-1 short:top-10.5" : "absolute left-2 top-13 z-10 sm:left-3 short:left-1 short:top-12"} w-27 gap-y-1 px-2 py-2 short:w-20 short:gap-y-0.5 short:px-1.5 short:py-1.5`}
    >
      {factors.map((f) => (
        <span key={f.id} data-mini={f.id} className="flex h-4.5 min-w-0 items-center gap-1.5 short:h-4">
          <span className="flex size-4.5 shrink-0 short:size-4 items-center justify-center rounded-full" style={f.side === 0 ? undefined : { background: toneOf(f.severity) }}>
            <Icon id={f.icon} className="size-4" />
          </span>
          <Gauge factor={f} trend={trends[f.id]} small />
          <TrendArrow trend={trends[f.id] ?? STILL} />
        </span>
      ))}
    </button>
  );
}

export function PulseCard({ factors, trends = {}, pinned, onPin, onClose, onWater }: { factors: readonly Factor[]; trends?: Trends; pinned: boolean; onPin: () => void; onClose: () => void; /** «Цвет воды»; nothing in blood. */ onWater?: () => void }) {
  return (
    <section aria-label="Что сейчас в капле" className="kaplya-panel pointer-events-auto absolute left-2 top-12 z-20 flex max-h-[calc(100%-3rem)] min-h-28 w-[min(20rem,calc(100vw-1rem))] flex-col p-2.5 sm:left-3">
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <h2 className="min-w-0 flex-1 font-display text-base leading-tight text-white">Что сейчас в капле</h2>
        <Bubble size="sm" tone="#24515f" icon="pin" label={pinned ? "Открепить шкалы" : "Закрепить шкалы"} pressed={pinned} onClick={onPin} />
        <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть шкалы" onClick={onClose} />
      </div>
      <ul className="mt-1 min-h-0 overflow-y-auto overscroll-contain">
        {factors.map((f) => (
          <li key={f.id} data-factor={f.id} className="py-0.5">
            <div className="flex h-6 items-center gap-1.5">
              <Icon id={f.icon} className="size-5 shrink-0" />
              <span className="w-20 shrink-0 text-xs font-semibold text-white">{f.name}</span>
              <Gauge factor={f} trend={trends[f.id]} />
              <TrendArrow trend={trends[f.id] ?? STILL} />
              <span className="w-13 shrink-0 text-right text-xs text-mist">{f.word}</span>
            </div>
            {f.fix ? <p className="pl-6.5 text-xs font-medium leading-snug text-[#ffd98a]">{f.fix}</p> : null}
          </li>
        ))}
      </ul>
      {onWater ? (
        <button type="button" onClick={onWater} className="mt-1.5 flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white/10 text-xs font-semibold text-white">
          <Icon id="drop" className="size-5" />
          Цвет воды и почему он такой
        </button>
      ) : null}
    </section>
  );
}

/** A thermometer lying on its side: the green part is fine, the marker is the drop. */
function Gauge({ factor: f, trend = STILL, small = false }: { factor: Factor; trend?: Trend; small?: boolean }) {
  const [low, high] = f.band.map((v) => `${Math.round(v * 100)}%`);
  return (
    <span role="img" aria-label={`${f.name}: ${f.word}, ${trendWord(trend)}`} className={`relative min-w-0 flex-1 rounded-full ${small ? "h-1.5" : "h-2.5"}`} style={{ background: `linear-gradient(90deg, #d9573f, #d9a13f ${low}, #57b04a ${low}, #57b04a ${high}, #d9a13f ${high}, #d9573f)` }}>
      <span className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[#10323e] bg-white transition-[left] duration-300 ${small ? "h-3.5 w-1.5 border" : "h-4.5 w-2 border-2"}`} style={{ left: `${3 + f.at * 94}%` }} />
    </span>
  );
}
