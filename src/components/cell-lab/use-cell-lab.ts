import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { drawCell } from "@/cell-lab/draw";
import { createFlow, stepFlow } from "@/cell-lab/flow";
import type { OrganelleId } from "@/cell-lab/genes";
import { shapesFor } from "@/cell-lab/layout";
import { LAB_DT, applyLabAction, createCellLab, stepCellLab, type LabAction } from "@/cell-lab/sim";
import type { CellDetails } from "@/ui/inspect";
import { reducedMotionPreferred } from "@/ui/tour";

const PANEL_MS = 200;
const STILL_FRAME_MS = 500;
/** A slow phone skips time instead of falling behind. */
const MAX_STEPS = 6;

const begin = (details: CellDetails) => {
  const lab = createCellLab(details);
  return { details, lab, flow: createFlow(lab), shapes: shapesFor(details) };
};

/** Owns the laboratory of one cell: fixed-step loop, drawing, and a slower refresh of the panels. */
export function useCellLab(initial: CellDetails, canvasRef: RefObject<HTMLCanvasElement | null>) {
  const [session, setSession] = useState(() => begin(initial));
  const [selected, setSelected] = useState<OrganelleId | null>("dna");
  const [running, setRunning] = useState(true);
  const [, setFrame] = useState(0);
  const refresh = useCallback(() => setFrame((n) => n + 1), []);
  const still = useMemo(() => reducedMotionPreferred(typeof window === "undefined" ? null : window.matchMedia.bind(window)), []);
  const view = useRef({ selected, running });
  view.current = { selected, running };

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let due = 0;
    let panel = 0;
    let drawn = Number.NEGATIVE_INFINITY;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const passed = Math.min(MAX_STEPS * LAB_DT, Math.max(0, (now - last) / 1000));
      last = now;
      if (view.current.running) {
        due += passed;
        while (due >= LAB_DT) {
          due -= LAB_DT;
          stepCellLab(session.lab);
          stepFlow(session.flow, session.lab);
        }
      }
      if (now - panel >= PANEL_MS) {
        panel = now;
        refresh();
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx || (still && now - drawn < STILL_FRAME_MS)) return;
      drawn = now;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCell(ctx, w, h, { ...session, selected: view.current.selected, still });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session, canvasRef, still, refresh]);

  return {
    ...session,
    still,
    selected,
    setSelected,
    running,
    setRunning,
    act: (action: LabAction) => {
      applyLabAction(session.lab, action);
      refresh();
    },
    restart: (details: CellDetails) => setSession(begin(details)),
  };
}
