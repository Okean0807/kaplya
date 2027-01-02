import type { LakeThing } from "@/ui/lake";
import { type EvaporationControl, EvaporationSwitch } from "@/components/evaporation-switch";
import { num } from "@/ui/num";
import { useCallback, useState } from "react";
import { ChevronDown, Orbit, RotateCcw, Wind, X } from "lucide-react";
import type { FieldView, SimMode, Snapshot } from "@/sim/world";
import type { DropletGeometry } from "@/sim/physics/droplet";
import { SEASON_LABEL, WEATHER_LABEL } from "@/sim/world/shared";
import type { LabDashboard } from "@/sim/lab/runner";
import { LabPanel, type AuditCard } from "@/components/lab-panel";
import { BloodPanel } from "@/components/drawers/blood-panel";
import type { World } from "@/sim/world";
import type { BloodScenarioId } from "@/ui/blood";
import { TrendArrow } from "@/components/easy/trend-arrow";
import { usePulse } from "@/components/easy/use-trends";
import type { Trend } from "@/ui/drop-trend";
import { DropSummary } from "@/components/drawers/drop-summary";
import { usePlainText, useScience } from "@/components/science-context";
import { PLAIN_FIELD } from "@/ui/plain-language";
import { profileText, volumeName } from "@/ui/plain-text";
import {
  ENVIRONMENT_PROFILES,
  environmentProfileOf,
  substrateContactAngleDeg,
  substrateProfileOf,
  type EnvironmentProfileId,
  type PondSubmode,
} from "@/ui/environment-profiles";
import {
  FIELD_GROUPS,
  ru,
  wordChem,
  wordExposure,
  wordLight,
  wordMut,
  wordTemp,
  type EnvTab,
} from "@/components/hud/types";

const TITLE: Record<EnvTab, string> = { medium: "Погода и условия", fields: "Слои и сводка", lab: "Лаборатория" };

export function EnvironmentDrawer({
  snap,
  droplet,
  activeTab,
  onClose,
  labView,
  labNote,
  audit,
  activeProfileId,
  pondSubmode,
  volumeHeld,
  evaporation,
  world,
  onBloodScenario,
  bloodBlind = false,
  onBloodChanged,
  onModeChange,
  onApplyProfile,
  onPondSubmode,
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
  onToggleOrbit,
  onStir,
  onResetWorld,
  onLake,
}: {
  snap: Snapshot;
  droplet: DropletGeometry;
  activeTab: EnvTab;
  onClose: () => void;
  labView: LabDashboard;
  labNote: string;
  audit: AuditCard | null;
  activeProfileId: EnvironmentProfileId | null;
  pondSubmode: PondSubmode;
  volumeHeld: boolean;
  evaporation: EvaporationControl;
  /** The drop itself: the blood panel reads it and gives treatments through the public functions of the model. */
  world: World | null;
  onBloodScenario: (id: BloodScenarioId) => void;
  /** A blind case is on: the panel of the blood keeps its readings to itself. */
  bloodBlind?: boolean;
  onBloodChanged: () => void;
  onModeChange: (mode: SimMode) => void;
  onApplyProfile: (
    id: EnvironmentProfileId,
    opts: { resetCommunity: boolean; pondSubmode?: PondSubmode },
  ) => void;
  onPondSubmode: (submode: PondSubmode) => void;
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
  onToggleOrbit: () => void;
  onStir: () => void;
  onResetWorld: () => void;
  /** A salt crystal or a film of oil, as the toys of «Чайник» give them. */
  onLake: (what: LakeThing) => void;
}) {
  const science = useScience();
  const plain = usePlainText();
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingProfileId, setPendingProfileId] = useState<EnvironmentProfileId | null>(null);
  const pendingProfile = pendingProfileId ? environmentProfileOf(pendingProfileId) : null;
  const blood = world?.blood != null;
  const { trends } = usePulse(useCallback(() => world, [world]));

  return (
    <div className="rounded-2xl border border-line bg-ink-2/95 p-3">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-2 max-sm:pb-1.5">
        <div className="min-w-0">
          <p className={`font-display text-lg leading-tight max-sm:text-base ${activeTab === "medium" ? "max-sm:sr-only" : ""}`}>{activeTab === "medium" && blood ? "Капля крови" : TITLE[activeTab]}</p>
          {activeTab === "medium" && blood ? (
            <p className="text-sm">Закрытая капля плазмы · 37 °C</p>
          ) : activeTab === "medium" ? (
            <p className="text-sm">
              Снаружи {SEASON_LABEL[snap.season]}, {WEATHER_LABEL[snap.weather]}
              {" · "}
              {volumeName(droplet.volumeUl, science)}
              {" · "}
              {snap.species} {ru(snap.species, "вид", "вида", "видов")}
            </p>
          ) : null}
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
        <div className="mt-2 sm:mt-3">
          {blood && world ? <BloodPanel world={world} trends={trends} onScenario={onBloodScenario} onChanged={onBloodChanged} blind={bloodBlind} /> : (
          <>
          <div className="flex flex-wrap gap-2">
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

          <div className="mt-2 rounded-xl bg-black/25 px-2 py-2 text-mist">
            <EvaporationSwitch {...evaporation} factors />
          </div>

          <details className="group text-xs text-muted">
            <summary className="flex h-10 w-fit cursor-pointer list-none items-center gap-1 text-biolume sm:h-8 [&::-webkit-details-marker]:hidden">
              Что делает погода
              <ChevronDown className="size-4 group-open:rotate-180" />
            </summary>
            <p className="leading-relaxed">
              Если капля открыта, дождь разливает её почти в десять раз: вода пресная, жизнь редеет, потом капля снова
              сжимается и соли густеют. В снег и мороз клетки засыпают; пыль мутит воду и приносит чужих.
            </p>
            <p className="mt-1 leading-relaxed">
              Открытую каплю погода ещё и доливает, поэтому скорость испарения меняет её размер мало. Стекло держит размер
              и не пускает дождь, но засуха и пыль солят воду и под ним.
            </p>
          </details>

          <div className="mt-1 grid grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-4">
            <Meter label="Минералы" value={snap.mineralRich} tone="#f0d78a" />
            <Meter label="Органика" value={snap.organic} tone="#7dce6a" />
            <Meter label="Соль" value={snap.salt} tone="#d7f4ff" trend={trends.salt} />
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
            <button type="button" onClick={() => onLake("crystal")} className="inline-flex h-10 items-center gap-2 rounded-full bg-line px-3 text-xs text-mist">
              Кристалл соли
            </button>
            <button type="button" onClick={() => onLake("oil")} className="inline-flex h-10 items-center gap-2 rounded-full bg-line px-3 text-xs text-mist">
              Плёнка масла
            </button>
            {world?.oil ? (
              <button type="button" onClick={() => onLake("no-oil")} className="inline-flex h-10 items-center gap-2 rounded-full bg-line px-3 text-xs text-mist">
                Убрать масло
              </button>
            ) : null}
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

          </>
          )}

          {/* the ready drops are all of water: from the blood the way there is the switch of worlds */}
          {blood ? null : (
          <div className="mt-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-mist">Готовые капли</p>
              <span className="text-[11px] text-muted">поверхность, размер и жители</span>
            </div>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ENVIRONMENT_PROFILES.map((profile) => {
                const selected = activeProfileId === profile.id;
                const pending = pendingProfileId === profile.id;
                const subShort = substrateProfileOf(profile.substrate).shortLabel;
                const angleDeg = Math.round(substrateContactAngleDeg(profile.substrate));
                return (
                  <div
                    key={profile.id}
                    className={`rounded-xl border p-2.5 transition ${
                      pending
                        ? "border-biolume bg-ink/80"
                        : selected
                          ? "border-biolume/70 bg-ink/70"
                          : profile.id === "pond"
                            ? "border-biolume/45 bg-ink/55 hover:border-biolume/75"
                            : "border-line bg-ink/45 hover:border-line/80"
                    }`}
                  >
                    <button
                      type="button"
                      aria-pressed={selected || pending}
                      onClick={() =>
                        setPendingProfileId((cur) => (cur === profile.id ? null : profile.id))
                      }
                      className="w-full text-left"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="text-xs font-medium text-mist">{plain(profile.label)}</span>
                        <span className="rounded-full bg-line/80 px-2 py-0.5 text-[10px] tabular-nums text-muted">
                          {volumeName(profile.volumeUl, science)} · {plain(subShort)}
                          {science ? ` ${angleDeg}°` : ""}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-muted">{profileText(profile, science).tagline}</p>
                    </button>

                    {profile.supportsPondSubmode ? (
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-line/60 pt-2">
                        <button
                          type="button"
                          aria-pressed={pondSubmode === "open"}
                          onClick={() => onPondSubmode("open")}
                          className={`h-7 rounded-full px-2.5 text-[11px] ${
                            pondSubmode === "open"
                              ? "bg-biolume text-biolume-ink font-medium"
                              : "bg-line text-mist"
                          }`}
                        >
                          Открытый пруд
                        </button>
                        <button
                          type="button"
                          aria-pressed={pondSubmode === "closed"}
                          onClick={() => onPondSubmode("closed")}
                          className={`h-7 rounded-full px-2.5 text-[11px] ${
                            pondSubmode === "closed"
                              ? "bg-biolume text-biolume-ink font-medium"
                              : "bg-line text-mist"
                          }`}
                        >
                          Замкнутый микроаквариум
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {pendingProfile ? (
              <div className="mt-2 rounded-xl border border-biolume/60 bg-ink/85 p-2.5 text-xs">
                <p className="font-medium text-mist">Применить среду «{plain(pendingProfile.label)}»?</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  {profileText(pendingProfile, science).description}
                </p>
                {snap.mode === "laboratory" && !pendingProfile.blood ? (
                  <p className="mt-1 text-[11px] text-coral">
                    Капля вернётся в режим «Песочница».
                  </p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyProfile(pendingProfile.id, {
                        resetCommunity: true,
                        pondSubmode: pendingProfile.supportsPondSubmode ? pondSubmode : undefined,
                      });
                      setPendingProfileId(null);
                    }}
                    className="h-8 rounded-full bg-biolume px-3 text-xs font-medium text-biolume-ink"
                  >
                    Запустить заново
                  </button>
                  {pendingProfile.blood ? null : (
                  <button
                    type="button"
                    title="Обновит подложку, объём и климат без сброса текущих клеток"
                    onClick={() => {
                      onApplyProfile(pendingProfile.id, {
                        resetCommunity: false,
                        pondSubmode: pendingProfile.supportsPondSubmode ? pondSubmode : undefined,
                      });
                      setPendingProfileId(null);
                    }}
                    className="h-8 rounded-full bg-line px-3 text-xs text-mist"
                  >
                    Только среду
                  </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingProfileId(null)}
                    className="h-8 rounded-full bg-line/60 px-3 text-xs text-muted hover:text-mist"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            ) : null}
          </div>
          )}
        </div>
      ) : null}

      {activeTab === "fields" ? (
        <div className="mt-3 flex flex-col gap-3">
          {blood ? null : <DropSummary snap={snap} />}
          {FIELD_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-xs text-muted">{science ? group.title : group.plainTitle}</p>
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
                    {science ? item.label : PLAIN_FIELD[item.id]}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {blood ? null : science ? (
          <div className="border-t border-line pt-2 text-xs text-muted tabular-nums">
            <p>
              Сообщество: Шеннон {num(snap.ecology.shannon, 2)} · Симпсон {num(snap.ecology.simpson, 2)} ·
              ровность {num(snap.ecology.evenness, 2)} · виды {snap.ecology.richness} · свет{" "}
              {num(snap.ecology.trophic.phototroph / 1000, 1)} · гетеро{" "}
              {num(snap.ecology.trophic.heterotroph / 1000, 1)} · хищн.{" "}
              {num(snap.ecology.trophic.predator / 1000, 1)} · разлож.{" "}
              {num(snap.ecology.trophic.decomposer / 1000, 1)} нг
              {snap.ecology.attached > 0 ? ` · на стенке ${snap.ecology.attached}` : ""}
            </p>
            <p className="mt-1">
              Гены: разнообразие {num(snap.genetics.diversity, 2)} · гетерозиготность{" "}
              {num(snap.genetics.heterozygosity, 2)} · Ne {snap.genetics.effectiveN.toFixed(0)} · сродство к O₂{" "}
              {num(snap.genetics.oxygenAffinity, 2)}
              {snap.genetics.migrations > 0 ? ` · переходы ${snap.genetics.migrations}` : ""}
              {snap.genetics.dormantLines > 0 ? ` · спят ${snap.genetics.dormantLines}` : ""}
              {snap.genetics.extinct > 0 ? ` · исчезло ${snap.genetics.extinct}` : ""}
            </p>
            <p className="mt-1">
              Плёнка {num(snap.microbial.attachedBiomass / 1000, 1)} нг · свободно{" "}
              {num(snap.microbial.freeBiomass / 1000, 1)} нг · EPS {num(snap.microbial.eps, 3)} · сигнал{" "}
              {num(snap.microbial.signal, 3)}
              {snap.microbial.phages > 0 ? ` · фаги ${snap.microbial.phages}` : ""}
              {snap.microbial.infected > 0 ? ` · заражено ${snap.microbial.infected}` : ""}
              {snap.microbial.dormant > 0 ? ` · спят ${snap.microbial.dormant}` : ""}
            </p>
            <p className="mt-1">
              Капля: {snap.physics.phaseLabel} · {substrateProfileOf(snap.physics.substrate).shortLabel} · край{" "}
              {num(snap.physics.surfaceC, 1)}° · вода {num(snap.physics.bulkC, 1)}° · угол{" "}
              {snap.physics.contactAngle.toFixed(0)}° · натяжение {snap.physics.tension.toFixed(0)}
              {volumeHeld ? " · объём удержан" : ""}
              {snap.physics.drying ? " · сушь" : ""}
              {snap.physics.incline > 1 ? ` · наклон ${snap.physics.incline.toFixed(0)}°` : ""}
            </p>
          </div>
          ) : (
            <p className="border-t border-line pt-2 text-xs text-muted">
              Точные числа о сообществе, генах и физике капли есть в «Научном виде» (меню «?»).
            </p>
          )}
        </div>
      ) : null}

      {activeTab === "lab" && blood ? (
        <p className="mt-2 rounded-xl bg-ink/50 p-3 text-xs text-muted">В капле крови опыты лаборатории не ставятся. Переключите мир на «Вода».</p>
      ) : null}
      {activeTab === "lab" && !blood ? (
        <div className="mt-2">
          {snap.mode !== "laboratory" ? (
            <div className="rounded-xl bg-ink/50 p-3 text-xs text-muted">
              <p>Чтобы ставить опыты, которые можно повторить, переключите каплю в режим «Лаборатория».</p>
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
              message={plain(labNote)}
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

function Meter({ label, value, tone, trend }: { label: string; value: number; tone: string; /** The arrow, for a scale that «Чайник» has too. */ trend?: Trend }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
        <span className="truncate">{label}</span>
        <span className="flex items-center gap-1 tabular-nums">
          {trend ? <TrendArrow trend={trend} spoken /> : null}
          {pct}
        </span>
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
