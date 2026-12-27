import type { ReactNode } from "react";
import { Dna, Droplet, FlaskConical, Pipette, X } from "lucide-react";
import { SECTIONS, entriesOf, entryIsOpen, sectionOfDrawer, sectionOfTool, type SectionEntry, type SectionId } from "@/ui/sections";
import { PRESET_LIST, TOOLS, type DrawerId, type EnvTab, type Tool } from "@/components/hud/types";

const ICON: Record<SectionId, typeof Dna> = { substances: Pipette, drop: Droplet, cells: Dna, experiments: FlaskConical };

/** Bottom menu: four sections, and above them only what is in hand right now. */
export function ToolDock({
  tool,
  toolLabel,
  onDropTool,
  activeDrawer,
  envTab,
  onEntry,
  onCloseDrawer,
  preset,
  onPreset,
  lineageHeld,
  onReleaseLineage,
}: {
  tool: Tool;
  /** What the tool holds or what to do next, for example «Медь · норма». */
  toolLabel: string;
  onDropTool: () => void;
  activeDrawer: DrawerId;
  envTab: EnvTab;
  onEntry: (entry: SectionEntry) => void;
  onCloseDrawer: () => void;
  preset: string;
  onPreset: (id: string) => void;
  lineageHeld: boolean;
  onReleaseLineage: () => void;
}) {
  const open = sectionOfDrawer(activeDrawer, envTab);
  const held = sectionOfTool(tool);

  return (
    <div className="flex min-w-0 max-w-full flex-col items-center gap-1.5">
      {tool === "seed" ? (
        <div className="kaplya-hud-surface pointer-events-auto min-w-0 max-w-full rounded-2xl p-1.5">
          <div className="kaplya-more flex gap-1.5 overflow-x-auto">
          {PRESET_LIST.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={preset === item.id}
              onClick={() => onPreset(item.id)}
              className={`h-10 shrink-0 rounded-xl px-3 text-xs sm:text-sm ${
                preset === item.id ? "bg-biolume font-medium text-biolume-ink" : "bg-line/70 text-mist"
              }`}
            >
              {item.label}
            </button>
          ))}
          </div>
        </div>
      ) : null}
      {tool !== "watch" && activeDrawer !== "reagents" ? (
        <HeldChip label="Убрать инструмент" onClose={onDropTool}>
          {toolLabel}
        </HeldChip>
      ) : lineageHeld ? (
        <HeldChip label="Отпустить вид" onClose={onReleaseLineage}>
          Камера держит подсвеченный вид
        </HeldChip>
      ) : null}

      <nav
        data-tour="dock"
        aria-label="Разделы"
        className="kaplya-hud-surface pointer-events-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-2xl p-1"
      >
        {SECTIONS.map((section) => {
          const Icon = ICON[section.id];
          const on = open?.id === section.id;
          return (
            <button
              key={section.id}
              type="button"
              aria-expanded={on}
              onClick={() => (on ? onCloseDrawer() : onEntry(section.entries[0]))}
              className={`flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] sm:text-xs ${
                on ? "bg-biolume font-medium text-biolume-ink" : held?.id === section.id ? "bg-line text-biolume" : "text-mist hover:bg-line/60"
              }`}
            >
              <Icon className="size-4.5" />
              {section.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** Entries of the open section, shown over its panel. */
export function SectionTabs({
  tool,
  activeDrawer,
  envTab,
  eventCount,
  scenarioActive,
  blood,
  onEntry,
}: {
  tool: Tool;
  activeDrawer: DrawerId;
  envTab: EnvTab;
  eventCount: number;
  scenarioActive: boolean;
  blood: boolean;
  onEntry: (entry: SectionEntry) => void;
}) {
  const section = sectionOfDrawer(activeDrawer, envTab);
  const entries = section ? entriesOf(section, blood) : [];
  if (!section || entries.length < 2) return null;
  const mark = (id: string) => (id === "events" && eventCount > 0 ? ` (${eventCount})` : id === "scenarios" && scenarioActive ? " ●" : "");
  return (
    <div role="group" aria-label={section.label} className="kaplya-hud-surface pointer-events-auto flex max-w-full shrink-0 gap-1 overflow-x-auto rounded-2xl p-1 max-sm:flex-wrap max-sm:justify-center">
      {entries.map((entry) => {
        const on = entry.tool ? entry.tool === tool : entryIsOpen(entry, activeDrawer, envTab);
        const Icon = entry.tool ? TOOLS.find((t) => t.id === entry.tool)?.icon : undefined;
        return (
          <button
            key={entry.id}
            type="button"
            aria-pressed={on}
            onClick={() => onEntry(entry)}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs max-sm:px-2 ${
              on ? "bg-biolume font-medium text-biolume-ink" : "text-mist hover:bg-line/60"
            }`}
          >
            {Icon ? <Icon className="size-4" /> : null}
            {entry.label}
            {mark(entry.id)}
          </button>
        );
      })}
    </div>
  );
}

function HeldChip({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  return (
    <div role="status" className="kaplya-hud-surface pointer-events-auto flex max-w-full items-center gap-1 rounded-2xl pl-3 text-xs text-mist">
      <span className="truncate">{children}</span>
      <button type="button" aria-label={label} title={label} onClick={onClose} className="flex size-10 shrink-0 items-center justify-center text-muted hover:text-mist">
        <X className="size-4" />
      </button>
    </div>
  );
}
