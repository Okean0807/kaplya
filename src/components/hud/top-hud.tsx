import { HALF, paceOf, paceText } from "@/ui/live-clock";
import { useLang } from "@/i18n/use-lang";
import type { ReactNode, RefObject } from "react";
import { ChevronDown, HelpCircle, Layers, MessageSquareText, Pause, Play, ScanEye } from "lucide-react";
import { SPEEDS, type SimSpeed, type Snapshot } from "@/sim/world";
import { ru } from "@/components/hud/types";

export type HudMenu = "time" | "layers" | null;

/** One line over the drop. Everything rare lives in the two menus, in «Капля» and in `?`. */
export function TopHud({
  containerRef,
  snap,
  menu,
  onMenu,
  onTogglePause,
  onSetSpeed,
  view,
  glOk,
  onChooseView,
  layersOn,
  xrayOn,
  microscopeOn,
  onToggleXray,
  shortcutsOpen,
  onToggleShortcuts,
  onFeedback,
  layersSlot,
  switches,
  nudge = false,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  snap: Snapshot | null;
  menu: HudMenu;
  onMenu: (menu: HudMenu) => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: SimSpeed, half?: boolean) => void;
  view: "2d" | "3d";
  glOk: boolean;
  onChooseView: (next: "2d" | "3d") => void;
  /** A colour layer or the microscope is on. */
  layersOn: boolean;
  xrayOn: boolean;
  /** The panel of the microscope takes the corner under the line on a phone. */
  microscopeOn: boolean;
  onToggleXray: () => void;
  shortcutsOpen: boolean;
  onToggleShortcuts: () => void;
  onFeedback: () => void;
  layersSlot: ReactNode;
  /** World, mode and sound: in the line on a wide screen, under it on a narrow one. */
  switches: ReactNode;
  /** A touch has just asked for the time of a drop that stands. */
  nudge?: boolean;
}) {
  const lang = useLang();
  const total = snap?.counts.total ?? 0;
  const toggle = (id: Exclude<HudMenu, null>) => onMenu(menu === id ? null : id);

  return (
    <div ref={containerRef} className="relative z-30 shrink-0 p-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] sm:p-3">
      <div className="kaplya-hud-surface pointer-events-auto flex flex-wrap items-center justify-between gap-1 rounded-2xl p-1.5">
        <h1 className="sr-only">Капля</h1>
        <button
          type="button"
          aria-expanded={menu === "time"}
          title="Скорость времени"
          onClick={() => toggle("time")}
          className="flex h-10 min-w-0 items-center gap-1 rounded-xl px-1 text-left text-xs text-mist hover:bg-line/50 sm:px-2 sm:text-sm"
        >
          {snap ? (
            <span className="truncate tabular-nums">
              День {snap.day} · {total} <span className="max-[400px]:hidden">{ru(total, "клетка", "клетки", "клеток")}</span>
              {/* there is no usual short form of «Zellen», and the line under this one counts them too */}
              {lang === "ru" ? <span className="min-[401px]:hidden">кл.</span> : null}
              {paceOf(snap.speed) !== 1 ? <span className="text-biolume max-sm:hidden"> · ×{paceText(paceOf(snap.speed))}</span> : null}
            </span>
          ) : (
            <span className="truncate">Капля собирается</span>
          )}
          <ChevronDown className="size-3.5 shrink-0 text-muted max-sm:hidden" />
        </button>

        <div className="flex items-center justify-center gap-1.5 max-lg:order-last max-lg:gap-1 max-lg:w-full">{switches}</div>

        <div className="flex shrink-0 items-center gap-1">
          <span className={nudge ? "kaplya-nudge rounded-xl" : undefined}>
            <HudIconButton label={snap?.paused ? "Пуск" : "Пауза"} pressed={snap?.paused ?? false} tone="alert" onClick={onTogglePause}>
              {snap?.paused ? <Play className="size-4" /> : <Pause className="size-4" />}
            </HudIconButton>
          </span>
          <div role="group" aria-label="Вид" className="flex h-10 overflow-hidden rounded-xl bg-ink-2/90 text-xs font-medium ring-1 ring-inset ring-line/70">
            {(["2d", "3d"] as const).map((id) => {
              const off = id === "3d" && !glOk;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  disabled={off}
                  title={off ? "3D недоступен: нужен WebGL2" : id === "3d" ? "Трёхмерный вид" : "Вид сверху"}
                  onClick={() => onChooseView(id)}
                  className={`w-10 ${view === id ? "bg-biolume text-biolume-ink" : off ? "text-muted opacity-50" : "text-mist"}`}
                >
                  {id.toUpperCase()}
                </button>
              );
            })}
          </div>
          <HudIconButton label="Рентген клетки (X)" pressed={xrayOn} onClick={onToggleXray}>
            <ScanEye className="size-4" />
          </HudIconButton>
          <span data-tour="microscope" className="inline-flex">
            <HudIconButton label="Слои и микроскоп" expanded={menu === "layers"} pressed={layersOn || menu === "layers"} onClick={() => toggle("layers")}>
              <Layers className="size-4" />
            </HudIconButton>
          </span>
          <span data-tour="help" className="inline-flex">
            <HudIconButton label="Помощь и настройки (?)" pressed={shortcutsOpen} onClick={onToggleShortcuts}>
              <HelpCircle className="size-4" />
            </HudIconButton>
          </span>
          <span className={menu !== null || xrayOn || microscopeOn ? "max-sm:hidden" : "max-sm:absolute max-sm:right-3 max-sm:top-full"}>
            <HudIconButton label="Обратная связь" onClick={onFeedback}>
              <MessageSquareText className="size-4" />
            </HudIconButton>
          </span>
        </div>
      </div>

      {menu === "time" ? (
        <div role="group" aria-label="Скорость времени" className="pointer-events-auto absolute left-1.5 top-full flex max-w-[calc(100%-0.75rem)] flex-wrap items-center gap-1 rounded-2xl border border-line bg-ink-2/95 p-2 sm:left-3">
          <span className="w-full px-1 text-xs text-muted">Скорость времени</span>
          {([HALF, ...SPEEDS] as const).map((speed) => {
            const on = snap !== null && paceOf(snap.speed) === speed && !snap.paused;
            return (
              <button
                key={speed}
                type="button"
                aria-pressed={on}
                aria-label={speed === HALF ? "Замедлить время вдвое" : speed === 1 ? "Настоящее время" : `Ускорить время в ${speed} раз`}
                onClick={() => {
                  onSetSpeed(speed === HALF ? 1 : speed, speed === HALF);
                  onMenu(null);
                }}
                className={`h-10 min-w-11 rounded-xl px-2 text-xs font-medium tabular-nums ${on ? "bg-biolume text-biolume-ink" : "bg-line/70 text-mist"}`}
              >
                ×{paceText(speed)}
              </button>
            );
          })}
        </div>
      ) : null}
      {menu === "layers" ? (
        <div className="pointer-events-auto absolute right-1.5 top-full max-h-[calc(100dvh-9rem)] w-[min(26rem,calc(100%-0.75rem))] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-ink-2/95 p-3 sm:right-3">
          {layersSlot}
        </div>
      ) : null}
    </div>
  );
}

function HudIconButton({
  children,
  label,
  pressed,
  expanded,
  onClick,
  tone = "live",
}: {
  children: ReactNode;
  label: string;
  pressed?: boolean;
  expanded?: boolean;
  onClick: () => void;
  tone?: "alert" | "live";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={expanded === undefined ? pressed : undefined}
      aria-expanded={expanded}
      title={label}
      onClick={onClick}
      className={`flex size-10 items-center justify-center rounded-xl border border-line/70 ${
        !pressed ? "bg-ink-2/90 text-mist hover:bg-line/70" : tone === "live" ? "bg-biolume text-biolume-ink" : "bg-coral text-ink"
      }`}
    >
      {children}
    </button>
  );
}
