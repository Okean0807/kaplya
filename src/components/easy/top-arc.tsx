import type { CSSProperties, ReactNode, RefObject } from "react";
import { Bubble } from "@/components/easy/bubble";
import { ModeSwitch, WorldSwitch } from "@/components/easy/switches";
import { LangSwitch } from "@/components/lang-switch";
import type { SimSpeed, Snapshot } from "@/sim/world";
import { paceOf, paceText } from "@/ui/live-clock";
import { EASY_SPEEDS, type UiMode, type WorldKind } from "@/ui/easy";

/** A group of the second row. A phone has no hover, so there its name stands under it. */
const Named = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex flex-col items-center gap-0.5">
    {children}
    <span aria-hidden="true" data-named="" className="kaplya-caption whitespace-nowrap sm:hidden">
      {name}
    </span>
  </div>
);

const SwitchItem = ({ label, title, pressed, disabled, onClick, children }: { label: string; title?: string; pressed: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-label={label} title={title ?? label} aria-pressed={pressed} disabled={disabled} onClick={onClick} style={{ "--tone": "#7fae1f" } as CSSProperties} className="kaplya-switch-item h-10 min-w-9 px-1 text-xs font-bold disabled:opacity-45 sm:min-w-10">
    {children}
  </button>
);

/** Everything that the «Чайник» mode keeps over the drop: one arc, two rows on a phone. */
export function TopArc({
  containerRef,
  snap,
  world,
  onWorld,
  onMode,
  onTogglePause,
  onSetSpeed,
  view,
  glOk,
  onChooseView,
  soundOn,
  onToggleSound,
  onWorlds,
  onHelp,
  onFeedback,
  crowded,
  nudge = false,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  snap: Snapshot | null;
  world: WorldKind;
  onWorld: (w: WorldKind) => void;
  onMode: (m: UiMode) => void;
  onTogglePause: () => void;
  onSetSpeed: (s: SimSpeed) => void;
  view: "2d" | "3d";
  glOk: boolean;
  onChooseView: (v: "2d" | "3d") => void;
  soundOn: boolean;
  onToggleSound: () => void;
  /** Opens the start screen again. */
  onWorlds: () => void;
  onHelp: () => void;
  onFeedback: () => void;
  /** Something else lies right under the arc: on a phone the feedback button makes room for it. */
  crowded: boolean;
  /** A touch has just asked for the time of a drop that stands: the play button calls. */
  nudge?: boolean;
}) {
  const paused = snap?.paused ?? false;
  const slow = paceOf(1) !== 1;
  return (
    <header ref={containerRef} className="relative z-30 flex justify-center px-1 sm:px-3">
      <div className="kaplya-arc pointer-events-auto flex flex-wrap items-center justify-center gap-x-1 gap-y-1 px-1.5 pb-1.5 pt-1.5 sm:gap-y-1.5 sm:pb-2 sm:px-5 lg:gap-x-4">
        <h1 className="sr-only">Капля</h1>
        <WorldSwitch world={world} onWorld={onWorld} />
        <div className="flex items-start gap-1 max-lg:order-3">
          <Named name={paused ? "Пуск" : "Пауза"}>
            <span className={nudge ? "kaplya-nudge rounded-full" : undefined}>
              <Bubble size="sm" tone={paused ? "#e8743b" : "#2b7f97"} icon={paused ? "play" : "pause"} label={paused ? "Пуск" : "Пауза"} pressed={paused} onClick={onTogglePause} />
            </span>
          </Named>
          <Named name="Скорость">
            <div role="group" aria-label="Скорость времени" className="kaplya-switch flex p-0!">
              {EASY_SPEEDS.map((s) => (
                <SwitchItem key={s} label={s === 1 ? (snap?.speed !== 1 || paused ? "Обычная скорость" : slow ? "Вдвое медленнее, ещё касание вернёт обычную скорость" : "Обычная скорость, ещё касание замедлит вдвое") : `Ускорить в ${s} раз`} pressed={snap?.speed === s && !paused} onClick={() => onSetSpeed(s)}>
                  ×{paceText(paceOf(s))}
                </SwitchItem>
              ))}
            </div>
          </Named>
          <Named name="Вид">
            <div role="group" aria-label="Вид" className="kaplya-switch flex p-0!">
              {(["2d", "3d"] as const).map((v) => (
                <SwitchItem key={v} label={v === "2d" ? "Вид сверху, 2D" : "Объёмный вид, 3D"} title={v === "3d" && !glOk ? "3D недоступен: нужен WebGL2" : undefined} disabled={v === "3d" && !glOk} pressed={view === v} onClick={() => onChooseView(v)}>
                  {v.toUpperCase()}
                </SwitchItem>
              ))}
            </div>
          </Named>
          <Named name="Звук">
            <Bubble size="sm" tone="#24515f" icon={soundOn ? "soundOn" : "soundOff"} label={soundOn ? "Выключить звук" : "Включить звук"} pressed={soundOn} onClick={onToggleSound} />
          </Named>
          <Named name="Помощь">
            <Bubble size="sm" tone="#24515f" icon="help" label="Помощь и настройки" onClick={onHelp} />
          </Named>
          {/* the row is full on a phone, so there the button hangs right under «?» */}
          <span className={crowded ? "max-sm:hidden" : "max-sm:absolute max-sm:right-2 max-sm:top-full max-sm:mt-1.5"}>
            <Bubble size="sm" tone="#3f8a4a" icon="feedback" label="Обратная связь" onClick={onFeedback} />
          </span>
        </div>
        <div className="flex items-center gap-1 max-lg:contents">
          <ModeSwitch mode="easy" onMode={onMode} />
          {/* on a phone the language is behind «?» and on the start screen */}
          <span className="max-xl:hidden">
            <LangSwitch small />
          </span>
          {/* on a phone the switch of worlds is enough; the start screen is behind «Помощь» */}
          <span className="max-sm:hidden">
            <Bubble size="sm" tone="#24515f" icon="worlds" label="Сменить мир" onClick={onWorlds} />
          </span>
        </div>
      </div>
    </header>
  );
}
