import { guestsOf } from "../sim/world/surgery.ts";
import { num } from "./num.ts";
import { antibodyTotal, entryFactor, type LymphState } from "../sim/blood/adaptive.ts";
import { STAGE_SECONDS } from "../sim/blood/disease.ts";
import { caughtCell, proteinTotal, THICK } from "../sim/blood/traits.ts";
import type { BloodForm } from "../sim/world/species22.ts";
import { isBloodForm } from "../sim/world/species22.ts";
import { CX, CY, type Organism } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";

/**
 * Plasma cells for the interface (PR 22E). Everything here only reads `World`: the X-ray, the cards and the panel show the
 * numbers the model keeps and nothing else. No random numbers and no lazy fields are made.
 */
type Pair = readonly [plain: string, science: string];

export const BLOOD_NAME: Record<BloodForm, Pair> = {
  erythrocyte: ["Красная клетка крови", "Эритроцит"],
  macrophage: ["Большой пожиратель", "Макрофаг"],
  neutrophil: ["Быстрый пожиратель", "Нейтрофил"],
  bacterium: ["Бактерия в крови", "Бактерия в плазме"],
  helper: ["Защитник-помощник", "Т-хелпер"],
  killer: ["Защитник-убийца", "Т-киллер"],
  bcell: ["Защитник, делающий метки", "В-лимфоцит"],
  blast: ["Незрелая клетка (бласт)", "Бласт (лейкозная клетка)"],
  candida: ["Грибок крови", "Candida (дрожжи крови)"],
  platelet: ["Клетка-заплатка", "Тромбоцит"],
  mast: ["Тучная клетка", "Тучная клетка (мастоцит)"],
  plasmocyte: ["Клетка-фабрика белка", "Плазмоцит (миеломный)"],
};

/** Says openly that the look is conditional. */
export const BLOOD_NOTE: Record<BloodForm, Pair> = {
  erythrocyte: ["Нарисована вогнутым диском. Форма условная", "Образец: двояковогнутый эритроцит без ядра. Форма условная"],
  macrophage: ["Нарисована с отростками: ест чужих. Форма условная", "Образец: макрофаг с псевдоподиями. Форма условная"],
  neutrophil: ["Нарисована с разделённым ядром. Форма условная", "Образец: сегментоядерный нейтрофил. Форма условная"],
  bacterium: ["Нарисована палочкой. Форма условная", "Образец: палочка. Гена формы в модели нет"],
  helper: ["Нарисована круглой с большим ядром. Форма условная", "Образец: лимфоцит. Вид по форме не отличить. Форма условная"],
  killer: ["Нарисована с каплями-оружием. Форма условная", "Образец: цитотоксический Т-лимфоцит. Форма условная"],
  bcell: ["Нарисована с сетью для меток. Форма условная", "Образец: В-лимфоцит с развитой ЭПС. Форма условная"],
  blast: ["Нарисована крупной, с большим ядром. Форма условная", "Образец: бласт с крупным ядром и ядрышком. Форма условная"],
  candida: ["Нарисован крупным шаром с почкой. Форма условная", "Образец: почкующаяся Candida с гифой. Форма условная"],
  platelet: ["Нарисована маленьким осколком с усиками. Форма условная", "Образец: активированный тромбоцит без ядра. Форма условная"],
  mast: ["Нарисована круглой, с крупными зёрнами. Форма условная", "Образец: тучная клетка с гранулами гистамина. Форма условная"],
  plasmocyte: ["Нарисована овальной, ядро сбоку. Форма условная", "Образец: плазматическая клетка с ядром у края. Форма условная"],
};

export const LYMPH_STATE: Record<LymphState, Pair> = {
  resting: ["отдыхает", "покой"],
  activated: ["разбужен и делится", "активирован"],
  memory: ["помнит врага", "клетка памяти"],
};

export const STAGE_NAME: readonly Pair[] = [
  ["только что вошёл (кольцо)", "кольцевая стадия"],
  ["растёт внутри", "стадия роста (трофозоит)"],
  ["готовится разорвать клетку", "стадия деления (шизонт)"],
];

/** Below this pH the drop around a cell is shown as sour. */
export const SOUR_PH = 7.35;

export type BloodLook = {
  form: BloodForm;
  energy: number;
  /** Swelling in a hypotonic drop; above 1 the cell bursts. */
  swelling: number;
  /** Malaria inside an erythrocyte: stage 0..2 and the share of that stage. */
  stage: 0 | 1 | 2 | null;
  stageShare: number;
  /** Oxygen held by an erythrocyte, share of the most it can carry in the model. */
  oxygen: number;
  /** Stuck in a clump of a wrong blood group (A069). */
  stuck: boolean;
  /** Foreign cells being digested by a phagocyte. */
  load: number;
  state: LymphState | null;
  infected: boolean;
  /** Virus particles inside, as many as the section shows. */
  viruses: number;
  /** Young parasites that were pulled out, by their numbers. */
  brood: readonly number[];
  /** Blast only. */
  marker: boolean | null;
  shield: number;
  stem: boolean;
  /** Unrepaired strand breaks from the drug, 0..1. */
  damage: number;
  pH: number;
  /** 0..1 how sour the drop around the cell is. */
  acid: number;
  antibodyTotal: number;
  /** From the clinic (A058), absent in a drop that it never touched. */
  tied?: boolean;
  tagged?: boolean;
  tough?: boolean;
  trained?: boolean;
  raging?: boolean;
  /** Mast cell only (A071): it has just emptied its granules and rests. */
  resting?: boolean;
  /** A red cell of a sickle carrier (A073): bent now, and caught in a microclot. */
  sickle?: boolean;
  caught?: boolean;
  /** Plasma cell only (A074): the protein in the plasma, in the amounts that halve the pace. */
  protein?: number;
};

const CELLS_OXYGEN = 0.5;

function uvOf(world: World, o: Pick<Organism, "x" | "y" | "z">) {
  return world.chemicals.coords(o.x, o.y, o.z, CX, CY, world.geometry.footprintRadiusWorld, world.geometry.heightUm);
}

export function readBloodLook(world: World, id: number): BloodLook | null {
  const b = world.blood;
  const o = world.find(id);
  if (!b || !o || o.dead || !isBloodForm(o.form)) return null;
  const uv = uvOf(world, o);
  const pH = world.chemicals.sampleAt(uv.u, uv.v, uv.w).pH;
  const parasite = b.disease.parasites.get(id);
  const blast = b.leukemia.blasts.get(id);
  const held = b.bound.get(id) ?? 0;
  const free = world.chemicals.oxygen.sample(uv.u, uv.v, uv.w);
  const cell = world.geometry.volumeUl / (world.chemicals.nx * world.chemicals.ny * world.chemicals.nz);
  const most = 1.5 * cell * Math.max(free, CELLS_OXYGEN);
  return {
    form: o.form,
    energy: o.energy,
    swelling: o.osmoticHurt,
    stage: parasite ? parasite.stage : null,
    stageShare: parasite ? Math.min(1, parasite.t / STAGE_SECONDS[parasite.stage]) : 0,
    oxygen: most > 0 ? Math.min(1, held / most) : 0,
    stuck: b.groups?.stuck.has(id) ?? false,
    load: b.load.get(id) ?? 0,
    state: b.adaptive.lymph.get(id)?.state ?? null,
    infected: b.adaptive.infected.has(id),
    viruses: guestsOf(world, id, "viruses")?.left ?? 0,
    brood: parasite?.gone ?? [],
    marker: blast ? blast.marker > 0 : null,
    shield: blast?.shield ?? 0,
    stem: blast?.stem ?? false,
    damage: b.leukemia.damage.get(id) ?? 0,
    pH,
    acid: Math.min(1, Math.max(0, (SOUR_PH - pH) / 0.6)),
    antibodyTotal: antibodyTotal(b.adaptive),
    ...(b.clinic
      ? {
          tied: b.clinic.threads.some((t) => t.kind === "fibrin" && (t.a === id || t.b === id)),
          tagged: b.clinic.tags.has(id),
          tough: b.clinic.resistant.has(id),
          trained: b.clinic.cart.has(id),
          raging: b.clinic.rage > 0 && (o.form === "macrophage" || o.form === "neutrophil" || o.form === "killer"),
        }
      : {}),
    ...(o.form === "mast" ? { resting: b.allergy?.rest.has(id) ?? false } : {}),
    ...(o.form === "erythrocyte" && b.traits?.on.sickle ? { sickle: b.traits.sickled.has(id), caught: caughtCell(b, id) } : {}),
    ...(o.form === "plasmocyte" ? { protein: proteinTotal(b.traits) / THICK.half } : {}),
  };
}

/** Share of the entry of a virus particle that antibody blocks at its place, 0..1. */
export function antibodyCover(world: World, p: { x: number; y: number }): number {
  const b = world.blood;
  if (!b?.adaptive.anti) return 0;
  const uv = uvOf(world, { x: p.x, y: p.y, z: world.geometry.heightUm * 0.5 });
  return Math.min(1, Math.max(0, 1 - entryFactor(b, uv.u, uv.v, uv.w)));
}

/** What the living cells of a family are, or null in a drop of water. */
export function bloodLineageName(world: World, lineageId: number, science: boolean): string | null {
  if (!world.blood) return null;
  const form = world.orgs.find((o) => !o.dead && o.lineage === lineageId)?.form;
  return form && isBloodForm(form) ? bloodName(form, science) : null;
}

export type BloodFamily = { id: number; ids: number[]; name: string; hue: number; count: number };

/**
 * «Живые виды» of the plasma drop. The model founds a lineage for every cell that arrives, so the families are
 * put together here by the kind of their cells, for showing only. Null in a drop of water.
 */
export function bloodFamilies(world: World, lines: readonly { id: number; hue: number; count: number }[], science: boolean): BloodFamily[] | null {
  if (!world.blood) return null;
  const forms = new Map<number, BloodForm>();
  for (const o of world.orgs) if (!o.dead && isBloodForm(o.form)) forms.set(o.lineage, o.form);
  const families = new Map<BloodForm, BloodFamily>();
  for (const line of lines) {
    const form = forms.get(line.id);
    if (!form) continue;
    const family = families.get(form);
    if (family) {
      family.ids.push(line.id);
      family.count += line.count;
    } else families.set(form, { id: line.id, ids: [line.id], name: bloodName(form, science), hue: line.hue, count: line.count });
  }
  return [...families.values()].sort((a, b) => b.count - a.count);
}

export const bloodName = (form: BloodForm, science: boolean) => BLOOD_NAME[form][science ? 1 : 0];
export const bloodNote = (form: BloodForm, science: boolean) => BLOOD_NOTE[form][science ? 1 : 0];

export type BloodRow = { id: string; label: string; value: string; bad?: boolean };

/** How much M protein the plasma holds, in one word; `level` in the amounts that halve the pace of the cells. */
export const proteinWord = (level: number) => (level >= 1 ? "очень много" : level >= 0.2 ? "много" : "мало");

/** The readings of one plasma cell for the side panel: the model's own fields, in words. */
export function bloodRows(l: BloodLook, science: boolean): BloodRow[] {
  const i = science ? 1 : 0;
  const percent = (v: number) => `${Math.round(Math.min(1, Math.max(0, v)) * 100)}%`;
  const word = (p: Pair) => p[i];
  const rows: BloodRow[] = [{ id: "energy", label: word(["Запас сил", "Энергия"]), value: l.energy > 25 ? word(["есть", "в норме"]) : word(["мало", "низкая"]), bad: l.energy <= 25 }];
  if (l.form === "erythrocyte") {
    rows.push({ id: "oxygen", label: word(["Несёт кислород", "Связанный O₂"]), value: percent(l.oxygen) });
    if (l.sickle !== undefined) rows.push({ id: "shape", label: word(["Форма клетки", "Морфология"]), value: l.sickle ? word(["изогнута серпом", "серповидная"]) : word(["круглая", "двояковогнутый диск"]), bad: l.sickle });
    if (l.caught) rows.push({ id: "caught", label: word(["Слиплась с другими", "Микротромб"]), value: word(["кислорода носит меньше", "перенос кислорода снижен"]), bad: true });
    if (l.stuck) rows.push({ id: "stuck", label: word(["Слиплась в комок", "Агглютинация"]), value: word(["не носит кислород", "кислород не переносит"]), bad: true });
    if (l.stage !== null) rows.push({ id: "parasite", label: word(["Паразит внутри", "Стадия паразита"]), value: word(STAGE_NAME[l.stage]!), bad: true });
  }
  if (l.form === "macrophage" || l.form === "neutrophil") rows.push({ id: "load", label: word(["Переваривает чужих", "Загрузка фагоцита"]), value: String(Math.round(l.load)) });
  if (l.form === "mast") rows.push({ id: "granules", label: word(["Зёрна с гистамином", "Гранулы"]), value: l.resting ? word(["опустели", "дегранулирована"]) : word(["полные", "заполнены"]), bad: !!l.resting });
  if (l.form === "plasmocyte") rows.push({ id: "protein", label: word(["Белок в крови", "М-белок плазмы"]), value: proteinWord(l.protein ?? 0), bad: (l.protein ?? 0) >= 0.2 });
  if (l.state) rows.push({ id: "state", label: word(["Что делает", "Состояние"]), value: word(LYMPH_STATE[l.state]) });
  if (l.infected) rows.push({ id: "infected", label: word(["Вирус внутри", "Инфекция"]), value: word(["да", "заражена"]), bad: true });
  if (l.form === "blast") {
    rows.push({ id: "marker", label: word(["Метка для защитников", "Маркер"]), value: l.marker ? word(["есть", "есть"]) : word(["потеряна", "утрачен"]), bad: !l.marker });
    rows.push({ id: "damage", label: word(["Повреждения от яда", "Разрывы ДНК"]), value: percent(l.damage), bad: l.damage > 0.3 });
    if (l.stem) rows.push({ id: "stem", label: word(["Медленная «корневая»", "Стволовой бласт"]), value: word(["да", "да"]) });
  }
  rows.push({ id: "sour", label: word(["Кровь вокруг", "pH вокруг"]), value: science ? num(l.pH, 2) : l.acid > 0.05 ? "кислая" : "обычная", bad: l.acid > 0.05 });
  if (l.swelling > 0.1) rows.push({ id: "swell", label: word(["Набухает", "Осмотический урон"]), value: percent(l.swelling), bad: true });
  return rows;
}
