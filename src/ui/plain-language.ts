import { num } from "./num.ts";
import type { SubstanceId } from "../sim/chemistry/substances.ts";
import { substanceOf } from "../sim/chemistry/substances.ts";
import type { Domain } from "../sim/chemistry/phase12.ts";
import type { CellForm } from "../sim/chemistry/phase21.ts";
import { BLOOD_NAME } from "./blood-look.ts";
import { OXIDATIVE_LETHAL_DAMAGE } from "../sim/chemistry/phase17.ts";
import type { PhysioState } from "../sim/microbial/types.ts";
import { ROLE_LABEL, type FieldView, type Role } from "../sim/world/shared.ts";
import { conditionOf, energyShare, type ConditionInput } from "./cell-condition.ts";
import { DOMAIN_LABEL, LOCUS_LABEL, PHYSIO_LABEL, type CellDetails, type CellLocusInfo, type DivisionGateId, ZONE_LABEL } from "./inspect.ts";
import { doseChips, formatDose, type Reagent, type ReagentTab } from "./reagents.ts";
import { formatUm } from "./scale-bar.ts";
import type { PipetteDeliveryMode } from "./tool-preview.ts";
import type { StorageLike } from "./tour.ts";
import { EFFECT_LABEL, type EffectId } from "../view3d/effects.ts";
import { MODES, type MicroscopeMode } from "../view3d/microscope.ts";

/**
 * Everyday words for the model's terms. `science = true` returns the scientific name that the UI used before.
 * Display only: nothing here is written to the drop, the save or the random generator.
 */
export const SCIENCE_STORAGE_KEY = "kaplya-science";

export function loadScience(storage: StorageLike | null): boolean {
  try {
    return storage?.getItem(SCIENCE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveScience(storage: StorageLike | null, on: boolean): void {
  try {
    storage?.setItem(SCIENCE_STORAGE_KEY, on ? "1" : "0");
  } catch {
    /* private mode: the choice lasts until the page is closed */
  }
}

export const PLAIN_SUBSTANCE: Record<SubstanceId, string> = {
  oxygen: "Кислород",
  carbonDioxide: "Углекислый газ",
  doc: "Растворённая еда",
  ammonium: "Аммоний",
  nitrate: "Нитрат",
  phosphate: "Фосфат",
  dissolvedSolids: "Соль",
  eps: "Слизь",
  signalA: "Сигнал клеток А",
  signalB: "Сигнал клеток Б",
  signalC: "Сигнал клеток В",
  glucose: "Глюкоза",
  antibiotic: "Антибиотик",
  copper: "Медь",
  acid: "Кислота",
  base: "Щёлочь",
  bicarbonate: "Сода",
  peroxide: "Перекись водорода",
  chelator: "Нейтрализатор меди",
  hardness: "Жёсткость воды",
};

export const PLAIN_FIELD: Record<FieldView, string> = {
  oxygen: "Кислород",
  co2: "Углекислый газ",
  ph: "Кислотность",
  doc: "Растворённая еда",
  nutrient: "Минералы",
  flow: "Течения",
  eps: "Слизь",
  signal: "Сигналы клеток",
  ammonium: "Аммоний",
  nitrate: "Нитрат",
  phosphate: "Фосфат",
  salt: "Соль",
  glucose: "Глюкоза",
  antibiotic: "Антибиотик",
  copper: "Медь",
  acid: "Кислота",
  base: "Щёлочь",
  bicarbonate: "Сода",
  peroxide: "Перекись водорода",
  chelator: "Нейтрализатор меди",
  hardness: "Жёсткость воды",
  phage: "Вирусы",
  temp: "Тепло",
  evap: "Испарение",
  tension: "Натяжение поверхности",
  deposit: "Осадок у края",
};

const PLAIN_DOMAIN: Record<Domain, string> = { prokaryote: "Бактерия", eukaryote: "Сложная клетка", archaea: "Архея" };

/** «Спит» and «В спячке» are two different states of the model, so they keep two different names. */
const PLAIN_PHYSIO: Record<PhysioState, string> = {
  active: "В порядке",
  stressed: "Ей тяжело",
  dormant: "Спит",
  reviving: "Просыпается",
  persister: "В спячке (защита)",
};

const PLAIN_ROLE: Record<Role, string> = {
  photo: "живёт на свету",
  graze: "пасётся",
  hunt: "охотник",
  scavenge: "доедает остатки",
  filter: "процеживает воду",
  sip: "пьёт нектар",
  latch: "паразит",
  venom: "медуза",
};

const PLAIN_LOCUS: Record<CellLocusInfo["locus"], string> = {
  photo: "Питание светом",
  graze: "Поедание мелочи",
  hunt: "Охота",
  scavenge: "Поедание остатков",
  filter: "Процеживание воды",
  sip: "Питьё нектара",
  venom: "Яд",
  school: "Жизнь стаей",
  spore: "Споры",
  latch: "Цепкость",
  speed: "Скорость",
  sense: "Чутьё",
  size: "Размер",
  armor: "Броня",
  life: "Долголетие",
  mutate: "Изменчивость",
  oxygen: "Дыхание",
  nutrient: "Усвоение еды",
  osmotic: "Защита от соли",
  heat: "Защита от жары",
  pigment: "Защитная окраска",
  eps: "Слизь",
  reproduction: "Способ размножения",
  catalase: "Защита от перекиси",
};

export const substanceName = (id: SubstanceId, science: boolean) => (science ? (substanceOf(id)?.name ?? id) : PLAIN_SUBSTANCE[id]);
export const domainName = (id: Domain, science: boolean, form?: CellForm) => (form === "yeast" ? (science ? "Эукариот, дрожжи" : "Дрожжи") : form === "cleaner" ? (science ? "Прокариот, санитар" : "Бактерия-санитар") : form === "halo" ? (science ? "Архея, галоархея" : "Солелюб") : form && form in BLOOD_NAME ? BLOOD_NAME[form as keyof typeof BLOOD_NAME][science ? 1 : 0] : (science ? DOMAIN_LABEL : PLAIN_DOMAIN)[id]);
export const physioName = (id: PhysioState, science: boolean) => (science ? PHYSIO_LABEL : PLAIN_PHYSIO)[id];
export const roleName = (id: Role, science: boolean) => (science ? ROLE_LABEL : PLAIN_ROLE)[id];
export const locusName = (id: CellLocusInfo["locus"], science: boolean) =>
  !science ? PLAIN_LOCUS[id] : id === "catalase" ? "Каталаза" : LOCUS_LABEL[id];

export function infectionName(infection: { lysogenic: boolean }, science: boolean): string {
  if (science) return infection.lysogenic ? "лизогенный фаг" : "литический фаг";
  return infection.lysogenic ? "Носит спящий вирус" : "Заражена вирусом";
}

/** A higher pH is a less acid water, so the plain view says the word and not the bare number. */
export function acidityName(pH: number, science: boolean): string {
  if (science) return `pH ${num(pH, 1)}`;
  if (pH < 5) return "вода очень кислая";
  if (pH < 6.8) return "вода кислая";
  if (pH <= 7.8) return "кислотность в норме";
  return pH <= 9 ? "вода щелочная" : "вода очень щелочная";
}

export function lengthName(um: number, science: boolean): string {
  if (science) return formatUm(um);
  if (!Number.isFinite(um) || um <= 0) return "0 мм";
  return `${Number((um / 1000).toPrecision(2)).toLocaleString("ru-RU", { maximumFractionDigits: 4 })} мм`;
}

/** Reagents whose own words are terms; the others keep theirs. Keys are ids of `REAGENTS`. */
const PLAIN_REAGENT: Record<string, { label?: string; role?: string }> = {
  glucose: { role: "Быстрая еда: бактерии начнут расти, кислорода станет меньше." },
  doc: { label: "Растворённая еда", role: "Еда для тех, кто доедает остатки. Кислорода станет меньше." },
  ammonium: { role: "Удобрение, которое легко усвоить. В щелочной воде ядовито." },
  nitrate: { role: "Удобрение про запас: усваивается труднее, зато безопасно." },
  phosphate: { role: "Удобрение: на свету вода может зацвести." },
  oxygen: { role: "Дышать станет легче. Лишнее уйдёт в воздух." },
  carbonDioxide: { role: "Подкормит водоросли и подкислит воду." },
  acid: { role: "Сделает воду кислой. Медь в ней опаснее." },
  base: { role: "Сделает воду щелочной. Водорослям не хватит углекислого газа." },
  bicarbonate: { label: "Сода", role: "Смягчит удар кислоты." },
  antibiotic: { role: "Остановит деление бактерий, часть клеток уйдёт в спячку." },
  copper: { role: "Яд: большая доза убивает бактерии меньше чем за минуту." },
  peroxide: { role: "Жжёт клетки со слабой защитой, потом распадается на воду и кислород." },
  chelator: { label: "Нейтрализатор меди", role: "Свяжет медь в воде и снимет отравление." },
  hardness: { label: "Жёсткость воды", role: "Прикроет клетки от меди, но помешает нейтрализатору." },
  dissolvedSolids: { role: "Вода потянется из клеток, им станет тяжело." },
  phage: { label: "Вирусы", role: "Заразят подходящих клеток, размножатся в них и разорвут." },
  "cells-algae": { role: "Дадут кислород и съедят углекислый газ." },
  "cells-school": { label: "Стайные клетки", role: "Выделяют слизь: она задерживает яды." },
  "cells-scavenger": { label: "Уборщики", role: "Доедят остатки и вернут удобрения в воду." },
  "cells-spore": { label: "Клетки со спорами", role: "Переждут засуху и голод и прорастут позже." },
};

export const reagentName = (r: Reagent, science: boolean) => (science ? r.label : (PLAIN_REAGENT[r.id]?.label ?? r.label));
export const reagentRole = (r: Reagent, science: boolean) => (science ? r.role : (PLAIN_REAGENT[r.id]?.role ?? r.role));

/** Dose in the scientific view; in the plain one only counts are shown, the rest is said by «Мало / Норма / Ударная». */
export function reagentDose(r: Reagent, mode: PipetteDeliveryMode, dose: number, science: boolean): string {
  if (science) return formatDose(r, dose);
  if (r.kind.type === "phage") return `${Math.round(dose)} вирусов`;
  if (r.kind.type === "cells") return `${Math.round(dose)} клеток`;
  const share = dose / doseChips(r, mode)[1];
  return share < 0.6 ? "мало" : share <= 1.6 ? "норма" : "много";
}

const PLAIN_COCKTAIL: Record<string, { label?: string; role: string }> = {
  broth: { role: "Много еды и удобрений: бактерии начнут быстро расти, кислорода станет меньше." },
  "acid-rain": { role: "Кислота ложится на поверхность и опускается вглубь." },
  "edta-rescue": { label: "Спасение от меди", role: "Свяжет всю медь в воде и слизи." },
  "phage-attack": { label: "Вирусная атака", role: "Полсотни вирусов по всей капле: самый многочисленный вид пострадает первым." },
  "algal-bloom": { role: "Водоросли и удобрения: на свету вода позеленеет, кислорода станет больше." },
};

export function cocktailText(c: { id: string; label: string; role: string }, science: boolean): { label: string; role: string } {
  const plain = science ? undefined : PLAIN_COCKTAIL[c.id];
  return { label: plain?.label ?? c.label, role: plain?.role ?? c.role };
}

export { energyShare };
export type StatusTone = "ok" | "warn" | "muted";

/** The one thing worth saying about a cell first. */
export function cellStatus(d: ConditionInput, science: boolean): { text: string; tone: StatusTone } {
  const share = `энергия ${Math.round(energyShare(d.energy ?? 0) * 100)} %`;
  switch (conditionOf(d)) {
    case "infected":
      return { text: d.infection ? infectionName(d.infection, science) : "", tone: "warn" };
    case "resting":
      return { text: physioName(d.physio, science), tone: "muted" };
    case "damaged":
      return { text: science ? `Повреждение ${num(d.physiology.damage, 2)}` : "Сильно повреждена", tone: "warn" };
    case "poisoned":
      return { text: science ? `Токсический стресс ${num(d.stresses?.toxin ?? 0, 2)}` : "Отравлена", tone: "warn" };
    case "hypoxic":
      return { text: science ? `Гипоксия ${num(d.stresses?.hypoxia ?? 0, 2)}` : "Задыхается", tone: "warn" };
    case "salted":
      return { text: science ? `Осмотический стресс ${num(d.stresses?.osmotic ?? 0, 2)}` : (d as { form?: string }).form === "halo" ? "Ей пресно, нужна соль" : "Сжата солью", tone: "warn" };
    case "exhausted":
      return { text: science ? `Истощение, ${share}` : "Истощена", tone: "warn" };
    case "starving":
      return { text: science ? `Голодание, ${share}` : "Голодает", tone: "warn" };
    case "stressed":
      return { text: physioName(d.physio, science), tone: "warn" };
    case "ready":
      return { text: "Готова делиться", tone: "ok" };
    case "fine":
      return { text: physioName(d.physio, science), tone: "ok" };
  }
}

/** 1 = no damage, 0 = the limit of oxidative death (A026). */
export function healthShare(damage: number): number {
  return Math.min(1, Math.max(0, 1 - damage / OXIDATIVE_LETHAL_DAMAGE));
}

export const deliveryName = (id: PipetteDeliveryMode) => ({ spread: "В одну точку", uniform: "Во всю каплю", surface: "На поверхность" })[id];
export const reagentTabName = (id: ReagentTab) => ({ food: "Еда", gases: "Газы и кислотность", stress: "Яды и защита", biology: "Живое и вирусы" })[id];

const PLAIN_ZONE: Record<CellDetails["zone"], string> = { surface: "У поверхности", interior: "В толще воды", bottom: "У дна", contact: "У края капли" };
export const zoneName = (id: CellDetails["zone"], science: boolean) => (science ? ZONE_LABEL : PLAIN_ZONE)[id];

export const PLAIN_STRESS: Record<keyof CellDetails["stresses"], string> = {
  hypoxia: "Мало кислорода",
  osmotic: "Солёная вода",
  heat: "Тепло или холод",
  ph: "Кислотность",
  toxin: "Яды",
  nutrient: "Голод",
  wound: "Рана",
};

export const PLAIN_GATE: Record<DivisionGateId, string> = {
  state: "Не спит",
  age: "Подросла",
  energy: "Хватает энергии",
  maturity: "Тело выросло",
  reserve: "Есть запас для потомка",
  space: "Есть место рядом",
};

const PLAIN_EFFECT: Record<EffectId, string> = {
  lens: "Линза",
  caustics: "Блики",
  volume: "Объём",
  bloom: "Свечение",
  dof: "Резкость",
  flagella: "Жгутики",
  tracers: "Течения",
};
const PLAIN_OPTICS: Record<MicroscopeMode, string> = { sky: "Обычный", bright: "Светлый фон", dark: "Тёмный фон", phase: "Контрастный" };
export const effectName = (id: EffectId, science: boolean) => (science ? EFFECT_LABEL : PLAIN_EFFECT)[id];
export const opticsName = (id: MicroscopeMode, science: boolean) => (science ? MODES[id].label : PLAIN_OPTICS[id]);
