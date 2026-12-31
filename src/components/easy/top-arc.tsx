import type { RefObject } from "react";
import { Bubble } from "@/components/easy/bubble";
import { ModeSwitch, WorldSwitch } from "@/components/easy/switches";
import { LangSwitch } from "@/components/lang-switch";
import type { SimSpeed, Snapshot } from "@/sim/world";
import { paceOf, paceText } from "@/ui/live-clock";
import { EASY_SPEEDS, type UiMode, type WorldKind } from "@/ui/easy";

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
}) {
  const paused = snap?.paused ?? false;
  const slow = paceOf(1) !== 1;
  return (
    <header ref={containerRef} className="relative z-30 flex justify-center px-1 sm:px-3">
      <div className="kaplya-arc pointer-events-auto flex flex-wrap items-center justify-center gap-x-1 gap-y-1.5 px-1.5 pb-2 pt-1.5 sm:px-5 lg:gap-x-4">
        <h1 className="sr-only">Капля</h1>
        <WorldSwitch world={world} onWorld={onWorld} />
        <div className="flex items-center gap-1 max-lg:order-3">
          <Bubble size="sm" tone={paused ? "#e8743b" : "#2b7f97"} icon={paused ? "play" : "pause"} label={paused ? "Пуск" : "Пауза"} pressed={paused} onClick={onTogglePause} />
          <div role="group" aria-label="Скорость времени" className="flex gap-1">
            {EASY_SPEEDS.map((s) => (
              <Bubble key={s} size="sm" tone={snap?.speed === s && !paused ? "#7fae1f" : "#24515f"} label={s === 1 ? (snap?.speed !== 1 || paused ? "Обычная скорость" : slow ? "Вдвое медленнее, ещё касание вернёт обычную скорость" : "Обычная скорость, ещё касание замедлит вдвое") : `Ускорить в ${s} раз`} pressed={snap?.speed === s && !paused} onClick={() => onSetSpeed(s)}>
                <span className="text-xs font-bold">×{paceText(paceOf(s))}</span>
              </Bubble>
            ))}
          </div>
          <div role="group" aria-label="Вид" className="flex gap-1">
            {(["2d", "3d"] as const).map((v) => (
              <Bubble key={v} size="sm" tone={view === v ? "#7fae1f" : "#24515f"} label={v === "2d" ? "Вид сверху, 2D" : "Объёмный вид, 3D"} title={v === "3d" && !glOk ? "3D недоступен: нужен WebGL2" : undefined} disabled={v === "3d" && !glOk} pressed={view === v} onClick={() => onChooseView(v)}>
                <span className="text-xs font-bold">{v.toUpperCase()}</span>
              </Bubble>
            ))}
          </div>
          <Bubble size="sm" tone="#24515f" icon={soundOn ? "soundOn" : "soundOff"} label={soundOn ? "Выключить звук" : "Включить звук"} pressed={soundOn} onClick={onToggleSound} />
          <Bubble size="sm" tone="#24515f" icon="help" label="Справка и настройки" onClick={onHelp} />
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
          <span className="max-[359px]:hidden">
            <Bubble size="sm" tone="#24515f" icon="worlds" label="Сменить мир" onClick={onWorlds} />
          </span>
        </div>
      </div>
    </header>
  );
}
