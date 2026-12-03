import { useEffect, useRef, useState, type ReactNode } from "react";

type Stage = "min" | "peek" | "full";
const ORDER: Stage[] = ["min", "peek", "full"];

/**
 * Bottom sheet for the cell card in the 3D view: about 12% of the screen height by default (header + a few lines), up to 40% when pulled up,
 * folded to a thin strip when swiped down. With `active` false it is transparent (the 2D layout is unchanged).
 */
export function Sheet3D({ active, resetKey, title, children }: { active: boolean; resetKey: unknown; title: string; children: ReactNode }) {
  const [stage, setStage] = useState<Stage>("peek");
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  useEffect(() => setStage("peek"), [resetKey]);
  if (!active) return <>{children}</>;
  const step = (d: 1 | -1) => setStage((s) => ORDER[Math.min(2, Math.max(0, ORDER.indexOf(s) + d))]!);
  const height = stage === "min" ? "0px" : stage === "peek" ? "7vh" : "40vh";
  return (
    <div className="flex flex-col overflow-hidden rounded-t-2xl border border-line bg-ink-2/80 backdrop-blur-md">
      <button
        type="button"
        aria-label={stage === "min" ? "Развернуть карточку" : "Свернуть карточку"}
        aria-expanded={stage !== "min"}
        className="flex h-9 w-full touch-none items-center justify-between px-3 text-left"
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
          if (d && !d.moved) setStage((s) => (s === "min" ? "peek" : s === "peek" ? "full" : "min"));
        }}
      >
        <span className="truncate text-sm font-medium">{title}</span>
        <span aria-hidden="true" className="h-1 w-10 shrink-0 rounded-full bg-mist/50" />
      </button>
      <div className="overflow-y-auto overscroll-contain transition-[max-height] duration-150" style={{ maxHeight: height }}>
        {children}
      </div>
    </div>
  );
}
