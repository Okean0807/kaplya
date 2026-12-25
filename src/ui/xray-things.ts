import { virusEntryProbability } from "../sim/microbial/euk-virus.ts";
import { infectionProbability, effectiveBurst, phageDefence } from "../sim/microbial/phage.ts";
import type { Locus } from "../sim/genetics/genome.ts";
import type { Particle } from "../sim/blood/adaptive.ts";
import { antibodyCover } from "./blood-look.ts";
import type { World } from "../sim/world.ts";
import { LOCUS_LABEL } from "./inspect.ts";
import { locusName } from "./plain-language.ts";
import type { PartCard } from "./xray-cards.ts";
import { NOT_COUNTED } from "./xray-cards.ts";
import type { ThingPart } from "./xray-parts.ts";
import type { VirusKind } from "../sim/microbial/types.ts";
import type { Thing, ThingFate, ThingLook } from "./xray-target.ts";

type Pair = readonly [plain: string, science: string];

/** Why a spore does not sprout now; the same four conditions as in the model (`tickSpores`). */
export type SporeBlock = "young" | "cold" | "poor" | "crowded";

export type PhageFacts = { kind: "phage"; age: number; loss: number; latent: number; burst: number; receptor: number; virus?: VirusKind; target: { name: string; chance: number } | null };
export type ParcelFacts = { kind: "carrier" | "vesicle" | "dna"; left: number; seconds: number; gene: Pair; donor: string };
export type SporeFacts = { kind: "spore"; name: string; complex: boolean; ripe: number; left: number; seconds: number; carbon: number; banked: boolean; blocks: SporeBlock[] };
/** A virus particle of the blood: it carries no genome in the model, only its kind and the time it has left. */
export type ParticleFacts = { kind: "particle"; virus: Particle["kind"]; seconds: number; cover: number; /** No donor: kept empty so that parcel readers stay simple. */ donor: "" };
export type ThingFacts = PhageFacts | ParcelFacts | SporeFacts | ParticleFacts;

/** Cells this far around a virus are looked at for the most suitable host, world units. */
const HOST_REACH = 160;
/** Longest life of a fresh spore in the model, seconds of the drop. */
export const SPORE_LIFE = 900;
const share = (v: number) => Math.min(1, Math.max(0, v));
const lineName = (world: World, id: number) => world.lineages.get(id)?.name ?? "неизвестный вид";

export function sporeBlocks(world: World, s: { age: number; hatch: number }): SporeBlock[] {
  const out: SporeBlock[] = [];
  if (!(s.age > s.hatch)) out.push("young");
  if (world.weather === "snow" || world.weather === "frost" || world.temp < 0.78) out.push("cold");
  if (!(world.mineralRich > 0.08 || world.organic > 0.06)) out.push("poor");
  if (world.living() >= world.birthCap - 4) out.push("crowded");
  return out;
}

/** Read-only, like `readXrayState`. */
export function readThingFacts(world: World, t: Thing): ThingFacts {
  if (t.kind === "particle") return { kind: "particle", virus: t.item.kind, seconds: Math.max(0, t.item.life), cover: antibodyCover(world, t.item), donor: "" };
  if (t.kind === "phage") {
    const g = t.item.genome;
    let target: PhageFacts["target"] = null;
    for (const o of world.orgs) {
      if (o.dead || Math.hypot(o.x - t.item.x, o.y - t.item.y) > HOST_REACH) continue;
      const defence = phageDefence(o.armor, Boolean(o.genes?.mobile.some((m) => m.id === "crispr")));
      const chance = g.kind ? virusEntryProbability(g, { ...o, defence, engulf: Math.max(o.graze, o.hunt, o.filter), walled: o.form === "yeast" }, 1) : infectionProbability(g, { ...o, defence }, 1);
      if (chance > 0.01 && chance > (target?.chance ?? 0)) target = { name: lineName(world, o.lineage), chance };
    }
    return { kind: "phage", age: t.item.age, loss: 1 - Math.exp(-g.decay), latent: g.latent, burst: Math.round(effectiveBurst(g)), receptor: g.receptor, target, ...(g.kind ? { virus: g.kind } : {}) };
  }
  const left = Math.max(0, t.item.life);
  if (t.kind === "spore") {
    const s = t.item;
    return { kind: "spore", name: lineName(world, s.lineage), complex: s.domain === "eukaryote", ripe: share(s.age / s.hatch), left: share(left / SPORE_LIFE), seconds: left, carbon: s.carbon || 0, banked: s.banked, blocks: sporeBlocks(world, s) };
  }
  const gene = (t.item.gene in LOCUS_LABEL ? t.item.gene : "life") as Locus;
  return { kind: t.kind, left: share(left / Math.max(1e-6, t.item.max)), seconds: left, gene: [locusName(gene, false).toLowerCase(), locusName(gene, true).toLowerCase()], donor: lineName(world, t.item.donorLineage) };
}

const pct = (v: number) => `${Math.round(v * 100)} %`;
const secs = (v: number) => `${Math.round(v)} с`;
const BLOCK: Record<SporeBlock, Pair> = {
  young: ["ещё не созрела", "не вышел срок покоя"],
  cold: ["холодно", "низкая температура"],
  poor: ["в воде нет еды", "мало минералов и органики"],
  crowded: ["в капле нет места", "достигнут предел численности"],
};
const blockText = (f: SporeFacts, i: 0 | 1) => (f.blocks.length ? f.blocks.map((b) => BLOCK[b][i]).join(", ") : i ? "условия выполнены" : "ничего, вот-вот прорастёт");

export const THING_NAME: Record<ThingLook, Pair> = {
  enveloped: ["Вирус в жирной оболочке", "Оболочечный вирус эукариот"],
  particle: ["Вирус в крови", "Вирусная частица (модель тропизма)"],
  giant: ["Гигантский вирус", "Гигантский вирус (NCLDV)"],
  phage: ["Вирус бактерий", "Бактериофаг"],
  carrier: ["Оболочка вируса с чужим геном", "Трансдуцирующая частица"],
  spore: ["Спора", "Спора (покоящаяся стадия)"],
  vesicle: ["Пузырёк с геном", "Мембранная везикула"],
  dna: ["Свободная ДНК", "Внеклеточная ДНК"],
};
export const GROUP_NAME: Record<"cell" | "phage" | "spore" | "vesicle" | "dna", string> = { cell: "Клетка", phage: "Вирус", spore: "Спора", vesicle: "Пузырёк", dna: "ДНК" };

/** Is it alive: the question a reader asks first. */
export const THING_LIFE: Record<ThingLook, Pair> = {
  enveloped: ["не живой: сам не ест и не размножается", "неклеточная форма, без обмена веществ"],
  particle: ["не живой: может лишь войти в свою клетку", "неклеточная форма, без обмена веществ"],
  giant: ["не живой, хотя больше иной бактерии", "неклеточная форма, без обмена веществ"],
  phage: ["не живой: сам не ест и не размножается", "неклеточная форма, без обмена веществ"],
  carrier: ["не живая: просто переносит ген", "неклеточная частица, без генома фага"],
  spore: ["полуживая: спит и ждёт", "покой, обмен веществ остановлен"],
  vesicle: ["не живой: посылка от клетки", "неклеточная частица"],
  dna: ["не живая: просто молекула", "молекула, след погибшей клетки"],
};

export type ThingReading = { id: string; label: string; value: string; share?: number };

export function thingReadings(f: ThingFacts, science: boolean): ThingReading[] {
  const t = (p: string, s: string) => (science ? s : p);
  if (f.kind === "particle") {
    return [
      { id: "host", label: t("Заходит в", "Клетка-мишень"), value: f.virus === "helperVirus" ? t("защитника-помощника", "Т-хелпер") : t("большого пожирателя", "макрофаг") },
      { id: "cover", label: t("Метки мешают войти", "Блокада входа антителами"), value: pct(f.cover), share: f.cover },
      { id: "left", label: t("Ещё проживёт не дольше", "Остаток жизни"), value: secs(f.seconds) },
    ];
  }
  if (f.kind === "phage") {
    return [
      { id: "stage", label: t("Чем занят", "Стадия"), value: t("ищет клетку", "свободный поиск") },
      { id: "age", label: t("Плавает уже", "Возраст частицы"), value: secs(f.age) },
      { id: "loss", label: t("Риск распасться за секунду", "Вероятность распада за 1 с"), value: `${(f.loss * 100).toFixed(1).replace(".", ",")} %`, share: f.loss },
      { id: "target", label: t("Лучшая цель рядом", "Подходящий хозяин"), value: f.target ? f.target.name : "нет" },
      ...(f.target ? [{ id: "chance", label: t("Заразит её при встрече за секунду", "P(инфекция) за 1 с контакта"), value: pct(f.target.chance), share: f.target.chance }] : []),
      { id: "burst", label: t("Новых вирусов из одной клетки", "Выход фага"), value: `≈ ${f.burst}` },
      { id: "latent", label: f.virus === "enveloped" ? t("Начнёт выходить из клетки через", "Латентный период") : t("Клетка лопнет через", "Латентный период"), value: secs(f.latent) },
    ];
  }
  if (f.kind === "spore") {
    return [
      { id: "from", label: t("Чья", "Вид"), value: f.name },
      { id: "ripe", label: t("Созрела", "Срок покоя пройден"), value: pct(f.ripe), share: f.ripe },
      { id: "block", label: t("Что мешает прорасти", "Препятствия к прорастанию"), value: blockText(f, science ? 1 : 0) },
      { id: "left", label: t("Ещё пролежит", "Остаток срока жизни"), value: secs(f.seconds), share: f.left },
      { id: "place", label: "Где", value: f.banked ? t("на дне, там хранится дольше", "в осадке, старение ×0,28") : "в воде" },
    ];
  }
  return [
    { id: "gene", label: t("Ген внутри", "Локус"), value: f.gene[science ? 1 : 0] },
    { id: "from", label: t("От кого", "Донор"), value: f.donor },
    { id: "left", label: t("Распадётся через", "Остаток жизни"), value: `до ${secs(f.seconds)}`, share: f.left },
  ];
}

type Card = { what: Pair; now?: (f: ThingFacts) => Pair | null; broken: Pair; from: "model" | "book" };
const forPhage = (get: (f: PhageFacts) => Pair) => (f: ThingFacts) => (f.kind === "phage" ? get(f) : null);
const forVirus = forPhage;
const forSpore = (get: (f: SporeFacts) => Pair) => (f: ThingFacts) => (f.kind === "spore" ? get(f) : null);
const forParcel = (get: (f: ParcelFacts) => Pair) => (f: ThingFacts) => (f.kind === "phage" || f.kind === "spore" || f.kind === "particle" ? null : get(f));
const geneNow = forParcel((f) => [`Ген «${f.gene[0]}» от вида ${f.donor}.`, `Локус «${f.gene[1]}», донор ${f.donor}.`]);
const leftNow = forParcel((f) => [`Цело на ${pct(f.left)}.`, `Остаток ${f.seconds.toFixed(1)} с, ${pct(f.left)} срока.`]);

const CARDS: Record<ThingPart, Card> = {
  antibodyMarks: {
    what: ["Метки из крови сели на шипы и мешают вирусу войти в клетку.", "Антитела на гликопротеинах: нейтрализуют вход вириона."],
    now: (f) => (f.kind === "particle" ? [`Метки перекрывают вход на ${pct(f.cover)}.`, `Блокада входа ${pct(f.cover)} (по концентрации рядом).`] : null),
    broken: ["Без меток вирус легко входит в клетку.", "Без антител нет блокады входа."],
    from: "model",
  },
  capsid: {
    what: ["Прочная многогранная коробка из белка. Бережёт ДНК в пути.", "Икосаэдрический белковый капсид."],
    now: (f) => (f.kind === "phage" ? [`Плавает уже ${secs(f.age)}. Каждую секунду может распасться.`, `Возраст ${f.age.toFixed(1)} с, распад ${(f.loss * 100).toFixed(1)} % за 1 с.`] : f.kind === "carrier" ? [`Цела на ${pct(f.left)}.`, `Остаток ${f.seconds.toFixed(1)} с.`] : null),
    broken: ["Вирус распадается и уже никого не заразит.", "Частица теряет инфекционность."],
    from: "model",
  },
  phageDna: {
    what: ["Инструкция, как делать новые вирусы. Свёрнута очень туго.", "Геном фага, упакован под высоким давлением."],
    now: forPhage((f) => [`В клетке сделает около ${f.burst} новых вирусов за ${secs(f.latent)}.`, `Выход ≈ ${f.burst}, латентный период ${f.latent.toFixed(1)} с.`]),
    broken: ["Без неё это пустая коробка: клетка останется здоровой.", "Без генома инфекции нет."],
    from: "book",
  },
  donorDna: {
    what: ["Кусочек ДНК погибшей клетки. Попал в коробку по ошибке.", "Фрагмент ДНК хозяина, упакованный вместо генома фага."],
    now: geneNow,
    broken: ["Клетка не получит новый ген, но и болеть не будет.", "Трансдукции не будет."],
    from: "model",
  },
  sheath: {
    what: ["Трубка с пружиной. Сжимается и проталкивает ДНК в клетку.", "Чехол сокращается вокруг стержня и вводит ДНК."],
    now: forPhage(() => ["Не сжат: вирус ещё ищет клетку.", "Свободный поиск. Прикрепление и впрыск модель проходит одним шагом."]),
    broken: ["Вирус сядет на клетку, но не сможет передать ДНК.", "Адсорбция возможна, введения ДНК нет."],
    from: "book",
  },
  baseplate: {
    what: ["Подошва вируса. Чувствует клетку и запускает укол.", "Базальная пластинка: переключает хвост на сокращение."],
    broken: ["Укол не запустится.", "Сокращение чехла не запускается."],
    from: "book",
  },
  fibres: {
    what: ["Шесть ножек. Ими вирус узнаёт свою клетку на ощупь.", "Шесть нитей с рецептор-связывающими белками."],
    now: forPhage((f) => (f.target ? [`Лучше всего рядом подходит ${f.target.name}.`, `Рецептор ${f.receptor.toFixed(2)}, цель ${f.target.name}, P ${pct(f.target.chance)} за 1 с.`] : ["Подходящих клеток рядом нет.", `Рецептор ${f.receptor.toFixed(2)}, хозяев рядом нет.`])),
    broken: ["Если ножки не подходят к стенке клетки, заражения почти не бывает.", "Несовпадение рецептора и аллеля стенки резко снижает адсорбцию."],
    from: "model",
  },
  sporeCoat: {
    what: ["Плотные наружные слои. Не пускают внутрь яды.", "Белковые слои, непроницаемые для крупных молекул."],
    now: forSpore((f) => [`Спора ${f.banked ? "лежит на дне" : "плавает"}. Яды, холод и солёная вода ей в капле не вредят.`, `Остаток ${f.seconds.toFixed(0)} с. Химия и температура на срок жизни в модели не влияют.`]),
    broken: ["Без брони спору убили бы яд и сушь. В капле её может только съесть клетка.", "Теряется устойчивость. В модели спору может поглотить клетка, если ей больше 36 с."],
    from: "book",
  },
  cortex: {
    what: ["Держит сердцевину сухой, а сухая клетка почти не портится.", "Пептидогликановая кора: поддерживает обезвоживание сердцевины."],
    broken: ["Вода войдёт внутрь, и спора проснётся раньше времени или погибнет.", "Регидратация сердцевины: потеря покоя и термостойкости."],
    from: "book",
  },
  sporeCore: {
    what: ["Здесь спит будущая клетка. Воды мало, поэтому всё остановилось.", "Обезвоженный протопласт, обмен веществ остановлен."],
    now: forSpore((f) => [`Созрела на ${pct(f.ripe)}. Прорасти мешает: ${blockText(f, 0)}.`, `Срок покоя ${pct(f.ripe)}; ${blockText(f, 1)}.`]),
    broken: ["Прорастать будет нечему.", "Спора теряет жизнеспособность."],
    from: "book",
  },
  sporeNucleus: {
    what: ["Ядро сложной клетки. Пока спора спит, его не читают.", "Ядро с плотным хроматином, транскрипции нет."],
    broken: ["Спора не прорастёт.", "Прорастание невозможно."],
    from: "book",
  },
  sporeDna: {
    what: ["Полная инструкция клетки. Уложена плотно, чтобы не рвалась.", "Геном, стабилизированный защитными белками."],
    now: forSpore((f) => [`Хранит гены вида ${f.name}.`, `Геном линии ${f.name}, ${f.complex ? "эукариот" : "прокариот"}.`]),
    broken: ["Клетка после пробуждения была бы больной или не проснулась бы.", "Неисправленные разрывы проявляются при прорастании."],
    from: "book",
  },
  sporeStore: {
    what: ["Еда, которую дала родительская клетка.", "Резерв C, N и P от материнской клетки."],
    now: forSpore((f) => [f.carbon > 0 ? "Запас есть: его хватит на первые минуты новой клетки." : "Запаса почти нет.", `Углерод ${f.carbon.toExponential(1)}, целиком переходит в новую клетку.`]),
    broken: ["Новой клетке пришлось бы сразу искать еду.", "Проросшая клетка стартует без структурного резерва."],
    from: "model",
  },
  spikes: {
    what: ["Шипы торчат из оболочки. Ими вирус цепляется за подходящую клетку.", "Гликопротеины: связывают рецептор клетки и запускают слияние мембран."],
    now: (f) => (f.kind === "particle" ? [`Шипы подходят только одному виду клеток крови.`, `Тропизм: ${f.virus}.`] : null) ?? forVirus((f) => (f.target ? [`Лучше всего рядом подходит ${f.target.name}.`, `Рецептор ${f.receptor.toFixed(2)}, цель ${f.target.name}, P ${pct(f.target.chance)} за 1 с.`] : ["Подходящих клеток рядом нет.", `Рецептор ${f.receptor.toFixed(2)}, хозяина в радиусе ${HOST_REACH} нет.`]))(f),
    broken: ["Без шипов вирус не узнаёт клетку и проплывает мимо.", "Без связывания с рецептором вход невозможен."],
    from: "model",
  },
  viralEnvelope: {
    what: ["Кусок оболочки прежней клетки. Вирус надел его, когда выходил.", "Бислой, взятый у клетки при отпочковывании."],
    now: forVirus((f) => [`Плавает уже ${secs(f.age)}. Каждую секунду может распасться.`, `Возраст ${f.age.toFixed(1)} с, распад ${(f.loss * 100).toFixed(1)} % за 1 с.`]),
    broken: ["Мыло растворяет жир, и вирус распадается. Поэтому мы моем руки.", "Детергент разрушает оболочку, частица теряет инфекционность."],
    from: "book",
  },
  coreShell: {
    what: ["Белковая коробка под оболочкой. Бережёт инструкцию вируса.", "Белковый капсид вокруг генома."],
    broken: ["Инструкция испортится раньше, чем попадёт в клетку.", "Геном не защищён от нуклеаз."],
    from: "book",
  },
  viralGenome: {
    what: ["Короткая инструкция, как делать новые вирусы. На ней сидят белки.", "Геном в комплексе с белком. Тип нуклеиновой кислоты модель не задаёт."],
    now: forVirus((f) => [`Из живой клетки выйдет около ${f.burst} новых вирусов.`, `Выход ≈ ${f.burst} почкованием, латентный период ${f.latent.toFixed(1)} с.`]),
    broken: ["Без неё это пустая коробка: клетка останется здоровой.", "Без генома репродукции нет."],
    from: "model",
  },
  fibrils: {
    what: ["Густые волоски. Вирус становится похож на еду, и клетка его глотает.", "Гликозилированные фибриллы: способствуют захвату фагоцитозом."],
    now: forVirus((f) => (f.target ? [`Проглотить его рядом может ${f.target.name}.`, `Цель ${f.target.name}, P ${pct(f.target.chance)} за 1 с.`] : ["Рядом нет клеток, которые глотают еду.", `Хозяина в радиусе ${HOST_REACH} нет.`])),
    broken: ["Клетка реже примет вирус за еду и реже проглотит.", "Снижается частота захвата."],
    from: "book",
  },
  giantShell: {
    what: ["Прочная коробка из белка. Она больше некоторых бактерий.", "Икосаэдрический капсид из тысяч капсомеров, до 0,5 мкм."],
    now: forVirus((f) => [`Плавает уже ${secs(f.age)}. Он прочный и распадается редко.`, `Возраст ${f.age.toFixed(1)} с, распад ${(f.loss * 100).toFixed(1)} % за 1 с.`]),
    broken: ["Вирус распадётся и уже никого не заразит.", "Частица теряет инфекционность."],
    from: "model",
  },
  stargate: {
    what: ["Один угол коробки раскрывается звездой. Отсюда выходит инструкция.", "Уникальная вершина: пять лепестков расходятся и выпускают геном."],
    broken: ["Ворота не откроются, и вирус переварится как обычная еда.", "Геном не выходит, частица гидролизуется в фаголизосоме."],
    from: "book",
  },
  innerMembrane: {
    what: ["Плёнка под коробкой. Сливается с пузырьком, в котором вирус проглочен.", "Липидный мешок: сливается с мембраной фагосомы, образуя канал для ДНК."],
    broken: ["Инструкция не попадёт внутрь клетки.", "Нет слияния с фагосомой и переноса генома."],
    from: "book",
  },
  giantGenome: {
    what: ["Инструкция длиной с бактериальную. Рядом уложены готовые белки.", "Двухцепочечная ДНК, порядка тысячи генов, с набором белков транскрипции."],
    now: forVirus((f) => [`Через ${secs(f.latent)} клетка лопнет и выпустит около ${f.burst} новых.`, `Латентный период ${f.latent.toFixed(1)} с, выход ≈ ${f.burst} при лизисе.`]),
    broken: ["Без неё это пустая коробка: клетка его просто съест.", "Без генома репродукции нет."],
    from: "model",
  },
  helix: {
    what: ["Две нити, скрученные лесенкой. Осталась от погибшей клетки.", "Двухцепочечная ДНК, освобождённая при лизисе."],
    now: leftNow,
    broken: ["Тёплая вода разрушает её быстрее, и ген пропадает.", "Деградация ускоряется с температурой, трансформации не будет."],
    from: "model",
  },
  gene: {
    what: ["Участок с одним рабочим геном. Другая клетка может взять его себе.", "Фрагмент с функциональным локусом, субстрат трансформации."],
    now: geneNow,
    broken: ["Клетка, которая возьмёт обрывок, ничего не получит.", "Интеграции локуса не будет."],
    from: "book",
  },
  bubble: {
    what: ["Плёнка, как у самой клетки. Прячет груз от воды.", "Липидный бислой, защищает груз от нуклеаз."],
    now: leftNow,
    broken: ["Пузырёк лопнет, и груз пропадёт.", "Груз деградирует, везикулярный перенос невозможен."],
    from: "model",
  },
  cargo: {
    what: ["Кусочек ДНК с одним геном. Клетка отправляет его соседям.", "ДНК-груз для горизонтального переноса."],
    now: geneNow,
    broken: ["Соседняя клетка не получит новый ген.", "Перенос не изменит геном реципиента."],
    from: "model",
  },
};

export function thingCard(part: ThingPart, f: ThingFacts, science: boolean): PartCard {
  const c = CARDS[part];
  const i = science ? 1 : 0;
  const now = c.now?.(f) ?? null;
  return { what: c.what[i], now: now?.[i] ?? NOT_COUNTED, live: now != null, broken: c.broken[i], fromModel: c.from === "model" };
}

/** The same card without a particle in the drop: a sample from a textbook. */
export function sampleThingCard(part: ThingPart, science: boolean): { what: string; broken: string } {
  const c = CARDS[part];
  return { what: c.what[science ? 1 : 0], broken: c.broken[science ? 1 : 0] };
}

/** What to say when the opened thing is gone. */
export function fateText(kind: ThingLook, fate: Exclude<ThingFate, { type: "reloaded" }>, cell: string | null, science: boolean, drawn = true): string {
  switch (fate.type) {
    case "infected":
      return `${science && kind === "phage" ? "Фаг заразил" : "Вирус заразил"} клетку ${cell ?? ""}.${drawn ? " Укол на экране — рисунок." : ""}`;
    case "hatched":
      return `Спора проросла: теперь это клетка ${cell ?? ""}.`;
    case "eaten":
      return "Спору съела клетка.";
    case "taken":
      return kind === "dna" ? "ДНК забрала клетка." : kind === "vesicle" ? "Пузырёк слился с клеткой." : "Частица отдала ген клетке.";
    case "decayed":
      return kind === "phage" || kind === "enveloped" || kind === "giant" || kind === "particle" ? "Вирус распался в воде." : kind === "spore" ? "Спора слишком долго ждала и погибла." : kind === "vesicle" ? "Пузырёк распался." : kind === "dna" ? "ДНК распалась в воде." : "Частица распалась.";
    case "crowded":
      return "Объект вытеснили новые: в капле их стало слишком много.";
    case "unknown":
      return "Объекта больше нет. Что с ним стало, точно сказать нельзя.";
  }
}
