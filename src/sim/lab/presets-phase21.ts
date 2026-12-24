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
