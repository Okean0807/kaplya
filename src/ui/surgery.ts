import type { Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import { barren, canMend, lossOf, type Loss } from "../sim/world/surgery.ts";
import { PART_IDS, partName, type CellPart, type PartId } from "./xray-parts.ts";

/** Words for taking a part out of a living cell and for putting it back («Чайник»). The effects are in `sim/world/surgery.ts`. */

/** What happens to the cell without the part. */
const WITHOUT: Record<Loss, string> = {
  motor: "Без этого клетка больше не сможет плыть: теперь её просто несёт вода.",
  power: "Энергии почти не будет: клетка быстро слабеет и скоро погибнет.",
  leaf: "Свет больше не кормит клетку: она тратит запас и голодает.",
  core: "Без ДНК клетка не может делиться и медленно угасает.",
  builder: "Новых белков не будет: клетка не растёт, не делится и не чинит себя.",
  membrane: "Оболочки нет, и вода хлынула внутрь: клетка сейчас лопнет!",
  shield: "Защиты больше нет: клетку легче съесть и отравить.",
  guard: "Перекись копится и понемногу портит клетку изнутри.",
  feeder: "Клетка больше не может есть и живёт на запасе.",
  grip: "Держаться нечем: клетка отцепилась и плывёт с водой.",
  pump: "Воду никто не откачивает: клетка набухает и потом лопнет.",
  stores: "Запасы пропали, и новые копить негде: делиться не из чего.",
  carrier: "Клетка больше не носит кислород.",
  weapon: "Клетка безоружна: врага ей не победить.",
  senses: "Клетка больше не замечает врагов.",
  antibodies: "Клетка больше не делает метки против врага.",
  tags: "Без меток защитники с особым датчиком её не узнают.",
  coat: "Щита нет: защитникам легче её убить.",
  acid: "Клетка больше не закисляет воду вокруг.",
  guest: "Клетка вылечена: чужого внутри больше нет.",
  plasmid: "Лишние гены пропали, и передать их соседям клетка не сможет.",
  cyst: "Броня снята: клетка просыпается.",
  look: "В нашей капле клетка обойдётся и без этого: меняется только рисунок.",
};

/** Words that fit the name of the part better than the common ones. */
const OWN: Partial<Record<CellPart, string>> = {
  flagellum: "Без жгутика клетка больше не сможет плыть: теперь её просто несёт вода.",
  archaellum: "Без хвостиков клетка больше не сможет плыть: теперь её просто несёт вода.",
  cilia: "Без ресничек клетка больше не сможет плыть: теперь её просто несёт вода.",
  pseudopods: "Без ложных ножек клетка больше не сможет ползти: теперь её просто несёт вода.",
  ribosomes: "Без рибосом нет новых белков: клетка не растёт, не делится и не чинит себя.",
  mitochondria: "Без энергостанций клетка быстро слабеет и скоро погибнет.",
  chloroplast: "Без зелёных телец свет больше не кормит клетку: она тратит запас и голодает.",
  parasite: "Паразита больше нет: клетка вылечена.",
  viruses: "Вирусов больше нет: клетка вылечена.",
  plasm: "Без жидкости внутри клетка не живёт: она сейчас погибнет!",
};

export const cutText = (part: PartId): string => {
  const loss = lossOf(part);
  return loss ? (OWN[part as CellPart] ?? WITHOUT[loss]) : "";
};
export const mendText = (part: PartId): string => `Готово: «${partName(part, false)}» снова на месте. Клетка поправится сама, если ей хватит сил.`;

export type Cut = { id: number; part: PartId; text: string };
/** `can`: what the button does now; null when only the hint is left, because the part is gone for good. */
export type CutState = { can: "cut" | "mend" | null; label: string; note: string | null };

/** What the person can do with a part of a living cell; null for a thing that nobody can take out. `last`: the last press of the button. */
export function cutState(part: PartId, id: number, lost: readonly string[], last: Cut | null = null): CutState | null {
  const loss = lossOf(part);
  if (!loss) return null;
  const said = last?.id === id && last.part === part ? last.text : null;
  if (lost.includes(part)) return { can: "mend", label: "Вернуть", note: cutText(part) };
  if (said && !canMend(part)) return { can: null, label: "", note: said };
  return { can: "cut", label: loss === "guest" ? "Убрать и вылечить" : "Удалить часть", note: said };
}

/** The list keeps the parts that were taken out, in their usual places, so that they can be put back. */
export const withLost = (parts: readonly PartId[], lost: readonly string[]): PartId[] => (lost.length === 0 ? [...parts] : PART_IDS.filter((p) => parts.includes(p) || lost.includes(p)));

const DEATHS: readonly [Loss, string][] = [
  ["membrane", "лопнула без оболочки"],
  ["pump", "набухла без водяного насоса и лопнула"],
  ["power", "не осталось энергии без энергостанций"],
  ["core", "угасла без ДНК"],
  ["leaf", "голод: свет больше не кормил"],
  ["feeder", "голод: есть было нечем"],
  ["guard", "перекись испортила её изнутри"],
];
/** Why a cell with a cut died; null when the cut has nothing to do with it. */
export function cutDeath(o: Pick<Organism, "lost" | "osmoticHurt" | "energy" | "phys">): string | null {
  const have = new Set((o.lost ?? []).map(lossOf));
  for (const [loss, text] of DEATHS) {
    if (!have.has(loss)) continue;
    if (loss === "pump" && o.osmoticHurt <= 1) continue;
    if (loss === "guard" && !(o.phys?.damage > 1)) continue;
    if ((loss === "power" || loss === "leaf" || loss === "feeder") && o.energy > 0) continue;
    return text;
  }
  return null;
}

/** Why the card cannot divide the cell. */
export const cloneBar = (lost: readonly string[] | undefined, full: boolean): string | null =>
  barren({ lost: lost as string[] | undefined }) ? "вынута ДНК или рибосомы" : full ? "в капле нет места" : null;

/** One press of the button. */
export function operate(world: World, id: number, part: PartId): Cut & { ok: boolean } {
  const back = world.find(id)?.lost?.includes(part) ?? false;
  const ok = back ? world.restorePart(id, part) : world.removePart(id, part);
  return { id, part, ok, text: !ok ? "Не получилось: этого в клетке уже нет." : back ? mendText(part) : cutText(part) };
}
