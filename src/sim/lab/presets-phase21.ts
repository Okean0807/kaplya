import type { ExperimentDefinition } from "./model.ts";

type Make = (partial: Partial<ExperimentDefinition> & Pick<ExperimentDefinition, "id" | "name">) => ExperimentDefinition;

/** Ids of the Phase 21A experiments: who infects whom. All four start from the same algae and grazers. */
export const PHASE21A_PRESET_IDS: readonly string[] = ["virus-none", "virus-giant", "virus-enveloped", "phage-complex-cells"];

export function phase21aPresets(make: Make, core: readonly string[]): ExperimentDefinition[] {
  const cells = { "population.algae": 16, "population.grazer": 16, "setup.replace": 1, "setup.isolate": 1, "phage.count": 0 };
  const common = { seed: 3601, duration: 60, timestep: 0.1, sampleInterval: 3, measurements: [...core, "phages", "viruses", "infected", "lysis", "cellEnergy"] };
  return [
    make({ ...common, id: "virus-none", name: "Вирусы сложных клеток: контроль", description: "16 водорослей и 16 пастухов без вирусов.", group: "control", parameters: cells }),
    make({
      ...common,
      id: "virus-giant",
      name: "Гигантский вирус",
      description: "Те же клетки и 40 гигантских вирусов. Заражаются пастухи: они глотают еду. Водоросли не глотают и не заражаются.",
      group: "treatment",
      hypothesis: {
        statement: "Гигантский вирус заражает клетки, которые глотают еду, и размножается, только разрывая их. Общую численность за минуту он меняет слабее, чем возраст клеток.",
        independentVariables: ["virus.giant"],
        dependentVariables: ["infected"],
        expectedDirection: { infected: "increase" },
      },
      parameters: { ...cells, "virus.giant": 40 },
    }),
    make({
      ...common,
      id: "virus-enveloped",
      name: "Вирус в оболочке",
      description: "Те же клетки и 40 вирусов в оболочке. Клетка живёт и выпускает частицы одну за другой, теряя энергию.",
      group: "treatment",
      hypothesis: {
        statement: "Вирус в оболочке заражает сложные клетки и отнимает у них энергию.",
        independentVariables: ["virus.enveloped"],
        dependentVariables: ["cellEnergy", "infected"],
        expectedDirection: { cellEnergy: "decrease", infected: "increase" },
      },
      parameters: { ...cells, "virus.enveloped": 40 },
    }),
    make({
      ...common,
      id: "phage-complex-cells",
      name: "Фаги и сложные клетки",
      description: "Те же клетки и 40 бактериофагов. Бактерий нет, поэтому заражённых быть не должно.",
      group: "treatment",
      hypothesis: {
        statement: "Бактериофаг не заражает сложные клетки.",
        independentVariables: ["phage.count"],
        dependentVariables: ["infected"],
        expectedDirection: { infected: "neutral" },
      },
      parameters: { ...cells, "phage.count": 40 },
    }),
  ];
}

/** Ids of the Phase 21B experiments: three pairs, each with one difference. */
export const PHASE21B_PRESET_IDS: readonly string[] = ["salt-bacteria", "salt-archaea", "heat-bacteria", "heat-archaea", "yeast-air", "yeast-no-oxygen"];

export function phase21bPresets(make: Make, core: readonly string[]): ExperimentDefinition[] {
  const base = { "setup.replace": 1, "setup.isolate": 1, "phage.count": 0, "initial.organic": 0.7, "nutrient.N": 0.6, "nutrient.P": 0.4 };
  const common = { seed: 3701, duration: 40, timestep: 0.1, sampleInterval: 2, measurements: [...core, "cellEnergy", "dormant"] };
  const salt = { ...base, "initial.salt": 0.6 };
  const heat = { ...base, "atmosphere.temperatureC": 40 };
  return [
    make({ ...common, id: "salt-bacteria", name: "Солёная вода: бактерии", description: "16 бактерий в солёной воде.", group: "control", parameters: { ...salt, "population.bacteria": 16 } }),
    make({
      ...common,
      id: "salt-archaea",
      name: "Солёная вода: археи",
      description: "16 архей в такой же солёной воде. Соль действует на них слабее.",
      group: "treatment",
      hypothesis: {
        statement: "В солёной воде за 40 с архей остаётся больше, чем бактерий.",
        independentVariables: ["population.archaea"],
        dependentVariables: ["population"],
        expectedDirection: { population: "increase" },
      },
      parameters: { ...salt, "population.archaea": 16 },
    }),
    make({ ...common, duration: 15, id: "heat-bacteria", name: "Вода 40 °C: бактерии", description: "16 бактерий в горячей воде, 15 секунд.", group: "control", parameters: { ...heat, "population.bacteria": 16 } }),
    make({
      ...common,
      duration: 15,
      id: "heat-archaea",
      name: "Вода 40 °C: археи",
      description: "16 архей в такой же воде, 15 секунд. Жар их не ранит, но стареют в тепле быстрее все клетки, и археи тоже.",
      group: "treatment",
      hypothesis: {
        statement: "Через 15 с при 40 °C архей остаётся больше, чем бактерий.",
        independentVariables: ["population.archaea"],
        dependentVariables: ["population"],
        expectedDirection: { population: "increase" },
      },
      parameters: { ...heat, "population.archaea": 16 },
    }),
    make({ ...common, id: "yeast-air", name: "Дрожжи с кислородом", description: "16 дрожжевых клеток в обычной воде.", group: "control", parameters: { ...base, "population.yeast": 16 } }),
    make({
      ...common,
      id: "yeast-no-oxygen",
      name: "Дрожжи почти без кислорода",
      description: "Те же клетки, кислорода почти нет. Они переходят на брожение: энергии меньше. Спирт модель не считает, только углекислый газ.",
      group: "treatment",
      hypothesis: {
        statement: "Без кислорода дрожжи получают меньше энергии.",
        independentVariables: ["initial.O2"],
        dependentVariables: ["cellEnergy"],
        expectedDirection: { cellEnergy: "decrease" },
      },
      parameters: { ...base, "population.yeast": 16, "initial.O2": 0.02 },
    }),
  ];
}
