import type { DropReturn, Strength } from "../cell-lab/bridge.ts";
import type { Domain } from "../sim/chemistry/phase12.ts";

export type XrayAction = {
  id: string;
  /** Shown only for complex cells (true) or only for the others (false); absent: for all. */
  complexCells?: boolean;
  /** Plain name and the name in the scientific view. */
  label: string;
  term: string;
  make: (s: Strength) => DropReturn;
  hint: (s: Strength, domain: Domain) => string;
  /** Plain answer after the action. */
  done: string;
};

/** Quick actions of the X-ray. All of them go through `cell-lab/bridge.ts`, the only way to change the drop from here. */
export const XRAY_ACTIONS: readonly XrayAction[] = [
  { id: "uv", label: "УФ-луч", term: "УФ", make: (strength) => ({ type: "uv", strength }), hint: (s) => (s === 2 ? "Сильный луч рвёт ДНК и может убить клетку" : "Рвёт ДНК, клетка тратит энергию на починку"), done: "Луч сработал: на ДНК появились поломки." },
  { id: "peroxide", label: "Перекись", term: "H₂O₂", make: (strength) => ({ type: "peroxide", strength }), hint: () => "Усиливает окисление. Клетка с защитой от перекиси выдержит больше", done: "Перекись добавлена. Следите за окислением." },
  { id: "copper", label: "Медь", term: "Cu²⁺", make: (strength) => ({ type: "copper", strength }), hint: () => "Долго держит окисление высоким", done: "Медь добавлена. Она действует, пока не свяжется." },
  { id: "antibiotic", label: "Антибиотик", term: "Антибиотик", make: (strength) => ({ type: "antibiotic", strength }), hint: (_, domain) => (domain === "eukaryote" ? "На сложную клетку почти не действует" : "Останавливает сборку белков"), done: "Антибиотик добавлен. Сборка белков замедлится." },
  { id: "phage", complexCells: false, label: "Вирусы", term: "Фаги", make: (strength) => ({ type: "phage", strength }), hint: () => "Выпустить вирусы рядом с клеткой", done: "Вирусы выпущены рядом. Заразят ли они клетку, решает модель." },
  { id: "virus", complexCells: true, label: "Вирусы", term: "Вирусы", make: (strength) => ({ type: "virus", strength }), hint: () => "Выпустить рядом вирусы сложных клеток", done: "Вирусы выпущены рядом. Заразят ли они клетку, решит случай." },
  { id: "feed", label: "Корм", term: "Корм", make: () => ({ type: "feed" }), hint: () => "Сразу добавляет энергию", done: "Клетка накормлена." },
];

/** A bacteriophage is offered to a bacterium or an archaeon, a virus of complex cells to the others: one button «Вирусы» in both. */
export const actionsFor = (domain: Domain): XrayAction[] => XRAY_ACTIONS.filter((a) => a.complexCells === undefined || a.complexCells === (domain === "eukaryote"));
