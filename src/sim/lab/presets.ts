import { geometryFromRadiusScale } from "../physics/droplet.ts";
import type { ExperimentDefinition } from "./model.ts";
import { simSecondsFromNarrativeHours } from "./model.ts";
import { phase18Presets } from "./presets-phase18.ts";
import { phase21aPresets, phase21bPresets } from "./presets-phase21.ts";

const CORE = ["volume", "oxygen", "co2", "pH", "temperature", "biomass", "population", "evaporation", "carbonGap", "waterGap"];

function worldBase(partial: Partial<ExperimentDefinition> & Pick<ExperimentDefinition, "id" | "name">): ExperimentDefinition {
  return {
    description: partial.description,
    hypothesis: partial.hypothesis,
    seed: partial.seed ?? 1001,
    duration: partial.duration ?? 4,
    timestep: partial.timestep ?? 1 / 30,
    sampleInterval: partial.sampleInterval ?? 0.25,
    checkpointEvery: partial.checkpointEvery ?? 0,
    replicates: partial.replicates ?? 1,
    group: partial.group ?? "single",
    parameters: partial.parameters ?? {},
    interventions: partial.interventions ?? [],
    measurements: partial.measurements ?? CORE,
    engine: partial.engine ?? "world",
    physics: partial.physics,
    id: partial.id,
    name: partial.name,
  };
}

export function presetList(): ExperimentDefinition[] {
  const ref = geometryFromRadiusScale(1).volumeUl;
  return [
    worldBase({
      id: "evaporation",
      name: "Влажность и срок капли",
      description: "Как влажность воздуха меняет потерю воды.",
      hypothesis: {
        statement: "Более сухой воздух быстрее забирает воду.",
        independentVariables: ["atmosphere.relativeHumidity"],
        dependentVariables: ["volume", "evaporation"],
        expectedDirection: { volume: "decrease", evaporation: "increase" },
      },
      engine: "physics",
      physics: "evaporation",
      duration: 48,
      sampleInterval: 2,
      parameters: {
        "droplet.volumeUl": ref,
        "atmosphere.relativeHumidity": 0.4,
        "atmosphere.temperatureC": 20,
        "initial.salt": 0,
      },
      measurements: ["volume", "evaporation"],
    }),
    worldBase({
      id: "temperature",
      name: "Температура и микробы",
      description: "Тёплая капля против той же капли при 20 °C. Свет не гуляет.",
      group: "treatment",
      hypothesis: {
        statement: "Более высокая температура меняет дыхание, рост и кислород.",
        independentVariables: ["atmosphere.temperatureC"],
        dependentVariables: ["respiration", "population", "oxygen", "biomass"],
      },
      duration: 3,
      parameters: { "atmosphere.temperatureC": 30, "light.intensity": 1, "mutation.rate": 1 },
    }),
    worldBase({
      id: "temperature-control",
      name: "Температура, контроль 20 °C",
      group: "control",
      duration: 3,
      parameters: { "atmosphere.temperatureC": 20, "light.intensity": 1, "mutation.rate": 1 },
    }),
    worldBase({
      id: "nutrients",
      name: "Азот: норма",
      description: "Сравните мало, норму и много азота одним прогоном сетки.",
      hypothesis: {
        statement: "Мало азота держит биомассу ниже, чем норма.",
        independentVariables: ["nutrient.N"],
        dependentVariables: ["biomass", "population", "shannon"],
      },
      duration: 3,
      parameters: { "nutrient.N": 0.2, "nutrient.P": 0.12 },
      measurements: [...CORE, "nitrogen", "shannon"],
    }),
    worldBase({
      id: "phage",
      name: "Давление фагов",
      description: "Много фагов против капли без них.",
      hypothesis: {
        statement: "Фаги снижают число хозяев.",
        independentVariables: ["phage.count"],
        dependentVariables: ["population", "phages", "infected"],
      },
      duration: 3,
      parameters: { "phage.count": 80, "setup.isolate": 0 },
      measurements: [...CORE, "phages", "infected"],
    }),
    worldBase({
      id: "phage-none",
      name: "Без фагов",
      group: "control",
      duration: 3,
      parameters: { "phage.count": 0 },
      measurements: [...CORE, "phages", "infected"],
    }),
    worldBase({
      id: "drying",
      name: "Высыхание",
      description: "Сухой воздух, усиленное испарение, без долива.",
      hypothesis: {
        statement: "Низкая влажность уменьшает объём и поднимает соль.",
        independentVariables: ["atmosphere.relativeHumidity"],
        dependentVariables: ["volume", "osmolarity", "dormant"],
      },
      duration: 3,
      parameters: {
        "atmosphere.relativeHumidity": 0.15,
        "droplet.evaporate": 1,
        "droplet.evapBoost": 8,
        "atmosphere.temperatureC": 26,
      },
      interventions: [{ time: 0, type: "REMOVE_WATER", parameters: {} }],
      measurements: [...CORE, "osmolarity", "dormant", "humidity"],
    }),
    worldBase({
      id: "lifecycle",
      name: "Сушь и снова вода",
      description: "Капля сохнет, затем в неё доливают воду. Спящие сами не просыпаются от долива.",
      duration: 3,
      sampleInterval: 0.2,
      parameters: {
        "atmosphere.relativeHumidity": 0.2,
        "droplet.evaporate": 1,
        "droplet.evapBoost": 8,
      },
      interventions: [
        { time: 1.2, type: "ADD_WATER", parameters: { fraction: 0.6 } },
      ],
      measurements: [...CORE, "dormant", "osmolarity"],
    }),
    worldBase({
      id: "biofilm",
      name: "Рост плёнки",
      description: "Водоросли остаются в капле. Смотрим EPS и прикреплённую массу.",
      duration: 3,
      parameters: { "population.algae": 36, "setup.replace": 1, "phage.count": 0, "light.intensity": 1.1 },
      measurements: [...CORE, "eps", "biofilm", "attached", "signal"],
    }),
    worldBase({
      id: "salt",
      name: "Соль сгущается",
      engine: "physics",
      physics: "salt",
      duration: 30,
      sampleInterval: 2,
      parameters: { "initial.salt": 0.2 },
      measurements: ["osmolarity", "volume"],
    }),
    worldBase({
      id: "brownian",
      name: "Броуновское блуждание",
      engine: "physics",
      physics: "brownian",
      duration: 8,
      sampleInterval: 0.25,
      parameters: { "atmosphere.temperatureC": 20 },
      measurements: ["flow"],
    }),
    worldBase({
      id: "sediment",
      name: "Осаждение и всплытие",
      engine: "physics",
      physics: "sediment",
      duration: 6,
      sampleInterval: 0.5,
      parameters: { "initial.salt": 0.2 },
      measurements: ["height", "flow"],
    }),
    worldBase({
      id: "coffee",
      name: "Кофейное кольцо",
      engine: "physics",
      physics: "coffee",
      duration: 3,
      sampleInterval: 0.05,
      measurements: ["radius"],
    }),
    worldBase({
      id: "marangoni",
      name: "Температурный градиент",
      engine: "physics",
      physics: "marangoni",
      duration: 1,
      parameters: { "atmosphere.temperatureC": 32 },
      measurements: ["flow"],
    }),
    headlineExperiment(),
    ...physiologyExperiments(),
    ...phosphatePulse(),
    ...phase11Presets(),
    ...phase12Presets(),
    ...phase13Presets(),
    ...phase18Presets(worldBase, CORE),
  ];
}

/** The sentence from the brief: 5 µL, 20 °C, 60% humidity, 1000 bacteria, 10 replicates, 24 h. */
export function headlineExperiment(): ExperimentDefinition {
  return worldBase({
    id: "headline",
    name: "Сутки: 5 мкл, 1000 бактерий",
    description: "Капля 5 мкл, 20 °C, влажность 60%, 1000 бактерий, 10 повторов. Объём, O₂, pH, биомасса и население каждые 10 минут повествовательных суток.",
    hypothesis: {
      statement: "При фиксированных условиях повторы с одним зерном совпадают, а разные зёрна дают разброс.",
      independentVariables: ["seed"],
      dependentVariables: ["volume", "oxygen", "pH", "biomass", "population"],
    },
    seed: 1001,
    duration: simSecondsFromNarrativeHours(24),
    timestep: 1 / 30,
    sampleInterval: simSecondsFromNarrativeHours(10 / 60),
    replicates: 10,
    engine: "world",
    parameters: {
      "droplet.volumeUl": 5,
      "atmosphere.temperatureC": 20,
      "atmosphere.relativeHumidity": 0.6,
      "droplet.evaporate": 1,
      "droplet.evapBoost": 1,
      "population.bacteria": 1000,
      "setup.replace": 1,
      "setup.isolate": 1,
      "phage.count": 0,
      "light.intensity": 1,
      "mutation.rate": 1,
      "nutrient.N": 0.35,
      "nutrient.P": 0.2,
    },
    measurements: ["volume", "oxygen", "pH", "biomass", "population"],
  });
}

/** Every experiment that the laboratory offers: the 74 of `presetList` (pinned by the tests of Phase 11-18) and those of Phase 21. */
export function allPresets(): ExperimentDefinition[] {
  return [...presetList(), ...phase21aPresets(worldBase, CORE), ...phase21bPresets(worldBase, CORE)];
}

export function presetById(id: string): ExperimentDefinition | undefined {
  return allPresets().find((p) => p.id === id);
}

function physiologyExperiments(): ExperimentDefinition[] {
  const base = {
    duration: 4,
    timestep: 0.1,
    sampleInterval: 0.5,
    measurements: [...CORE, "oxygen", "biomass", "population"],
  };
  return [
    worldBase({
      ...base,
      id: "oxygen-gradient",
      name: "Кислород и стратегия",
      description: "Мало кислорода против воздуха. Выигрывает не ярлык вида, а путь, который клетка умеет держать.",
      hypothesis: {
        statement: "При нехватке кислорода запасной путь держится лучше строгого аэроба.",
        independentVariables: ["initial.O2"],
        dependentVariables: ["oxygen", "biomass", "population"],
      },
      parameters: { "initial.O2": 0.12, "population.algae": 12, "population.bacteria": 24, "setup.replace": 1 },
    }),
    worldBase({
      ...base,
      id: "nutrient-pulse",
      name: "Импульс корма",
      description: "Сначала голодно, потом импульс органики, потом снова пусто. Запас должен пережить провал.",
      hypothesis: {
        statement: "После импульса биомасса не падает сразу: клетки тратят запас.",
        independentVariables: ["initial.organic"],
        dependentVariables: ["biomass", "population"],
      },
      parameters: { "initial.organic": 0.05, "nutrient.N": 0.08, "nutrient.P": 0.05 },
      interventions: [{ time: 1.2, type: "ADD_NUTRIENT", parameters: { organic: 0.45, nitrogen: 0.3, phosphorus: 0.2 } }],
    }),
    worldBase({
      ...base,
      id: "motility-tradeoff",
      name: "Цена движения",
      description: "Подвижные клетки раньше находят пятно корма и больше тратят на ход.",
      parameters: { "initial.organic": 0.08, "population.bacteria": 20, "setup.replace": 1 },
    }),
    worldBase({
      ...base,
      id: "eps-tradeoff",
      name: "Цена слизи",
      description: "Слизь защищает плёнку и забирает углерод. Клетка без слизи растёт легче, пока стенку не срывает.",
      parameters: { "population.algae": 28, "setup.replace": 1, "phage.count": 0 },
      measurements: [...CORE, "eps", "biofilm"],
    }),
    worldBase({
      ...base,
      id: "phage-resistance",
      name: "Цена устойчивости к фагу",
      description: "Устойчивость снижает заражение и замедляет набор корма. Это не бесплатный щит.",
      parameters: { "phage.count": 40, "population.bacteria": 30, "setup.replace": 1 },
      measurements: [...CORE, "phages", "infected"],
    }),
    worldBase({
      ...base,
      id: "cross-feeding",
      name: "Отход как корм",
      description: "Фотосинтез отдаёт растворённую органику в поле. Гетеротроф ест это поле, а не получает прибавку за соседство.",
      parameters: { "population.algae": 20, "population.bacteria": 16, "setup.replace": 1, "light.intensity": 1.1 },
    }),
  ];
}

/**
 * Stage A1: control against a phosphate pulse from the pipette. Same seed, same phosphorus-poor start;
 * the treatment gets 0.04 (rise of the whole-drop mean PO₄³⁻) at the centre of the drop at t = 10 s.
 */
function phosphatePulse(): ExperimentDefinition[] {
  const common = {
    duration: 120,
    timestep: 0.1,
    sampleInterval: 5,
    seed: 2024,
    parameters: { "nutrient.P": 0.005, "nutrient.N": 0.35, "population.algae": 28, "setup.replace": 1, "phage.count": 0 },
    measurements: [...CORE, "phosphorus", "trophicPhoto"],
  };
  return [
    worldBase({
      ...common,
      id: "phosphate-pulse",
      name: "Импульс фосфата",
      description: "Фосфорно-бедная капля с водорослями; в центр пипеткой вносится PO₄³⁻. Контроль — тот же опыт без импульса.",
      group: "treatment",
      hypothesis: {
        statement: "Если рост ограничен фосфором, импульс PO₄³⁻ увеличивает биомассу фототрофов относительно контроля.",
        independentVariables: ["ADD_SUBSTANCE phosphate"],
        dependentVariables: ["phosphorus", "trophicPhoto", "biomass"],
        expectedDirection: { phosphorus: "increase", trophicPhoto: "increase" },
      },
      interventions: [{ time: 10, type: "ADD_SUBSTANCE", parameters: { substance: "phosphate", amount: 0.04 } }],
    }),
    worldBase({
      ...common,
      id: "phosphate-pulse-control",
      name: "Импульс фосфата, контроль",
      group: "control",
    }),
  ];
}

/**
 * Phase 11 (glucose, antibiotic, copper). Every preset is a family of ordinary world experiments: same seed,
 * same start, only the pipette dose differs, so the difference is the substance. Old presets are untouched.
 */
/** Ids of the Phase 11 experiments (all new; earlier presets are untouched). */
export const PHASE11_PRESET_IDS = [
  "glucose-vs-doc",
  "glucose-vs-doc-control",
  ...[0, 0.01, 0.025, 0.05, 0.1, 0.2].map((d) => `antibiotic-dose-${d}`),
  "persisters",
  "persisters-control",
  "copper-weak-eps",
  "copper-strong-eps",
  "copper-control",
];
export const ABX_DOSES = [0, 0.01, 0.025, 0.05, 0.1, 0.2];

/** Ids of the Phase 12 experiments (all new; every earlier preset keeps its hash). */
export const PHASE12_PRESET_IDS = [
  ...ABX_DOSES.map((d) => `antibiotic-dose-bacteria-${d}`),
  "persisters-bacteria",
  "persisters-bacteria-control",
  "growth-curve",
];

/** Ids of the Phase 13 experiments (uniform antibiotic dosing and ecological pairs for dependent roles). */
export const PHASE13_PRESET_IDS = [
  ...ABX_DOSES.map((d) => `antibiotic-dose-uniform-${d}`),
  "sip-with-producers",
  "sip-isolated",
  "predator-hunter-prey",
  "predator-ambush-prey",
  "parasite-with-host",
  "parasite-isolated",
];

/** The pipette refuses more than 0.05 of rise of the mean per call, so a bigger dose is several calls at the same moment. */
function pulses(substance: string, total: number, time: number): ExperimentDefinition["interventions"] {
  const rows: ExperimentDefinition["interventions"] = [];
  let left = total;
  while (left > 1e-9) {
    const part = Math.min(0.05, left);
    rows.push({ time, type: "ADD_SUBSTANCE", parameters: { substance, amount: part } });
    left -= part;
  }
  return rows;
}

function phase11Presets(): ExperimentDefinition[] {
  const glucoseCommon = {
    duration: 60,
    timestep: 0.1,
    sampleInterval: 3,
    seed: 3301,
    parameters: { "initial.organic": 0.03, "population.bacteria": 16, "setup.replace": 1, "phage.count": 0 },
    measurements: [...CORE, "doc", "glucose", "trophicHetero", "respiration", "cellEnergy"],
    interventions: [] as ExperimentDefinition["interventions"],
  };
  const abxCommon = (idSuffix: string) => ({
    duration: 70,
    timestep: 0.1,
    sampleInterval: 5,
    seed: 3302,
    parameters: { "population.algae": 16, "setup.replace": 1, "phage.count": 0 },
    measurements: [...CORE, "antibiotic", "drugGrowth", "persisters", "divisions"],
    id: `antibiotic-dose-${idSuffix}`,
  });
  const out: ExperimentDefinition[] = [
    worldBase({
      ...glucoseCommon,
      id: "glucose-vs-doc",
      name: "Глюкоза против DOC",
      description: "Одинаковая масса углерода: в обработке это глюкоза (C₆H₁₂O₆), в контроле — смешанная DOC. Те же 16 гетеротрофов.",
      group: "treatment",
      hypothesis: {
        statement: "Глюкоза с меньшей K и большей vmax кормит гетеротрофов лучше, чем равная по углероду смесь DOC; O₂ уходит, CO₂ растёт тем же путём.",
        independentVariables: ["ADD_SUBSTANCE glucose"],
        dependentVariables: ["biomass", "oxygen", "co2"],
        expectedDirection: { oxygen: "decrease", co2: "increase" },
      },
      interventions: pulses("glucose", 0.2, 3),
    }),
    worldBase({
      ...glucoseCommon,
      id: "glucose-vs-doc-control",
      name: "Глюкоза против DOC, контроль (DOC)",
      group: "control",
      interventions: pulses("doc", 0.2, 3),
    }),
  ];
  for (const dose of ABX_DOSES) {
    out.push(
      worldBase({
        ...abxCommon(String(dose)),
        name: dose === 0 ? "Антибиотик: контроль (0)" : `Антибиотик: доза ${dose}`,
        description: dose === 0 ? "Без препарата." : "Бактериостатик вносится в центр капли на 5 с; по числу делений и скорости роста строится кривая доза–эффект.",
        group: dose === 0 ? "control" : "treatment",
        hypothesis:
          dose === 0
            ? undefined
            : {
                statement: "Доля делений падает с дозой по кривой 1/(1+(A/IC50)^h); IC50 восстанавливается из серии.",
                independentVariables: ["ADD_SUBSTANCE antibiotic"],
                dependentVariables: ["divisions", "drugGrowth"],
                expectedDirection: { divisions: "decrease", drugGrowth: "decrease" },
              },
        interventions: dose === 0 ? [] : pulses("antibiotic", dose, 5),
      }),
    );
  }
  const persisterCommon = {
    duration: 90,
    timestep: 0.1,
    sampleInterval: 5,
    seed: 3303,
    parameters: { "population.algae": 16, "population.bacteria": 16, "setup.replace": 1, "phage.count": 0 },
    measurements: [...CORE, "antibiotic", "persisters", "drugGrowth", "dormant", "divisions"],
  };
  out.push(
    worldBase({
      ...persisterCommon,
      id: "persisters",
      name: "Персистеры",
      description: "Высокая доза антибиотика. Выжившие делятся на активных (платят цену цикла) и персистеров (почти не чувствуют препарат).",
      group: "treatment",
      hypothesis: {
        statement: "Под препаратом доля персистеров среди живых растёт; персистеры дольше сохраняют энергию, чем активные клетки.",
        independentVariables: ["ADD_SUBSTANCE antibiotic"],
        dependentVariables: ["persisters", "population"],
        expectedDirection: { persisters: "increase" },
      },
      interventions: pulses("antibiotic", 0.2, 10),
    }),
    worldBase({ ...persisterCommon, id: "persisters-control", name: "Персистеры, контроль", group: "control" }),
  );
  const copperCommon = {
    duration: 60,
    timestep: 0.1,
    sampleInterval: 3,
    seed: 3304,
    measurements: [...CORE, "copper", "copperInCells", "copperOnEps", "cellDamage", "eps"],
  };
  const copperParams = (eps: number) => ({
    "population.bacteria": 16,
    "setup.replace": 1,
    "phage.count": 0,
    ...(eps > 0 ? { "initial.eps": eps } : {}),
  });
  out.push(
    worldBase({
      ...copperCommon,
      id: "copper-weak-eps",
      name: "Медь и слизь: слизи нет",
      description: "Медь на клетки без защитной слизи.",
      group: "treatment",
      parameters: copperParams(0),
      hypothesis: {
        statement: "Свободная медь усиливает окислительные повреждения; слизь (EPS) её связывает и защищает клетки.",
        independentVariables: ["ADD_SUBSTANCE copper", "initial.eps"],
        dependentVariables: ["cellDamage", "copper"],
        expectedDirection: { cellDamage: "increase" },
      },
      interventions: pulses("copper", 0.1, 3),
    }),
    worldBase({
      ...copperCommon,
      id: "copper-strong-eps",
      name: "Медь и слизь: много слизи",
      description: "Та же доза меди, но капля заранее содержит слизь (EPS 0,1).",
      group: "treatment",
      parameters: copperParams(0.1),
      interventions: pulses("copper", 0.1, 3),
    }),
    worldBase({ ...copperCommon, id: "copper-control", name: "Медь и слизь: контроль без меди", group: "control", parameters: copperParams(0) }),
  );
  return out;
}

/**
 * The same dose delivered at 61 points of a Vogel spiral (radius 340 of the 392-unit footprint), so that cells
 * everywhere meet it. One pipette point never reaches the rim of the drop in a 70 s run (diffusion), which is why the
 * Phase 11 family, dosed at the centre, measured a mixture of dosed and undosed cells.
 */
function spread(substance: string, total: number, time: number): ExperimentDefinition["interventions"] {
  const sites = 61;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const rows: ExperimentDefinition["interventions"] = [];
  for (let i = 0; i < sites; i++) {
    const r = 340 * Math.sqrt((i + 0.5) / sites);
    const a = i * golden;
    rows.push({
      time,
      type: "ADD_SUBSTANCE",
      parameters: { substance, amount: total / sites, x: 500 + r * Math.cos(a), y: 500 + r * Math.sin(a) },
    });
  }
  return rows;
}

/**
 * Phase 12. The Phase 11 antibiotic family was run on algae; since the drug acts on prokaryotes (A012, A017) the same
 * dose series is repeated on bacteria (the old ids stay and are now the eukaryote series). Bacteria need a rich
 * medium to divide inside a lab window (A015), so these runs start from 0.7 of dissolved organics.
 */
function phase12Presets(): ExperimentDefinition[] {
  const rich = { "initial.organic": 0.7, "setup.replace": 1, "phage.count": 0 };
  const out: ExperimentDefinition[] = [];
  for (const dose of ABX_DOSES) {
    out.push(
      worldBase({
        id: `antibiotic-dose-bacteria-${dose}`,
        name: dose === 0 ? "Антибиотик на бактериях: контроль (0)" : `Антибиотик на бактериях: доза ${dose}`,
        description: dose === 0 ? "Без препарата, 16 бактерий в богатой среде." : "Бактериостатик на бактерии (прокариоты) в центре капли на 5 с; кривая доза-эффект по делениям.",
        group: dose === 0 ? "control" : "treatment",
        seed: 3302,
        duration: 70,
        timestep: 0.1,
        sampleInterval: 5,
        parameters: { ...rich, "population.bacteria": 16 },
        measurements: [...CORE, "antibiotic", "drugGrowth", "persisters", "divisions"],
        hypothesis:
          dose === 0
            ? undefined
            : {
                statement: "Доля делений прокариот падает с дозой по кривой 1/(1+(A/IC50)^h); IC50 восстанавливается из серии.",
                independentVariables: ["ADD_SUBSTANCE antibiotic"],
                dependentVariables: ["divisions", "drugGrowth"],
                expectedDirection: { divisions: "decrease", drugGrowth: "decrease" },
              },
        interventions: dose === 0 ? [] : spread("antibiotic", dose, 1),
      }),
    );
  }
  const persisters = {
    seed: 3305,
    duration: 150,
    timestep: 0.1,
    sampleInterval: 5,
    parameters: { ...rich, "population.bacteria": 24 },
    measurements: [...CORE, "antibiotic", "persisters", "drugGrowth", "divisions"],
  };
  out.push(
    worldBase({
      ...persisters,
      id: "persisters-bacteria",
      name: "Персистеры на бактериях",
      description: "Высокая доза на бактерии в богатой среде. Активные клетки платят цену цикла и частью становятся персистерами, которые почти не чувствуют препарат и держат малый обмен.",
      group: "treatment",
      hypothesis: {
        statement: "Под долгой дозой доля выживших персистеров выше доли выживших активных клеток: кривая гибели двухфазная.",
        independentVariables: ["ADD_SUBSTANCE antibiotic"],
        dependentVariables: ["persisters", "population"],
        expectedDirection: { persisters: "increase" },
      },
      interventions: spread("antibiotic", 0.2, 10),
    }),
    worldBase({ ...persisters, id: "persisters-bacteria-control", name: "Персистеры на бактериях, контроль", group: "control" }),
    worldBase({
      id: "growth-curve",
      name: "Кривая роста",
      description: "Четыре бактерии на богатой среде DOC: лаг, экспоненциальный рост, стационарная фаза (азот и кислород кончаются), спад.",
      group: "single",
      seed: 77,
      duration: 360,
      timestep: 0.1,
      sampleInterval: 10,
      parameters: { ...rich, "population.bacteria": 4 },
      measurements: [...CORE, "doc", "nitrogen", "divisions"],
      hypothesis: {
        statement: "Население бактерий проходит четыре фазы: лаг, экспонента, стационарная фаза, спад.",
        independentVariables: [],
        dependentVariables: ["population"],
        expectedDirection: {},
      },
    }),
  );
  return out;
}

/**
 * Phase 13: 3D-uniform antibiotic dosing (uniform: 1 across all vertical layers) and ecological pairs
 * for specialized roles (sip, hunter, ambush, parasite) that require producers, prey, or hosts.
 */
function phase13Presets(): ExperimentDefinition[] {
  const out: ExperimentDefinition[] = [];
  for (const dose of ABX_DOSES) {
    out.push(
      worldBase({
        id: `antibiotic-dose-uniform-${dose}`,
        name: dose === 0 ? "Антибиотик (равномерно 3D): контроль (0)" : `Антибиотик (равномерно 3D): доза ${dose}`,
        description:
          dose === 0
            ? "Без препарата, 16 бактерий в богатой среде (контроль серии равномерного 3D-ввода)."
            : "Равномерный ввод антибиотика по всей 3D-сетке 16×16×4 на 1 с; устраняет градиент края/слоя при измерении IC50.",
        group: dose === 0 ? "control" : "treatment",
        seed: 3302,
        duration: 70,
        timestep: 0.1,
        sampleInterval: 5,
        parameters: { "initial.organic": 0.7, "population.bacteria": 16, "setup.replace": 1, "phage.count": 0 },
        measurements: [...CORE, "antibiotic", "drugGrowth", "persisters", "divisions"],
        hypothesis:
          dose === 0
            ? undefined
            : {
                statement: "При равномерном 3D-вводе доля делений прокариот монотонно снижается с дозой; IC50 восстанавливается около модельного 0,05.",
                independentVariables: ["ADD_SUBSTANCE antibiotic uniform=1"],
                dependentVariables: ["divisions", "drugGrowth"],
                expectedDirection: { divisions: "decrease", drugGrowth: "decrease" },
              },
        interventions: dose === 0 ? [] : [{ time: 1, type: "ADD_SUBSTANCE", parameters: { substance: "antibiotic", amount: dose, uniform: 1 } }],
      }),
    );
  }
  const sipCommon = {
    seed: 3401,
    duration: 90,
    timestep: 0.1,
    sampleInterval: 5,
    measurements: [...CORE, "trophicPhoto", "trophicHetero", "divisions", "cellEnergy"],
  };
  out.push(
    worldBase({
      ...sipCommon,
      id: "sip-with-producers",
      name: "Нектарники (sip) с продуцентами",
      description: "Сообщество sip рядом с фотосинтетиками (водорослями), дающими нектар и обмен энергией при контакте.",
      group: "treatment",
      parameters: {
        "initial.organic": 0.5,
        "nutrient.N": 0.4,
        "nutrient.P": 0.3,
        "light.intensity": 1.15,
        "population.sip": 12,
        "population.algae": 36,
        "setup.replace": 1,
        "phage.count": 0,
      },
      hypothesis: {
        statement: "В паре с продуцентами нектар и контактный обмен поддерживают больше делений и биомассы, чем изоляция sip.",
        independentVariables: ["population.algae"],
        dependentVariables: ["divisions", "biomass", "trophicPhoto"],
        expectedDirection: { divisions: "increase", biomass: "increase" },
      },
    }),
    worldBase({
      ...sipCommon,
      id: "sip-isolated",
      name: "Нектарники (sip) в изоляции",
      description: "Контроль без продуцентов: клетки sip не имеют постоянного источника нектара.",
      group: "control",
      parameters: {
        "initial.organic": 0.5,
        "nutrient.N": 0.4,
        "nutrient.P": 0.3,
        "light.intensity": 1.15,
        "population.sip": 12,
        "setup.replace": 1,
        "phage.count": 0,
      },
    }),
    worldBase({
      id: "predator-hunter-prey",
      name: "Активный хищник и добыча",
      description: "Подвижные хищники (hunter) с продуцентами (водоросли) и бактериями (scavenger) как кормовой базой.",
      group: "treatment",
      seed: 3402,
      duration: 90,
      timestep: 0.1,
      sampleInterval: 5,
      parameters: {
        "initial.organic": 0.7,
        "nutrient.N": 0.4,
        "nutrient.P": 0.3,
        "light.intensity": 1.1,
        "population.predator": 6,
        "population.algae": 36,
        "population.bacteria": 24,
        "setup.replace": 1,
        "phage.count": 0,
      },
      measurements: [...CORE, "predation", "trophicPredator", "trophicPhoto", "trophicHetero", "divisions"],
      hypothesis: {
        statement: "При наличии добычи фиксируется ненулевой поток хищничества при точном закрытии баланса углерода.",
        independentVariables: ["population.predator", "population.algae", "population.bacteria"],
        dependentVariables: ["predation", "trophicPredator", "biomass"],
        expectedDirection: { predation: "increase" },
      },
    }),
    worldBase({
      id: "predator-ambush-prey",
      name: "Засадный хищник и добыча",
      description: "Засадные хищники (ambush) с продуцентами (водоросли) и бактериями (scavenger).",
      group: "treatment",
      seed: 3403,
      duration: 90,
      timestep: 0.1,
      sampleInterval: 5,
      parameters: {
        "initial.organic": 0.7,
        "nutrient.N": 0.4,
        "nutrient.P": 0.3,
        "light.intensity": 1.1,
        "population.ambush": 6,
        "population.algae": 36,
        "population.bacteria": 24,
        "setup.replace": 1,
        "phage.count": 0,
      },
      measurements: [...CORE, "predation", "trophicPredator", "trophicPhoto", "trophicHetero", "divisions"],
      hypothesis: {
        statement: "В смешанном сообществе засадные хищники перехватывают подвижную добычу с ненулевым потоком хищничества и закрытым углеродом.",
        independentVariables: ["population.ambush", "population.algae", "population.bacteria"],
        dependentVariables: ["predation", "trophicPredator", "biomass"],
        expectedDirection: { predation: "increase" },
      },
    }),
  );
  const parasiteCommon = {
    seed: 3404,
    duration: 90,
    timestep: 0.1,
    sampleInterval: 5,
    measurements: [...CORE, "trophicPhoto", "trophicHetero", "divisions", "cellEnergy"],
  };
  out.push(
    worldBase({
      ...parasiteCommon,
      id: "parasite-with-host",
      name: "Паразит и хозяева",
      description: "Паразиты (latch > 0.9) в сообществе с водорослями и бактериями как хозяевами для прикрепления и отбора энергии.",
      group: "treatment",
      parameters: {
        "initial.organic": 0.7,
        "nutrient.N": 0.4,
        "nutrient.P": 0.3,
        "light.intensity": 1.1,
        "population.parasite": 10,
        "population.algae": 36,
        "population.bacteria": 20,
        "setup.replace": 1,
        "phage.count": 0,
      },
      hypothesis: {
        statement: "В присутствии хозяев паразиты прикрепляются и отбирают энергию, а сообщество даёт больше делений и биомассы, чем контроль без хозяев.",
        independentVariables: ["population.algae", "population.bacteria"],
        dependentVariables: ["divisions", "biomass", "cellEnergy"],
        expectedDirection: { divisions: "increase", biomass: "increase" },
      },
    }),
    worldBase({
      ...parasiteCommon,
      id: "parasite-isolated",
      name: "Паразит в изоляции",
      description: "Контроль без объявленных хозяев: паразиты не имеют крупных клеток для прикрепления.",
      group: "control",
      parameters: {
        "initial.organic": 0.7,
        "nutrient.N": 0.4,
        "nutrient.P": 0.3,
        "light.intensity": 1.1,
        "population.parasite": 10,
        "setup.replace": 1,
        "phage.count": 0,
      },
    }),
  );
  return out;
}

