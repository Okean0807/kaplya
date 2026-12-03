import { geometryFromRadiusScale } from "../physics/droplet.ts";
import type { ExperimentDefinition } from "./model.ts";
import { simSecondsFromNarrativeHours } from "./model.ts";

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

export function presetById(id: string): ExperimentDefinition | undefined {
  return presetList().find((p) => p.id === id);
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
