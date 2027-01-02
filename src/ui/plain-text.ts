import { commas, num } from "./num.ts";

import { ROLE_LABEL, type Role } from "../sim/world/shared.ts";
import { acidityName, PLAIN_SUBSTANCE, roleName } from "./plain-language.ts";

/**
 * Ready sentences (chronicle, scenarios, notes, warnings) in everyday words. The model writes them in scientific
 * language; they are translated when shown, so the drop and its save keep the original.
 */
const NOT_LETTER_BEFORE = "(?<![а-яёА-ЯЁ])";
const NOT_LETTER_AFTER = "(?![а-яёА-ЯЁ])";
const word = (body: string) => new RegExp(`${NOT_LETTER_BEFORE}${body}${NOT_LETTER_AFTER}`, "g");

const ROLE_BY_LABEL = new Map(Object.entries(ROLE_LABEL).map(([id, label]) => [label, roleName(id as Role, false)]));
const role = (label: string) => ROLE_BY_LABEL.get(label) ?? label;

/** Codes of the laboratory journal. */
const CODES: Record<string, string> = {
  hypoxia: "не хватило кислорода",
  osmoticStress: "слишком солёная вода",
  temperature: "жара или холод",
  oxidative: "окисление",
  toxicity: "отравление",
  predation: "съели",
  lysis: "вирус",
  age: "старость",
  starvation: "голод",
  temperatureShock: "жара",
  pHShock: "кислота",
  salinityShock: "соль",
  nutrientPulse: "много еды",
  oxygenCrash: "нехватка кислорода",
  lightChange: "другой свет",
  dilution: "разбавление",
  drying: "высыхание",
  rehydration: "увлажнение",
  ...PLAIN_SUBSTANCE,
};
const CODE_RE = new RegExp(`(?<![A-Za-z])(${Object.keys(CODES).join("|")})(?![A-Za-z])`, "g");

type Rule = [RegExp, string | ((...m: string[]) => string)];

const RULES: readonly Rule[] = [
  // chronicle
  [/^Трансформация внутри (.+): ген («.+»)$/, "$1: клетка подобрала из воды ген $2"],
  [/^Трансформация: (.+) встроил («.+») из ДНК (.+)$/, "$1: клетка подобрала из воды ген $2 от $3"],
  [/^Конъюгация внутри (.+): ген («.+»)$/, "$1: ген $2 передан по мостику"],
  [/^Конъюгация: (.+ → .+), ген («.+»)$/, "$1: ген $2 передан по мостику"],
  [/^Трансдукция внутри (.+): ген («.+»)$/, "$1: вирус перенёс ген $2"],
  [/^Трансдукция: фаг внёс («.+») из (.+) в (.+)$/, "Вирус перенёс ген $1 из $2 в $3"],
  [/^Везикула внутри (.+): ген («.+»)$/, "$1: ген $2 передан в пузырьке"],
  [/^Везикула: (.+) принял («.+») от (.+)$/, "$1: ген $2 пришёл в пузырьке от $3"],
  [/^С хозяина: (.+) списал («.+») у (.+)$/, "$1: клетка переняла ген $2 у хозяина $3"],
  [/^(.+) сменил облик: (.+) → (.+)$/, (_, name, a, b) => `${name} изменился: раньше ${role(a!)}, теперь ${role(b!)}`],
  [/^(Новый вид: .+), ([^,]+)$/, (_, head, r) => `${head}, ${role(r!)}`],
  [/^Циста не скрещивается$/, "Спящая клетка не скрещивается"],
  [/гибрид не поместился/, "потомок не поместился"],
  // journal
  [/^(?:phage|biofilm|cell|quorum|drying|rehydration)[A-Za-z]*: (?=[А-ЯЁ])/, ""],
  [/^Горизонтальный перенос/, "Передача гена"],
  [/^Видообразование$/, "Появился новый вид"],
  [/^Бутылочное горлышко/, "Почти все погибли"],
  [/^Возмущение среды$/, "Условия изменились"],
  [/^Возмущение:/, "Условия изменились:"],
  [/^Внешний занос: /, "Снаружи пришёл вид № "],
  [/^Внешний занос$/, "Снаружи пришла клетка"],
  [/^Пипетка:/, "Добавлено:"],
  [/\(pH\)/, "(едкая вода)"],
  [CODE_RE, (m) => CODES[m!] ?? m!],
  // units
  [/(\d+)[.,]?(\d*) ?мкл/g, (_, a, b) => `${a}${b ? `,${b}` : ""} мм³`],
  // formulas
  [/под H₂O₂/g, "под перекисью водорода"],
  [/H₂O₂/g, "перекись водорода"],
  [/O₂\/CO₂/g, "кислорода и углекислого газа"],
  [/pH (\d+(?:\.\d+)?)/g, (_, v) => acidityName(Number(v), false)],
  [/Скачок pH/g, "Скачок кислотности"],
  [/pH/g, "кислотность"],
  [/CO₂/g, "углекислый газ"],
  [/O₂/g, "кислород"],
  [/Cu²⁺/g, "медь"],
  [/ЭДТА|EDTA/g, "нейтрализатор меди"],
  [/EPS|ЭПС/g, "слизь"],
  [/DOC/g, "растворённая еда"],
  [/рожд\.\/мин/g, "рождений в минуту"],
  // words
  [word("фаги"), "вирусы"],
  [word("Фаги"), "Вирусы"],
  [word("фаг(ов|ам|ами|а|у|ом)?"), (_, end) => `вирус${end}`],
  [word("Фаг(ов|ам|ами|а|у|ом)?"), (_, end) => `Вирус${end}`],
  [word("биоплёнка"), "слизистая плёнка"],
  [word("Биоплёнка"), "Слизь"],
  [word("биоплёнкой"), "слизистой плёнкой"],
  [word("условного бактериостатика"), "антибиотика"],
  [word("в цисты"), "в спячку"],
  [word("в цисту"), "в спячку"],
  [word("Циста"), "Спящая клетка"],
  [word("циста"), "спящая клетка"],
  [word("цисты"), "спящие клетки"],
  [word("Популяция не удержалась"), "Клетки не выжили"],
  [word("от стартовой численности"), "от начального числа"],
  [word("зерно"), "код случайности"],
  [word("зерне"), "коде случайности"],
  [word("Зерно"), "Код случайности"],
  [/ ГСЧ/g, ""],
];

export function plainText(text: string, science: boolean): string {
  let out = commas(text);
  if (science) return out;
  for (const [from, to] of RULES) out = typeof to === "string" ? out.replace(from, to) : out.replace(from, (...m) => to(...m.map((x: unknown) => (x == null ? "" : String(x)))));
  return out;
}

/** Volume of the drop: 1 µL is exactly 1 mm³. */
export function volumeName(ul: number, science: boolean): string {
  return `${num(ul, ul < 1 ? 2 : 1)} ${science ? "мкл" : "мм³"}`;
}

const PLAIN_PROFILE: Record<string, { tagline: string; description: string }> = {
  "glass-slide": { tagline: "Обычная капля под микроскопом", description: "Открытая капля на стекле: спокойные течения, меняется погода, вода дышит воздухом." },
  "leaf-dew": { tagline: "Пресная капля, расплылась по листу", description: "Капля на наклонном листе: много зелёных клеток, мало соли, лёгкий ветер." },
  "stone-puddle": { tagline: "Большая лужа, много минералов", description: "Вода на шершавом камне: много осадка и соли, живут все, от зелёных до охотников." },
  "plastic-bead": { tagline: "Высокая круглая капля", description: "Вода почти не липнет к пластику и стоит высоким куполом. Удобно смотреть сбоку в 3D." },
  "brackish-biofilm": { tagline: "Солоноватая вода с густой слизью", description: "Липкое дно, много соли и растворённой еды. Больше всего тех, кто доедает остатки и процеживает воду." },
  "salt-lake": { tagline: "Очень солёное озеро с розовыми квадратиками", description: "Соли здесь столько, что выживают немногие: квадратные солелюбы плавают между кристаллами." },
  plasma: { tagline: "Тёплая закрытая капля с клетками крови", description: "Учебная модель крови: красные клетки и защитники в закрытой капле. Новые клетки сами не приходят. Это не совет врача." },
  pond: { tagline: "Большая спокойная вода, живут все", description: "Просторный пруд: объём не меняется от дождя и жары, вода дышит воздухом. Подходит для долгих наблюдений." },
};

export function profileText(p: { id: string; tagline: string; description: string }, science: boolean): { tagline: string; description: string } {
  return science ? p : (PLAIN_PROFILE[p.id] ?? { tagline: plainText(p.tagline, false), description: plainText(p.description, false) });
}
