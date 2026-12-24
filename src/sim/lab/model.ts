/** Scientific model identity. Results from a different engine are not comparable. */
export const MODEL_VERSION = {
  engineVersion: "10.0.0",
  physicsVersion: "6.0.0",
  chemistryVersion: "2.0.0",
  biologyVersion: "10.0.0",
  ecologyVersion: "3.0.0",
  evolutionVersion: "4.0.0",
} as const;

export const SCHEMA_VERSION = 1;
export const ENGINE = "kaplya-10";

/** One simulated day is 48 s and stands for 24 h of narrative time. */
export const SIM_SECONDS_PER_DAY = 48;
export const NARRATIVE_HOURS_PER_SIM_SECOND = 24 / SIM_SECONDS_PER_DAY;

export type UnitQuantity =
  | "length"
  | "time"
  | "mass"
  | "volume"
  | "temperature"
  | "pressure"
  | "concentration"
  | "energy"
  | "power"
  | "velocity";

export type UnitDef = {
  quantity: UnitQuantity;
  internal: string;
  also: string[];
};

/** Internal units are the ones the droplet already stores. Display may convert. */
export const UNITS: UnitDef[] = [
  { quantity: "length", internal: "µm", also: ["mm"] },
  { quantity: "time", internal: "s", also: ["min", "h", "day"] },
  { quantity: "mass", internal: "pg", also: ["ng", "µg", "mg"] },
  { quantity: "volume", internal: "µL", also: ["pL", "nL", "mL"] },
  { quantity: "temperature", internal: "°C", also: ["K"] },
  { quantity: "pressure", internal: "kPa", also: ["Pa"] },
  { quantity: "concentration", internal: "pool", also: ["mol/L"] },
  { quantity: "energy", internal: "cell-energy", also: ["J"] },
  { quantity: "power", internal: "cell-energy/s", also: ["W"] },
  { quantity: "velocity", internal: "world/s", also: ["µm/s"] },
];

export type ParameterCategory = "physics" | "chemistry" | "biology" | "ecology" | "evolution";

export type ParameterDefinition = {
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  defaultValue: number;
  category: ParameterCategory;
};

export const PARAMETERS: ParameterDefinition[] = [
  { id: "droplet.volumeUl", label: "Объём капли", unit: "µL", min: 0.3, max: 18, defaultValue: 0.588, category: "physics" },
  { id: "droplet.contactAngleDeg", label: "Краевой угол", unit: "°", min: 20, max: 130, defaultValue: 68, category: "physics" },
  { id: "droplet.incline", label: "Наклон", unit: "rad", min: 0, max: 0.45, defaultValue: 0, category: "physics" },
  { id: "droplet.evaporate", label: "Испарение в закрытой капле", unit: "0/1", min: 0, max: 1, defaultValue: 0, category: "physics" },
  { id: "droplet.evapBoost", label: "Ускорение испарения", unit: "×", min: 1, max: 20, defaultValue: 1, category: "physics" },
  { id: "atmosphere.temperatureC", label: "Температура", unit: "°C", min: 0, max: 45, defaultValue: 20, category: "physics" },
  { id: "atmosphere.relativeHumidity", label: "Влажность", unit: "1", min: 0, max: 1, defaultValue: 0.8, category: "physics" },
  { id: "atmosphere.airflow", label: "Ветер", unit: "1", min: 0, max: 2, defaultValue: 0, category: "physics" },
  { id: "light.intensity", label: "Свет", unit: "1", min: 0.2, max: 1.35, defaultValue: 1, category: "physics" },
  { id: "initial.salt", label: "Соль", unit: "1", min: 0, max: 1, defaultValue: 0.18, category: "chemistry" },
  { id: "initial.organic", label: "Растворённая органика", unit: "1", min: 0, max: 1, defaultValue: 0.24, category: "chemistry" },
  { id: "initial.mineral", label: "Минералы", unit: "1", min: 0, max: 1, defaultValue: 0.42, category: "chemistry" },
  { id: "nutrient.N", label: "Азот", unit: "1", min: 0, max: 1, defaultValue: 0.2, category: "chemistry" },
  { id: "nutrient.P", label: "Фосфор", unit: "1", min: 0, max: 1, defaultValue: 0.12, category: "chemistry" },
  { id: "initial.eps", label: "Слизь (EPS) в начале", unit: "1", min: 0, max: 1, defaultValue: 0, category: "chemistry" },
  { id: "initial.O2", label: "Кислород", unit: "1", min: 0, max: 1.5, defaultValue: 0.72, category: "chemistry" },
  { id: "initial.CO2", label: "Углекислый газ", unit: "1", min: 0, max: 1.5, defaultValue: 0.04, category: "chemistry" },
  { id: "population.bacteria", label: "Бактерии", unit: "клетки", min: 0, max: 1200, defaultValue: 0, category: "biology" },
  { id: "population.algae", label: "Водоросли", unit: "клетки", min: 0, max: 1200, defaultValue: 0, category: "biology" },
  { id: "population.predator", label: "Хищники", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "population.sip", label: "Нектарники (sip)", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "population.ambush", label: "Засадные хищники", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "population.parasite", label: "Паразиты", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "phage.count", label: "Фаги", unit: "частицы", min: 0, max: 480, defaultValue: 12, category: "biology" },
  { id: "population.grazer", label: "Пастухи", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "population.archaea", label: "Археи", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "population.yeast", label: "Дрожжи", unit: "клетки", min: 0, max: 400, defaultValue: 0, category: "biology" },
  { id: "virus.enveloped", label: "Вирусы в оболочке", unit: "частицы", min: 0, max: 60, defaultValue: 0, category: "biology" },
  { id: "virus.giant", label: "Гигантские вирусы", unit: "частицы", min: 0, max: 60, defaultValue: 0, category: "biology" },
  { id: "mutation.rate", label: "Темп мутаций", unit: "×", min: 0, max: 3, defaultValue: 1, category: "evolution" },
  { id: "setup.replace", label: "Заменить сообщество", unit: "0/1", min: 0, max: 1, defaultValue: 0, category: "ecology" },
  { id: "setup.isolate", label: "Убрать взвесь и планктон", unit: "0/1", min: 0, max: 1, defaultValue: 0, category: "ecology" },
];

const PARAMETER_BY_ID = new Map(PARAMETERS.map((p) => [p.id, p]));

export function parameterOf(id: string): ParameterDefinition | undefined {
  return PARAMETER_BY_ID.get(id);
}

export type ParamValue = number | string | boolean;

export type InterventionType =
  | "ADD_WATER"
  | "REMOVE_WATER"
  | "ADD_NUTRIENT"
  | "ADD_ORGANISMS"
  | "REMOVE_ORGANISMS"
  | "CHANGE_TEMPERATURE"
  | "CHANGE_HUMIDITY"
  | "CHANGE_LIGHT"
  | "CHANGE_AIRFLOW"
  | "CHANGE_GRAVITY_ORIENTATION"
  | "DISTURBANCE"
  | "CHANGE_SUBSTRATE"
  /** Pipette (A1). parameters: substance (registry id), amount (rise of the whole-drop mean), x, y (world units; default centre). */
  | "ADD_SUBSTANCE";

export type ExperimentIntervention = {
  time: number;
  type: InterventionType;
  parameters: Record<string, ParamValue>;
};

export type Hypothesis = {
  statement: string;
  independentVariables: string[];
  dependentVariables: string[];
  expectedDirection?: Record<string, "increase" | "decrease" | "neutral">;
};

export type InitialState = {
  droplet: {
    volumeUl: number;
    temperatureC: number;
    contactAngleDeg: number;
    humidity: number;
  };
  atmosphere: { temperatureC: number; relativeHumidity: number; airflow: number };
  chemistry: { salt: number; organic: number; mineral: number; oxygen: number; co2: number; nitrogen: number; phosphorus: number };
  populations: { preset: string; count: number }[];
  substrate: { id: string; incline: number };
  phageCount: number;
  mutation: number;
  isolate: boolean;
  replace: boolean;
};

export type ExperimentDefinition = {
  id: string;
  name: string;
  description?: string;
  hypothesis?: Hypothesis;
  seed: number;
  /** Simulated seconds. */
  duration: number;
  timestep: number;
  sampleInterval: number;
  checkpointEvery: number;
  replicates: number;
  group: "single" | "control" | "treatment";
  /** Only declared keys are applied. Missing keys stay at the seeded genesis. */
  parameters: Record<string, number>;
  interventions: ExperimentIntervention[];
  measurements: string[];
  engine: "world" | "physics";
  physics?: "evaporation" | "salt" | "brownian" | "sediment" | "coffee" | "marangoni" | "lifecycle";
  /** Omitted or full keeps the historical experiment hash. */
  performanceMode?: "full" | "balanced" | "fast";
};

export type MeasurementPoint = { experimentTime: number; value: number };

export type TimeSeries = {
  measurementId: string;
  unit: string;
  points: MeasurementPoint[];
};

export type SimulationEventType =
  | "BIRTH"
  | "DEATH"
  | "DIVISION"
  | "MUTATION"
  | "HGT"
  | "PREDATION"
  | "PHAGE_INFECTION"
  | "PHAGE_LYSIS"
  | "DORMANCY_ENTER"
  | "DORMANCY_EXIT"
  | "BIOFILM_ATTACHMENT"
  | "BIOFILM_DETACHMENT"
  | "CHEMICAL_SHIFT"
  | "OXYGEN_DEPLETION"
  | "EVAPORATION"
  | "DRYING"
  | "REHYDRATION"
  | "DISTURBANCE"
  | "EXTINCTION"
  | "SPECIATION"
  | "INTERVENTION";

export type SimulationEvent = {
  id: string;
  time: number;
  type: SimulationEventType;
  data?: Record<string, number | string | boolean>;
};

export type SimulationCheckpoint = {
  time: number;
  stateHash: string;
  /** Pond save, version 3 plus laboratory fields. */
  state: string;
};

export type WarningCode =
  | "MASS_CARBON"
  | "MASS_NITROGEN"
  | "MASS_PHOSPHORUS"
  | "MASS_OXYGEN"
  | "MASS_WATER"
  | "NEGATIVE_CONCENTRATION"
  | "NEGATIVE_BIOMASS"
  | "NEGATIVE_VOLUME"
  | "ENERGY_UNCLOSED"
  | "BIOMASS_UNCLOSED"
  | "NONDETERMINISTIC"
  | "POPULATION_EXPLOSION"
  | "POPULATION_CAP"
  | "NUMERICAL_ERROR"
  | "UNSTABLE_TIMESTEP"
  | "INCOMPATIBLE";

export type ScientificWarning = { code: WarningCode; text: string };

export type SummaryStats = {
  mean: number;
  median: number;
  variance: number;
  stdev: number;
  min: number;
  max: number;
  n: number;
};

export type ReplicateResult = {
  seed: number;
  series: TimeSeries[];
  events: SimulationEvent[];
  checkpoints: SimulationCheckpoint[];
  final: Record<string, number>;
  warnings: ScientificWarning[];
  stateHash: string;
  status: "ok" | "numerical-error";
};

export type ExperimentResult = {
  schemaVersion: number;
  engine: string;
  model: typeof MODEL_VERSION;
  definition: ExperimentDefinition;
  initialState: InitialState;
  experimentHash: string;
  resultHash: string;
  replicates: ReplicateResult[];
  aggregate: Record<string, SummaryStats>;
  warnings: ScientificWarning[];
};

export function narrativeHours(simSeconds: number): number {
  return simSeconds * NARRATIVE_HOURS_PER_SIM_SECOND;
}

export function simSecondsFromNarrativeHours(hours: number): number {
  return hours / NARRATIVE_HOURS_PER_SIM_SECOND;
}
