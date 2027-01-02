import { useEffect, useRef } from "react";
import { Bubble } from "@/components/easy/bubble";
import type { IconId } from "@/components/easy/icons";
import { ATLAS, type AtlasEntry } from "@/ui/atlas";
import type { WorldKind } from "@/ui/easy";

const LOOK: Record<string, readonly [IconId, string]> = {
  sip: ["bacteria", "#4f9a2f"],
  scavenger: ["scavenger", "#7b5cc4"],
  cleaner: ["cleaner", "#1fa890"],
  symbiont: ["algae", "#1f93a6"],
  parasite: ["bacteria", "#b8404f"],
  archaeon: ["bacteria", "#a24fb8"],
  halo: ["halo", "#c4527f"],
  yeast: ["yeast", "#b98a3a"],
  algae: ["algae", "#4f9a2f"],
  spore: ["spore", "#4f9a2f"],
  hunter: ["hunter", "#c4473c"],
  filter: ["filter", "#1f93a6"],
  grazer: ["grazer", "#d0851f"],
  jelly: ["jelly", "#2f9a6a"],
  "blood-erythrocyte": ["redcell", "#c4473c"],
  "blood-infected": ["parasite", "#7a4fb8"],
  "blood-macrophage": ["macrophage", "#b8743a"],
  "blood-neutrophil": ["neutrophil", "#3f6fc4"],
  "blood-helper": ["lymph", "#2b86a8"],
  "blood-killer": ["lymph", "#b8404f"],
  "blood-bcell": ["lymph", "#8a5bd0"],
  "blood-blast": ["blast", "#8a3fa8"],
  "blood-platelet": ["platelet", "#c4447f"],
  "blood-mast": ["mast", "#d9803f"],
  "blood-plasmocyte": ["plasmocyte", "#5a7fd0"],
  "blood-candida": ["fungus", "#b98a3a"],
  "blood-virus": ["virus", "#c4447f"],
  dna: ["dna", "#2b86a8"],
  vesicle: ["bubbles", "#5fa8c9"],
};
const lookOf = (e: AtlasEntry): readonly [IconId, string] => LOOK[e.id] ?? (e.group === "half" ? ["virus", "#c4447f"] : ["spore", "#b98a3a"]);

/** Pictures of everything that can be opened in 3D: the drop of the moment first and only. */
export function EasyAtlas({ world, onOpen, onClose }: { world: WorldKind; onOpen: (e: AtlasEntry) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus({ preventScroll: true }), []);
  const entries = ATLAS.filter((e) => e.model && e.id.startsWith("blood-") === (world === "blood"));
  const title = world === "blood" ? "Атлас крови" : "Атлас";
  return (
    <div
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
      className="kaplya-worlds pointer-events-auto fixed inset-0 z-40 overflow-y-auto overscroll-contain px-4 py-5 outline-none"
    >
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 font-display text-3xl text-white">{title}</h2>
          <Bubble size="sm" tone="#24515f" icon="close" label="Закрыть атлас" onClick={onClose} />
        </div>
        <p className="mt-1 text-sm text-muted">Нажмите на жителя, чтобы разрезать его в 3D.{world === "blood" ? " Учебная модель, не медицинский совет." : ""}</p>
        <ul className="mt-6 grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-5">
          {entries.map((e) => {
            const [icon, tone] = lookOf(e);
            return (
              <li key={e.id} className="flex justify-center">
                <Bubble size="lg" tone={tone} icon={icon} label={e.name[0]} caption={e.name[0]} title={e.text[0]} onClick={() => onOpen(e)} />
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
