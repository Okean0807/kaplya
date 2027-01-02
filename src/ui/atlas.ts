import type { CellForm } from "../sim/chemistry/phase21.ts";
import type { Domain } from "../sim/chemistry/phase12.ts";
import { hostsVirus } from "../sim/microbial/euk-virus.ts";
import type { VirusKind } from "../sim/microbial/types.ts";
import type { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { reagentName, reagentRole } from "./plain-language.ts";
import { REAGENTS, spiral } from "./reagents.ts";
import type { BloodKind, CellKind } from "./xray-kind.ts";
import type { ThingLook } from "./xray-target.ts";

export type AtlasGroupId = "alive" | "asleep" | "half" | "lifeless" | "substance";
type Pair = readonly [plain: string, science: string];

export const ATLAS_GROUPS: readonly { id: AtlasGroupId; label: string; note: string }[] = [
  { id: "alive", label: "Живые", note: "Едят, растут и дают потомство сами." },
  { id: "asleep", label: "Спящие", note: "Живые, но в покое: почти не тратят запас и ждут лучших времён." },
  { id: "half", label: "Полуживые", note: "Вирусы. Размножаются только внутри чужой клетки." },
  { id: "lifeless", label: "Неживые", note: "Кусочки, которые оставили клетки. Сами ничего не делают." },
  { id: "substance", label: "Вещества", note: "То, что растворено в воде. Из этого клетки строят себя или от этого гибнут." },
];

/** What is drawn when the entry is opened in 3D. A sample from a textbook, never a cell of this drop. */
export type AtlasModel =
  | { type: "cell"; kind: CellKind; domain: Domain; form?: CellForm; cyst?: boolean; green?: boolean; tail?: boolean; wall?: boolean; /** Erythrocyte sample with a malaria parasite inside. */ parasite?: boolean }
  | { type: "thing"; look: ThingLook; complex?: boolean };

export type AtlasSowing = { type: "cells"; preset: string } | { type: "virus"; kind: "phage" | VirusKind };

export type AtlasEntry = {
  id: string;
  group: AtlasGroupId;
  name: Pair;
  text: Pair;
  model?: AtlasModel;
  sow?: AtlasSowing;
  /** Where it comes from, when it cannot be sown. */
  origin?: Pair;
  /** Known from the textbook only: the model has no such object. */
  absent?: true;
  /** Substance on the reagent rack. */
  reagent?: string;
};

export const SOWN_CELLS = 5;
export const SOWN_VIRUSES = 20;

type Life = Omit<Extract<AtlasModel, { type: "cell" }>, "type" | "kind" | "domain">;
const alive = (preset: string, kind: CellKind, domain: Domain, name: Pair, text: Pair, look: Life = {}): AtlasEntry => ({
  id: preset, group: "alive", name, text, model: { type: "cell", kind, domain, ...look }, sow: { type: "cells", preset },
});

const LIVING: readonly AtlasEntry[] = [
  alive("sip", "spirillum", "prokaryote", ["Бактерия-пловец", "Осмотрофная бактерия"], ["Простая клетка без ядра. Быстро плавает и впитывает растворённую еду.", "Прокариот: питание растворённой органикой, делится надвое."], { tail: true }),
  alive("scavenger", "scavenger", "prokaryote", ["Бактерия-уборщик", "Сапротрофная бактерия"], ["Ест мёртвое и возвращает в воду то, из чего оно состояло.", "Минерализует детрит: C, N и P возвращаются в среду."], { wall: true }),
  alive("cleaner", "scavenger", "prokaryote", ["Санитар", "Бактерия-деструктор антибиотика (A061)"], ["Разлагает антибиотики и очищает воду для всей капли.", "Фермент по образцу бета-лактамазы разрушает антибиотик вокруг клетки. Защита стоит части дохода даже в чистой воде."], { form: "cleaner", tail: true }),
  alive("symbiont", "cyano", "prokaryote", ["Зелёная бактерия", "Цианобактерия"], ["Живёт на свету и выделяет кислород. Ядра у неё нет.", "Прокариот с фотосинтезом; карбоксисомы и тилакоиды на рисунке из учебника."], { green: true }),
  alive("parasite", "parasite", "prokaryote", ["Бактерия-паразит", "Паразитическая бактерия"], ["Цепляется к другой клетке и берёт её еду.", "Прикрепляется к хозяину и отбирает его энергию."]),
  alive("archaeon", "archaeon", "archaea", ["Архея", "Архея (A034)"], ["Похожа на бактерию, но родня нам ближе. Терпит соль, кислоту и жар.", "Отдельный домен: S-слой, эфирные липиды. Платит за стойкость меньшим доходом."], { tail: true, wall: true }),
  alive("halo", "halo", "archaea", ["Солелюб", "Квадратная галоархея (A085)"], ["Плоская розовая клетка-квадратик из крепкого рассола. В пресной воде ей плохо.", "Галоархея: соль внутри (K⁺), бактериородопсин, газовые везикулы. Всплытие в модели не считается."], { form: "halo" }),
  alive("yeast", "yeast", "eukaryote", ["Дрожжи", "Дрожжи (A035)"], ["Гриб из одной клетки. Растёт почками и живёт даже почти без кислорода.", "Почкование, хитиновая стенка, брожение. Спирт модель не считает, только CO₂."], { form: "yeast", wall: true }),
  alive("algae", "diatom", "eukaryote", ["Водоросль в стеклянном домике", "Диатомея"], ["Ловит свет, ест углекислый газ и даёт кислород всей капле.", "Фототроф-эукариот. Кремниевого панциря в модели нет, он только на рисунке."], { green: true }),
  alive("spore", "alga", "eukaryote", ["Водоросль, которая делает споры", "Коккоидная зелёная водоросль"], ["Когда плохо, прячется в спору и ждёт.", "Фототроф со спорообразованием при стрессе."], { green: true, wall: true }),
  alive("hunter", "amoeba", "eukaryote", ["Амёба-охотник", "Амёба"], ["Догоняет мелкие клетки и глотает целиком.", "Хищник: фагоцитоз. Поэтому доступна гигантскому вирусу."]),
  alive("filter", "ciliate", "eukaryote", ["Инфузория", "Инфузория (фильтратор)"], ["Машет ресничками и цедит воду, как сито.", "Фильтратор: захват взвешенных частиц."]),
  alive("grazer", "flagellate", "eukaryote", ["Жгутиконосец", "Гетеротрофный жгутиконосец"], ["Плавает и объедает водоросли.", "Выедает фототрофов, движется жгутиком."], { tail: true }),
  alive("jelly", "stinger", "eukaryote", ["Клетка с ядом", "Протист с экструсомами"], ["Стреляет ядовитыми капсулами и отпугивает соседей.", "Роль «яд»: выбрасывает токсин."]),
];

/** Plasma cells (PR 22E). They live only in the «Капля крови» mode, so nothing is sown from here. */
const BLOOD_ORIGIN: Pair = ["Живёт в капле крови: переключитесь на «Кровь» в верхней панели.", "Только в режиме плазмы крови: переключитесь на «Кровь» в верхней панели."];
const bloodCell = (id: string, kind: BloodKind, name: Pair, text: Pair, look: { parasite?: boolean } = {}): AtlasEntry => ({
  id: `blood-${id}`, group: "alive", name, text, model: { type: "cell", kind, domain: "eukaryote", form: kind, ...look }, origin: BLOOD_ORIGIN,
});

/** Where to look for it. The way to the drop of blood is not told to a person who is already in it. */
export const originOf = (e: AtlasEntry, inBlood: boolean): Pair | null => (inBlood && e.origin === BLOOD_ORIGIN ? null : (e.origin ?? null));

const BLOOD: readonly AtlasEntry[] = [
  bloodCell("erythrocyte", "erythrocyte", ["Красная клетка крови", "Эритроцит"], ["Вогнутый диск без ядра. Носит кислород по всей капле.", "Двояковогнутый безъядерный эритроцит с гемоглобином."]),
  bloodCell("infected", "erythrocyte", ["Красная клетка с паразитом", "Эритроцит с плазмодием"], ["Паразит растёт внутри, потом клетка лопается и он ищет новые.", "Стадии: кольцо, трофозоит, шизонт; разрыв клетки и выход мерозоитов."], { parasite: true }),
  bloodCell("macrophage", "macrophage", ["Большой пожиратель", "Макрофаг"], ["Крупная клетка с отростками. Глотает чужих и показывает их защитникам.", "Фагоцит, представляет антиген лимфоцитам."]),
  bloodCell("neutrophil", "neutrophil", ["Быстрый пожиратель", "Нейтрофил"], ["Быстро приходит на тревогу и съедает бактерий. Живёт недолго.", "Фагоцит с сегментированным ядром и гранулами."]),
  bloodCell("helper", "helper", ["Защитник-помощник", "Т-хелпер"], ["Помогает остальным защитникам работать.", "CD4⁺ Т-лимфоцит; поражается вирусом-моделью helperVirus."]),
  bloodCell("killer", "killer", ["Защитник-убийца", "Т-киллер"], ["Находит заражённые клетки и убивает их.", "CD8⁺ Т-лимфоцит; CAR-T и BiTE направляют его на бласты."]),
  bloodCell("bcell", "bcell", ["Защитник, делающий метки", "В-лимфоцит"], ["Выпускает метки против врага.", "Производит антитела, блокирующие вход вируса."]),
  bloodCell("blast", "blast", ["Незрелая клетка (бласт)", "Бласт"], ["Растёт и делится без остановки, закисляет кровь вокруг.", "Лейкозный бласт: быстрое деление, гликолиз даже при кислороде."]),
  bloodCell("platelet", "platelet", ["Клетка-заплатка", "Тромбоцит"], ["Крошечный липкий осколок. Вместе с нитями складывается в сгусток.", "Безъядерный фрагмент мегакариоцита; в песочнице образует тромб с фибрином (A058)."]),
  { ...bloodCell("mast", "neutrophil", ["Тучная клетка", "Тучная клетка (мастоцит)"], ["Круглая клетка, набитая зёрнами. От пыльцы просыпается и выбрасывает гистамин.", "Тканевая клетка с гранулами гистамина; дегрануляция при контакте с аллергеном (A071)."]), model: { type: "cell", kind: "neutrophil", domain: "eukaryote", form: "mast" } },
  { ...bloodCell("plasmocyte", "bcell", ["Клетка-фабрика белка", "Плазмоцит (миеломный)"], ["Переродившийся защитник. Гонит в кровь лишний белок, и она густеет.", "Плазматическая клетка миеломы; М-белок повышает вязкость плазмы (A074)."]), model: { type: "cell", kind: "bcell", domain: "eukaryote", form: "plasmocyte" } },
  { ...bloodCell("candida", "erythrocyte", ["Грибок крови", "Candida"], ["Крупный шар с почками на длинных нитях. Антибиотика не боится.", "Почкующиеся дрожжи с гифами; только в песочнице (A058)."]), model: { type: "cell", kind: "yeast", domain: "eukaryote", form: "candida" } },
];

/**
 * Parts of real blood that the model does not work out. Kept in a list of their own, shown in the same panel,
 * so the water atlas stays as it was; each one says `absent` and has no 3D and no sowing.
 */
export const BLOOD_ABSENT: readonly AtlasEntry[] = [
  { id: "clotting", group: "lifeless", absent: true, name: ["Свёртывание крови", "Свёртывание (коагуляция)"], text: ["Белки крови складываются в сеть и закрывают рану.", "Каскад коагуляции с образованием фибрина."], origin: ["Цепочку этих белков модель не считает. Сгусток ставит человек в разделе «Угрозы».", "Каскад коагуляции в модели отсутствует (L009); тромб песочницы задан готовым (A058)."] },
  { id: "complement", group: "lifeless", absent: true, name: ["Комплемент", "Система комплемента"], text: ["Белки в крови, которые помогают метить и пробивать чужих.", "Каскад белков плазмы: опсонизация и лизис."], origin: ["В капле крови его нет: модель его не считает.", "Комплемент в модели отсутствует (L009)."] },
];

const OTHERS: readonly AtlasEntry[] = [
  { id: "cyst-bacterium", group: "asleep", name: ["Спящая бактерия", "Бактерия в покое"], text: ["Свернулась в броню и почти не тратит запас.", "Обратимый покой: обмен снижен, деления нет."], model: { type: "cell", kind: "rod", domain: "prokaryote", cyst: true, wall: true }, origin: ["Появится сама, когда клеткам станет холодно, голодно или солоно.", "Переход в покой при холоде, голоде и осмотическом стрессе."] },
  { id: "cyst-cell", group: "asleep", name: ["Спящая сложная клетка", "Циста эукариота"], text: ["То же самое у клетки с ядром: ядро цело, всё остальное замерло.", "Покой эукариота: ядро сохранено, обмен снижен."], model: { type: "cell", kind: "flagellate", domain: "eukaryote", cyst: true }, origin: ["Появится сама, когда условия станут плохими.", "Те же причины покоя, что и у бактерий."] },
  { id: "spore-body", group: "asleep", name: ["Спора", "Спора"], text: ["Сухая капсула с запасом еды. Прорастёт, если станет хорошо.", "Созревает, ждёт и прорастает; срок ожидания ограничен."], model: { type: "thing", look: "spore", complex: true }, origin: ["Её делают клетки. Посейте водоросль, которая делает споры, и дайте ей поголодать.", "Образуется клетками с геном spore при стрессе."] },
  { id: "phage", group: "half", name: ["Вирус бактерий", "Бактериофаг"], text: ["Садится на бактерию, как шприц, и вводит свою ДНК.", "Адсорбция на рецепторе, лизис или лизогения."], model: { type: "thing", look: "phage" }, sow: { type: "virus", kind: "phage" } },
  { id: "carrier", group: "half", name: ["Вирус-почтальон", "Трансдуцирующая частица"], text: ["По ошибке унёс кусок ДНК бактерии и отдаст его другой.", "Обобщённая трансдукция: в капсиде ДНК прежнего хозяина."], model: { type: "thing", look: "carrier" }, origin: ["Появляется сама, когда бактерия лопается от вируса.", "Побочный продукт лизиса заражённой клетки."] },
  { id: "enveloped", group: "half", name: ["Вирус в жирной оболочке", "Оболочечный вирус эукариот (A032)"], text: ["Заражает сложные клетки. Выходит по одному и уносит кусок их оболочки.", "Отпочковывается от живой клетки; фаги и он не делят хозяев."], model: { type: "thing", look: "enveloped" }, sow: { type: "virus", kind: "enveloped" } },
  { id: "giant", group: "half", name: ["Гигантский вирус", "Гигантский вирус (A033)"], text: ["Больше иной бактерии. Амёба глотает его, приняв за еду.", "Попадает в клетку при фагоцитозе, выходит лизисом."], model: { type: "thing", look: "giant" }, sow: { type: "virus", kind: "giant" } },
  { id: "blood-virus", group: "half", name: ["Вирус в крови", "Вирусная частица (модель тропизма)"], text: ["Заходит только в свою клетку крови. Метки из крови мешают ему войти.", "helperVirus входит в Т-хелперы, macrophageVirus в макрофаги; антитела блокируют вход."], model: { type: "thing", look: "particle" }, origin: ["Есть только в режиме «Капля крови», в сценариях с вирусом.", "Режим плазмы крови: заражение вирусом-моделью."] },
  { id: "dna", group: "lifeless", name: ["Обрывок ДНК", "Внеклеточная ДНК"], text: ["Плавает после гибели клетки. Другая может взять его себе.", "Источник генов при трансформации; распадается в воде."], model: { type: "thing", look: "dna" }, origin: ["Остаётся, когда клетка погибает или сама выпускает ДНК.", "Выделяется при лизисе и активно живыми клетками."] },
  { id: "vesicle", group: "lifeless", name: ["Пузырёк с грузом", "Мембранная везикула"], text: ["Капелька в плёнке. Несёт кусочек ДНК и сливается с клеткой.", "Перенос генов везикулами."], model: { type: "thing", look: "vesicle" }, origin: ["Клетки отщипывают такие пузырьки от себя.", "Отпочковывается от живых клеток."] },
  { id: "prion", group: "lifeless", absent: true, name: ["Прион", "Прион"], text: ["Белок, сложенный неправильно. Рядом с ним такие же белки тоже портятся. Ни ДНК, ни оболочки у него нет.", "Инфекционная конформация белка: передаёт свою укладку нормальной форме, нуклеиновой кислоты не содержит."], origin: ["В капле нет: посеять или открыть в 3D нельзя.", "Модель не считает укладку белков, поэтому объекта в капле нет."] },
];

const SUBSTANCES: readonly AtlasEntry[] = REAGENTS.filter((r) => r.kind.type === "substance").map((r) => ({
  id: `substance-${r.id}`, group: "substance", name: [reagentName(r, false), `${r.label}, ${r.formula}`], text: [reagentRole(r, false), r.role], reagent: r.id,
}));

export const ATLAS: readonly AtlasEntry[] = [...LIVING, ...BLOOD, ...OTHERS, ...SUBSTANCES];

/** Null when the entry can be put into the drop now, otherwise the reason. Reads only. */
export function sowRefusal(world: World, e: AtlasEntry, busy: boolean): string | null {
  if (!e.sow) return "Это в каплю не сеют.";
  if (world.blood) return "Это житель воды: в каплю крови его не сеют.";
  if (world.mode !== "sandbox" || world.protocolLock) return "Идёт лабораторный протокол: каплю менять нельзя.";
  if (busy) return "Идёт опыт или сценарий: каплю менять нельзя.";
  if (e.sow.type === "cells") return world.living() >= world.birthCap ? "Капля полна: новым клеткам нет места." : null;
  const kind = e.sow.kind;
  const awake = world.orgs.filter((o) => !o.dead);
  if (kind === "phage") return awake.some((o) => o.domain === "prokaryote") ? null : "Сначала посейте бактерий: этот вирус живёт только в них.";
  const host = awake.some((o) => hostsVirus(kind, { domain: o.domain, engulf: Math.max(o.graze, o.hunt, o.filter), walled: o.form === "yeast" }));
  if (host) return null;
  return kind === "giant" ? "Сначала посейте амёбу или другую клетку, которая глотает еду." : "Сначала посейте сложную клетку, например амёбу.";
}

export type SowResult = { ok: boolean; text: string };

/** One click: a few cells in the middle of the drop, or viruses next to their hosts. */
export function sowEntry(world: World, e: AtlasEntry, busy: boolean, science: boolean): SowResult {
  const refusal = sowRefusal(world, e, busy);
  if (refusal || !e.sow) return { ok: false, text: refusal ?? "" };
  const name = e.name[science ? 1 : 0];
  if (e.sow.type === "virus") {
    const kind = e.sow.kind;
    const n = kind === "phage" ? world.releasePhages(SOWN_VIRUSES, CX, CY) : world.releaseViruses(kind, SOWN_VIRUSES, CX, CY);
    return n > 0 ? { ok: true, text: `${name}: выпущено ${n}.` } : { ok: false, text: "Капля не приняла вирусы." };
  }
  const gene = speciesByName(e.sow.preset);
  if (!gene) return { ok: false, text: "Такого вида нет." };
  const before = world.living();
  for (const p of spiral(SOWN_CELLS, world.membraneRadius(0) * 0.25)) world.sow(gene, p.x, p.y);
  const n = world.living() - before;
  return n > 0 ? { ok: true, text: `${name}: посеяно ${n}.` } : { ok: false, text: "Клетки не поместились." };
}
