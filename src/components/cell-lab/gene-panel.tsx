import { num } from "@/ui/num";
import { LOCAL_ONLY } from "@/cell-lab/bridge";
import type { CellLab, GeneControl, LabAction, LabGene } from "@/cell-lab/sim";
import { DropButton, Refusal, type DropLink } from "./action-panel";
import { LabButton, SourceTag } from "./ui";

const CONTROLS: { id: GeneControl; label: string }[] = [
  { id: "off", label: "Выкл" },
  { id: "low", label: "Слабо" },
  { id: "normal", label: "Норма" },
  { id: "high", label: "Сильно" },
];

/** `genes`: the whole genome, or only the genes of the chosen part of the cell. */
export function GenePanel({ lab, genes, act, drop }: { lab: CellLab; genes: LabGene[]; act: (a: LabAction) => void; drop: DropLink }) {
  const broken = new Set(lab.lesions.map((l) => lab.genes[l.gene]!.locus));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted">
        <span className="font-medium text-mist">Переключатель работает только на стенде.</span> {LOCAL_ONLY.gene}
      </p>
      <div className="rounded-lg border border-solid border-line bg-ink-2/70 p-2">
        <div className="flex flex-wrap items-center gap-2">
          <SourceTag source="toDrop" />
          <DropButton action={{ type: "mutate" }} drop={drop} label="Случайная мутация в капле" />
        </div>
        <Refusal text={drop.refusal({ type: "mutate" })} />
      </div>
      <ul className="flex flex-col gap-2">
        {genes.map((g) => (
          <li key={g.locus} className="rounded-xl border border-line p-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-sm text-mist">{g.label}</span>
              {broken.has(g.locus) ? <span className="text-xs text-coral">× ДНК разорвана</span> : null}
            </div>
            <p className="rounded border border-solid border-line bg-ink-2/70 px-2 py-1 text-xs text-muted">
              {!g.known
                ? "В капле гена ещё нет: каталаза появляется после первой встречи с H₂O₂. Числа условные."
                : g.present
                  ? `Из капли: аллель ${num(g.allele, 2)}, экспрессия ${num(g.expression, 2)}`
                  : "Из капли: ген потерян"}
            </p>
            {g.present ? (
              <div className="mt-1.5 rounded border border-dashed border-mist/35 px-2 py-1.5">
                <p className="text-xs text-muted">
                  {g.protein}: белок {g.start > 0 ? Math.round((g.level / g.start) * 100) : 0} % от начала, {g.tx > 0 ? "ген читается" : "ген молчит"}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label={`Ген «${g.label}»`}>
                  {CONTROLS.map((c) => (
                    <LabButton key={c.id} active={g.control === c.id} disabled={!lab.alive} onClick={() => act({ type: "gene", locus: g.locus, control: c.id })}>
                      {c.label}
                    </LabButton>
                  ))}
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
