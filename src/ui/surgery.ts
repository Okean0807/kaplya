import type { Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import { barren, canMend, guestsOf, isCounted, lossOf, plasmidCut, shareLeft, type Loss } from "../sim/world/surgery.ts";
import { isClotGranules, PART_IDS, partName, type CellPart, type PartId } from "./xray-parts.ts";

/** Words for taking a part out of a living cell and for putting it back («Чайник»). The effects are in `sim/world/surgery.ts`. */

/** What happens to the cell without the part. */
const WITHOUT: Record<Loss, string> = {
  motor: "Без этого клетка больше не сможет плыть: теперь её просто несёт течение.",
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
  acid: "Клетка больше не закисляет среду вокруг.",
  guest: "Клетка вылечена: чужого внутри больше нет.",
  plasmid: "Лишние гены пропали, и передать их соседям клетка не сможет.",
  cyst: "Броня снята: клетка просыпается.",
  look: "В нашей капле клетка обойдётся и без этого: меняется только рисунок.",
};

/** Words that fit the name of the part better than the common ones. */
const OWN: Partial<Record<CellPart, string>> = {
  flagellum: "Без жгутика клетка больше не сможет плыть: теперь её просто несёт течение.",
  archaellum: "Без хвостиков клетка больше не сможет плыть: теперь её просто несёт течение.",
  cilia: "Без ресничек клетка больше не сможет плыть: теперь её просто несёт течение.",
  pseudopods: "Без ложных ножек клетка больше не сможет ползти: теперь её просто несёт течение.",
  ribosomes: "Без рибосом нет новых белков: клетка не растёт, не делится и не чинит себя.",
  mitochondria: "Без энергостанций клетка быстро слабеет и скоро погибнет.",
  chloroplast: "Без зелёных телец свет больше не кормит клетку: она тратит запас и голодает.",
  parasite: "Паразита больше нет: клетка вылечена.",
  viruses: "Вирусов больше нет: клетка вылечена.",
  plasm: "Без жидкости внутри клетка не живёт: она сейчас погибнет!",
};

export const cutText = (part: PartId, form?: string): string => {
  const loss = isClotGranules(part, form) ? "look" : lossOf(part);
  return loss ? (OWN[part as CellPart] ?? WITHOUT[loss]) : "";
};
export const mendText = (part: PartId, form?: string): string => `Готово: «${partName(part, false, form)}» снова на месте. Клетка поправится сама, если ей хватит сил.`;

/** Words for one piece of a part that lies in the cell as several: its name, how many are left, and what the cell feels. */
type Words = { one: string; kind: "f" | "m" | "n"; less: string; low: string; none: string };
/** Where the model has no work for a single piece: the cell feels nothing until the last one goes. */
const only = (one: string, kind: Words["kind"], still: string, none: string): Words => ({ one, kind, less: still, low: still, none });
const PIECE: Partial<Record<PartId, Words>> = {
  mitochondria: { one: "Энергостанция", kind: "f", less: "энергии вырабатывается меньше", low: "клетка быстро устаёт", none: "Энергостанций не осталось — клетка скоро погибнет" },
  chloroplast: { one: "Зелёное тельце", kind: "n", less: "свет кормит клетку слабее", low: "света едва хватает, клетка голодает", none: "Зелёных телец не осталось — свет больше не кормит клетку" },
  ribosomes: { one: "Группа сборщиков белков", kind: "f", less: "клетка растёт и чинит себя медленнее", low: "клетка почти не растёт", none: "Сборщиков белков не осталось — клетка не растёт, не делится и не чинит себя" },
  foodVacuole: { one: "Пузырёк с едой", kind: "m", less: "клетка ест меньше", low: "клетка почти не ест и слабеет", none: "Пузырьков с едой не осталось — клетка живёт на запасе" },
  flagellum: { one: "Хвостик для движения", kind: "m", less: "клетка плывёт медленнее", low: "клетка еле плывёт", none: "Хвостиков не осталось — клетку просто несёт течение" },
  archaellum: { one: "Тонкий хвостик", kind: "m", less: "клетка плывёт медленнее", low: "клетка еле плывёт", none: "Хвостиков не осталось — клетку просто несёт течение" },
  pseudopods: { one: "Ложная ножка", kind: "f", less: "клетка ползёт медленнее", low: "клетка еле ползёт", none: "Ножек не осталось — клетку просто несёт течение" },
  peroxisome: { one: "Защита от перекиси", kind: "f", less: "перекись понемногу копится", low: "перекись копится быстрее", none: "Защиты от перекиси не осталось — она портит клетку изнутри" },
  contractile: { one: "Водяной насос", kind: "m", less: "клетка понемногу набухает", low: "клетка набухает быстрее", none: "Насосов не осталось — клетка набухнет и лопнет" },
  parasite: { one: "Паразит", kind: "m", less: "из клетки выйдет меньше паразитов", low: "клетка почти чиста", none: "Паразитов больше нет: клетка вылечена." },
  viruses: { one: "Вирус", kind: "m", less: "вирусы собираются дальше, вытаскивайте быстрее", low: "клетка почти чиста", none: "Вирусов больше нет: клетка вылечена." },
  granules: { one: "Запасной комочек", kind: "m", less: "запас еды стал меньше", low: "запаса почти не осталось", none: "Запасов не осталось — копить еду негде, делиться не из чего" },
  oil: { one: "Капля масла", kind: "f", less: "запас еды стал меньше", low: "запаса почти не осталось", none: "Капель масла не осталось — копить еду негде" },
  plasmid: { one: "Кольцо с генами", kind: "n", less: "лишних генов стало меньше", low: "лишних генов почти нет", none: "Колец не осталось — передать лишние гены клетка не сможет" },
  carboxysome: { one: "Ящичек для углекислого газа", kind: "m", less: "свет кормит клетку слабее", low: "клетка голодает", none: "Ящичков не осталось — свет больше не кормит клетку" },
  thylakoids: { one: "Зелёный слой", kind: "m", less: "свет кормит клетку слабее", low: "света едва хватает, клетка голодает", none: "Зелёных слоёв не осталось — свет больше не кормит клетку" },
  chromatin: only("Нить ДНК", "f", "клетка пока живёт и делится", "ДНК не осталось — клетка не может делиться и угасает"),
  skeleton: only("Пучок опорных нитей", "m", "меняется только рисунок", "Опорных нитей не осталось — меняется только рисунок"),
  budScars: only("След от почки", "m", "меняется только рисунок", "Следов не осталось — меняется только рисунок"),
  stingers: { one: "Капсула с ядом", kind: "f", less: "клетка жалит слабее", low: "клетка жалит еле-еле", none: "Капсул не осталось — клетка безоружна" },
  hooks: only("Пучок крючков", "m", "клетка всё ещё держится", "Крючков не осталось — клетка отцепилась и плывёт с водой"),
  pili: only("Пучок волосков", "m", "клетка всё ещё держится", "Волосков не осталось — клетка отцепилась и плывёт с водой"),
  enzymes: { one: "Группа капель-растворителей", kind: "f", less: "клетка ест меньше", low: "клетка почти не ест и слабеет", none: "Капель не осталось — клетка живёт на запасе" },
  pumps: { one: "Группа дыхательных белков", kind: "f", less: "энергии вырабатывается меньше", low: "клетка быстро устаёт", none: "Дыхательных белков не осталось — клетка скоро погибнет" },
  cilia: { one: "Пучок ресничек", kind: "m", less: "клетка плывёт медленнее", low: "клетка еле плывёт", none: "Ресничек не осталось — клетку просто несёт течение" },
  hemoglobin: { one: "Порция гемоглобина", kind: "f", less: "клетка несёт меньше кислорода", low: "кислорода она несёт совсем мало", none: "Гемоглобина не осталось — клетка не носит кислород" },
  weapons: { one: "Группа защитных капель", kind: "f", less: "клетка сражается слабее", low: "клетка еле сражается", none: "Защитных капель не осталось — клетка безоружна" },
  receptors: only("Группа датчиков", "f", "клетка всё ещё замечает врагов", "Датчиков не осталось — клетка не замечает врагов"),
  antibodies: { one: "Метка против врага", kind: "f", less: "клетка делает меньше меток", low: "меток почти нет", none: "Меток не осталось — клетка их больше не делает" },
  markerTags: { one: "Метка на поверхности", kind: "f", less: "защитникам труднее её узнать", low: "защитники её почти не узнают", none: "Меток не осталось — защитники с датчиком её не узнают" },
};
/** The granules of a platelet, see `isClotGranules`: they can be taken, and the cell of the model does not feel it. */
const CLOT: Words = only("Группа капель для свёртывания", "f", "в модели клетка этого не замечает", "Капель не осталось — в модели клетка живёт как прежде");
const wordsOf = (part: PartId, form?: string): Words => (isClotGranules(part, form) ? CLOT : PIECE[part]!);
const THIS = { f: "эту", m: "этот", n: "это" };
const ONE = { f: "одну", m: "один", n: "одно" };
const STAYS = { f: "Осталась", m: "Остался", n: "Осталось" };

/** How many pieces of a part the cell has now; null for a part that is one whole. `drawn`: how many the section draws in a whole cell. */
export type Pieces = { left: number; of: number };
export function piecesOf(world: World, id: number, part: PartId, drawn: number | undefined): Pieces | null {
  if (lossOf(part) === "guest") {
    const g = guestsOf(world, id, part);
    return g && g.of > 1 ? g : null;
  }
  const o = world.find(id);
  if (!o || !isCounted(part)) return null;
  const cut = cutOf(o, part);
  // a daughter leaves one more scar: the drawing can grow past the record
  const of = Math.max(cut?.of ?? 0, drawn ?? 0);
  if (of < 2) return null;
  const none = o.lost?.includes(part) || (part === "plasmid" && !o.genes?.mobile.length);
  return { left: none ? 0 : of - (cut?.gone.length ?? 0), of };
}
const cutOf = (o: Organism, part: PartId) => (part === "plasmid" ? plasmidCut(o.cuts?.[part], o.genes?.mobile.length ?? 0) : o.cuts?.[part]);

/**
 * The piece that is lit in the chosen part: the one that was touched, while it is there, else the next one that is still
 * there after it. Viruses have no fixed places, only a touched one is lit.
 */
export function litPiece(world: World, id: number, part: PartId, of: number, picked: number | null): number | null {
  if (part === "viruses") return picked;
  const o = world.find(id);
  if (!o || o.lost?.includes(part)) return null;
  const gone = part === "parasite" ? (world.blood?.disease.parasites.get(id)?.gone ?? []) : (cutOf(o, part)?.gone ?? []);
  const left = Array.from({ length: of }, (_, i) => i).filter((i) => !gone.includes(i));
  return left.find((i) => i >= (picked ?? 0)) ?? left[0] ?? null;
}

/** «Осталось 2 из 3 — энергии вырабатывается меньше». */
export function piecesText(part: PartId, { left, of }: Pieces, form?: string): string {
  const w = wordsOf(part, form);
  if (left === 0) return w.none;
  const word = left % 10 === 1 && left % 100 !== 11 ? STAYS[w.kind] : "Осталось";
  // viruses are built all the time: there is no whole number to count from
  return `${word} ${left}${part === "viruses" ? "" : ` из ${of}`} — ${(part === "viruses" ? left <= 3 : left / of < 0.4) ? w.low : w.less}`;
}
/** «Энергостанция · осталось 3 из 3». */
export const piecesTitle = (part: PartId, { left, of }: Pieces, form?: string): string => `${wordsOf(part, form).one} · ${part === "viruses" ? `сейчас ${left}` : `осталось ${left} из ${of}`}`;

/** What a button does: with one piece, with all that is left, or with the whole part. */
export type Act = "one" | "all" | "mendOne" | "mendAll";

export type Cut = { id: number; part: PartId; text: string };
/** `can`: what the button does now; null when only the hint is left, because the part is gone for good. */
export type CutState = { can: "cut" | "mend" | null; label: string; note: string | null; /** Only for a part of several pieces. */ title?: string; act?: Act; more?: { act: Act; label: string }[] };

/** What the person can do with a part of a living cell; null for a thing that nobody can take out. `last`: the last press of the button. */
export function cutState(part: PartId, id: number, lost: readonly string[], last: Cut | null = null, pieces: Pieces | null = null, one = false, form?: string): CutState | null {
  const loss = lossOf(part);
  if (!loss) return null;
  if (pieces) {
    const w = wordsOf(part, form);
    const title = piecesTitle(part, pieces, form);
    const whole = pieces.left === pieces.of;
    const forGood = !canMend(part);
    if (pieces.left === 0 && forGood) return { can: null, label: "", note: piecesText(part, pieces, form), title };
    if (pieces.left === 0) return { can: "mend", label: "Вернуть все", act: "mendAll", note: piecesText(part, pieces, form), title, more: [{ act: "mendOne", label: `Вернуть ${ONE[w.kind]}` }] };
    const guest = loss === "guest";
    const back = pieces.of - pieces.left > 1 ? [{ act: "mendAll" as const, label: "Вернуть все" }] : [];
    return {
      can: "cut",
      act: "one",
      label: `${guest ? "Вытащить" : "Удалить"} ${(one ? THIS : ONE)[w.kind]}`,
      note: whole ? (last?.id === id && last.part === part ? last.text : null) : piecesText(part, pieces, form),
      title,
      more: forGood ? [{ act: "all", label: "Убрать все" }] : whole ? [] : [{ act: "mendOne", label: `Вернуть ${ONE[w.kind]}` }, ...back],
    };
  }
  const said = last?.id === id && last.part === part ? last.text : null;
  if (lost.includes(part)) return { can: "mend", label: "Вернуть", note: cutText(part, form) };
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
/** The same when some pieces were still there. */
const SCARCE: Partial<Record<Loss, string>> = {
  pump: "набухла: водяных насосов не хватило",
  power: "не хватило энергии: энергостанций осталось мало",
  leaf: "голод: зелёных телец осталось мало",
  feeder: "голод: пузырьков с едой осталось мало",
  guard: "перекись испортила её: защиты осталось мало",
};
/** Why a cell with a cut died; null when the cut has nothing to do with it. */
export function cutDeath(o: Pick<Organism, "lost" | "cuts" | "osmoticHurt" | "energy" | "phys">): string | null {
  const have = new Set((o.lost ?? []).map(lossOf));
  for (const part of Object.keys(o.cuts ?? {})) have.add(lossOf(part));
  const some = { lost: o.lost as string[] | undefined, cuts: o.cuts };
  for (const [loss, text] of DEATHS) {
    if (!have.has(loss)) continue;
    if (loss === "pump" && o.osmoticHurt <= 1) continue;
    if (loss === "guard" && !(o.phys?.damage > 1)) continue;
    if ((loss === "power" || loss === "leaf" || loss === "feeder") && o.energy > 0) continue;
    return shareLeft(some, loss) > 0 ? (SCARCE[loss] ?? text) : text;
  }
  return null;
}

/** Why the card cannot divide the cell. */
export const cloneBar = (lost: readonly string[] | undefined, full: boolean): string | null =>
  barren({ lost: lost as string[] | undefined }) ? "вынута ДНК или рибосомы" : full ? "в капле нет места" : null;

/** One press of a button of a part that has several pieces. `piece`: the one that was touched in the cell. */
export function operatePiece(world: World, id: number, part: PartId, act: Act, piece: number | null, of: number): Cut & { ok: boolean } {
  const ok =
    act === "one" ? world.removePiece(id, part, piece, of) : act === "all" ? world.removePart(id, part) : act === "mendOne" ? world.restorePiece(id, part, of) : world.restorePart(id, part);
  const now = piecesOf(world, id, part, of);
  const whole = now !== null && now.left === now.of;
  const form = world.find(id)?.form;
  const text = !ok ? "Не получилось: этого в клетке уже нет." : now === null ? wordsOf(part, form).none : whole ? mendText(part, form) : piecesText(part, now, form);
  return { id, part, ok, text };
}

/** One press of the button. */
export function operate(world: World, id: number, part: PartId): Cut & { ok: boolean } {
  const o = world.find(id);
  const back = o?.lost?.includes(part) ?? false;
  const ok = back ? world.restorePart(id, part) : world.removePart(id, part);
  return { id, part, ok, text: !ok ? "Не получилось: этого в клетке уже нет." : back ? mendText(part, o?.form) : cutText(part, o?.form) };
}
