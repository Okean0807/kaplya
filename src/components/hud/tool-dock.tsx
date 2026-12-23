import type { ReactNode } from "react";
import { Bell, Dna, Download, Flag, FlaskRound, Maximize2, Share2, SlidersHorizontal, Trophy } from "lucide-react";
import type { Snapshot } from "@/sim/world";
import { GRID_NZ } from "@/sim/chemistry/environment";
import {
  PIPETTE_DOSES,
  pipetteSubstances,
  substanceOf,
  type SubstanceId,
} from "@/sim/chemistry/substances";
import type { PipetteDeliveryMode } from "@/ui/tool-preview";
import { PRESET_LIST, TOOLS, type DrawerId, type Tool } from "@/components/hud/types";

export function ToolDock({
  tool,
  onSelectTool,
  activeDrawer,
  onToggleDrawer,
  pipetteId,
  onPipetteId,
  pipetteDose,
  onPipetteDose,
  pipetteMode,
  onPipetteMode,
  preset,
  onPreset,
  follow,
  show3d,
  snap,
  eventCount,
  scenarioActive,
  rackLabel,
}: {
  tool: Tool;
  onSelectTool: (next: Tool) => void;
  activeDrawer: DrawerId;
  onToggleDrawer: (id: Exclude<DrawerId, null>) => void;
  pipetteId: SubstanceId;
  onPipetteId: (id: SubstanceId) => void;
  pipetteDose: number;
  onPipetteDose: (index: number) => void;
  pipetteMode: PipetteDeliveryMode;
  onPipetteMode: (mode: PipetteDeliveryMode) => void;
  preset: string;
  onPreset: (id: string) => void;
  follow: boolean;
  show3d: boolean;
  snap: Snapshot | null;
  eventCount: number;
  scenarioActive?: boolean;
  /** Reagent loaded from the rack; the simple pipette panel then steps aside. */
  rackLabel?: string | null;
}) {
  const active = TOOLS.find((item) => item.id === tool) ?? TOOLS[0]!;
  const sub = substanceOf(pipetteId);

  return (
    <div data-tour="dock" className="flex min-w-0 max-w-full flex-col gap-2">
      <div className="flex min-w-0 max-w-full flex-col gap-2">
        {tool === "pipette" && rackLabel ? (
          <p className="kaplya-hud-surface w-fit max-w-full rounded-xl px-2.5 py-1 text-xs text-mist sm:text-sm">
            В пипетке: {rackLabel}. Коснитесь капли.
          </p>
        ) : null}
        {tool === "pipette" && !rackLabel ? (
          <div className="kaplya-hud-surface flex min-w-0 max-w-full flex-col gap-2 rounded-2xl p-2.5">
            <div className="flex min-w-0 max-w-full gap-1.5 overflow-x-auto pb-0.5">
              {pipetteSubstances().map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={pipetteId === item.id}
                  onClick={() => onPipetteId(item.id)}
                  title={`${item.name}, ${item.unit}`}
                  className={`h-9 shrink-0 rounded-full border border-line/70 px-3 text-xs sm:text-sm ${
                    pipetteId === item.id
                      ? "bg-biolume font-medium text-biolume-ink"
                      : "bg-ink-2/90 text-mist"
                  }`}
                >
                  {item.formula}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["малая", "средняя", "большая"] as const).map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={pipetteDose === i}
                  onClick={() => onPipetteDose(i)}
                  className={`h-8 rounded-full border border-line/70 px-2.5 text-xs ${
                    pipetteDose === i
                      ? "bg-biolume font-medium text-biolume-ink"
                      : "bg-ink-2/90 text-mist"
                  }`}
                >
                  {label} · +{PIPETTE_DOSES[i]}
                </button>
              ))}

              <div
                role="group"
                aria-label="Способ внесения вещества"
                className="flex h-8 overflow-hidden rounded-full border border-line/70 bg-ink-2/90 text-xs"
              >
                <button
                  type="button"
                  aria-pressed={pipetteMode === "spread"}
                  onClick={() => onPipetteMode("spread")}
                  className={`px-2.5 ${
                    pipetteMode === "spread"
                      ? "bg-biolume font-medium text-biolume-ink"
                      : "text-mist"
                  }`}
                >
                  Точечно
                </button>
                <button
                  type="button"
                  aria-pressed={pipetteMode === "uniform"}
                  onClick={() => onPipetteMode("uniform")}
                  title={`Равномерно по всей 3D-сетке 16×16×${GRID_NZ} (uniform: 1)`}
                  className={`px-2.5 ${
                    pipetteMode === "uniform"
                      ? "bg-biolume font-medium text-biolume-ink"
                      : "text-mist"
                  }`}
                >
                  Равномерно 3D
                </button>
              </div>
            </div>
            <p className="text-xs text-muted">
              {sub?.name} ({sub?.formula}).{" "}
              {pipetteMode === "uniform"
                ? `Равномерное перемешивание по 3D-сетке (${sub?.unit}).`
                : `Локальное облако в ячейках 16×16×${GRID_NZ} вокруг точки (${sub?.unit}).`}
            </p>
          </div>
        ) : null}

        {tool === "seed" ? (
          <div className="kaplya-hud-surface flex min-w-0 max-w-full gap-1.5 overflow-x-auto rounded-2xl p-2">
            {PRESET_LIST.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={preset === item.id}
                onClick={() => onPreset(item.id)}
                className={`h-9 shrink-0 rounded-full border border-line/70 px-3 text-xs sm:text-sm ${
                  preset === item.id
                    ? "bg-biolume font-medium text-biolume-ink"
                    : "bg-ink-2/90 text-mist"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <p
          className={`kaplya-hud-surface w-fit max-w-full rounded-xl px-2.5 py-1 text-xs text-muted sm:text-sm ${
            (show3d && snap?.selected) || (tool === "pipette" && rackLabel && !follow) ? "hidden" : ""
          }`}
        >
          {follow
            ? snap?.selected
              ? "Камера держит выбранную клетку. Имя рода стоит над ней."
              : "Камера держит подсвеченный род. Нажмите «Следить» ещё раз, чтобы отпустить."
            : tool === "cross" && snap?.mateId
              ? "Первая клетка отмечена розовым. Коснитесь второй — родится гибрид."
              : active.hint}
        </p>
      </div>

      <div className="flex min-w-0 max-w-full shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5 sm:gap-2">
        {TOOLS.map((item) => {
          const Icon = item.icon;
          const on = tool === item.id;
          const danger = item.id === "toxin" && on;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => onSelectTool(item.id)}
              className={`flex h-13 w-[3.75rem] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-line/70 text-[11px] sm:h-14 sm:w-16 sm:text-xs ${
                danger
                  ? "bg-coral text-ink"
                  : on
                    ? "bg-biolume font-medium text-biolume-ink"
                    : "bg-ink-2/90 text-mist"
              }`}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          );
        })}

        <div className="mx-0.5 h-10 w-px shrink-0 bg-line/80" aria-hidden="true" />

        <DrawerButton
          label="Реагенты"
          open={activeDrawer === "reagents"}
          onClick={() => onToggleDrawer("reagents")}
        >
          <FlaskRound className="size-4" />
        </DrawerButton>
        <DrawerButton
          label="Среда"
          open={activeDrawer === "env"}
          onClick={() => onToggleDrawer("env")}
        >
          <SlidersHorizontal className="size-4" />
        </DrawerButton>
        <DrawerButton
          label="Капля"
          open={activeDrawer === "droplet"}
          onClick={() => onToggleDrawer("droplet")}
        >
          <Maximize2 className="size-4" />
        </DrawerButton>
        <DrawerButton
          label="Виды"
          open={activeDrawer === "species"}
          onClick={() => onToggleDrawer("species")}
        >
          <Dna className="size-4" />
        </DrawerButton>
        <DrawerButton
          label="Гены"
          open={activeDrawer === "genes"}
          onClick={() => onToggleDrawer("genes")}
        >
          <Share2 className="size-4" />
        </DrawerButton>
        <DrawerButton
          label={eventCount > 0 ? `Хроника (${eventCount})` : "Хроника"}
          open={activeDrawer === "events"}
          onClick={() => onToggleDrawer("events")}
        >
          <Bell className="size-4" />
        </DrawerButton>
        <DrawerButton
          label="Рекорды"
          open={activeDrawer === "records"}
          onClick={() => onToggleDrawer("records")}
        >
          <Trophy className="size-4" />
        </DrawerButton>
        <DrawerButton
          label={scenarioActive ? "Сценарий ●" : "Сценарии"}
          open={activeDrawer === "scenarios"}
          onClick={() => onToggleDrawer("scenarios")}
        >
          <Flag className="size-4" />
        </DrawerButton>
        <DrawerButton
          label="Карточка"
          open={activeDrawer === "share"}
          onClick={() => onToggleDrawer("share")}
        >
          <Download className="size-4" />
        </DrawerButton>
      </div>
    </div>
  );
}

function DrawerButton({
  label,
  open,
  onClick,
  children,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={open}
      onClick={onClick}
      className={`flex h-13 min-w-[3.75rem] shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-line/70 px-2 text-[11px] sm:h-14 sm:min-w-16 sm:text-xs ${
        open ? "bg-biolume font-medium text-biolume-ink" : "bg-ink-2/90 text-mist"
      }`}
    >
      {children}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}
