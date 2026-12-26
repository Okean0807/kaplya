import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  TOUR_STEPS,
  clampStep,
  highlightFrame,
  nextStep,
  prevStep,
  reducedMotionPreferred,
  tourBody,
  type TourRect,
} from "@/ui/tour";

/**
 * Non-blocking 30-second tour card. The simulation keeps running; only Esc and the arrow
 * keys are handled while the card has focus. A missing anchor just centres the card.
 */
export function TourOverlay({
  open,
  blood,
  onFinish,
  onSkip,
}: {
  open: boolean;
  /** The drop on the screen is plasma. */
  blood: boolean;
  onFinish: () => void;
  onSkip: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [frame, setFrame] = useState<TourRect | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const reduced = reducedMotionPreferred(
    typeof window === "undefined" ? null : window.matchMedia?.bind(window),
  );

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  const step = TOUR_STEPS[clampStep(index)];

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.anchor}"]`);
      const r = el?.getBoundingClientRect();
      setFrame(
        highlightFrame(r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null, {
          width: window.innerWidth,
          height: window.innerHeight,
        }),
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open, step.anchor]);

  useEffect(() => {
    if (open) cardRef.current?.focus();
  }, [open, index]);

  if (!open) return null;

  const advance = () => {
    const next = nextStep(index);
    if (next === "finish") onFinish();
    else setIndex(next);
  };
  // a card over the lower menu would hide the very buttons it explains
  const lift = frame && frame.top > window.innerHeight / 2 ? { bottom: window.innerHeight - frame.top + 10 } : undefined;
  const last = index >= TOUR_STEPS.length - 1;

  return (
    <div className="pointer-events-none fixed inset-0 z-40">
      {frame ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed rounded-xl border-2 border-biolume ${
            reduced ? "" : "transition-all duration-200"
          }`}
          style={{
            top: frame.top,
            left: frame.left,
            width: frame.width,
            height: frame.height,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.35)",
          }}
        />
      ) : null}
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-labelledby="kaplya-tour-title"
        aria-describedby="kaplya-tour-body"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onSkip();
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            advance();
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            setIndex(prevStep(index));
          }
        }}
        style={lift}
        className="pointer-events-auto fixed inset-x-3 bottom-3 mx-auto flex max-w-md flex-col gap-2 rounded-2xl border border-line bg-ink/95 p-4 text-mist shadow-2xl outline-none backdrop-blur-md sm:inset-x-auto sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-biolume">
              Тур · шаг {index + 1} из {TOUR_STEPS.length}
            </p>
            <h2 id="kaplya-tour-title" className="font-display text-lg leading-tight">
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Пропустить тур (Esc)"
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-ink-2 text-muted hover:text-mist"
          >
            <X className="size-4" />
          </button>
        </div>
        <p id="kaplya-tour-body" className="text-sm leading-relaxed text-muted" aria-live="polite">
          {tourBody(step, blood)}
        </p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onSkip}
            className="h-9 rounded-full px-3 text-xs text-muted hover:text-mist"
          >
            Пропустить
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => setIndex(prevStep(index))}
              className="h-9 rounded-full border border-line px-3 text-xs text-mist disabled:opacity-40"
            >
              Назад
            </button>
            <button
              type="button"
              onClick={advance}
              className="h-9 rounded-full bg-biolume px-4 text-xs font-medium text-biolume-ink"
            >
              {last ? "Готово" : "Далее"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
