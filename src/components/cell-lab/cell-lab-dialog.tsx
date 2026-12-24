import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { applyReturn, neighboursOf, returnRefusal, type ReturnResult } from "@/cell-lab/bridge";
import { dropletFacts, genesOf, organelleCard } from "@/cell-lab/organelles";
import type { World } from "@/sim/world";
import { readCellDetails, type CellDetails } from "@/ui/inspect";
import { readXrayState } from "@/ui/xray-state";
import { ActionPanel, type DropLink } from "./action-panel";
import { CellCanvas } from "./cell-canvas";
import { GenePanel } from "./gene-panel";
import { Telemetry } from "./telemetry";
import { LabButton, SourceBox } from "./ui";
import { useCellLab } from "./use-cell-lab";
import { useDropPause } from "./use-drop-pause";

type Tab = "act" | "part" | "genes" | "charts";
const TABS: { id: Tab; label: string }[] = [
  { id: "act", label: "Воздействия" },
  { id: "part", label: "Часть" },
  { id: "genes", label: "Гены" },
  { id: "charts", label: "Графики" },
];

type Props = {
  world: World;
  initial: CellDetails;
  /** An experiment, a protocol or a scenario owns the droplet. */
  isBusy: () => boolean;
  onDropChanged: () => void;
  onClose: () => void;
};

export default function CellLabDialog({ world, initial, isBusy, onDropChanged, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { lab, shapes, details, act, restart, selected, setSelected, running, setRunning } = useCellLab(initial, canvasRef);
  const [tab, setTab] = useState<Tab>("act");
  const [result, setResult] = useState<ReturnResult | null>(null);
  useDropPause(world, isBusy, onDropChanged);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    // close() gives the focus back to the button that opened the laboratory
    return () => dialog?.close();
  }, []);

  // The droplet has window-level hotkeys. Key releases still pass, so no camera key stays "held".
  useEffect(() => {
    const block = (e: KeyboardEvent) => e.stopPropagation();
    window.addEventListener("keydown", block, true);
    return () => window.removeEventListener("keydown", block, true);
  }, []);

  const cellId = initial.id;
  const live = readCellDetails(world, cellId);
  const drop: DropLink = {
    refusal: (action) => returnRefusal(world, cellId, action, isBusy()),
    neighbours: neighboursOf(world, cellId),
    apply: (action) => {
      setResult(applyReturn(world, cellId, action, isBusy()));
      onDropChanged();
    },
  };
  const card = selected ? organelleCard(selected, lab.domain) : null;
  const partGenes = selected ? genesOf(lab, selected) : [];
  const pane = (id: Tab) => (tab === id ? "" : "max-lg:hidden");

  const part = (
    <div className="flex flex-col gap-3">
      {selected && card ? (
        <>
          <SourceBox source="lab" title={card.title}>
            <p className="text-sm text-mist">{card.text}</p>
            {partGenes.length > 0 ? (
              <p className="mt-1.5 text-xs text-muted">Гены этой части: {partGenes.map((g) => g.label).join(", ")}.</p>
            ) : null}
          </SourceBox>
          <SourceBox source="drop" title="Что знает модель">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              {dropletFacts(selected, live ?? details, live ? readXrayState(world, live) : null).map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="text-right tabular-nums text-mist">{f.value}</dd>
                </div>
              ))}
            </dl>
          </SourceBox>
        </>
      ) : (
        <p className="text-sm text-muted">Нажмите на часть клетки.</p>
      )}
    </div>
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cell-lab-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-ink p-0 text-mist"
    >
      <div className="flex h-full flex-col gap-2 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
        <header className="flex shrink-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id="cell-lab-title" className="truncate font-display text-lg leading-tight">
              Учебный стенд: {details.name}
            </h2>
            <p className="text-xs text-muted">Опыт на копии клетки. Процессы здесь иллюстрация, их числа не из капли. Капля на паузе.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть стенд" className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-ink-2 hover:bg-line/70">
            <X className="size-4" />
          </button>
        </header>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <LabButton disabled={!lab.alive} onClick={() => setRunning(!running)}>{running ? "Пауза" : "Продолжить"}</LabButton>
          <LabButton
            disabled={!live}
            onClick={() => {
              if (live) restart(live);
              setResult(null);
            }}
          >
            Начать заново из капли
          </LabButton>
          <p role="status" className={`text-xs ${result && !result.ok ? "text-coral" : "text-mist"}`}>
            {!lab.alive ? "Клетка погибла на стенде, в капле она не тронута. " : ""}
            {result?.text ?? ""}
          </p>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 lg:grid lg:grid-cols-[19rem_minmax(0,1fr)_21rem] lg:gap-3">
          <div className="flex h-[38dvh] shrink-0 flex-col gap-3 lg:order-2 lg:h-auto lg:min-h-0 lg:shrink">
            <div className="flex min-h-0 flex-1 flex-col *:flex-1">
              <CellCanvas
                canvasRef={canvasRef}
                domain={lab.domain}
                shapes={shapes}
                selected={selected}
                onSelect={(id) => {
                  setSelected(id);
                  if (id) setTab("part");
                }}
              />
            </div>
            <div className="hidden max-h-[34%] shrink-0 overflow-y-auto lg:block">{part}</div>
          </div>

          <div className="flex shrink-0 gap-1 overflow-x-auto lg:hidden" role="group" aria-label="Панели">
            {TABS.map((t) => (
              <LabButton key={t.id} active={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </LabButton>
            ))}
          </div>

          <div className={`min-h-0 flex-1 overflow-y-auto lg:order-1 ${pane("act")}`}>
            <ActionPanel lab={lab} act={act} drop={drop} />
          </div>
          {tab === "part" ? <div className="min-h-0 flex-1 overflow-y-auto lg:hidden">{part}</div> : null}
          <div className={`min-h-0 flex-1 flex-col gap-4 overflow-y-auto lg:order-3 lg:flex ${tab === "genes" || tab === "charts" ? "flex" : "max-lg:hidden"}`}>
            <div className={pane("charts")}>
              <Telemetry lab={lab} />
            </div>
            <div className={pane("genes")}>
              <h3 className="mb-2 hidden text-sm font-medium lg:block">Гены</h3>
              <GenePanel lab={lab} genes={lab.genes} act={act} drop={drop} />
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
