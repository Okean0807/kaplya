import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useDropPause } from "@/components/cell-lab/use-drop-pause";
import { useScience } from "@/components/science-context";
import type { World } from "@/sim/world";
import type { AtlasEntry, AtlasModel } from "@/ui/atlas";
import { sampleCellCard } from "@/ui/xray-cards";
import { isBloodKind } from "@/ui/xray-kind";
import { isCellPart, partName, type PartId, type ThingPart } from "@/ui/xray-parts";
import { sampleThingCard } from "@/ui/xray-things";
import { openSample, type SampleView } from "@/view3d/sample-view";
import { webgl2Available } from "@/view3d/support";
import { sampleParts } from "@/view3d/xray/sample";

type Props = { world: World; entry: AtlasEntry & { model: AtlasModel }; isBusy: () => boolean; onDropChanged: () => void; onClose: () => void };

const TURN: Record<string, readonly [number, number]> = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] };

export default function AtlasViewer({ world, entry, isBusy, onDropChanged, onClose }: Props) {
  const science = useScience();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<SampleView | null>(null);
  const [part, setPart] = useState<PartId | null>(null);
  const [flat, setFlat] = useState(false);
  const parts = useMemo(() => sampleParts(entry.model), [entry.model]);
  useDropPause(world, isBusy, onDropChanged);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  // The droplet has window-level hotkeys. Key releases still pass, so no camera key stays "held".
  useEffect(() => {
    const block = (e: KeyboardEvent) => {
      e.stopPropagation();
      const turn = TURN[e.key];
      if (!turn || !viewRef.current || !(e.target instanceof HTMLElement) || e.target !== holderRef.current) return;
      e.preventDefault();
      viewRef.current.nudge(...turn);
    };
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, []);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    if (!webgl2Available()) {
      setFlat(true);
      return;
    }
    // a new canvas each time: a released one cannot get a context again
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full touch-none cursor-grab";
    canvas.setAttribute("aria-hidden", "true");
    holder.appendChild(canvas);
    const has = (q: string) => window.matchMedia(q).matches;
    try {
      viewRef.current = openSample(canvas, entry.model, { still: has("(prefers-reduced-motion: reduce)"), coarse: has("(pointer: coarse)"), onPick: setPart });
    } catch {
      setFlat(true);
    }
    return () => {
      viewRef.current?.dispose();
      viewRef.current = null;
      canvas.remove();
    };
  }, [entry.model]);

  useEffect(() => viewRef.current?.setPart(part), [part]);

  const form = entry.model.type === "cell" ? entry.model.kind : undefined;
  const card = part ? (isCellPart(part) ? sampleCellCard(part, science, entry.model.type === "cell" && isBloodKind(entry.model.kind), form) : sampleThingCard(part as ThingPart, science)) : null;
  const i = science ? 1 : 0;
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="atlas-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-ink p-0 text-mist"
    >
      <div className="flex h-full flex-col gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
        <header className="flex shrink-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="atlas-title" className="font-display text-lg leading-tight">
              {entry.name[i]} <span className="ml-1 rounded-full border border-dashed border-mist/50 px-2 py-0.5 align-middle font-sans text-[11px] whitespace-nowrap">Из учебника</span>
            </h2>
            <p className="text-xs text-muted">Рисунок-образец, а не клетка из вашей капли. Капля на паузе.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть образец" className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-ink-2 hover:bg-line/70">
            <X className="size-4" />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
          {flat ? (
            <p className="rounded-xl border border-line p-3 text-sm text-muted lg:flex-1">3D недоступен: нужен WebGL2. Все части и рассказ о них есть в списке.</p>
          ) : (
            <div ref={holderRef} tabIndex={0} role="img" aria-label={`Объёмный рисунок: ${entry.name[i]}. Стрелки поворачивают.`} className="relative h-[46dvh] shrink-0 overflow-hidden rounded-2xl bg-ink-2 lg:h-auto lg:min-w-0 lg:flex-1 lg:shrink" />
          )}
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto lg:w-96 lg:flex-none">
            {part && card ? (
              <article aria-live="polite" className="text-sm leading-snug">
                <h3 className="font-medium">{partName(part, science, form)}</h3>
                <p className="mt-1">{card.what}</p>
                <p className="mt-1 text-muted">Если сломать: {card.broken}</p>
              </article>
            ) : (
              <p className="text-sm text-muted">
                {entry.text[i]} {flat ? "Выберите часть в списке." : "Поверните рисунок и нажмите на любую часть."}
              </p>
            )}
            <ul className="flex flex-wrap gap-1.5" aria-label="Части на рисунке">
              {parts.map((id) => (
                <li key={id}>
                  <button type="button" aria-pressed={part === id} onClick={() => setPart(part === id ? null : id)} className={`min-h-10 rounded-xl px-3 text-xs ${part === id ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70 text-mist hover:bg-line"}`}>
                    {partName(id, science, form)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </dialog>
  );
}
