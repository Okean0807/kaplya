import { useState } from "react";
import { Orbit, RotateCcw, Wind, X } from "lucide-react";
import type { FieldView, SimMode, Snapshot } from "@/sim/world";
import type { DropletGeometry } from "@/sim/physics/droplet";
import { SEASON_LABEL, WEATHER_LABEL } from "@/sim/world/shared";
import type { LabDashboard } from "@/sim/lab/runner";
import { LabPanel, type AuditCard } from "@/components/lab-panel";
import { DropletSizePanel } from "@/components/drawers/droplet-size-panel";
import {
  FIELD_GROUPS,
  wordChem,
  wordExposure,
  wordLight,
  wordMut,
  wordTemp,
  type EnvTab,
} from "@/components/hud/types";

const TABS: { id: EnvTab; label: string }[] = [
  { id: "medium", label: "Условия" },
  { id: "droplet", label: "Капля" },
  { id: "fields", label: "Поля и сводка" },
  { id: "lab", label: "Опыт" },
];

export function EnvironmentDrawer({
  snap,
  droplet,
  activeTab,
  onTab,
  onClose,
  labView,
  labNote,
  audit,
  onModeChange,
  onLabPreset,
  onLabSeed,
  onLabParam,
  onLabStart,
  onLabPause,
  onLabStep,
  onLabStop,
  onLabSpeed,
  onLabSeries,
  onLabExport,
  onLabRestore,
  onLabSweep,
  onLabAudit,
  onFieldView,
  onBeginDrying,
  onPourFresh,
  onNudge,
  onExposure,
  onLight,
  onTemp,
  onMutation,
  onChemistry,
  onChangeVolumeUl,
  onToggleOrbit,
  onStir,
  onResetWorld,
}: {
  snap: Snapshot;
  droplet: DropletGeometry;
  activeTab: EnvTab;
  onTab: (tab: EnvTab) => void;
  onClose: () => void;
  labView: LabDashboard;
  labNote: string;
  audit: AuditCard | null;
  onModeChange: (mode: SimMode) => void;
  onLabPreset: (id: string) => void;
  onLabSeed: (seed: number) => void;
  onLabParam: (id: string, value: number) => void;
  onLabStart: () => void;
  onLabPause: () => void;
  onLabStep: () => void;
  onLabStop: () => void;
  onLabSpeed: (steps: number) => void;
  onLabSeries: (id: string) => void;
  onLabExport: (kind: "json" | "csv") => void;
  onLabRestore: () => void;
  onLabSweep: () => void;
  onLabAudit: () => void;
  onFieldView: (id: FieldView) => void;
  onBeginDrying: () => void;
  onPourFresh: () => void;
  onNudge: (kind: "airflow" | "tilt") => void;
  onExposure: (v: number) => void;
  onLight: (v: number) => void;
  onTemp: (v: number) => void;
  onMutation: (v: number) => void;
  onChemistry: (v: number) => void;
  onChangeVolumeUl: (volumeUl: number, conserve: boolean) => void;
  onToggleOrbit: () => void;
  onStir: () => void;
  onResetWorld: () => void;
}) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="rounded-2xl border border-line bg-ink-2/90 p-3 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
        <div className="flex flex-wrap items-center gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              onClick={() => onTab(tab.id)}
              className={`h-9 rounded-full px-3 text-xs ${
                activeTab === tab.id ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть панель среды"
          className="flex size-8 items-center justify-center rounded-full bg-line/70 text-muted hover:text-mist"
        >
          <X className="size-4" />
        </button>
      </div>

      {activeTab === "medium" ? (
        <div className="mt-3">
          <p className="text-sm">
            Снаружи {SEASON_LABEL[snap.season]}, {WEATHER_LABEL[snap.weather]}
            {" · "}
            {droplet.volumeUl.toFixed(2)} мкл
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Дождь настежь разливает каплю почти в десять раз: вода пресная, жизнь редеет, потом капля снова
            сжимается и соли густеют. Снег и мороз прячут клетки в цисты; пыль мутит воду и приносит чужих.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={snap.mode === "sandbox"}
              onClick={() => onModeChange("sandbox")}
              className={`h-10 rounded-full px-3 text-xs ${
                snap.mode === "sandbox" ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
              }`}
            >
              Песочница
            </button>
            <button
              type="button"
              aria-pressed={snap.mode === "laboratory"}
              onClick={() => onModeChange("laboratory")}
              className={`h-10 rounded-full px-3 text-xs ${
                snap.mode === "laboratory" ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
              }`}
            >
              Лаборатория
            </button>
          </div>
          <p className="mt-1 text-xs text-muted">
            {snap.mode === "laboratory"
              ? "Закрытая капля: без воздуха, дождя и подсева."
              : "Открытая лужа: погода меняет воду, воздух обменивается газом."}
          </p>

          <div className="mt-2 flex flex-wrap gap-1">
            <button type="button" onClick={onBeginDrying} className="h-9 rounded-full bg-line px-2.5 text-xs text-mist">
              Сушь
            </button>
            <button type="button" onClick={onPourFresh} className="h-9 rounded-full bg-line px-2.5 text-xs text-mist">
              Вода
            </button>
            <button type="button" onClick={() => onNudge("airflow")} className="h-9 rounded-full bg-line px-2.5 text-xs text-mist">
              Ветер
            </button>
            <button type="button" onClick={() => onNudge("tilt")} className="h-9 rounded-full bg-line px-2.5 text-xs text-mist">
              Наклон
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-4">
            <Meter label="Минералы" value={snap.mineralRich} tone="#f0d78a" />
            <Meter label="Органика" value={snap.organic} tone="#7dce6a" />
            <Meter label="Соль" value={snap.salt} tone="#d7f4ff" />
            <Meter label="Муть" value={snap.silt} tone="#c4a46a" />
            <Meter label="Осадок" value={snap.sediment} tone="#a67c52" />
            <Meter label="Занос" value={snap.influx} tone="#7ec8ff" />
            <Meter label="Разлив" value={snap.flood} tone="#6ec4e0" />
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <RangeSlider
              label="Открытость"
              value={wordExposure(snap.exposure)}
              min={0}
              max={1}
              step={0.01}
              current={snap.exposure}
              onChange={onExposure}
            />
            <RangeSlider
              label="Свет"
              value={wordLight(snap.lightPower)}
              min={0.2}
              max={1.35}
              step={0.01}
              current={snap.lightPower}
              onChange={onLight}
            />
            <RangeSlider
              label="Тепло"
              value={wordTemp(snap.temp)}
              min={0.5}
              max={1.55}
              step={0.01}
              current={snap.temp}
              onChange={onTemp}
            />
            <RangeSlider
              label="Мутации"
              value={wordMut(snap.mutation)}
              min={0.35}
              max={2.3}
              step={0.01}
              current={snap.mutation}
              onChange={onMutation}
            />
            <RangeSlider
              label="Химия"
              value={wordChem(snap.chemistry)}
              min={-1}
              max={1}
              step={0.01}
              current={snap.chemistry}
              onChange={onChemistry}
            />
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={snap.orbit}
              onClick={onToggleOrbit}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-3 text-xs ${
                snap.orbit ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
              }`}
            >
              <Orbit className="size-4" />
              Свет по кругу
            </button>
            <button
              type="button"
              onClick={onStir}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-line px-3 text-xs text-mist"
            >
              <Wind className="size-4" />
              Встряхнуть
            </button>
            {confirmReset ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onResetWorld();
                    setConfirmReset(false);
                  }}
                  className="h-10 rounded-full bg-coral px-3 text-xs font-medium text-ink"
                >
                  Смыть
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="h-10 rounded-full bg-line px-3 text-xs text-mist"
                >
                  Оставить
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-line px-3 text-xs text-mist"
              >
                <RotateCcw className="size-4" />
                Заново
              </button>
            )}
          </div>
        </div>
      ) : null}

      {activeTab === "droplet" ? (
        <div className="mt-3">
          <DropletSizePanel droplet={droplet} onChangeVolumeUl={onChangeVolumeUl} />
        </div>
      ) : null}

      {activeTab === "fields" ? (
        <div className="mt-3 flex flex-col gap-3">
          {FIELD_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-xs text-muted">{group.title}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={snap.fieldView === item.id}
                    onClick={() => onFieldView(item.id)}
                    className={`h-8 rounded-full px-2.5 text-xs ${
                      snap.fieldView === item.id ? "bg-biolume text-biolume-ink font-medium" : "bg-line text-mist"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="border-t border-line pt-2 text-xs text-muted tabular-nums">
            <p>
              Сообщество: Шеннон {snap.ecology.shannon.toFixed(2)} · Симпсон {snap.ecology.simpson.toFixed(2)} ·
              ровность {snap.ecology.evenness.toFixed(2)} · виды {snap.ecology.richness} · свет{" "}
              {(snap.ecology.trophic.phototroph / 1000).toFixed(1)} · гетеро{" "}
              {(snap.ecology.trophic.heterotroph / 1000).toFixed(1)} · хищн.{" "}
              {(snap.ecology.trophic.predator / 1000).toFixed(1)} · разлож.{" "}
              {(snap.ecology.trophic.decomposer / 1000).toFixed(1)} нг
              {snap.ecology.attached > 0 ? ` · на стенке ${snap.ecology.attached}` : ""}
            </p>
            <p className="mt-1">
              Гены: разнообразие {snap.genetics.diversity.toFixed(2)} · гетерозиготность{" "}
              {snap.genetics.heterozygosity.toFixed(2)} · Ne {snap.genetics.effectiveN.toFixed(0)} · сродство к O₂{" "}
              {snap.genetics.oxygenAffinity.toFixed(2)}
              {snap.genetics.migrations > 0 ? ` · переходы ${snap.genetics.migrations}` : ""}
              {snap.genetics.dormantLines > 0 ? ` · спят ${snap.genetics.dormantLines}` : ""}
              {snap.genetics.extinct > 0 ? ` · исчезло ${snap.genetics.extinct}` : ""}
            </p>
            <p className="mt-1">
              Плёнка {(snap.microbial.attachedBiomass / 1000).toFixed(1)} нг · свободно{" "}
              {(snap.microbial.freeBiomass / 1000).toFixed(1)} нг · EPS {snap.microbial.eps.toFixed(3)} · сигнал{" "}
              {snap.microbial.signal.toFixed(3)}
              {snap.microbial.phages > 0 ? ` · фаги ${snap.microbial.phages}` : ""}
              {snap.microbial.infected > 0 ? ` · заражено ${snap.microbial.infected}` : ""}
              {snap.microbial.dormant > 0 ? ` · спят ${snap.microbial.dormant}` : ""}
            </p>
            <p className="mt-1">
              Капля: {snap.physics.phaseLabel} · край {snap.physics.surfaceC.toFixed(1)}° · вода{" "}
              {snap.physics.bulkC.toFixed(1)}° · угол {snap.physics.contactAngle.toFixed(0)}° · натяжение{" "}
              {snap.physics.tension.toFixed(0)}
              {snap.physics.drying ? " · сушь" : ""}
              {snap.physics.incline > 1 ? ` · наклон ${snap.physics.incline.toFixed(0)}°` : ""}
            </p>
          </div>
        </div>
      ) : null}

      {activeTab === "lab" ? (
        <div className="mt-2">
          {snap.mode !== "laboratory" ? (
            <div className="rounded-xl bg-ink/50 p-3 text-xs text-muted">
              <p>Для запуска воспроизводимых протоколов переключите каплю в режим «Лаборатория».</p>
              <button
                type="button"
                onClick={() => onModeChange("laboratory")}
                className="mt-2 h-9 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink"
              >
                Включить лабораторию
              </button>
            </div>
          ) : (
            <LabPanel
              view={labView}
              message={labNote}
              onPreset={onLabPreset}
              onSeed={onLabSeed}
              onParam={onLabParam}
              onStart={onLabStart}
              onPause={onLabPause}
              onStep={onLabStep}
              onStop={onLabStop}
              onSpeed={onLabSpeed}
              onSeries={onLabSeries}
              onExport={onLabExport}
              onRestore={onLabRestore}
              onSweep={onLabSweep}
              onAudit={onLabAudit}
              audit={audit}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

function Meter({ label, value, tone }: { label: string; value: number; tone: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
        <span className="truncate">{label}</span>
        <span className="tabular-nums">{pct}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: tone }} />
      </div>
    </div>
  );
}

function RangeSlider({
  label,
  value,
  min,
  max,
  step,
  current,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  current: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="flex items-center justify-between gap-3">
        <span>{label}</span>
        <span className="text-muted">{value}</span>
      </span>
      <input
        className="kaplya-range mt-2"
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
