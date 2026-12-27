/**
 * The four sections of the bottom menu. Pure data: which panel or which tool every entry opens.
 */
export type SectionId = "substances" | "drop" | "cells" | "experiments";

export type SectionDrawer = "env" | "species" | "genes" | "events" | "droplet" | "scenarios" | "share" | "reagents" | "records";
export type SectionEnvTab = "medium" | "fields" | "lab";
export type SectionTool = "light" | "nutrient" | "toxin" | "seed" | "favor" | "cross";

export type SectionEntry = { id: string; label: string } & (
  | { drawer: SectionDrawer; envTab?: SectionEnvTab; tool?: undefined }
  | { tool: SectionTool; drawer?: undefined }
);

export type Section = { id: SectionId; label: string; entries: readonly [SectionEntry & { drawer: SectionDrawer }, ...SectionEntry[]] };

/** The first entry of a section is the panel that its button opens. */
export const SECTIONS: readonly Section[] = [
  {
    id: "substances",
    label: "Вещества",
    entries: [
      { id: "reagents", label: "Добавить", drawer: "reagents" },
      { id: "nutrient", label: "Корм", tool: "nutrient" },
      { id: "light", label: "Свет", tool: "light" },
      { id: "toxin", label: "Яд", tool: "toxin" },
    ],
  },
  {
    id: "drop",
    label: "Капля",
    entries: [
      { id: "medium", label: "Погода и условия", drawer: "env", envTab: "medium" },
      { id: "size", label: "Размер и подложка", drawer: "droplet" },
      { id: "fields", label: "Слои и сводка", drawer: "env", envTab: "fields" },
    ],
  },
  {
    id: "cells",
    label: "Клетки",
    entries: [
      { id: "species", label: "Виды", drawer: "species" },
      { id: "seed", label: "Посеять", tool: "seed" },
      { id: "cross", label: "Скрестить", tool: "cross" },
      { id: "favor", label: "Отбор лучших", tool: "favor" },
      { id: "genes", label: "Обмен генами", drawer: "genes" },
    ],
  },
  {
    id: "experiments",
    label: "Опыты",
    entries: [
      { id: "scenarios", label: "Сценарии", drawer: "scenarios" },
      { id: "lab", label: "Лаборатория", drawer: "env", envTab: "lab" },
      { id: "events", label: "Хроника", drawer: "events" },
      { id: "records", label: "Рекорды", drawer: "records" },
      { id: "share", label: "Карточка опыта", drawer: "share" },
    ],
  },
];

export function entryIsOpen(entry: SectionEntry, drawer: string | null, envTab: string): boolean {
  return entry.drawer != null && entry.drawer === drawer && (entry.envTab === undefined || entry.envTab === envTab);
}

/** Panels that only a drop of water has: its size and substrate, and the lab. */
const WATER_PANELS: readonly string[] = ["size", "lab"];

/** The tools in hand (food, light, poison, sowing) do nothing in plasma, so they are not offered there. */
export const entriesOf = (section: Section, blood: boolean): readonly SectionEntry[] => (blood ? section.entries.filter((e) => !e.tool && !WATER_PANELS.includes(e.id)).map((e) => (e.id === "medium" ? { ...e, label: "Состав крови" } : e)) : section.entries);

/** Section of the open panel. */
export function sectionOfDrawer(drawer: string | null, envTab: string): Section | undefined {
  return SECTIONS.find((s) => s.entries.some((e) => entryIsOpen(e, drawer, envTab)));
}

/** Section of the tool in hand; the loaded pipette belongs to «Вещества». */
export function sectionOfTool(tool: string): Section | undefined {
  if (tool === "pipette") return SECTIONS[0];
  return SECTIONS.find((s) => s.entries.some((e) => e.tool === tool));
}
