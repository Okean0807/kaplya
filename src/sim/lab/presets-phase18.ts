import type { ExperimentDefinition } from "./model.ts";

type Make = (partial: Partial<ExperimentDefinition> & Pick<ExperimentDefinition, "id" | "name">) => ExperimentDefinition;

export const PEROXIDE_DOSES = [0, 0.1, 0.2, 0.4, 0.6] as const;

/** Ids of the Phase 18 experiments: pH, hydrogen peroxide, EDTA, hardness. */
export const PHASE18_PRESET_IDS: readonly string[] = [
  "ph-control",
  "ph-acid",
  "ph-acid-buffered",
  "ph-base",
  ...PEROXIDE_DOSES.map((d) => `peroxide-dose-${d}`),
  "catalase-selection",
  "catalase-selection-control",
  "edta-rescue",
  "edta-half",
  "edta-copper-only",
  "edta-control",
  "copper-hard-water",
  "edta-hard-water",
];

const dose = (time: number, substance: string, amount: number) => ({ time, type: "ADD_SUBSTANCE" as const, parameters: { substance, amount, uniform: 1 } });

/** Every dose is uniform over the 3D grid, so a run measures the reagent and not the place of the pipette. */
export function phase18Presets(make: Make, core: readonly string[]): ExperimentDefinition[] {
  const bacteria = { "initial.organic": 0.7, "population.bacteria": 24, "setup.replace": 1, "phage.count": 0 };
  const common = { duration: 60, timestep: 0.1, sampleInterval: 3, parameters: bacteria };
  const ph = { ...common, seed: 3501, measurements: [...core, "acid", "base", "bicarbonate", "divisions"] };
  const h2o2 = { ...common, seed: 3502, measurements: [...core, "peroxide", "cellDamage", "catalase", "divisions"] };
  const metal = { ...common, seed: 3503, measurements: [...core, "copper", "copperChelated", "chelator", "copperInCells", "cellDamage", "divisions"] };
  const repeated = (amount: number) => [1, 15, 30, 45].map((t) => dose(t, "peroxide", amount));
  return [
    make({ ...ph, id: "ph-control", name: "pH: контроль", description: "Те же 24 бактерии без кислоты и щёлочи.", group: "control" }),
    make({
      ...ph,
      id: "ph-acid",
      name: "pH: кислота",
      description: "Сильная кислота 0,45 отн. ед. (≈ 164 мкэкв/л) сразу по всей капле: фоновой щёлочности (≈ 109) не хватает.",
      group: "treatment",
      hypothesis: {
        statement: "Кислота сверх щёлочности капли опускает pH ниже 5, и бактерии гибнут.",
        independentVariables: ["ADD_SUBSTANCE acid"],
        dependentVariables: ["pH", "population"],
        expectedDirection: { pH: "decrease", population: "decrease" },
      },
      interventions: [dose(1, "acid", 0.45)],
    }),
    make({
      ...ph,
      id: "ph-acid-buffered",
      name: "pH: та же кислота с содой",
      description: "Перед той же кислотой внесён гидрокарбонат 0,6 отн. ед.: кислота уходит в CO₂.",
      group: "treatment",
      interventions: [dose(0.5, "bicarbonate", 0.6), dose(1, "acid", 0.45)],
    }),
    make({
      ...ph,
      id: "ph-base",
      name: "pH: щёлочь",
      description: "Щёлочь 0,6 отн. ед.: часть связывает CO₂ в гидрокарбонат, pH растёт, доля свободного аммиака тоже.",
      group: "treatment",
      interventions: [dose(1, "base", 0.6)],
    }),
    ...PEROXIDE_DOSES.map((d) =>
      make({
        ...h2o2,
        id: `peroxide-dose-${d}`,
        name: d === 0 ? "H₂O₂: контроль (0)" : `H₂O₂: доза ${d}`,
        description: d === 0 ? "Без перекиси." : "Одна доза перекиси по всей капле на 1 с. По числу выживших строится кривая доза–эффект.",
        group: d === 0 ? "control" : "treatment",
        interventions: d === 0 ? [] : [dose(1, "peroxide", d)],
        ...(d === 0
          ? {}
          : {
              hypothesis: {
                statement: "Доза 0,1 переносится, от 0,2 население через минуту меньше контроля. При слабом стрессе часть клеток уходит в персистеры и стареет медленнее (A016), поэтому живых может быть не меньше, чем в контроле.",
                independentVariables: ["ADD_SUBSTANCE peroxide"],
                dependentVariables: ["population", "cellDamage"],
                expectedDirection: { cellDamage: "increase" as const },
              },
            }),
      }),
    ),
    make({
      ...h2o2,
      id: "catalase-selection",
      name: "Отбор на каталазу",
      description: "Перекись 0,2 отн. ед. каждые 15 с. Выживают клетки с более активной каталазой.",
      group: "treatment",
      parameters: { ...bacteria, "population.bacteria": 40 },
      hypothesis: {
        statement: "Средний аллель каталазы у живых клеток растёт за счёт гибели клеток с низким аллелем.",
        independentVariables: ["ADD_SUBSTANCE peroxide"],
        dependentVariables: ["catalase", "population"],
        expectedDirection: { catalase: "increase", population: "decrease" },
      },
      interventions: repeated(0.2),
    }),
    make({
      ...h2o2,
      id: "catalase-selection-control",
      name: "Отбор на каталазу: контроль",
      description: "Следовая перекись по тому же расписанию: аллель виден, но отбора на него почти нет.",
      group: "control",
      parameters: { ...bacteria, "population.bacteria": 40 },
      interventions: repeated(1e-9),
    }),
    make({
      ...metal,
      id: "edta-rescue",
      name: "ЭДТА: спасение от меди",
      description: "Медь 0,3 отн. ед. и сразу ЭДТА 0,35: вся медь уходит в нетоксичный комплекс.",
      group: "treatment",
      hypothesis: {
        statement: "ЭДТА в избытке сохраняет население на уровне контроля без меди.",
        independentVariables: ["ADD_SUBSTANCE chelator"],
        dependentVariables: ["population", "copper", "cellDamage"],
        expectedDirection: { copper: "decrease" },
      },
      interventions: [dose(1, "copper", 0.3), dose(1, "chelator", 0.35)],
    }),
    make({
      ...metal,
      id: "edta-half",
      name: "ЭДТА: половина дозы",
      description: "ЭДТА 0,15 на медь 0,3: реакция один к одному, половина меди остаётся свободной. Клетки выживают, но повреждены, часть уходит в персистеры.",
      group: "treatment",
      interventions: [dose(1, "copper", 0.3), dose(1, "chelator", 0.15)],
    }),
    make({
      ...metal,
      id: "edta-copper-only",
      name: "ЭДТА: медь без ЭДТА",
      description: "Та же смертельная доза меди 0,3 отн. ед. без хелатора.",
      group: "treatment",
      interventions: [dose(1, "copper", 0.3)],
    }),
    make({ ...metal, id: "edta-control", name: "ЭДТА: контроль без меди", description: "Те же бактерии, ни меди, ни ЭДТА.", group: "control" }),
    make({
      ...metal,
      measurements: [...metal.measurements, "hardness"],
      id: "copper-hard-water",
      name: "Жёсткая вода против меди",
      description: "Медь 0,3 отн. ед. в воде с 3 отн. ед. Ca²⁺ + Mg²⁺ (≈ 6 °dH). Сравнивать с «ЭДТА: медь без ЭДТА», там та же медь в мягкой воде.",
      group: "treatment",
      hypothesis: {
        statement: "Кальций и магний занимают места связывания меди на клетке: выживших больше, чем в мягкой воде.",
        independentVariables: ["ADD_SUBSTANCE hardness"],
        dependentVariables: ["population", "cellDamage"],
        expectedDirection: { cellDamage: "decrease" },
      },
      interventions: [dose(0.5, "hardness", 3), dose(1, "copper", 0.3)],
    }),
    make({
      ...metal,
      measurements: [...metal.measurements, "hardness"],
      id: "edta-hard-water",
      name: "ЭДТА в жёсткой воде",
      description: "Те же медь 0,3 и ЭДТА 0,35, но вода жёсткая: ЭДТА занята кальцием и магнием, медь вытесняет их медленно.",
      group: "treatment",
      interventions: [dose(0.5, "hardness", 3), dose(1, "copper", 0.3), dose(1, "chelator", 0.35)],
    }),
  ];
}
