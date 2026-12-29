/**
 * The «Капля крови» mode for the interface (PR 22E): the starting mixes, the treatments at three strengths and
 * the readings of the panel. Every change goes through the public functions of `src/sim/blood/`; the rest only reads.
 */
import { addLymph, countInfected, releaseVirus } from "../sim/blood/adaptive.ts";
import { addBloodCell, BLOOD_LIFESPAN, BLOOD_WEIGHT, countForm, cytokineTotal, enableBlood } from "../sim/blood/blood.ts";
import { infectBacteria, infectMalaria, parasitemia, setTreatment } from "../sim/blood/disease.ts";
import { chemoTotal, countBlasts, giveChemo, seedBlasts, setCarT } from "../sim/blood/leukemia.ts";
import { STORM_THRESHOLD } from "../sim/blood/profile.ts";
import { guardGate, proteinTotal, setTraits, THICK, type TraitChoice, type TraitId } from "../sim/blood/traits.ts";
import { proteinWord } from "./blood-look.ts";
import { CX, CY } from "../sim/world/shared.ts";
import type { DiseaseId } from "../sim/blood/clinic.ts";
import type { World } from "../sim/world.ts";
import type { LymphForm } from "../sim/world/species22.ts";

type Pair = readonly [plain: string, science: string];

export type BloodScenarioId = "healthy" | "bacteria" | "malaria" | "helperVirus" | "macrophageVirus" | "leukemia";

export const BLOOD_SCENARIOS: readonly { id: BloodScenarioId; name: Pair; note: Pair }[] = [
  { id: "healthy", name: ["Здоровая кровь", "Здоровая плазма"], note: ["Красные клетки и защитники, никто не нападает.", "Эритроциты, фагоциты и лимфоциты без инфекции."] },
  { id: "bacteria", name: ["Бактерии в крови", "Сепсис (бактерии плазмы)"], note: ["Защитники едят бактерий; если тревога растёт, клетки слабеют.", "Бактерии делятся на глюкозе; фагоцитоз и цитокины."] },
  { id: "malaria", name: ["Паразит в красных клетках", "Малярия"], note: ["Паразит растёт внутри и рвёт клетки.", "Плазмодий: кольцо, трофозоит, шизонт."] },
  { id: "helperVirus", name: ["Вирус против помощников", "helperVirus (Т-хелперы)"], note: ["Помощников становится меньше, защита слабеет.", "Вирус-модель с тропизмом к Т-хелперам."] },
  { id: "macrophageVirus", name: ["Вирус против пожирателей", "macrophageVirus (макрофаги)"], note: ["Вирус прячется в больших пожирателях.", "Вирус-модель с тропизмом к макрофагам."] },
  { id: "leukemia", name: ["Лейкоз: незрелые клетки", "Лейкоз (бласты)"], note: ["Незрелые клетки быстро растут и закисляют кровь.", "Бласты, в том числе стволовые; гликолиз и кислотность."] },
];

function cells(w: World, erythrocytes: number, macrophages: number, neutrophils: number, lymph: number, traits: TraitChoice) {
  // weak immunity: every second guard of the usual mix stays away (A075)
  const comes = guardGate(traits);
  for (let i = 0; i < erythrocytes; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < macrophages; i++) if (comes()) addBloodCell(w, "macrophage");
  for (let i = 0; i < neutrophils; i++) if (comes()) addBloodCell(w, "neutrophil");
  for (const form of ["helper", "killer", "bcell"] as const satisfies readonly LymphForm[]) for (let i = 0; i < lymph; i++) if (comes()) addLymph(w, form);
}

/** The traits of the body that the drop on the screen belongs to (A073–A076); none in water or in a plain drop. */
export const traitsOf = (w: World): TraitChoice => ({ ...w.blood?.traits?.on });

/**
 * A new closed plasma drop with the mix of the scenario. It replaces whatever was in the drop. The traits of the body stay
 * unless other ones are given: they are inborn, a new smear of the same person has them too.
 */
export function startBlood(w: World, id: BloodScenarioId, traits: TraitChoice = traitsOf(w), threats: readonly DiseaseId[] = []) {
  enableBlood(w);
  // The protocol lock of the model also holds the frame clock, which is meant for a lab run that steps the drop itself.
  // Here the person watches the drop, so the clock runs; the lock stays and keeps the water tools out.
  w.experimentHold = false;
  if (id === "leukemia") {
    cells(w, 24, 3, 2, 3, traits);
    seedBlasts(w, 10, 2);
  } else {
    cells(w, 40, 3, 4, id === "helperVirus" ? 4 : 3, traits);
    if (id === "bacteria") infectBacteria(w, 12);
    if (id === "malaria") infectMalaria(w, 3);
    if (id === "helperVirus") releaseVirus(w, "helperVirus", 24);
    if (id === "macrophageVirus") releaseVirus(w, "macrophageVirus", 6);
  }
  setTraits(w, traits);
  // two threats of the sandbox at once, set down on the two sides of the drop (the presets of co-infections)
  threats.forEach((threat, i) => {
    const a = i * Math.PI + Math.PI / 4;
    w.treat(threat, CX + Math.cos(a) * 90, CY + Math.sin(a) * 90);
  });
  w.markBooks();
}

export type TreatmentId = "antibiotic" | "antimalarial" | "chemo" | "carT";
export type Strength = 0 | 1 | 2 | 3;
export const STRENGTHS = ["нет", "слабо", "средне", "сильно"] as const;

/** A switch keeps its level; chemotherapy is given in portions, each press adds one. */
export const TREATMENTS: readonly { id: TreatmentId; name: Pair; note: Pair; portion: boolean }[] = [
  { id: "antibiotic", name: ["Против бактерий", "Антибиотик"], note: ["Мешает бактериям расти и делиться.", "Тормозит рост и деление бактерий."], portion: false },
  { id: "antimalarial", name: ["Против паразита", "Противомалярийное"], note: ["Убивает паразита внутри красных клеток.", "Гибель паразита в эритроцитах."], portion: false },
  { id: "chemo", name: ["Яд для быстрых клеток", "Химиотерапия"], note: ["Каждое нажатие добавляет порцию. Задевает и здоровые клетки.", "Порция на нажатие; бьёт по делящимся клеткам."], portion: true },
  { id: "carT", name: ["Обученные защитники", "CAR-T / BiTE"], note: ["Т-киллеры ищут клетки с меткой и убивают их.", "Киллеры идут к бластам с маркером; кислотность мешает."], portion: false },
];

export function applyTreatment(w: World, id: TreatmentId, level: Strength) {
  if (!w.blood) return;
  if (id === "antibiotic" || id === "antimalarial") setTreatment(w, id, level);
  else if (id === "chemo") giveChemo(w, level);
  else setCarT(w, level);
}

/** The level a switch holds now; a portion has none. Reads only. */
export function treatmentLevel(w: World, id: TreatmentId): Strength {
  const b = w.blood;
  if (!b) return 0;
  if (id === "antibiotic" || id === "antimalarial") return b.disease[id];
  return id === "carT" ? b.leukemia.carT : 0;
}

export type BloodReading = { id: string; label: Pair; value: string; warn?: boolean };

/** What the drop of plasma holds now. Reads only: no field is made and no random number is drawn. */
export function bloodReadings(w: World): BloodReading[] {
  const b = w.blood;
  if (!b) return [];
  const rows: BloodReading[] = [];
  const count = (id: string, label: Pair, n: number, warn = false) => rows.push({ id, label, value: String(n), warn });
  count("erythrocyte", ["Красные клетки", "Эритроциты"], countForm(w, "erythrocyte"));
  count("macrophage", ["Большие пожиратели", "Макрофаги"], countForm(w, "macrophage"));
  count("neutrophil", ["Быстрые пожиратели", "Нейтрофилы"], countForm(w, "neutrophil"));
  count("lymph", ["Защитники", "Лимфоциты"], countForm(w, "helper") + countForm(w, "killer") + countForm(w, "bcell"));
  const bacteria = countForm(w, "bacterium");
  if (bacteria) count("bacteria", ["Бактерии", "Бактерии плазмы"], bacteria, true);
  const yeasts = countForm(w, "candida");
  if (yeasts) count("candida", ["Грибок", "Клетки Candida"], yeasts, true);
  const clinic = b.clinic;
  const fibrin = clinic?.threads.filter((t) => t.kind === "fibrin").length ?? 0;
  if (fibrin) count("clot", ["Нити тромба", "Нити фибрина"], fibrin, true);
  if (clinic && clinic.rage > 0) rows.push({ id: "rage", label: ["Сбой защиты", "Аутоиммунная атака"], value: "идёт", warn: true });
  if (clinic && clinic.fever > 0.2) rows.push({ id: "fever", label: ["Жар", "Лихорадка"], value: clinic.fever > 0.6 ? "сильный" : "есть", warn: clinic.fever > 0.6 });
  const share = parasitemia(w);
  if (share > 0) rows.push({ id: "parasite", label: ["Заражено красных клеток", "Паразитемия"], value: `${Math.round(share * 100)}%`, warn: true });
  const viral = countInfected(w, "helperVirus") + countInfected(w, "macrophageVirus");
  if (viral || b.adaptive.particles.length) count("virus", ["Вирусы: в крови и в клетках", "Частицы и заражённые клетки"], viral + b.adaptive.particles.length, true);
  const blasts = countBlasts(w);
  if (blasts) count("blast", ["Незрелые клетки", "Бласты"], blasts, true);
  const t = b.traits;
  if (t?.on.sickle) {
    count("sickle", ["Серповидные клетки", "Серповидные эритроциты"], t.sickled.size, t.sickled.size > 0);
    if (t.links.length) count("microclot", ["Склейки серпов", "Связки микротромбов"], t.links.length, true);
  }
  if (t?.on.thick) {
    count("plasmocyte", ["Клетки-фабрики белка", "Плазмоциты"], countForm(w, "plasmocyte"), countForm(w, "plasmocyte") > 0);
    const level = proteinTotal(t) / THICK.half;
    rows.push({ id: "protein", label: ["Лишний белок в крови", "М-белок плазмы"], value: proteinWord(level), warn: level >= 0.2 });
  }
  if (t && t.rage > 0 && !(clinic && clinic.rage > 0)) rows.push({ id: "rage", label: ["Сбой защиты", "Аутоиммунная атака"], value: "идёт", warn: true });
  const signal = cytokineTotal(b) / STORM_THRESHOLD;
  rows.push({ id: "alarm", label: ["Тревога в крови", "Цитокины"], value: signal >= 1 ? "буря" : signal >= 0.4 ? "сильная" : signal >= 0.05 ? "есть" : "тихо", warn: signal >= 1 });
  if (chemoTotal(b.leukemia) > 1e-6) rows.push({ id: "chemo", label: ["Яд для быстрых клеток в крови", "Химиопрепарат в плазме"], value: "есть" });
  return rows;
}

/** The honest card of the mode (dev rules §12): weights, clock, limits. */
export const BLOOD_CARD = {
  plain: [
    "Одна нарисованная клетка стоит за много настоящих: это представители, а не счёт крови.",
    `Время ужато: красная клетка живёт ${BLOOD_LIFESPAN.erythrocyte / 60} минут модели, быстрый пожиратель ${BLOOD_LIFESPAN.neutrophil / 60}. В теле это недели и дни.`,
    "Капля закрыта: костного мозга нет, новые клетки сами не приходят.",
    "Учебная модель, не медицинский совет.",
  ],
  science: [
    `Представительные клетки с весом (A036): эритроцит ${BLOOD_WEIGHT.erythrocyte}, макрофаг ${BLOOD_WEIGHT.macrophage}, нейтрофил ${BLOOD_WEIGHT.neutrophil}, бласт ${BLOOD_WEIGHT.blast}.`,
    `Сжатие времени (A037): срок жизни в секундах модели: эритроцит ${BLOOD_LIFESPAN.erythrocyte}, нейтрофил ${BLOOD_LIFESPAN.neutrophil}, макрофаг ${BLOOD_LIFESPAN.macrophage}, бласт ${BLOOD_LIFESPAN.blast}.`,
    "Замкнутая капля без костного мозга: притока клеток нет; каскад свёртывания и комплемент не считаются (L009).",
    "Песочница режима «Чайник» (A058): грибок, тромбоциты, фибрин, фаги, антитела и лекарства ставит рукой человек; болезни там идут быстрее, чем в сценариях.",
    "Учебная модель, не медицинский совет.",
  ],
} as const;

/** «Особенности организма» (A073–A076): the name of each and one line about it. */
export const TRAITS: readonly { id: TraitId; name: string; hint: string }[] = [
  { id: "sickle", name: "Серповидная черта", hint: "Клетки гнутся серпом в кислой крови. Паразиту в них тесно, зато они слипаются" },
  { id: "thick", name: "Густая кровь", hint: "Переродившиеся клетки льют белок, и всё в плазме движется медленнее" },
  { id: "weak", name: "Иммунодефицит", hint: "Защитников на старте вдвое меньше" },
  { id: "strong", name: "Сверх-иммунитет", hint: "Защитники быстрее и злее, но чаще бьют своих" },
];

/** One trait is turned over. A weak and an over-eager defence shut each other out. */
export function flipTrait(chosen: TraitChoice, id: TraitId): TraitChoice {
  const next: TraitChoice = { ...chosen, [id]: !chosen[id] };
  if (next[id] && id === "weak") delete next.strong;
  if (next[id] && id === "strong") delete next.weak;
  if (!next[id]) delete next[id];
  return next;
}

/** The two presets of co-infections: threats of the sandbox set down together on a new smear. */
export const COINFECTIONS: readonly { id: string; name: string; threats: readonly DiseaseId[] }[] = [
  { id: "spy-fungus", name: "Вирус-шпион + грибок", threats: ["spyVirus", "candida"] },
  { id: "sepsis-clots", name: "Сепсис + тромбы", threats: ["sepsis", "clot"] },
];
