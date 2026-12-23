import type { RefObject } from "react";
import { LAB_COLORS } from "@/cell-lab/draw";
import type { OrganelleId } from "@/cell-lab/genes";
import { fitView, organelleAt, toCell, type Shape } from "@/cell-lab/layout";
import { organelleCard } from "@/cell-lab/organelles";
import type { CellDetails } from "@/ui/inspect";

const LEGEND = [
  { color: LAB_COLORS.mrna, label: "мРНК" },
  { color: LAB_COLORS.ribosome, label: "рибосома" },
  { color: LAB_COLORS.peptide, label: "белок" },
  { color: LAB_COLORS.broken, label: "× разрыв" },
  { color: LAB_COLORS.repair, label: "дуга: ремонт" },
];

/** The section itself. The same parts are listed as buttons, so a keyboard reaches everything a tap does. */
export function CellCanvas({
  canvasRef,
  domain,
  shapes,
  selected,
  onSelect,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  domain: CellDetails["domain"];
  shapes: readonly Shape[];
  selected: OrganelleId | null;
  onSelect: (id: OrganelleId | null) => void;
}) {
  const ids = [...new Set(shapes.map((s) => s.id))].reverse();
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-dashed border-mist/35 bg-ink-2/40">
        <div className="relative min-h-0 flex-1">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={domain === "prokaryote" ? "Разрез бактериальной клетки, иллюстрация" : "Разрез клетки с ядром, иллюстрация"}
            className="absolute inset-0 size-full cursor-pointer touch-manipulation"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const fit = fitView(box.width, box.height);
              onSelect(organelleAt(shapes, toCell(fit, e.clientX - box.left, e.clientY - box.top)));
            }}
          />
        </div>
        <ul className="flex shrink-0 flex-wrap gap-x-2.5 px-2 pb-1.5 text-[11px] text-muted">
          {LEGEND.map((l) => (
            <li key={l.label} className="flex items-center gap-1">
              <span className="size-2 rounded-full" style={{ background: l.color }} />
              {l.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex shrink-0 gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Части клетки">
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={selected === id}
            onClick={() => onSelect(id)}
            className={`h-9 shrink-0 rounded-full px-3 text-xs ${
              selected === id ? "bg-biolume font-medium text-biolume-ink" : "border border-line bg-ink-2 text-mist hover:bg-line/70"
            }`}
          >
            {organelleCard(id, domain).title}
          </button>
        ))}
      </div>
    </div>
  );
}
