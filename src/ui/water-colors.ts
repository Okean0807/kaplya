/**
 * «Цвет воды»: which rules of the picture tint the water of this drop now, and a list of all of them. The numbers repeat the
 * painting of the water (`waterColors` and `waterLayer` in render.ts, `drop-env.ts`, `ambienceOf`); a test compares them with that code.
 * Reads the world only.
 */
import type { World } from "../sim/world.ts";
import { WEATHER_LABEL } from "../sim/world/shared.ts";
import { substrateVisualOf } from "../view3d/substrate-visuals.ts";
import { HAZE_TONE, hazePeak, lookOf } from "./drop-env.ts";
import { ambienceOf } from "./drop-fx.ts";
import { PINK, pinkOf } from "./lake.ts";
import { num } from "./num.ts";

type Rgb = readonly [number, number, number];
export const OIL_TONE = [226, 177, 60] as const;
type Wash = { rgb: Rgb; /** Opacity at full strength. */ most: number };
/** Middle to edge of the drop. */
export type Body = readonly [string, string, string];
type Pair = readonly [plain: string, science: string];

export type WaterTintId = "clear" | "rain" | "cold" | "warm" | "haze" | "dust" | "silt" | "green" | "sediment" | "night" | "salt" | "acid" | "base" | "airless" | "antibiotic" | "copper" | "peroxide" | "ground" | "pink" | "oil";
export type WaterTint = {
  id: WaterTintId;
  name: string;
  /** Another water altogether; the others lie over the usual one. */
  body?: Body;
  wash?: Wash;
  why: Pair;
  back: Pair;
  /** The way back in the salt lake, where the usual advice would harm. */
  lakeBack?: Pair;
  /** Only the flat view has it. */
  flat?: true;
  /** Opacity now, 0 when it is not there; a body counts as 1. */
  at: (w: World) => number;
  /** The number behind it, for «Наука». */
  now?: (w: World) => string;
};

export const CLEAR: Body = ["#127a86", "#0a4e5c", "#06313a"];
const RAINY: Body = ["#7ec8dc", "#1d7490", "#083246"];
const COLD: Body = ["#b7e4f4", "#3f86a4", "#16384c"];
const DUSTY: Body = ["#a88858", "#5a4030", "#24180e"];
const GREEN: Body = ["#3f9a62", "#146048", "#0a2c24"];

const icy = (w: World) => w.weather === "snow" || w.weather === "frost";
const dusty = (w: World) => !icy(w) && (w.weather === "dust" || w.silt > 0.55);
const rainy = (w: World) => !icy(w) && !dusty(w) && (w.weather === "rain" || w.flood > 0.45);
const green = (w: World) => !icy(w) && !dusty(w) && !rainy(w) && w.organic > 0.55;
/** The water under all the washes: the first rule that holds wins, as in the picture. */
export const bodyOf = (w: World): Body => (icy(w) ? COLD : dusty(w) ? DUSTY : rainy(w) ? RAINY : green(w) ? GREEN : CLEAR);

const on = (yes: boolean, a: number) => (yes ? a : 0);
const sky = (w: World) => `погода ${WEATHER_LABEL[w.weather]}`;
const share = (v: number) => num(v, 2);

const TINTS: readonly WaterTint[] = [
  {
    id: "clear", name: "Чистая", body: CLEAR,
    why: ["Обычная вода, ничего лишнего", "Ни одно правило окраски не сработало"],
    back: ["Всё в порядке", "Возвращать нечего"],
    at: () => 0,
  },
  {
    id: "green", name: "Зелёная", body: GREEN, flat: true,
    why: ["Много растворённой еды или вода цветёт", "Растворённая органика (DOC) выше 0,40; выше 0,55 меняется вся вода. Погода «цветение» добавляет лёгкий тон"],
    back: ["Разбавь Дождём; Жители-уборщики доедят остатки", "Разбавление или потребление DOC"],
    at: (w) => (green(w) ? 1 : Math.max(on(w.organic > 0.4, (w.organic - 0.35) * 0.2), on(w.weather === "bloom", 0.07))),
    now: (w) => `DOC ${share(w.organic)}`,
  },
  {
    id: "rain", name: "Дождевая", body: RAINY, flat: true,
    why: ["Идёт дождь или капля разлилась", "Погода «дождь» или паводок выше 0,45"],
    back: ["Подожди, пока дождь пройдёт", "Паводок спадает сам"],
    at: (w) => on(rainy(w), 1),
    now: (w) => `${sky(w)}, паводок ${share(w.flood)}`,
  },
  {
    id: "cold", name: "Ледяная", body: COLD, wash: { rgb: [150, 214, 255], most: 0.2 },
    why: ["Мороз или снег", "Погода «заморозок» или «снег», либо температурный фактор ниже 0,85"],
    back: ["Нажми Жару в Погоде", "Поднять температурный фактор до 1"],
    at: (w) => (icy(w) ? 1 : ambienceOf(w).frost * 0.2),
    now: (w) => `${sky(w)}, фактор ${share(w.temp)}`,
  },
  {
    id: "warm", name: "Янтарная", wash: { rgb: [226, 118, 30], most: 0.17 },
    why: ["Жара или засуха", "Температурный фактор выше 1,12 или погода «засуха»"],
    back: ["Выключи Жару в Погоде или добавь Дождь", "Снизить температурный фактор до 1"],
    at: (w) => Math.max(ambienceOf(w).warm * 0.17, on(w.weather === "drought", 0.1)),
    now: (w) => `${sky(w)}, фактор ${share(w.temp)}`,
  },
  {
    id: "haze", name: "Желтоватая дымка", wash: { rgb: [150, 126, 60], most: 0.14 }, flat: true,
    why: ["На улице мгла", "Погода «мгла» или «пыль»"],
    back: ["Пройдёт вместе с погодой", "Смена погоды"],
    at: (w) => on(w.weather === "haze" || w.weather === "dust", 0.14),
    now: sky,
  },
  {
    id: "dust", name: "Бурая", body: DUSTY, flat: true,
    why: ["Ветер принёс пыль, в воде много ила", "Погода «пыль» или ил выше 0,55"],
    back: ["Подожди, пока ил осядет, или разбавь Дождём", "Осаждение ила или разбавление"],
    at: (w) => on(dusty(w), 1),
    now: (w) => `ил ${share(w.silt)}`,
  },
  {
    id: "silt", name: "Мутная от ила", wash: { rgb: [150, 108, 52], most: 0.13 }, flat: true,
    why: ["В воде плавает ил", "Ил выше 0,18"],
    back: ["Подожди, пока ил осядет, или разбавь Дождём", "Осаждение ила или разбавление"],
    at: (w) => on(!dusty(w) && w.silt > 0.18, w.silt * 0.24),
    now: (w) => `ил ${share(w.silt)}`,
  },
  {
    id: "sediment", name: "Тёмная от осадка", wash: { rgb: [96, 68, 40], most: 0.21 }, flat: true,
    why: ["На дне накопились остатки", "Осадок выше 0,15; прокраска растёт до 1,0"],
    back: ["Осадок понемногу растворится сам", "Осадок растворяется со временем"],
    at: (w) => on(w.sediment > 0.15, (w.sediment - 0.15) * 0.25),
    now: (w) => `осадок ${share(w.sediment)}`,
  },
  {
    id: "night", name: "Тёмно-синяя", wash: { rgb: [18, 12, 88], most: 0.58 },
    why: ["Ночь, лампа почти не светит", "Свет ниже 0,62; полный цвет при 0,25"],
    back: ["Включи Свет в Погоде", "Прибавить свет"],
    at: (w) => ambienceOf(w).night * 0.58,
    now: (w) => `свет ${share(w.lightPower)}`,
  },
  {
    id: "salt", name: "Белёсая от соли", wash: { rgb: [220, 236, 244], most: 0.084 },
    why: ["Слишком много соли, у края растут кристаллы", "Кристаллы у края при соли от 0,30, белёсый тон в 2D от 0,45"],
    back: ["Добавь Дождь в Погоде", "Разбавление"],
    lakeBack: ["Так и должно быть: это крепкий рассол", "Рассол озера держит соль"],
    at: (w) => Math.max(ambienceOf(w).salt * 0.06, on(w.salt > 0.45, (w.salt - 0.4) * 0.14)),
    now: (w) => `соль ${share(w.salt)}`,
  },
  {
    id: "acid", name: "Лимонная", wash: { rgb: [240, 212, 36], most: 0.32 },
    why: ["Вода кислая", "pH ниже 6,5; полный цвет при 5,0"],
    back: ["Капни Щёлочь из Колб", "Добавить основание или соду"],
    at: (w) => lookOf(w).acid * 0.32,
    now: (w) => `pH ${num(w.chemicals.pHMean(), 1)}`,
  },
  {
    id: "base", name: "Фиолетовая", wash: { rgb: [142, 98, 222], most: 0.42 },
    why: ["Слишком много щёлочи", "pH выше 8,4; полный цвет при 9,8"],
    back: ["Капни Кислоту из Колб", "Добавить кислоту"],
    at: (w) => lookOf(w).base * 0.42,
    now: (w) => `pH ${num(w.chemicals.pHMean(), 1)}`,
  },
  {
    id: "airless", name: "Тусклая", wash: { rgb: [6, 12, 20], most: 0.36 },
    why: ["Мало кислорода", "Средний O₂ ниже 0,18; полный цвет при 0,05"],
    back: ["Включи Свет водорослям или встряхни каплю", "Фотосинтез или перемешивание"],
    at: (w) => lookOf(w).dim * 0.36,
    now: (w) => `O₂ ${share(w.chemicals.oxygen.mean())}`,
  },
  {
    id: "antibiotic", name: "Розовые облака", wash: { rgb: HAZE_TONE.antibiotic, most: 0.5 },
    why: ["В воде антибиотик", "Антибиотик в столбе воды выше 0,4 от IC50"],
    back: ["Подсели Санитаров или разбавь Дождём", "Разложение санитарами, разбавление"],
    at: (w) => hazePeak(w, "antibiotic"),
    now: (w) => `ABX ${num(w.chemicals.anyField("antibiotic")?.mean() ?? 0, 3)}`,
  },
  {
    id: "copper", name: "Бирюзовые облака", wash: { rgb: HAZE_TONE.copper, most: 0.5 },
    why: ["В воде медь, это яд", "Медь в столбе воды выше 0,02"],
    back: ["Разбавь Дождём в Погоде", "Хелатор или разбавление"],
    at: (w) => hazePeak(w, "copper"),
    now: (w) => `Cu²⁺ ${num(w.chemicals.anyField("copper")?.mean() ?? 0, 3)}`,
  },
  {
    id: "peroxide", name: "Белые облака", wash: { rgb: HAZE_TONE.peroxide, most: 0.5 },
    why: ["В воде перекись, она жжёт клетки", "H₂O₂ в столбе воды выше 0,04"],
    back: ["Распадётся сама, Дождь ускорит", "Каталаза, самораспад, разбавление"],
    at: (w) => hazePeak(w, "peroxide"),
    now: (w) => `H₂O₂ ${num(w.chemicals.anyField("peroxide")?.mean() ?? 0, 3)}`,
  },
  {
    id: "pink", name: "Розовая солёная вода", wash: { rgb: PINK, most: 0.34 },
    why: ["Крепкий рассол озера, где живут розовые солелюбы", "Соль озера выше 0,25; полный цвет при 0,75"],
    back: ["Так и должно быть", "Рассол озера держит соль"],
    at: (w) => pinkOf(w),
    now: (w) => `соль ${share(w.salt)}`,
  },
  {
    id: "oil", name: "Плёнка масла", wash: { rgb: OIL_TONE, most: 0.3 },
    why: ["На поверхности пятна масла, они не пускают воздух", "Плёнка пропускает 15 % газообмена и задерживает испарение"],
    back: ["Нажми на пятно игрушкой «Плёнка масла»", "Повторное касание убирает пятно"],
    at: (w) => on(w.oil !== null, 0.3),
    now: (w) => `пятен ${w.oil?.length ?? 0}`,
  },
  {
    id: "ground", name: "Тон подложки", wash: { rgb: [74, 88, 38], most: 0.16 }, flat: true,
    why: ["Просвечивает то, на чём лежит капля", "Под каплей минерал, органика или биоплёнка"],
    back: ["Подложка меняется в режиме «Наука»", "Другая подложка в разделе «Капля»"],
    at: (w) => on(substrateVisualOf(w.substrate).canvas2d.underlayTint !== null, 0.16),
  },
];
export const WATER_TINTS = TINTS;

/** Below this opacity the eye sees no difference. */
export const SEEN = 0.012;

/** What tints the water now, the strongest first. Null in blood. */
export function waterNow(w: World, flat: boolean): WaterTint[] | null {
  if (w.blood) return null;
  return TINTS.map((t) => ({ t, a: t.flat && !flat ? 0 : t.at(w) }))
    .filter((x) => x.a >= SEEN)
    .sort((x, y) => y.a - x.a)
    .map((x) => x.t);
}

const rgba = ({ rgb }: Wash, a: number) => `rgba(${rgb.join(", ")}, ${Math.round(a * 1000) / 1000})`;
const css = (body: Body, washes: readonly string[]) => [...washes.map((c) => `linear-gradient(${c}, ${c})`), `radial-gradient(circle at 42% 34%, ${body[0]}, ${body[1]} 55%, ${body[2]})`].join(", ");

/** The sample of one line at its full strength. */
export const sampleOf = (t: WaterTint): string => css(t.body ?? CLEAR, t.wash && t.id !== "cold" ? [rgba(t.wash, t.wash.most)] : []);
/** The whole water of the drop as it is now. */
export function sampleNow(w: World, flat: boolean): string {
  const washes = (waterNow(w, flat) ?? []).filter((t) => t.wash && t.at(w) < 1).map((t) => rgba(t.wash!, t.at(w)));
  return css(flat ? bodyOf(w) : CLEAR, washes);
}
