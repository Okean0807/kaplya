import { useState } from "react";
import { Flag, RotateCcw, Square, X } from "lucide-react";
import {
  SCENARIOS,
  SCENARIO_MODE_LABELS,
  SCENARIO_STATUS_LABELS,
  scenarioOf,
  type ScenarioMode,
  type ScenarioProgress,
  type ScenarioRun,
  type ScenarioStatus,
} from "@/ui/scenarios";
import { BLOOD_SCENARIOS, type BloodScenarioId } from "@/ui/blood";
import { usePlainText, useScience } from "@/components/science-context";

type ScenarioFilter = "all" | ScenarioMode;

const FILTER_OPTIONS: { id: ScenarioFilter; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "survival", label: SCENARIO_MODE_LABELS.survival },
  { id: "crisis", label: SCENARIO_MODE_LABELS.crisis },
  { id: "whatif", label: SCENARIO_MODE_LABELS.whatif },
];

const STATUS_BADGE: Record<ScenarioStatus, string> = {
  running: "bg-biolume/20 text-biolume border-biolume/40",
  won: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
  lost: "bg-coral/20 text-coral border-coral/40",
  finished: "bg-sky-500/20 text-sky-300 border-sky-400/40",
};

function formatDuration(s: number): string {
  return `${Math.round(Math.max(0, s))} с`;
}

export function ScenarioBanner({
  run,
  progress,
  onOpenPanel,
  onRestart,
  onStop,
}: {
  run: ScenarioRun;
  progress: ScenarioProgress;
  onOpenPanel: () => void;
  onRestart: () => void;
  onStop: () => void;
}) {
  const plain = usePlainText();
  const scenario = scenarioOf(run.scenarioId);
  if (!scenario) return null;
  const pctTime = Math.round(progress.timeFraction * 100);
  const pctAlive = Math.round(progress.aliveFraction * 100);

  return (
    <div className="rounded-2xl border border-line bg-ink-2/95 px-3 py-2 text-xs text-mist">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <Flag className="size-3.5 shrink-0 text-biolume" />
          <span className="truncate font-medium">{plain(scenario.title)}</span>
          <span className="rounded-full bg-line/80 px-2 py-0.5 text-[11px] text-muted">
            {SCENARIO_MODE_LABELS[scenario.mode]}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[progress.status]}`}
          >
            {plain(SCENARIO_STATUS_LABELS[progress.status])}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenPanel}
            className="h-7 rounded-full border border-line bg-ink px-2.5 text-[11px] text-mist hover:bg-line/70"
          >
            Открыть
          </button>
          <button
            type="button"
            onClick={onRestart}
            title="Запустить заново"
            aria-label="Запустить сценарий заново"
            className="flex size-7 items-center justify-center rounded-full border border-line bg-ink text-mist hover:bg-line/70"
          >
            <RotateCcw className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onStop}
            title="Завершить сценарий"
            aria-label="Завершить сценарий"
            className="flex size-7 items-center justify-center rounded-full border border-line bg-ink text-muted hover:text-mist"
          >
            <Square className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted tabular-nums">
        <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-ink">
          <div
            className="h-full bg-biolume"
            style={{ width: `${Math.min(100, Math.max(0, pctTime))}%` }}
          />
        </div>
        <span>
          {formatDuration(progress.elapsedS)} / {formatDuration(scenario.durationS)}
        </span>
        <span>{pctAlive}% клеток</span>
        {progress.status === "running" && progress.nextLabel ? (
          <span className="truncate">далее: {progress.nextLabel}</span>
        ) : null}
      </div>
    </div>
  );
}

export function ScenarioPanel({
  activeRun,
  activeProgress,
  onStart,
  onStop,
  onClose,
  onBlood,
}: {
  /** In a drop of blood only its own drops are offered; the scenarios of the pond have no place there. */
  onBlood?: (id: BloodScenarioId) => void;
  activeRun: ScenarioRun | null;
  activeProgress: ScenarioProgress | null;
  onStart: (scenarioId: string) => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const science = useScience();
  const plain = usePlainText();
  const [filter, setFilter] = useState<ScenarioFilter>("all");
  const activeScenario = activeRun ? scenarioOf(activeRun.scenarioId) : undefined;
  const filtered = filter === "all" ? SCENARIOS : SCENARIOS.filter((s) => s.mode === filter);

  return (
    <div className="rounded-2xl border border-line bg-ink-2/95 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
        <div className="flex items-center gap-2">
          <Flag className="size-4 text-biolume" />
          <p className="font-display text-lg leading-tight">Сценарии и вызовы</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть сценарии"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>

      {onBlood ? (
        <>
          <p className="mt-2 text-xs text-muted">Начнётся новая капля крови, текущая заменится. Учебная модель, не медицинский совет.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {BLOOD_SCENARIOS.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-ink/45 p-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-mist">{s.name[science ? 1 : 0]}</p>
                  <p className="mt-0.5 text-xs leading-snug text-muted">{s.note[science ? 1 : 0]}</p>
                </div>
                <button type="button" aria-label={`Запустить: ${s.name[science ? 1 : 0]}`} onClick={() => onBlood(s.id)} className="h-10 shrink-0 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink">
                  Запустить
                </button>
              </div>
            ))}
          </div>
        </>
      ) : (
      <>
      <div className="mt-2 flex flex-wrap gap-1">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={filter === opt.id}
            onClick={() => setFilter(opt.id)}
            className={`h-8 rounded-full px-3 text-xs ${
              filter === opt.id ? "bg-biolume font-medium text-biolume-ink" : "bg-line text-mist"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {activeScenario && activeRun && activeProgress ? (
        <div className="mt-3 rounded-xl border border-biolume/35 bg-ink/55 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-sm font-medium text-mist">{plain(activeScenario.title)}</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[activeProgress.status]}`}
              >
                {plain(SCENARIO_STATUS_LABELS[activeProgress.status])}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onStart(activeScenario.id)}
                className="h-8 rounded-full border border-line bg-ink-2 px-3 text-xs text-mist hover:bg-line/70"
              >
                Запустить заново
              </button>
              <button
                type="button"
                onClick={onStop}
                className="h-8 rounded-full border border-line bg-ink-2 px-3 text-xs text-muted hover:text-mist"
              >
                Завершить сценарий
              </button>
            </div>
          </div>

          <div className="mt-2 h-2 overflow-hidden rounded-full bg-line/70">
            <div
              className="h-full bg-biolume"
              style={{ width: `${Math.min(100, Math.round(activeProgress.timeFraction * 100))}%` }}
            />
          </div>

          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted tabular-nums">
            <span>
              Время: {formatDuration(activeProgress.elapsedS)} /{" "}
              {formatDuration(activeScenario.durationS)}
            </span>
            <span>
              Живы: {Math.round(activeProgress.aliveFraction * 100)}% (в начале{" "}
              {activeRun.startAlive})
            </span>
            {activeProgress.status === "running" && activeProgress.nextLabel ? (
              <span>Следующее событие: {activeProgress.nextLabel}</span>
            ) : null}
          </div>

          {activeProgress.firedLabels.length > 0 ? (
            <p className="mt-1.5 text-[11px] text-muted">
              Произошло: {activeProgress.firedLabels.join(" → ")}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 grid max-h-64 grid-cols-1 gap-2 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-2">
        {filtered.map((sc) => {
          const isActive = activeRun?.scenarioId === sc.id;
          return (
            <div
              key={sc.id}
              className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 ${
                isActive ? "border-biolume/60 bg-ink/70" : "border-line/80 bg-ink/45"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-sm font-medium text-mist">{plain(sc.title)}</span>
                  <span className="rounded-full bg-line px-2 py-0.5 text-[11px] text-muted">
                    {SCENARIO_MODE_LABELS[sc.mode]}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{plain(sc.summary)}</p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-muted tabular-nums">
                  {formatDuration(sc.durationS)} · {sc.events.length} соб.
                </span>
                <button
                  type="button"
                  onClick={() => onStart(sc.id)}
                  className="h-8 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink"
                >
                  {isActive ? "Заново" : "Запустить"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-2.5 text-[11px] text-muted">
        {science
          ? "Цели сценариев — игровые ориентиры поверх текущей модели; научные тесты и 57 пресетов не меняются."
          : "Цели сценариев игровые: это не научный опыт."}
      </p>
      </>
      )}
    </div>
  );
}
