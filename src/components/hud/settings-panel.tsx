import { num } from "@/ui/num";
import type { Snapshot } from "@/sim/world";

const PERF_MODES = [
  ["full", "Полный"],
  ["balanced", "Ровный"],
  ["fast", "Быстрый"],
] as const;

export type PerfMode = (typeof PERF_MODES)[number][0];

/** Settings of the view and of the device. None of them is saved into the drop. */
export function SettingsPanel({
  easy,
  science,
  onScience,
  soundOn,
  onToggleSound,
  meterOn,
  onToggleMeter,
  detailOn,
  onToggleDetail,
  snap,
  onSetPerfMode,
}: {
  /** The «Чайник» mode always speaks plainly, so the choice of words is not offered there. */
  easy: boolean;
  science: boolean;
  onScience: (on: boolean) => void;
  soundOn: boolean;
  onToggleSound: () => void;
  /** The small counter of cells and frames over the drop. */
  meterOn: boolean;
  onToggleMeter: () => void;
  /** Milliseconds of the model and of the picture next to the counter. */
  detailOn: boolean;
  onToggleDetail: () => void;
  snap: Snapshot | null;
  onSetPerfMode: (mode: PerfMode) => void;
}) {
  return (
    <section aria-label="Настройки" className="mt-4 flex flex-col gap-2 rounded-xl border border-line/80 bg-ink-2/75 p-3">
      {easy ? null : (
        <Switch
          label="Научные термины"
          hint="Формулы, научные слова и точные единицы вместо простых слов"
          on={science}
          onToggle={() => onScience(!science)}
        />
      )}
      <Switch label="Звук капли" hint="Тихие звуки событий в воде" on={soundOn} onToggle={onToggleSound} />
      <Switch label="Счётчик клеток и кадров" hint="Маленькая строка над каплей" on={meterOn} onToggle={onToggleMeter} />
      <Switch label="Подробный FPS" hint="Сколько миллисекунд кадра берут модель и рисование" on={detailOn} onToggle={onToggleDetail} />
      {snap && snap.mode !== "laboratory" ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-mist">Плавность</span>
          <div role="group" aria-label="Плавность" className="flex h-10 overflow-hidden rounded-xl border border-line/70 text-xs">
            {PERF_MODES.map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={snap.pace.mode === mode}
                onClick={() => onSetPerfMode(mode)}
                className={`px-3 ${snap.pace.mode === mode ? "bg-biolume font-medium text-biolume-ink" : "text-mist"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {science && !easy && snap?.pace ? (
        <p className="text-xs text-muted tabular-nums">
          {snap.pace.fps.toFixed(0)} кадр/с · {snap.pace.sps.toFixed(0)} шаг/с · {snap.pace.agents} клеток ·{" "}
          {num(snap.pace.stepMs, 1)} мс · {snap.pace.bottleneck}
          {snap.pace.memoryMB > 0 ? ` · ${snap.pace.memoryMB.toFixed(0)} МБ` : ""}
          {snap.pace.mode !== "full" ? " · упрощённый рисунок" : ""}
        </p>
      ) : null}
    </section>
  );
}

function Switch({ label, hint, on, onToggle }: { label: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="flex min-h-10 w-full items-center justify-between gap-3 text-left"
    >
      <span>
        <span className="block text-sm text-mist">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${on ? "justify-end bg-biolume" : "justify-start bg-line"}`}
      >
        <span className={`size-5 rounded-full ${on ? "bg-biolume-ink" : "bg-mist"}`} />
      </span>
    </button>
  );
}
