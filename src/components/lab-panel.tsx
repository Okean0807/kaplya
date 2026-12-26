import { commas, num } from "@/ui/num";
import { useScience } from "@/components/science-context";
import type { LabDashboard } from "@/sim/lab/runner";

export type AuditCard = {
  rows: { domain: string; verdict: string }[];
  warnings: string[];
  assumptions: string[];
  limitations: string[];
  sensitivity: string;
  calibration: string;
};

type Props = {
  view: LabDashboard;
  onPreset: (id: string) => void;
  onSeed: (seed: number) => void;
  onParam: (id: string, value: number) => void;
  onStart: () => void;
  onPause: () => void;
  onStep: () => void;
  onStop: () => void;
  onSpeed: (steps: number) => void;
  onSeries: (id: string) => void;
  onExport: (kind: "json" | "csv") => void;
  onRestore: () => void;
  onSweep: () => void;
  onAudit: () => void;
  audit: AuditCard | null;
  message: string;
};

export function LabPanel(props: Props) {
  const science = useScience();
  const view = props.view;
  const active = view.series.find((row) => row.measurementId === view.activeSeries) ?? view.series[0];
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-sm">Опыт</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Песочница остаётся на месте. Опыт с организмами ставит каплю на паузу и возвращает её кнопкой внизу. Физические опыты каплю не трогают.
      </p>
      <label className="mt-2 block text-xs text-muted">
        Протокол
        <select
          className="mt-1 h-10 w-full rounded-lg bg-line px-2 text-sm text-mist"
          value=""
          onChange={(e) => {
            if (e.target.value) props.onPreset(e.target.value);
          }}
        >
          <option value="">выбрать</option>
          {view.presets.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-sm">{view.name}</p>
      {view.hypothesis ? <p className="mt-1 text-xs text-muted">{view.hypothesis}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-xs text-muted">
          {science ? "Зерно" : "Код случайности"}
          <input
            className="ml-1 h-9 w-24 rounded-lg bg-line px-2 text-sm text-mist"
            type="number"
            value={view.seed}
            onChange={(e) => props.onSeed(Number(e.target.value))}
          />
        </label>
        <span className="text-xs text-muted">
          {view.replicateLabel} · {Math.round(view.progress * 100)}%
        </span>
      </div>
      {view.parameters.length > 0 ? (
        <div className="mt-2 grid gap-1">
          {view.parameters.slice(0, 6).map((row) => (
            <label key={row.id} className="flex items-center justify-between gap-2 text-xs text-muted">
              <span className="min-w-0 truncate">
                {row.label}
                <span className="text-mist"> {row.unit}</span>
              </span>
              <input
                className="h-8 w-24 rounded-lg bg-line px-2 text-right text-sm text-mist"
                type="number"
                step="any"
                value={row.value}
                onChange={(e) => props.onParam(row.id, Number(e.target.value))}
              />
            </label>
          ))}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" className="h-9 rounded-full bg-biolume px-3 text-xs text-biolume-ink" onClick={props.onStart}>
          Пуск
        </button>
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={props.onPause}>
          Пауза
        </button>
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={props.onStep}>
          Шаг
        </button>
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={props.onStop}>
          Стоп
        </button>
        {[1, 4, 12].map((n) => (
          <button
            key={n}
            type="button"
            className={`h-9 rounded-full px-2.5 text-xs ${view.stepsPerFrame === n ? "bg-biolume text-biolume-ink" : "bg-line text-mist"}`}
            onClick={() => props.onSpeed(n)}
          >
            ×{n}
          </button>
        ))}
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={props.onSweep}>
          Влажность ×2
        </button>
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={props.onAudit}>
          Карта
        </button>
      </div>
      {props.message ? <p className="mt-2 text-xs text-mist">{props.message}</p> : null}
      {view.series.length > 0 ? (
        <label className="mt-2 block text-xs text-muted">
          Кривая
          <select
            className="mt-1 h-9 w-full rounded-lg bg-line px-2 text-sm text-mist"
            value={view.activeSeries}
            onChange={(e) => props.onSeries(e.target.value)}
          >
            {view.series.map((row) => (
              <option key={row.measurementId} value={row.measurementId}>
                {row.measurementId} ({row.unit})
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {active ? <SeriesPlot points={active.points} unit={active.unit} /> : null}
      {science && view.stats ? (
        <p className="mt-1 text-xs text-muted tabular-nums">
          среднее {view.stats.mean.toPrecision(4)} · σ {view.stats.stdev.toPrecision(3)} · {view.stats.min.toPrecision(3)}…{view.stats.max.toPrecision(3)} · n {view.stats.n}
        </p>
      ) : null}
      {science && view.conservation ? (
        <p className="mt-2 text-xs text-muted tabular-nums">
          Баланс: вода {view.conservation.water.residual.toExponential(2)} · C {view.conservation.carbon.residual.toExponential(2)} · N{" "}
          {view.conservation.nitrogen.residual.toExponential(2)} · P {view.conservation.phosphorus.residual.toExponential(2)} · O₂{" "}
          {view.conservation.oxygen.residual.toExponential(2)}
        </p>
      ) : null}
      {view.warnings.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1">
          {view.warnings.slice(0, 6).map((warning) => (
            <li key={`${warning.code}-${warning.text}`} className="text-xs text-mist">
              {warning.text}
            </li>
          ))}
        </ul>
      ) : null}
      {view.populations.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1">
          {view.populations.slice(0, 5).map((row) => (
            <li key={row.name} className="flex justify-between text-xs text-muted">
              <span className="truncate">{row.name}</span>
              <span className="tabular-nums">
                {row.count}
                {science ? ` · ${num(row.biomass / 1000, 1)} нг` : ""}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {view.pedigree.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-0.5">
          {view.pedigree.slice(0, 6).map((node) => (
            <li key={`${node.depth}-${node.name}`} className="truncate text-xs text-muted" style={{ paddingLeft: node.depth * 10 }}>
              {node.name}
              {node.alive <= 0 ? " · исчез" : ` · ${node.alive}`}
            </li>
          ))}
        </ul>
      ) : null}
      {view.trophic.length > 0 ? (
        <div className="mt-2 flex flex-col gap-1">
          {view.trophic.map((row) => (
            <div key={row.label} className="text-xs text-muted">
              <div className="flex justify-between">
                <span>{row.label}</span>
                {science ? <span className="tabular-nums">{num(row.biomass / 1000, 1)} нг</span> : null}
              </div>
              <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full bg-biolume"
                  style={{ width: `${Math.max(2, Math.min(100, row.biomass / 80))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {science && view.edges.length > 0 ? (
        <p className="mt-1 text-xs text-muted">Связи пищи: {view.edges.map((edge) => edge.kind).slice(0, 4).join(", ")}</p>
      ) : null}
      {science && view.fluxes.length > 0 ? (
        <p className="mt-1 text-xs text-muted tabular-nums">
          {view.fluxes.map((row) => `${row.label} ${commas(String(row.value))}`).join(" · ")}
        </p>
      ) : null}
      {science && view.energy.length > 0 ? (
        <p className="mt-1 text-xs text-muted tabular-nums">Энергия (скорости, не джоули): {view.energy.map((row) => `${row.label} ${commas(String(row.value))}`).join(" · ")}</p>
      ) : null}
      {science && view.biomassNote ? <p className="mt-1 text-xs text-muted">{view.biomassNote}</p> : null}
      {props.audit && props.audit.rows.length > 0 ? (
        <div className="mt-2">
          <p className="text-xs text-muted">Карта проверки — приближение, не ярлык точности.</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {props.audit.rows.map((row) => (
              <li key={row.domain} className="flex justify-between text-xs text-mist">
                <span>{row.domain}</span>
                <span className="tabular-nums">{row.verdict}</span>
              </li>
            ))}
          </ul>
          {props.audit.warnings.length > 0 ? (
            <ul className="mt-1 flex flex-col gap-0.5">
              {props.audit.warnings.map((line) => (
                <li key={line} className="text-xs text-muted">
                  {line}
                </li>
              ))}
            </ul>
          ) : null}
          {props.audit.sensitivity ? <p className="mt-1 text-xs text-muted">{props.audit.sensitivity}</p> : null}
          {props.audit.calibration ? <p className="mt-1 text-xs text-muted">{props.audit.calibration}</p> : null}
          <p className="mt-1 text-xs text-muted">Допущения</p>
          <ul className="flex flex-col gap-0.5">
            {props.audit.assumptions.map((line) => (
              <li key={line} className="text-xs text-muted">
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted">Ограничения</p>
          <ul className="flex flex-col gap-0.5">
            {props.audit.limitations.map((line) => (
              <li key={line} className="text-xs text-muted">
                {line}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {view.report.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-0.5">
          {view.report.map((line) => (
            <li key={line} className="text-xs text-muted">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1">
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={() => props.onExport("json")}>
          JSON
        </button>
        <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={() => props.onExport("csv")}>
          CSV
        </button>
        {view.tookPond ? (
          <button type="button" className="h-9 rounded-full bg-line px-3 text-xs text-mist" onClick={props.onRestore}>
            Вернуть каплю
          </button>
        ) : null}
      </div>
    </div>
  );
}

function SeriesPlot({ points, unit }: { points: { experimentTime: number; value: number }[]; unit: string }) {
  const finite = points.filter((p) => Number.isFinite(p.value));
  if (finite.length < 2) return null;
  let lo = finite[0]!.value;
  let hi = lo;
  let t0 = finite[0]!.experimentTime;
  let t1 = t0;
  for (const p of finite) {
    if (p.value < lo) lo = p.value;
    if (p.value > hi) hi = p.value;
    if (p.experimentTime < t0) t0 = p.experimentTime;
    if (p.experimentTime > t1) t1 = p.experimentTime;
  }
  const span = hi - lo || 1;
  const dt = t1 - t0 || 1;
  const d = finite
    .map((p) => {
      const x = ((p.experimentTime - t0) / dt) * 280 + 8;
      const y = 78 - ((p.value - lo) / span) * 64;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 296 96" className="mt-2 h-24 w-full rounded-lg bg-ink/60">
      <polyline fill="none" stroke="currentColor" strokeWidth="1.6" points={d} className="text-biolume" />
      <text x="8" y="14" fill="currentColor" fontSize="9" className="text-muted">
        {unit}
      </text>
    </svg>
  );
}
