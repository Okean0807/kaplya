import { num } from "@/ui/num";
import { useState } from "react";
import { REPAIR_SLOTS, dnaIntegrity, mrnaTotal, proteinTotal, type CellLab, type LabSample } from "@/cell-lab/sim";
import { SourceBox } from "./ui";

type Row = { key: Exclude<keyof LabSample, "time">; title: string; note: string; max: number };

const ROWS: Row[] = [
  { key: "dna", title: "Целые гены", note: "100 %: ни одного разрыва", max: 1 },
  { key: "mrna", title: "мРНК", note: "100 %: как в начале", max: 1.5 },
  { key: "protein", title: "Белок", note: "100 %: как в начале", max: 1.5 },
  { key: "atp", title: "АТФ", note: "условные единицы", max: 1 },
  { key: "ros", title: "АФК", note: "условные единицы", max: 1.5 },
];
const W = 240;
const H = 44;

export function Telemetry({ lab }: { lab: CellLab }) {
  const now: Record<Row["key"], number> = {
    dna: dnaIntegrity(lab),
    mrna: lab.startMrna > 0 ? mrnaTotal(lab) / lab.startMrna : 0,
    protein: lab.startProtein > 0 ? proteinTotal(lab) / lab.startProtein : 0,
    atp: lab.atp,
    ros: lab.ros,
  };
  const [at, setAt] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <SourceBox source="lab" title={`Последняя минута, время ${lab.time.toFixed(0)} с`}>
        <div className="flex flex-col gap-3">
          {ROWS.map((r) => (
            <Spark key={r.key} row={r} history={lab.history} now={now[r.key]} at={at} onAt={setAt} />
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          Разрывов сейчас: {lab.lesions.length}, чинятся: {Math.min(REPAIR_SLOTS, lab.lesions.length)}, починено всего: {lab.repaired}.
        </p>
      </SourceBox>
      <SourceBox source="lab" title="Журнал">
        {lab.log.length === 0 ? (
          <p className="text-xs text-muted">Пока ничего не произошло. Выберите воздействие.</p>
        ) : (
          <ol className="flex max-h-48 flex-col gap-1 overflow-y-auto text-xs text-mist" tabIndex={0} aria-label="Журнал стенда">
            {[...lab.log].reverse().map((e, i) => (
              <li key={lab.log.length - i}>
                <span className="tabular-nums text-muted">{e.time.toFixed(0)} с</span> {e.text}
              </li>
            ))}
          </ol>
        )}
      </SourceBox>
    </div>
  );
}

const show = (key: Row["key"], v: number) => (key === "atp" || key === "ros" ? num(v, 2) : `${Math.round(v * 100)} %`);

function Spark({ row, history, now, at, onAt }: { row: Row; history: LabSample[]; now: number; at: number | null; onAt: (i: number | null) => void }) {
  const last = Math.max(1, history.length - 1);
  const x = (i: number) => (i / last) * W;
  const y = (v: number) => H - 2 - Math.min(1, v / row.max) * (H - 4);
  const i = at === null ? null : Math.round(at * last);
  const picked = i === null ? undefined : history[i];
  const value = picked ? picked[row.key] : now;
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-mist">
          {row.title} <span className="text-muted">{row.note}</span>
        </span>
        <span className="shrink-0 tabular-nums text-mist">
          {picked ? `${picked.time.toFixed(0)} с: ` : ""}
          {show(row.key, value)}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${row.title}: сейчас ${show(row.key, now)}`}
        className="mt-1 h-11 w-full"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onAt(Math.min(1, Math.max(0, (e.clientX - box.left) / Math.max(1, box.width))));
        }}
        onPointerLeave={() => onAt(null)}
      >
        <line x1={0} x2={W} y1={H - 2} y2={H - 2} stroke="#1c4252" vectorEffect="non-scaling-stroke" />
        {row.key === "ros" || row.key === "atp" ? null : <line x1={0} x2={W} y1={y(1)} y2={y(1)} stroke="#1c4252" vectorEffect="non-scaling-stroke" />}
        <polyline
          points={history.map((s, k) => `${x(k).toFixed(1)},${y(s[row.key]).toFixed(1)}`).join(" ")}
          fill="none"
          stroke="#4fa3b8"
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {i === null ? null : <line x1={x(i)} x2={x(i)} y1={0} y2={H} stroke="#8eafbc" vectorEffect="non-scaling-stroke" />}
      </svg>
    </figure>
  );
}
