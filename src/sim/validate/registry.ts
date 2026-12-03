import type { KnownLimitation, ModelAssumption } from "./types.ts";

export const ASSUMPTIONS: ModelAssumption[] = [
  {
    id: "A001",
    category: "chemistry",
    description: "Карбонатный буфер заменён степенной связью CO₂ и щёлочности.",
    approximation: "pH = −log10( H0 · (CO₂/0.3)^0.62 / √alkalinity )",
    confidence: "medium",
  },
  {
    id: "A002",
    category: "physics",
    description: "Испарение следует форме Теттенса, но коэффициент подобран под сутки модели.",
    approximation: "EVAP_COEFF = 2.7e-10 µL/s/µm²/kPa",
    confidence: "medium",
  },
  {
    id: "A003",
    category: "physics",
    description: "Течение — кинематическое поле, не решение Навье–Стокса.",
    approximation: "снос, завихрение, кофейное кольцо и Марангони складываются и режутся по скорости",
    confidence: "low",
  },
  {
    id: "A004",
    category: "biology",
    description: "Геном — набор функций, не последовательность нуклеотидов.",
    approximation: "локусы с аллелями 0–1 и мобильные элементы",
    confidence: "medium",
  },
  {
    id: "A005",
    category: "biology",
    description: "Рост ограничен Моно и Q10, а не полной картой метаболизма.",
    approximation: "скорость = µmax · S/(K+S) · Q10, затем бюджет роста, содержания и запасов",
    confidence: "medium",
  },
  {
    id: "A006",
    category: "ecology",
    description: "Плёнка не считает поры и гидродинамику матрикса.",
    approximation: "прилипание и срыв от клея, соседей и сдвига",
    confidence: "low",
  },
  {
    id: "A007",
    category: "biology",
    description: "Антиоксидантная ёмкость — это выраженные аллели работы с кислородом, брони и жары, а не отдельный случайный параметр.",
    approximation: "0.55·кислород + 0.30·броня + 0.15·жара",
    confidence: "low",
  },
  {
    id: "A008",
    category: "biology",
    description: "Нитрат и сульфат названы акцепторами электронов, но их выход равен нулю.",
    approximation: "живой акцептор — O₂; CO₂ только у фотосинтеза; брожение DOC — более дешёвый запасной путь",
    confidence: "low",
  },
  {
    id: "A009",
    category: "biology",
    description: "Переключение пути занимает время и энергию. Это подстройка выражения, не мутация.",
    approximation: "пауза 2.8 с и плата за переход",
    confidence: "medium",
  },
  {
    id: "A010",
    category: "chemistry",
    description:
      "Пипетка вносит вещество мгновенно в объём ячеек сетки 16×16×4 (без капли-носителя и без перемешивания струёй).",
    approximation: "усечённое гауссово ядро σ = 1 ячейка, радиус 2; доза ≤ 0.05 от среднего по капле; вклад идёт во входной счёт C, N, P или O₂",
    confidence: "medium",
  },
  {
    id: "A011",
    category: "chemistry",
    description:
      "Глюкоза усваивается через тот же гетеротрофный путь, что DOC, но как предпочитаемый субстрат: меньшая константа Моно и больший максимум.",
    approximation: "K = 0.02 против 0.08 у DOC (в 4 раза ниже, высокое сродство); vmax ×2; те же доли удержания (0.42 аэробно, 0.22 брожение) и тот же запасной путь",
    confidence: "low",
  },
  {
    id: "A012",
    category: "biology",
    description:
      "Антибиотик бактериостатический и действует на все клетки одинаково (модель не различает эукариот и прокариот), кроме покоящихся: спящие и персистеры его почти не чувствуют. Резистентность генами не введена.",
    approximation:
      "рост × 1/(1+(A·s/IC50)^h), IC50 = 0.05, h = 1.5, s = 1 / 0.03 (персистер) / 0.02 (спящая); деление требует порога энергии / рост; платная «холостая» нагрузка 1.1·(1−рост); распад 1-го порядка, T½ = 90 с; персистеры по триггеру 0.02/с",
    confidence: "low",
  },
  {
    id: "A013",
    category: "chemistry",
    description:
      "Медь усиливает окислительное повреждение через существующую машину АФК, повреждений и ремонта, а не наносит урон напрямую; антиоксидантная ёмкость (A007) защищает.",
    approximation: "давление АФК += 14·Cu·(0.35 + 0.65·O₂)·(1 − антиоксидант); дальше oxidativeStep и materialRepairStep без изменений",
    confidence: "low",
  },
  {
    id: "A014",
    category: "chemistry",
    description:
      "Медь связывается EPS (обратимо, по Ленгмюру) и детритом (необратимо); клетки захватывают небольшую долю и накапливают её; при смерти и делении медь уходит в детрит и делится пополам.",
    approximation: "на EPS: 4·EPS·Cu/(Cu+0.02), скорость 0.4/с; на детрит: 0.6/с на единицу C детрита; в клетку 1%/с локальной Cu",
    confidence: "low",
  },
];

export const LIMITATIONS: KnownLimitation[] = [
  { id: "L001", description: "Полные уравнения Навье–Стокса не решаются." },
  { id: "L002", description: "Полная анаэробная сеть не включена. Нитрат и сульфат не дают энергии, пока для них нет отдельной проверки." },
  { id: "L003", description: "Геном функциональный, не понуклеотидный." },
  { id: "L004", description: "Гидродинамика биоплёнки приближённая." },
  { id: "L005", description: "Химическое равновесие карбонатов приближённое." },
  { id: "L006", description: "Осаждение в живой капле ускорено множителем 1400, иначе оно не видно за сутки модели." },
  { id: "L007", description: "Кислород хранится как относительная насыщенность, не как мг/л." },
  { id: "L008", description: "Энергия клетки — внутренняя скорость, не журнал джоулей." },
];

const BANNED = [
  "scientifically accurate",
  "biologically realistic",
  "fully validated",
  "научно точно",
  "биологически реалистично",
  "полностью валидировано",
];

export function claimLabel(status: "model" | "approximation" | "validated-component" | "experimental" | "unvalidated"): string {
  switch (status) {
    case "model":
      return "МОДЕЛЬ";
    case "approximation":
      return "ПРИБЛИЖЕНИЕ";
    case "validated-component":
      return "ПРОВЕРЕННЫЙ КУСОК";
    case "experimental":
      return "ОПЫТ";
    default:
      return "НЕ ПРОВЕРЕНО";
  }
}

/** Refuse slogans the scorecard has not earned. */
export function falseClaim(text: string): string | null {
  const lower = text.toLowerCase();
  return BANNED.find((phrase) => lower.includes(phrase)) ?? null;
}
