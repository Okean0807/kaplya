import type { ReactNode, RefObject } from "react";
import {
  ChevronDown,
  ChevronUp,
  LocateFixed,
  Minus,
  Pause,
  Play,
  Plus,
} from "lucide-react";
import { SEASON_LABEL, SPEEDS, WEATHER_LABEL, type SimSpeed, type Snapshot } from "@/sim/world";
import { formatZoomLabel } from "@/ui/camera-math";
import type { EventFeedItem } from "@/ui/events";
import { ROLE_SWATCH, ru } from "@/components/hud/types";
import { EventTicker } from "@/components/hud/event-feed";

export function TopHud({
  containerRef,
  snap,
  topOpen,
  onToggleOpen,
  onTogglePause,
  onSetSpeed,
  onSetPerfMode,
  view,
  glOk,
  onChooseView,
  zoomValue,
  follow,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onToggleFollow,
  eventItems,
  eventsOpen,
  onToggleEvents,
  view3dSlot,
  trendSlot,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  snap: Snapshot | null;
  topOpen: boolean;
  onToggleOpen: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: SimSpeed) => void;
  onSetPerfMode: (mode: "full" | "balanced" | "fast") => void;
  view: "2d" | "3d";
  glOk: boolean;
  onChooseView: (next: "2d" | "3d") => void;
  zoomValue: number;
  follow: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onToggleFollow: () => void;
  eventItems: EventFeedItem[];
  eventsOpen: boolean;
  onToggleEvents: () => void;
  view3dSlot: ReactNode;
  trendSlot: ReactNode;
}) {
  const fold = !topOpen;
  const counts = snap?.counts;

  return (
    <div ref={containerRef} className={`pointer-events-auto ${fold ? "p-2" : "p-3"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h1 className="font-display text-2xl leading-none tracking-tight sm:text-3xl">Капля</h1>
            <p className="text-xs text-muted sm:text-sm">
              {snap ? (
                <>
                  день {snap.day} · {SEASON_LABEL[snap.season]}, {WEATHER_LABEL[snap.weather]}
                  {" · "}
                  {snap.medium.volumeUl.toFixed(2)} мкл
                  {" · "}
                  {counts?.total ?? 0} {ru(counts?.total ?? 0, "особь", "особи", "особей")}
                  {" · "}
                  {snap.species} {ru(snap.species, "вид", "вида", "видов")}
                  <span className="hidden sm:inline"> · поколение {snap.maxGeneration}</span>
                  {snap.paused ? (
                    <span className="text-coral"> · пауза</span>
                  ) : (
                    <span> · ×{snap.speed}</span>
                  )}
                </>
              ) : (
                "капля собирается"
              )}
            </p>
          </div>
          {!fold ? (
            <EventTicker items={eventItems} open={eventsOpen} onClick={onToggleEvents} />
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          <div className="flex gap-1">
            <HudIconButton
              label={topOpen ? "Свернуть верхнюю панель" : "Развернуть верхнюю панель"}
              pressed={!topOpen}
              tone="live"
              onClick={onToggleOpen}
            >
              {topOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            </HudIconButton>
            <HudIconButton
              label={snap?.paused ? "Пуск" : "Пауза"}
              pressed={snap?.paused ?? false}
              onClick={onTogglePause}
            >
              {snap?.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
            </HudIconButton>
            <div
              role="group"
              aria-label="Вид"
              className="flex h-10 overflow-hidden rounded-xl bg-ink-2/85 text-xs font-medium"
            >
              <button
                type="button"
                aria-pressed={view === "2d"}
                onClick={() => onChooseView("2d")}
                className={`px-2.5 sm:px-3 ${view === "2d" ? "bg-biolume text-biolume-ink" : "text-mist"}`}
              >
                2D
              </button>
              <button
                type="button"
                aria-pressed={view === "3d"}
                aria-disabled={!glOk}
                disabled={!glOk}
                title={glOk ? "Трёхмерный вид" : "3D недоступен: нужен WebGL2"}
                onClick={() => onChooseView("3d")}
                className={`px-2.5 sm:px-3 ${
                  view === "3d"
                    ? "bg-biolume text-biolume-ink"
                    : glOk
                      ? "text-mist"
                      : "text-muted opacity-50"
                }`}
              >
                3D
              </button>
            </div>
          </div>

          {!glOk ? <p className="text-right text-[11px] text-muted">3D: нужен WebGL2</p> : null}

          <div className="flex gap-1">
            <HudIconButton label="Дальше" onClick={onZoomOut}>
              <Minus className="size-4" />
            </HudIconButton>
            <button
              type="button"
              aria-label="Вернуть обзор"
              onClick={onResetZoom}
              className="flex h-10 min-w-11 items-center justify-center rounded-xl bg-ink-2/85 px-2 text-xs font-medium tabular-nums text-mist"
            >
              {formatZoomLabel(zoomValue)}
            </button>
            <HudIconButton label="Ближе" onClick={onZoomIn}>
              <Plus className="size-4" />
            </HudIconButton>
            {snap?.selected || snap?.highlightLineage ? (
              <HudIconButton
                label={follow ? "Отпустить" : "Следить"}
                pressed={follow}
                tone="live"
                onClick={onToggleFollow}
              >
                <LocateFixed className="size-4" />
              </HudIconButton>
            ) : null}
          </div>
        </div>
      </div>

      {!fold ? (
        <div className="mt-2 flex flex-col gap-1.5">
          {snap?.pace ? (
            <p className="text-xs text-muted tabular-nums">
              {snap.pace.fps.toFixed(0)} кадр/с · {snap.pace.sps.toFixed(0)} шаг/с ·{" "}
              {snap.pace.agents} клеток · {snap.pace.stepMs.toFixed(1)} мс · {snap.pace.bottleneck}
              {snap.pace.memoryMB > 0 ? ` · ${snap.pace.memoryMB.toFixed(0)} МБ` : ""}
              {snap.pace.mode !== "full" ? " · упрощённый рисунок" : ""}
            </p>
          ) : null}

          {counts ? (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
              {ROLE_SWATCH.filter((role) => counts[role.id] > 0).map((role) => (
                <span key={role.id} className="inline-flex items-center gap-1">
                  <span className={`size-2 rounded-full ${role.className}`} />
                  <span className="tabular-nums">
                    {counts[role.id]}
                    <span className="ml-1 hidden md:inline">{role.label}</span>
                  </span>
                </span>
              ))}
              <span className="tabular-nums">минералы {counts.motes}</span>
              <span className="tabular-nums">планктон {counts.plankton}</span>
              <span className="tabular-nums">нектар {counts.nectar}</span>
              {counts.spores > 0 ? <span className="tabular-nums">споры {counts.spores}</span> : null}
            </div>
          ) : null}

          {snap ? (
            <p className="text-xs text-muted tabular-nums">
              {Math.round(snap.medium.temperatureC)}° · pH {snap.medium.pH.toFixed(1)} · O₂{" "}
              {snap.medium.oxygen.toFixed(2)} · CO₂ {snap.medium.co2.toFixed(2)} · DOC{" "}
              {snap.medium.doc.toFixed(2)} · N {snap.medium.nitrogen.toFixed(2)} · P{" "}
              {snap.medium.phosphorus.toFixed(2)} · био {(snap.medium.biomassPg / 1000).toFixed(1)} нг
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-1 overflow-x-auto pb-0.5">
            <span className="shrink-0 pr-1 text-xs text-muted">время</span>
            {SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                aria-pressed={snap?.speed === speed && !snap.paused}
                aria-label={speed === 1 ? "Настоящее время" : `Ускорить время в ${speed} раз`}
                onClick={() => onSetSpeed(speed)}
                className={`h-9 shrink-0 rounded-xl px-2.5 text-xs font-medium tabular-nums ${
                  snap?.speed === speed && !snap.paused
                    ? "bg-biolume text-biolume-ink"
                    : "bg-ink-2/85 text-mist"
                }`}
              >
                ×{speed}
              </button>
            ))}

            {snap && snap.mode !== "laboratory" ? (
              <>
                <span className="ml-2 shrink-0 pr-1 text-xs text-muted">ход</span>
                {(
                  [
                    ["full", "Полный"],
                    ["balanced", "Ровный"],
                    ["fast", "Быстрый"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={snap.pace.mode === mode}
                    onClick={() => onSetPerfMode(mode)}
                    className={`h-9 shrink-0 rounded-full px-2.5 text-xs ${
                      snap.pace.mode === mode
                        ? "bg-biolume text-biolume-ink"
                        : "bg-ink-2/85 text-mist"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </>
            ) : null}
          </div>

          {view3dSlot}
          {trendSlot}
        </div>
      ) : null}
    </div>
  );
}

function HudIconButton({
  children,
  label,
  pressed,
  onClick,
  tone = "alert",
}: {
  children: ReactNode;
  label: string;
  pressed?: boolean;
  onClick: () => void;
  tone?: "alert" | "live";
}) {
  const onClass = tone === "live" ? "bg-biolume text-biolume-ink" : "bg-coral text-ink";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className={`flex size-10 items-center justify-center rounded-xl ${
        pressed ? onClass : "bg-ink-2/85 text-mist"
      }`}
    >
      {children}
    </button>
  );
}
