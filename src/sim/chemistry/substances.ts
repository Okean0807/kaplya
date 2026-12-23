/**
 * Registry of the dissolved substances the model already has (stage A1).
 *
 * One place for what a substance IS: name, formula, unit, diffusion coefficient, reference concentration,
 * element content, display range and palette. The numbers here are the ones that used to be literals in
 * `ChemicalEnvironment`, `render.ts` and `view3d/volume.ts`; they moved without changing. Formulas and
 * step order stay where they were. A new substance with new chemistry is a scientific stage (A2), not an entry here.
 *
 * Concentrations are in "pool units": mass = mean concentration × droplet volume (µL).
 */

export type SubstanceKind = "gas" | "nutrient" | "organic" | "salt" | "matrix" | "signal" | "drug" | "metal" | "ion" | "oxidant" | "chelator";

/** Field names of ChemicalEnvironment that are diffused ScalarFields. */
export type BaseSubstanceId =
  | "oxygen"
  | "carbonDioxide"
  | "doc"
  | "ammonium"
  | "nitrate"
  | "phosphate"
  | "dissolvedSolids"
  | "eps"
  | "signalA"
  | "signalB"
  | "signalC";

/** Phase 11 and 17: fields that exist only after their first pipette dose. */
export type LazySubstanceId = "glucose" | "antibiotic" | "copper" | "acid" | "base" | "bicarbonate" | "peroxide" | "chelator" | "hardness";
export type SubstanceId = BaseSubstanceId | LazySubstanceId;

/** Linear colour ramp: channel = round(a + b·t), t in 0..1. Same for the 2D map and the 3D slice. */
export type Ramp = { r: [number, number]; g: [number, number]; b: [number, number] };

export type VolumeTransfer = {
  low: [number, number, number];
  high: [number, number, number];
  gain: number;
  curve: number;
  cloud: number;
};

export type SubstanceDisplay = {
  /** FieldView name that shows this substance ("signalA/B/C" share "signal", which shows their sum). */
  view: string;
  /** Short label of the field menu. */
  menu: string;
  /** Fixed colour range of the 3D slice and legend (values outside are clamped). */
  range: [number, number];
  digits: number;
  palette: Ramp;
  transfer: VolumeTransfer;
};

export type SubstanceDef = {
  id: SubstanceId;
  /** Russian name. */
  name: string;
  /** Formula or short mark. */
  formula: string;
  /** Unit label and what it honestly is. */
  unit: string;
  unitNote: string;
  /** Diffusion coefficient on the 16×16×GRID_NZ grid (µm²/s, model units). */
  diffusionUm2PerS: number;
  /** Reference (initial, well-mixed) concentration. */
  reference: number;
  /** Atoms of C, N, P per concentration unit (accounting). */
  elements: { C: number; N: number; P: number };
  /** Exchanged with the air through the free surface. */
  volatile: boolean;
  kind: SubstanceKind;
  display: SubstanceDisplay;
  /** Entries of the assumptions registry (validate/registry.ts). */
  assumptions: string[];
  /** The pipette may add it (nutrient, organic, salt, gas, drug, metal, ion, oxidant, chelator; not signal or matrix). */
  pipette: boolean;
  /** Phase 11: the field is created at the first dose (see chemistry/lazy.ts). */
  lazy?: boolean;
};

const UNIT_REL = "отн. ед.";
const UNIT_NOTE =
  "Относительная концентрация модели (безразмерная: 1 = условный максимум растворимости). Это не молярность; перевод в µМ в модели не задан.";

export const SUBSTANCES: readonly SubstanceDef[] = [
  {
    id: "oxygen",
    name: "Кислород",
    formula: "O₂",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE,
    diffusionUm2PerS: 2000,
    reference: 0.72,
    elements: { C: 0, N: 0, P: 0 },
    volatile: true,
    kind: "gas",
    display: {
      view: "oxygen",
      menu: "O₂",
      range: [0.3, 1.0],
      digits: 2,
      palette: { r: [120, -40], g: [40, 150], b: [70, 140] },
      transfer: { low: [0.1, 0.25, 0.4], high: [0.35, 0.85, 1.0], gain: 2.3, curve: 1.6, cloud: 0.25 },
    },
    assumptions: ["A005"],
    pipette: true,
  },
  {
    id: "carbonDioxide",
    name: "Углекислый газ (неорганический углерод)",
    formula: "CO₂",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE + " Один пул с растворённым неорганическим углеродом (DIC).",
    diffusionUm2PerS: 1800,
    reference: 0.3,
    elements: { C: 1, N: 0, P: 0 },
    volatile: true,
    kind: "gas",
    display: {
      view: "co2",
      menu: "CO₂",
      range: [0, 0.6],
      digits: 2,
      palette: { r: [120, 100], g: [110, -40], b: [60, -20] },
      transfer: { low: [0.3, 0.3, 0.1], high: [0.85, 0.6, 0.2], gain: 2.6, curve: 1.4, cloud: 0.5 },
    },
    assumptions: ["A001", "A005"],
    pipette: true,
  },
  {
    id: "doc",
    name: "Растворённый органический углерод",
    formula: "DOC",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE,
    diffusionUm2PerS: 800,
    reference: 0.24,
    elements: { C: 1, N: 0, P: 0 },
    volatile: false,
    kind: "organic",
    display: {
      view: "doc",
      menu: "DOC",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [70, 40], g: [90, 120], b: [40, 20] },
      transfer: { low: [0.5, 0.3, 0.05], high: [1.0, 0.72, 0.18], gain: 3.2, curve: 1.3, cloud: 0.7 },
    },
    assumptions: ["A005"],
    pipette: true,
  },
  {
    id: "ammonium",
    name: "Аммоний",
    formula: "NH₄⁺",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE + " Единица = один атом N.",
    diffusionUm2PerS: 1600,
    reference: 0.22,
    elements: { C: 0, N: 1, P: 0 },
    volatile: false,
    kind: "nutrient",
    display: {
      view: "ammonium",
      menu: "NH₄⁺",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [60, 50], g: [110, 100], b: [150, 90] },
      transfer: { low: [0.15, 0.3, 0.5], high: [0.5, 0.8, 1.0], gain: 2.6, curve: 1.3, cloud: 0.5 },
    },
    assumptions: ["A005"],
    pipette: true,
  },
  {
    id: "nitrate",
    name: "Нитрат",
    formula: "NO₃⁻",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE + " Единица = один атом N.",
    diffusionUm2PerS: 1500,
    reference: 0.18,
    elements: { C: 0, N: 1, P: 0 },
    volatile: false,
    kind: "nutrient",
    display: {
      view: "nitrate",
      menu: "NO₃⁻",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [90, 80], g: [90, 60], b: [150, 80] },
      transfer: { low: [0.3, 0.3, 0.55], high: [0.75, 0.65, 1.0], gain: 2.6, curve: 1.3, cloud: 0.5 },
    },
    assumptions: ["A005", "A008"],
    pipette: true,
  },
  {
    id: "phosphate",
    name: "Фосфат",
    formula: "PO₄³⁻",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE + " Единица = один атом P.",
    diffusionUm2PerS: 1100,
    reference: 0.3,
    elements: { C: 0, N: 0, P: 1 },
    volatile: false,
    kind: "nutrient",
    display: {
      view: "phosphate",
      menu: "PO₄³⁻",
      range: [0, 0.6],
      digits: 2,
      palette: { r: [40, 200], g: [40, 190], b: [90, -70] },
      transfer: { low: [0.15, 0.15, 0.35], high: [1.0, 0.9, 0.1], gain: 2.8, curve: 1.2, cloud: 0.55 },
    },
    assumptions: ["A005"],
    pipette: true,
  },
  {
    id: "dissolvedSolids",
    name: "Растворённые соли",
    formula: "соли",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE + " Суммарная солёность (осмолярность); элементов C/N/P не несёт.",
    diffusionUm2PerS: 1400,
    reference: 0.18,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "salt",
    display: {
      view: "salt",
      menu: "соли",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [120, 90], g: [140, 90], b: [160, 70] },
      transfer: { low: [0.4, 0.45, 0.5], high: [0.95, 0.95, 1.0], gain: 2.4, curve: 1.3, cloud: 0.4 },
    },
    assumptions: ["A002"],
    pipette: true,
  },
  {
    id: "glucose",
    name: "Глюкоза",
    formula: "C₆H₁₂O₆",
    unit: "отн. ед. углерода",
    unitNote:
      "Единица — столько же углерода, сколько в одной единице DOC (углеродный эквивалент, не молярность): одна молекула глюкозы несёт 6 C, но в пуле считается углерод. Перевод в мМ не задан.",
    diffusionUm2PerS: 670, // 6.7e-10 m²/s, glucose in dilute water at 25 °C (CRC Handbook)
    reference: 0,
    elements: { C: 1, N: 0, P: 0 },
    volatile: false,
    kind: "organic",
    display: {
      view: "glucose",
      menu: "глюкоза",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [50, 190], g: [50, 100], b: [100, 90] },
      transfer: { low: [0.25, 0.2, 0.4], high: [1.0, 0.7, 0.85], gain: 3, curve: 1.3, cloud: 0.6 },
    },
    assumptions: ["A011"],
    pipette: true,
    lazy: true,
  },
  {
    id: "antibiotic",
    name: "Антибиотик (условный, бактериостатический)",
    formula: "ABX",
    unit: "отн. ед.",
    unitNote:
      "Безразмерная условная концентрация; IC50 = 0.05 отн. ед. для активной клетки. Перевод в мкг/мл не задан. Элементов C/N/P не несёт: учёт в собственной книге (внесено, распалось, связано клетками).",
    diffusionUm2PerS: 500, // ~5e-10 m²/s, 300-500 Da small molecule (Stokes-Einstein range)
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "drug",
    display: {
      view: "antibiotic",
      menu: "антибиотик",
      range: [0, 0.2],
      digits: 3,
      palette: { r: [60, 150], g: [110, 130], b: [70, -40] },
      transfer: { low: [0.2, 0.4, 0.25], high: [0.8, 1.0, 0.3], gain: 3, curve: 1.2, cloud: 0.6 },
    },
    assumptions: ["A012"],
    pipette: true,
    lazy: true,
  },
  {
    id: "copper",
    name: "Медь (свободный Cu²⁺)",
    formula: "Cu²⁺",
    unit: "отн. ед.",
    unitNote:
      "Безразмерная условная концентрация свободной меди; не молярность. Книга меди: внесено, свободная, на EPS, на детрите, в клетках, вынесено.",
    diffusionUm2PerS: 710, // 7.1e-10 m²/s, Cu²⁺ in dilute water at 25 °C (CRC Handbook)
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "metal",
    display: {
      view: "copper",
      menu: "медь",
      range: [0, 0.1],
      digits: 3,
      palette: { r: [40, 60], g: [90, 120], b: [140, 100] },
      transfer: { low: [0.1, 0.35, 0.5], high: [0.4, 0.9, 1.0], gain: 3, curve: 1.2, cloud: 0.55 },
    },
    assumptions: ["A013", "A014", "A007"],
    pipette: true,
    lazy: true,
  },
  {
    id: "acid",
    name: "Сильная кислота (HCl)",
    formula: "H⁺",
    unit: "отн. ед.",
    unitNote: "Эквиваленты сильной кислоты; 1 отн. ед. ≈ 364 мкэкв/л (A022). Фоновая щёлочность капли ≈ 0.3 отн. ед.",
    diffusionUm2PerS: 3300, // HCl 3.3e-9 m²/s, ambipolar, dilute water at 25 °C
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "ion",
    display: {
      view: "acid",
      menu: "кислота",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [130, 120], g: [70, 20], b: [50, 10] },
      transfer: { low: [0.5, 0.2, 0.1], high: [1.0, 0.35, 0.2], gain: 3, curve: 1.2, cloud: 0.6 },
    },
    assumptions: ["A022", "A023"],
    pipette: true,
    lazy: true,
  },
  {
    id: "base",
    name: "Сильная щёлочь (NaOH)",
    formula: "OH⁻",
    unit: "отн. ед.",
    unitNote: "Эквиваленты свободной щёлочи; 1 отн. ед. ≈ 364 мкэкв/л (A022). С CO₂ она превращается в HCO₃⁻.",
    diffusionUm2PerS: 2130, // NaOH 2.13e-9 m²/s, ambipolar
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "ion",
    display: {
      view: "base",
      menu: "щёлочь",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [60, 40], g: [60, 50], b: [140, 110] },
      transfer: { low: [0.2, 0.2, 0.5], high: [0.45, 0.45, 1.0], gain: 3, curve: 1.2, cloud: 0.6 },
    },
    assumptions: ["A022", "A023"],
    pipette: true,
    lazy: true,
  },
  {
    id: "bicarbonate",
    name: "Гидрокарбонат (сода, буфер)",
    formula: "HCO₃⁻",
    unit: "отн. ед. углерода",
    unitNote: "Единица = один атом C и один эквивалент щёлочности; 1 отн. ед. ≈ 364 мкМ (A022). Углерод учитывается в пуле C.",
    diffusionUm2PerS: 1260, // NaHCO₃ 1.26e-9 m²/s, ambipolar
    reference: 0,
    elements: { C: 1, N: 0, P: 0 },
    volatile: false,
    kind: "ion",
    display: {
      view: "bicarbonate",
      menu: "HCO₃⁻",
      range: [0, 0.5],
      digits: 2,
      palette: { r: [60, 100], g: [100, 120], b: [110, 110] },
      transfer: { low: [0.25, 0.4, 0.45], high: [0.65, 0.95, 0.95], gain: 2.8, curve: 1.2, cloud: 0.5 },
    },
    assumptions: ["A022", "A023"],
    pipette: true,
    lazy: true,
  },
  {
    id: "peroxide",
    name: "Перекись водорода",
    formula: "H₂O₂",
    unit: "отн. ед.",
    unitNote: "1 отн. ед. ≈ 364 мкМ (A022). Молекула несёт два атома O: они входят в книгу кислорода при внесении и остаются в ней при распаде.",
    diffusionUm2PerS: 1400, // 1.4e-9 m²/s, dilute water at 25 °C
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "oxidant",
    display: {
      view: "peroxide",
      menu: "H₂O₂",
      range: [0, 0.4],
      digits: 3,
      palette: { r: [120, 130], g: [110, 130], b: [150, 100] },
      transfer: { low: [0.4, 0.35, 0.55], high: [1.0, 0.95, 1.0], gain: 3, curve: 1.2, cloud: 0.6 },
    },
    assumptions: ["A022", "A024"],
    pipette: true,
    lazy: true,
  },
  {
    id: "chelator",
    name: "Хелатор металлов (ЭДТА)",
    formula: "EDTA",
    unit: "отн. ед.",
    unitNote: "Свободный хелатор; 1 отн. ед. ≈ 364 мкМ (A022) и связывает 1 отн. ед. Cu²⁺. Молекула не разлагается клетками, её C и N в общие книги не входят: учёт в собственной книге.",
    diffusionUm2PerS: 600, // ~6e-10 m²/s, EDTA in dilute water
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "chelator",
    display: {
      view: "chelator",
      menu: "ЭДТА",
      range: [0, 0.2],
      digits: 3,
      palette: { r: [70, 90], g: [120, 120], b: [80, 70] },
      transfer: { low: [0.25, 0.45, 0.3], high: [0.65, 1.0, 0.6], gain: 3, curve: 1.2, cloud: 0.55 },
    },
    assumptions: ["A022", "A025"],
    pipette: true,
    lazy: true,
  },
  {
    id: "hardness",
    name: "Жёсткость (кальций и магний)",
    formula: "Ca²⁺/Mg²⁺",
    unit: "отн. ед.",
    unitNote: "Сумма свободных Ca²⁺ и Mg²⁺, вносится хлоридом; 1 отн. ед. ≈ 364 мкМ (A022) ≈ 2 °dH. В солёность не входит.",
    diffusionUm2PerS: 1335, // CaCl₂ 1.335e-9 m²/s, ambipolar
    reference: 0,
    elements: { C: 0, N: 0, P: 0 },
    volatile: false,
    kind: "ion",
    display: {
      view: "hardness",
      menu: "Ca²⁺/Mg²⁺",
      range: [0, 5],
      digits: 2,
      palette: { r: [90, 130], g: [90, 120], b: [80, 90] },
      transfer: { low: [0.35, 0.35, 0.3], high: [0.9, 0.85, 0.7], gain: 3, curve: 1.2, cloud: 0.5 },
    },
    assumptions: ["A022", "A028"],
    pipette: true,
    lazy: true,
  },
  {
    id: "eps",
    name: "Внеклеточный матрикс (EPS)",
    formula: "EPS",
    unit: UNIT_REL,
    unitNote: UNIT_NOTE + " Углерод матрикса учитывается в пуле C.",
    diffusionUm2PerS: 220,
    reference: 0,
    elements: { C: 1, N: 0, P: 0 },
    volatile: false,
    kind: "matrix",
    display: {
      view: "eps",
      menu: "EPS",
      range: [0, 0.05],
      digits: 3,
      palette: { r: [40, 30], g: [90, 80], b: [70, 40] },
      transfer: { low: [0.2, 0.4, 0.3], high: [0.75, 0.9, 0.45], gain: 2.2, curve: 1.3, cloud: 0.4 },
    },
    assumptions: ["A006"],
    pipette: false,
  },
  ...(["signalA", "signalB", "signalC"] as const).map(
    (id, n): SubstanceDef => ({
      id,
      name: `Сигнальная молекула ${"ABC"[n]}`,
      formula: `S${"ABC"[n]}`,
      unit: UNIT_REL,
      unitNote: UNIT_NOTE + " Углерод сигнала учитывается в пуле C. Поле «сигнал» показывает сумму A+B+C.",
      diffusionUm2PerS: 900,
      reference: 0,
      elements: { C: 1, N: 0, P: 0 },
      volatile: false,
      kind: "signal",
      display: {
        view: "signal",
        menu: "сигнал",
        range: [0, 0.02],
        digits: 3,
        palette: { r: [180, 40], g: [140, -60], b: [210, 0] },
        transfer: { low: [0.5, 0.2, 0.7], high: [1.0, 0.45, 0.95], gain: 3.2, curve: 1.2, cloud: 0.6 },
      },
      assumptions: ["A006"],
      pipette: false,
    }),
  ),
];

const BY_ID = new Map<string, SubstanceDef>(SUBSTANCES.map((s) => [s.id, s]));

export function isLazy(id: string): id is LazySubstanceId {
  return substanceOf(id)?.lazy === true;
}

export function substanceOf(id: string): SubstanceDef | undefined {
  return BY_ID.get(id);
}

/** Substance by its FieldView name ("signal" returns signalA: the three share a display). */
export function substanceByView(view: string): SubstanceDef | undefined {
  return SUBSTANCES.find((s) => s.display.view === view);
}

/** Substances the pipette may add. */
export function pipetteSubstances(): SubstanceDef[] {
  return SUBSTANCES.filter((s) => s.pipette);
}

/** Ramp → rgb at t (0..1), the exact arithmetic of the old per-field formulas. */
export function rampRgb(ramp: Ramp, t: number): [number, number, number] {
  return [Math.round(ramp.r[0] + ramp.r[1] * t), Math.round(ramp.g[0] + ramp.g[1] * t), Math.round(ramp.b[0] + ramp.b[1] * t)];
}

/** Largest pipette dose, as a rise of the whole-drop mean concentration. */
export const PIPETTE_MAX_MEAN = 0.05;
/** The three dose levels of the interface, same unit (rise of the whole-drop mean concentration). */
export const PIPETTE_DOSES = [0.005, 0.015, 0.04] as const;
