import type { ReactNode } from "react";
import { Bell, Dna, Maximize2, Share2, SlidersHorizontal } from "lucide-react";
import type { Snapshot } from "@/sim/world";
import { PIPETTE_DOSES, pipetteSubstances, substanceOf, type SubstanceId } from "@/sim/chemistry/substances";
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
  preset,
  onPreset,
  follow,
  show3d,
  snap,
  eventCount,
}: {
  tool: Tool;
  onSelectTool: (next: Tool) => void;
  activeDrawer: DrawerId;
  onToggleDrawer: (id: Exclude<DrawerId, null>) => void;
  pipetteId: SubstanceId;
  onPipetteId: (id: SubstanceId) => void;
  pipetteDose: number;
  onPipetteDose: (index: number) => void;
  preset: string;
  onPreset: (id: string) => void;
  follow: boolean;
  show3d: boolean;
  snap: Snapshot | null;
  eventCount: number;
}) {
  const active = TOOLS.find((item) => item.id === tool) ?? TOOLS[0]!;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2">
        {tool === "pipette" ? (
          <div className="flex flex-col gap-2">
            <div className="flex gap-2 overflow-x-auto">
              {pipetteSubstances().map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={pipetteId === item.id}
                  onClick={() => onPipetteId(item.id)}
                  title={`${item.name}, ${item.unit}`}
                  className={`h-10 shrink-0 rounded-full px-3 text-sm ${
                    pipetteId === item.id
                      ? "bg-biolume text-biolume-ink"
                      : "bg-ink-2/85 text-mist"
                  }`}
                >
                  {item.formula}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(["малая", "средняя", "большая"] as const).map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={pipetteDose === i}
                  onClick={() => onPipetteDose(i)}
                  className={`h-9 rounded-full px-3 text-xs ${
                    pipetteDose === i
                      ? "bg-biolume text-biolume-ink"
                      : "bg-ink-2/85 text-mist"
                  }`}
                >
                  {label} · +{PIPETTE_DOSES[i]}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">
              {substanceOf(pipetteId)?.name} ({substanceOf(pipetteId)?.formula}). Доза — прибавка к
              средней по капле концентрации ({substanceOf(pipetteId)?.unit}).
            </p>
          </div>
        ) : null}

        {tool === "seed" ? (
          <div className="flex gap-2 overflow-x-auto">
            {PRESET_LIST.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={preset === item.id}
                onClick={() => onPreset(item.id)}
                className={`h-10 shrink-0 rounded-full px-3 text-sm ${
                  preset === item.id ? "bg-biolume text-biolume-ink" : "bg-ink-2/85 text-mist"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}

        <p className={`text-xs text-muted sm:text-sm ${show3d && snap?.selected ? "hidden" : ""}`}>
          {follow
            ? snap?.selected
              ? "Камера держит выбранную клетку. Имя рода стоит над ней."
              : "Камера держит подсвеченный род. Нажмите «Следить» ещё раз, чтобы отпустить."
            : tool === "cross" && snap?.mateId
              ? "Первая клетка отмечена розовым. Коснитесь второй — родится гибрид."
              : active.hint}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 overflow-x-auto">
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
              className={`flex h-14 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl text-xs ${
                danger
                  ? "bg-coral text-ink"
                  : on
                    ? "bg-biolume text-biolume-ink"
                    : "bg-ink-2/85 text-mist"
              }`}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          );
        })}

        <div className="mx-0.5 h-10 w-px shrink-0 bg-line/80" aria-hidden="true" />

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
      className={`flex h-14 min-w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl px-2 text-xs ${
        open ? "bg-biolume text-biolume-ink" : "bg-ink-2/85 text-mist"
      }`}
    >
      {children}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}
