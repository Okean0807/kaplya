import { useEffect, useRef, useState, type ReactNode } from "react";

type Stage = "min" | "peek" | "full";
const ORDER: Stage[] = ["min", "peek", "full"];

function initialStage(): Stage {
  if (typeof window !== "undefined" && window.innerWidth >= 640) return "full";
  return "peek";
}

/**
 * Collapsible cell card container working across both 2D and 3D views:
 * - Desktop (`sm+`): compact right-aligned card (`max-w-[30rem]`) leaving the microscope focal center unobstructed, collapsible by header click.
 * - Mobile (`< sm`): draggable/tappable bottom sheet (`0px` / `24vh` / `58vh`).
 */
export function Sheet3D({
  active = true,
  resetKey,
  title,
  children,
}: {
  active?: boolean;
  resetKey: unknown;
  title: string;
  children: ReactNode;
}) {
  const [stage, setStage] = useState<Stage>(() => initialStage());
  const drag = useRef<{ y: number; moved: boolean } | null>(null);

  useEffect(() => {
    setStage(initialStage());
  }, [resetKey]);

  if (!active) return <>{children}</>;

  const step = (d: 1 | -1) =>
    setStage((s) => ORDER[Math.min(2, Math.max(0, ORDER.indexOf(s) + d))]!);

  const height = stage === "min" ? "0px" : stage === "peek" ? "24vh" : "58vh";

  return (
    <div className="flex flex-col overflow-hidden rounded-t-2xl border border-line bg-ink-2/90 backdrop-blur-md sm:ml-auto sm:w-full sm:max-w-[30rem] sm:rounded-2xl">
      <button
        type="button"
        aria-label={stage === "min" ? "Развернуть карточку клетки" : "Свернуть карточку клетки"}
        aria-expanded={stage !== "min"}
        className="flex h-8 w-full touch-none items-center justify-between border-b border-line/60 px-3 text-left"
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.moved) return;
          const dy = e.clientY - d.y;
          if (Math.abs(dy) > 24) {
            d.moved = true;
            step(dy < 0 ? 1 : -1);
          }
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (!d || d.moved) return;
          if (typeof window !== "undefined" && window.innerWidth >= 640) {
            setStage((s) => (s === "min" ? "full" : "min"));
          } else {
            setStage((s) => (s === "min" ? "peek" : s === "peek" ? "full" : "min"));
          }
        }}
      >
        <span className="truncate text-xs font-medium text-mist">{title}</span>
        <span className="flex items-center gap-2">
          <span className="text-[11px] text-muted">
            {stage === "min" ? "развернуть" : stage === "peek" ? "подробнее" : "свернуть"}
          </span>
          <span aria-hidden="true" className="h-1 w-8 shrink-0 rounded-full bg-mist/45" />
        </span>
      </button>
      <div
        className="overflow-y-auto overscroll-contain transition-[max-height] duration-150"
        style={{ maxHeight: height }}
      >
        {children}
      </div>
    </div>
  );
}
