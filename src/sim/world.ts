import type { LabControls, LabPopulation } from "./lab/controls.ts";
import { biomassPg, maintenanceFactor } from "./physics/biomass.ts";
import { zoneAt, type BoundaryZone } from "./physics/boundary.ts";
import { brownianSigmaWorld } from "./physics/brownian.ts";
import { geometryFromRadiusScale, geometryFromVolumeUl, volumeUlBounds, CONTACT_ANGLE, type DropletGeometry } from "./physics/droplet.ts";
import { EvaporationModel, humidityOf } from "./physics/evaporation.ts";
import { bindSimRng, Rng, simGauss, simRandom } from "./physics/rng.ts";
import { densityOf, fluidDensityKgM3, SETTLE_CLOCK, settlingVelocityUmPerSec } from "./physics/sediment.ts";
import { TemperatureField } from "./physics/temperature.ts";
import { legacyTempFromC, temperatureCFromLegacy, UM_PER_WORLD } from "./physics/units.ts";
import { VelocityField } from "./physics/velocity.ts";
import { mobilityFactor, waterViscosity } from "./physics/viscosity.ts";
import { ChemicalEnvironment, poolCarbon } from "./chemistry/environment.ts";
import { assimilate, type DeathCause, type LifePhase } from "./chemistry/metabolism.ts";
import { temperatureResponse } from "./chemistry/rates.ts";
import type { ResourceOrigin } from "./physics/resources.ts";
import { canMate, encodeTraits, geneticDistance, genomeSize as locusCount, locusIndex, allele, mutate as mutateGenes, recombine, reproductiveCompatibility, type Locus, type MutationEvent, type PackedGenome, type RngLike } from "./genetics/genome.ts";
import { extinctionState, alleleMean, effectiveSize, geneDiversity, heterozygosity } from "./genetics/population.ts";
import { NEUTRAL, realize, type ExpressionContext } from "./genetics/realize.ts";
import { conjugateMobile, transferAllele, type TransferKind } from "./genetics/transfer.ts";
import { adhesionChance, detachChance, matrixResistance, matrixShelter } from "./microbial/biofilm.ts";
import { MicrobialProcesses } from "./microbial/processes.ts";
import { cheatsSignal, producesSignal } from "./microbial/signals.ts";
import type { Infection, MicrobialView, PhysioState } from "./microbial/types.ts";
import {
  coffeeSpeed,
  depositionChance,
  dropletPhase,
  edgeEvapWeight,
  evaporativeCooling,
  livingAngle,
  marangoniVelocity,
  phaseLabel,
  relaxTemperature,
  resuspensionRate,
  slopeDrift,
  substrateOf,
  surfaceTension,
  waterGap,
  type DropletPhase,
  type SubstrateId,
  type WaterLedger,
} from "./physics/surface.ts";
import { oxygenCrashScale, decompMultiplier, DISTURBANCES, type DisturbanceKind } from "./ecology/disturbance.ts";
import {
  biteScore,
  captureProbability,
  encounterWeight,
  partitionMeal,
  toxinHarm,
  webEdges,
  type EcoBody,
  type WebNode,
} from "./ecology/foodweb.ts";
import { evenness, growthRate, shannon, simpson, type Population } from "./ecology/metrics.ts";
import { lightAvoid, oxygenStyle, taxisStep } from "./ecology/taxis.ts";
import { strategiesOf, uptakeFactor, type TrophicStrategy } from "./ecology/trophic.ts";
import { UniformGrid } from "./perf/spatial.ts";
import { StepMeter, type PaceView } from "./perf/profile.ts";
import { lockedMode, type PerformanceMode } from "./perf/modes.ts";
import { JOURNAL_CAP, LAB_LOG_CAP } from "./perf/retention.ts";
import {
  defaultPhys,
  describePhysiology,
  distribution,
  epsShedMass,
  normalizePhys,
  planPhysiology,
  reserveCanBuild,
  type CellPhys,
  type PhysiologyCard,
} from "./physiology/model.ts";

export const WORLD = 1000;
export const CX = 500;
export const CY = 500;
const BASE_R = 392;
const CELL = 56;
/** FPS safety limit. Ecological room is carryingCapacity(). */
const TECHNICAL_CAP = 520;
const HARD_CAP = TECHNICAL_CAP;
const MAX_MOTES = 210;
const MAX_DET = 170;
const MAX_PLANK = 150;
const MAX_NECTAR = 90;
const MAX_SPORES = 72;
const MAX_PUFFS = 12;
const MAX_PARCELS = 56;
const SPEC = 0.24;
const SAVE_KEY = "kaplya-world-v2";
const SAVE_KEY_V1 = "kaplya-world-v1";

export type Role = "photo" | "graze" | "hunt" | "scavenge" | "filter" | "sip" | "latch" | "venom";

export type SeasonId = "spring" | "summer" | "autumn" | "winter";
export type WeatherId = "clear" | "rain" | "drought" | "frost" | "bloom" | "haze" | "snow" | "dust";

export const SEASON_LABEL: Record<SeasonId, string> = {
  spring: "весна",
  summer: "лето",
  autumn: "осень",
  winter: "зима",
};

export const WEATHER_LABEL: Record<WeatherId, string> = {
  clear: "ясно",
  rain: "дождь",
  drought: "засуха",
  frost: "заморозок",
  bloom: "цветение",
  haze: "мгла",
  snow: "снег",
  dust: "пыль",
};

const SEASON_ORDER: SeasonId[] = ["spring", "summer", "autumn", "winter"];
const SEASON_DAYS = 12;
export const DROP_RADIUS_MAX = Math.sqrt(10);
const VOL_MIN = 0.24;
/** Wall-clock scale of ×1: one drop-second takes ten real seconds, so a day lasts about eight minutes. */
export const REAL_PACE = 0.1;
export const SPEEDS = [1, 5, 10, 20, 50, 100] as const;
export type SimSpeed = (typeof SPEEDS)[number];

const SEASON_BASE: Record<SeasonId, { light: number; temp: number; chem: number; vol: number }> = {
  spring: { light: 0.98, temp: 0.94, chem: 0.04, vol: 1.02 },
  summer: { light: 1.16, temp: 1.1, chem: -0.1, vol: 0.98 },
  autumn: { light: 0.8, temp: 0.96, chem: 0.16, vol: 1 },
  winter: { light: 0.56, temp: 0.8, chem: 0, vol: 0.92 },
};

const WEATHER_SHIFT: Record<WeatherId, { light: number; temp: number; chem: number; vol: number }> = {
  clear: { light: 0.08, temp: 0.02, chem: 0, vol: 0 },
  rain: { light: -0.2, temp: -0.08, chem: -0.08, vol: 0 },
  drought: { light: 0.1, temp: 0.16, chem: -0.12, vol: -0.08 },
  frost: { light: -0.08, temp: -0.14, chem: 0.02, vol: -0.02 },
  bloom: { light: 0.04, temp: 0.03, chem: 0.22, vol: 0.02 },
  haze: { light: -0.2, temp: -0.02, chem: 0.04, vol: -0.02 },
  snow: { light: -0.22, temp: -0.24, chem: -0.06, vol: 0 },
  dust: { light: -0.16, temp: 0.08, chem: 0.1, vol: -0.06 },
};

const WEATHER_WEIGHTS: Record<SeasonId, [WeatherId, number][]> = {
  spring: [
    ["clear", 3],
    ["rain", 4],
    ["bloom", 3],
    ["dust", 1],
    ["frost", 1],
  ],
  summer: [
    ["clear", 2],
    ["drought", 3],
    ["dust", 3],
    ["bloom", 2],
    ["rain", 2],
  ],
  autumn: [
    ["rain", 4],
    ["dust", 2],
    ["clear", 2],
    ["haze", 2],
    ["frost", 1],
  ],
  winter: [
    ["snow", 5],
    ["frost", 2],
    ["clear", 2],
    ["haze", 1],
    ["rain", 1],
  ],
};

export type Genome = {
  photo: number;
  graze: number;
  hunt: number;
  scavenge: number;
  filter: number;
  sip: number;
  venom: number;
  school: number;
  spore: number;
  latch: number;
  speed: number;
  sense: number;
  size: number;
  armor: number;
  life: number;
  mutate: number;
  hue: number;
};

export type Organism = Genome & {
  id: number;
  x: number;
  y: number;
  /** Height above the substrate, µm. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  wander: number;
  energy: number;
  age: number;
  minerals: number;
  generation: number;
  lineage: number;
  children: number;
  favored: boolean;
  dead: boolean;
  radius: number;
  focus: number;
  dash: number;
  host: number;
  hostX: number;
  hostY: number;
  dormant: boolean;
  sated: number;
  /** Dry mass, picograms. Derived from radius. */
  biomass: number;
  /** kg/m³. Drives settling. */
  density: number;
  /** Structural C/N/P pool; geometry remains a phenotype proxy. */
  structuralC: number;
  structuralN: number;
  structuralP: number;
  /** Intracellular reserve C/N/P in pool units. */
  reduced: number;
  reducedN: number;
  reducedP: number;
  hypoxia: number;
  osmoticHurt: number;
  heatHurt: number;
  phHurt: number;
  toxinStress: number;
  nutrientStress: number;
  wound: number;
  phase: LifePhase;
  /** Stuck to the wall or the floor. Flow can tear it off. */
  attached: boolean;
  /** Chemotaxis memory. Not a compass. */
  cue: number;
  /** Functional genotype. Trait fields on the organism are the current phenotype. */
  genes: PackedGenome;
  parentId: number;
  bornAt: number;
  /** Maintenance multiplier from trait costs. 1 is a modest cell. */
  upkeep: number;
  migrations: number;
  lastZone: string;
  /** active, stressed, dormant or reviving. Dormant is not a species. */
  physio: PhysioState;
  quorumOn: boolean;
  revivalLeft: number;
  lysogenic: boolean;
  infection: Infection | null;
  /** Shared kick when a piece of film leaves the wall. */
  aggregate: number;
  /** Budget, reserves and expression. Not a second genome. */
  phys: CellPhys;
};

type Mote = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  e: number;
  life: number;
};

export type Spore = Mote & {
  age: number;
  hatch: number;
  genome: Genome;
  origin: Genome;
  lineage: number;
  generation: number;
  banked: boolean;
  carbon: number;
  n: number;
  p: number;
  genes?: PackedGenome;
};

type Toxin = {
  x: number;
  y: number;
  r: number;
  power: number;
  life: number;
  max: number;
};

type Spark = {
  x: number;
  y: number;
  hue: number;
  life: number;
  max: number;
};

export type HgtKind = "transform" | "conjugate" | "transduce" | "vesicle" | "parasite";

export type ParcelKind = "dna" | "phage" | "vesicle";

export type GeneParcel = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  kind: ParcelKind;
  gene: keyof Genome;
  value: number;
  donor: Genome;
  donorLineage: number;
  hue: number;
  /** Functional locus. Hue is not this. */
  locus?: string;
  allele?: number;
};

export type Pilus = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  max: number;
  hue: number;
};

export type HgtView = Record<HgtKind, number> & {
  dna: number;
  phage: number;
  vesicles: number;
};

type Lineage = {
  id: number;
  name: string;
  hue: number;
  proto: Genome;
  peak: number;
  alive: number;
  generation: number;
  extinct: boolean;
  parent: number | null;
  born: number;
  births: number;
  deaths: number;
  anchor?: PackedGenome;
  extinctAt: number;
  extinctCause: string;
  lastDeath: string;
};

export type PedigreeNode = {
  id: number;
  name: string;
  hue: number;
  role: Role;
  alive: number;
  extinct: boolean;
  depth: number;
  kind: "ancestor" | "focus" | "sibling" | "child";
};

export type HistSample = Record<Role, number>;

export type FieldView =
  | "oxygen"
  | "co2"
  | "ph"
  | "doc"
  | "nutrient"
  | "flow"
  | "eps"
  | "signal"
  | "phage"
  | "temp"
  | "evap"
  | "tension"
  | "deposit";
export type SimMode = "sandbox" | "laboratory";
export type ExchangeMode = "open" | "closed";

export type MediumView = {
  temperatureC: number;
  pH: number;
  oxygen: number;
  co2: number;
  doc: number;
  nitrogen: number;
  phosphorus: number;
  volumeUl: number;
  osmolarity: number;
  biomassPg: number;
  birthRate: number;
  deathRate: number;
  respirationRate: number;
  photosynthesisRate: number;
};

export type SimEvent = { time: number; type: string; detail: string };

export type WorldEvent = { id: number; text: string };

export type TraitView = { key: string; label: string; value: number };

export type EcologyView = {
  totalBiomass: number;
  richness: number;
  lineageCount: number;
  shannon: number;
  simpson: number;
  evenness: number;
  production: number;
  respiration: number;
  predation: number;
  decomposition: number;
  trophic: Record<"phototroph" | "heterotroph" | "predator" | "decomposer" | "parasite" | "detritus", number>;
  attached: number;
  zones: { water: number; surface: number; substrate: number };
  populations: Population[];
  aggregates: { lineageId: number; members: number; biomass: number; x: number; y: number }[];
  edges: { from: number; to: number; kind: string }[];
};

export type GeneticsView = {
  diversity: number;
  heterozygosity: number;
  effectiveN: number;
  migrations: number;
  tracked: number;
  oxygenAffinity: number;
  genomeSize: number;
  extinct: number;
  dormantLines: number;
};

export type PhysicsView = {
  phase: DropletPhase;
  phaseLabel: string;
  contactAngle: number;
  tension: number;
  surfaceC: number;
  bulkC: number;
  substrateC: number;
  humidity: number;
  lossUlPerSec: number;
  waterGap: number;
  incline: number;
  substrate: SubstrateId;
  drying: boolean;
};

export type Snapshot = {
  time: number;
  day: number;
  paused: boolean;
  speed: number;
  temp: number;
  mutation: number;
  chemistry: number;
  volume: number;
  lightPower: number;
  orbit: boolean;
  season: SeasonId;
  weather: WeatherId;
  exposure: number;
  mineralRich: number;
  organic: number;
  salt: number;
  silt: number;
  influx: number;
  flood: number;
  sediment: number;
  counts: HistSample & {
    total: number;
    motes: number;
    detritus: number;
    plankton: number;
    nectar: number;
    spores: number;
  };
  species: number;
  maxGeneration: number;
  lineages: {
    id: number;
    name: string;
    count: number;
    hue: number;
    generation: number;
    role: Role;
    parentName: string | null;
  }[];
  pedigree: PedigreeNode[];
  events: WorldEvent[];
  history: HistSample[];
  highlightLineage: number | null;
  mateId: number | null;
  hgt: HgtView;
  medium: MediumView;
  mode: SimMode;
  exchange: ExchangeMode;
  fieldView: FieldView | null;
  journal: SimEvent[];
  ecology: EcologyView;
  genetics: GeneticsView;
  microbial: MicrobialView;
  physics: PhysicsView;
  pace: PaceView;
  selected: null | {
    id: number;
    name: string;
    lineageId: number;
    generation: number;
    age: number;
    energy: number;
    minerals: number;
    children: number;
    hue: number;
    role: Role;
    favored: boolean;
    dormant: boolean;
    behaviors: string[];
    traits: TraitView[];
    ancestry: string;
    physiology: PhysiologyCard;
  };
};

const GENE_KEYS: (keyof Genome)[] = [
  "photo",
  "graze",
  "hunt",
  "scavenge",
  "filter",
  "sip",
  "venom",
  "school",
  "spore",
  "latch",
  "speed",
  "sense",
  "size",
  "armor",
  "life",
  "mutate",
];

const GENE_DEFAULT: Genome = {
  photo: 0.08,
  graze: 0.08,
  hunt: 0.06,
  scavenge: 0.06,
  filter: 0.06,
  sip: 0.05,
  venom: 0.04,
  school: 0.1,
  spore: 0.08,
  latch: 0.04,
  speed: 0.45,
  sense: 0.5,
  size: 0.4,
  armor: 0.16,
  life: 0.5,
  mutate: 0.42,
  hue: 90,
};

function finishGenome(g: Partial<Genome>): Genome {
  const n = { ...GENE_DEFAULT };
  for (const k of GENE_KEYS) {
    const v = g[k];
    if (typeof v === "number" && Number.isFinite(v)) n[k] = clamp(v, 0, 1);
  }
  if (typeof g.hue === "number" && Number.isFinite(g.hue)) n.hue = ((g.hue % 360) + 360) % 360;
  return n;
}

export const PRESETS: Record<string, Genome> = {
  algae: finishGenome({
    photo: 0.92,
    graze: 0.05,
    hunt: 0.03,
    scavenge: 0.04,
    speed: 0.28,
    sense: 0.42,
    size: 0.34,
    armor: 0.08,
    life: 0.62,
    mutate: 0.42,
    hue: 92,
  }),
  spore: finishGenome({
    photo: 0.78,
    spore: 0.92,
    speed: 0.22,
    sense: 0.36,
    size: 0.4,
    armor: 0.12,
    life: 0.7,
    mutate: 0.66,
    sip: 0.12,
    hue: 128,
  }),
  grazer: finishGenome({
    photo: 0.04,
    graze: 0.88,
    hunt: 0.12,
    scavenge: 0.1,
    speed: 0.62,
    sense: 0.7,
    size: 0.5,
    armor: 0.18,
    life: 0.48,
    mutate: 0.46,
    hue: 36,
  }),
  school: finishGenome({
    photo: 0.03,
    graze: 0.84,
    school: 0.94,
    speed: 0.88,
    sense: 0.64,
    size: 0.26,
    armor: 0.06,
    life: 0.4,
    mutate: 0.5,
    hue: 46,
  }),
  filter: finishGenome({
    photo: 0.05,
    graze: 0.16,
    filter: 0.92,
    scavenge: 0.22,
    speed: 0.4,
    sense: 0.58,
    size: 0.46,
    armor: 0.22,
    life: 0.56,
    mutate: 0.4,
    hue: 188,
  }),
  sip: finishGenome({
    photo: 0.08,
    sip: 0.9,
    speed: 0.6,
    sense: 0.74,
    size: 0.3,
    armor: 0.08,
    life: 0.46,
    mutate: 0.44,
    school: 0.2,
    hue: 326,
  }),
  symbiont: finishGenome({
    photo: 0.4,
    sip: 0.82,
    school: 0.28,
    speed: 0.36,
    sense: 0.6,
    size: 0.32,
    armor: 0.14,
    life: 0.58,
    mutate: 0.4,
    hue: 156,
  }),
  scavenger: finishGenome({
    photo: 0.04,
    graze: 0.12,
    hunt: 0.08,
    scavenge: 0.9,
    speed: 0.36,
    sense: 0.6,
    size: 0.48,
    armor: 0.42,
    life: 0.7,
    mutate: 0.38,
    filter: 0.16,
    hue: 272,
  }),
  hunter: finishGenome({
    photo: 0.02,
    graze: 0.08,
    hunt: 0.9,
    scavenge: 0.12,
    speed: 0.78,
    sense: 0.84,
    size: 0.66,
    armor: 0.32,
    life: 0.4,
    mutate: 0.34,
    hue: 352,
  }),
  ambush: finishGenome({
    photo: 0.02,
    hunt: 0.9,
    speed: 0.2,
    sense: 0.88,
    size: 0.58,
    armor: 0.7,
    life: 0.5,
    mutate: 0.28,
    scavenge: 0.1,
    hue: 12,
  }),
  jelly: finishGenome({
    photo: 0.04,
    hunt: 0.46,
    venom: 0.94,
    speed: 0.26,
    sense: 0.7,
    size: 0.5,
    armor: 0.2,
    life: 0.6,
    mutate: 0.36,
    filter: 0.36,
    hue: 168,
  }),
  parasite: finishGenome({
    photo: 0.02,
    hunt: 0.08,
    latch: 0.94,
    speed: 0.64,
    sense: 0.78,
    size: 0.18,
    armor: 0.1,
    life: 0.68,
    mutate: 0.58,
    hue: 24,
  }),
  omnivore: finishGenome({
    photo: 0.26,
    graze: 0.5,
    hunt: 0.4,
    scavenge: 0.34,
    filter: 0.24,
    sip: 0.2,
    school: 0.3,
    speed: 0.55,
    sense: 0.62,
    size: 0.46,
    armor: 0.24,
    life: 0.5,
    mutate: 0.64,
    spore: 0.16,
    hue: 18,
  }),
};

const ROOTS = [
  "Люмен",
  "Нить",
  "Око",
  "Жало",
  "Тина",
  "Спора",
  "Янтарь",
  "Рябь",
  "Клык",
  "Мох",
  "Искра",
  "Пыль",
  "Вихрь",
  "Соль",
  "Жемчуг",
  "Тень",
  "Хлор",
  "Пузырь",
  "Игла",
  "Кора",
  "Сито",
  "Колокол",
  "Рой",
  "Крюк",
  "Нектар",
  "Веер",
  "Циста",
  "Плёнка",
  "Шёлк",
  "Глоток",
];

const TRAITS: { key: keyof Genome; label: string }[] = [
  { key: "photo", label: "Свет" },
  { key: "graze", label: "Выпас" },
  { key: "hunt", label: "Охота" },
  { key: "scavenge", label: "Падаль" },
  { key: "filter", label: "Сито" },
  { key: "sip", label: "Нектар" },
  { key: "venom", label: "Яд" },
  { key: "school", label: "Стая" },
  { key: "spore", label: "Споры" },
  { key: "latch", label: "Крюк" },
  { key: "speed", label: "Скорость" },
  { key: "sense", label: "Чутьё" },
  { key: "size", label: "Размер" },
  { key: "armor", label: "Броня" },
  { key: "life", label: "Долголетие" },
  { key: "mutate", label: "Изменчивость" },
];

export const ROLE_LABEL: Record<Role, string> = {
  photo: "световой",
  graze: "пастух",
  hunt: "охотник",
  scavenge: "падальщик",
  filter: "фильтратор",
  sip: "сосун",
  latch: "паразит",
  venom: "медуза",
};

export const ROLE_KEYS: Role[] = ["photo", "graze", "hunt", "scavenge", "filter", "sip", "latch", "venom"];

function nearestSpeed(n: number | undefined): SimSpeed {
  if (n === 3) return 5;
  if (n === 8) return 10;
  for (const speed of SPEEDS) if (speed === n) return speed;
  return 1;
}

function seasonOf(time: number): SeasonId {
  const day = Math.floor(time / 48);
  return SEASON_ORDER[Math.floor(day / SEASON_DAYS) % SEASON_ORDER.length] ?? "spring";
}

function clamp(v: number, a: number, b: number) {
  if (!Number.isFinite(v)) return (a + b) * 0.5;
  return v < a ? a : v > b ? b : v;
}

function columnMeanOf(field: { nx: number; ny: number; nz: number; get(i: number, j: number, k: number): number }) {
  const out = new Float64Array(field.nx * field.ny);
  for (let j = 0; j < field.ny; j++) {
    for (let i = 0; i < field.nx; i++) {
      let s = 0;
      for (let k = 0; k < field.nz; k++) s += field.get(i, j, k);
      out[i + field.nx * j] = s / field.nz;
    }
  }
  return out;
}

function freshPhysio() {
  return {
    physio: "active" as PhysioState,
    quorumOn: false,
    revivalLeft: 0,
    lysogenic: false,
    infection: null as Infection | null,
    aggregate: 0,
    phys: defaultPhys(),
  };
}

function radiusOf(size: number) {
  return 4.6 + size * 12;
}

const INITIAL_RESERVE_FRACTION = 0.2;

function bodyStores(biomass: number) {
  const structuralC = poolCarbon(biomass);
  const reserveC = structuralC * INITIAL_RESERVE_FRACTION;
  return {
    structuralC,
    structuralN: structuralC * 0.16,
    structuralP: structuralC * 0.03,
    reduced: reserveC,
    reducedN: reserveC * 0.16,
    reducedP: reserveC * 0.03,
    hypoxia: 0,
    osmoticHurt: 0,
    heatHurt: 0,
    phHurt: 0,
    toxinStress: 0,
    nutrientStress: 0,
    wound: 0,
    phase: "active" as const,
  };
}

function emptyHist(): HistSample {
  return { photo: 0, graze: 0, hunt: 0, scavenge: 0, filter: 0, sip: 0, latch: 0, venom: 0 };
}

export function roleOf(g: Pick<Genome, Role>): Role {
  let best: Role = "photo";
  let s = g.photo;
  for (const key of ROLE_KEYS) {
    if (key !== "photo" && g[key] > s) {
      best = key;
      s = g[key];
    }
  }
  return best;
}

function cloneGenome(g: Genome): Genome {
  return { ...g };
}

export function genomeDistance(a: Genome, b: Genome) {
  let s = 0;
  for (const k of GENE_KEYS) {
    const d = a[k] - b[k];
    s += d * d;
  }
  return Math.sqrt(s);
}

function emptyHgt(): Record<HgtKind, number> {
  return { transform: 0, conjugate: 0, transduce: 0, vesicle: 0, parasite: 0 };
}

function traitLabel(key: keyof Genome) {
  for (const t of TRAITS) if (t.key === key) return t.label.toLowerCase();
  return "ген";
}

function pickFragment(g: Genome): keyof Genome {
  if (simRandom() < 0.38) return GENE_KEYS[Math.floor(simRandom() * GENE_KEYS.length)]!;
  let best: keyof Genome = "photo";
  let score = -1;
  for (const k of GENE_KEYS) {
    if (g[k] > score) {
      score = g[k];
      best = k;
    }
  }
  return best;
}

function surplusGene(donor: Genome, recip: Genome, bias: { armor: number; photo: number }): keyof Genome | null {
  let best: keyof Genome | null = null;
  let score = 0.12;
  for (const k of GENE_KEYS) {
    let s = donor[k] - recip[k];
    if (k === "armor") s += bias.armor;
    if (k === "photo") s += bias.photo;
    if (s > score) {
      score = s;
      best = k;
    }
  }
  return best;
}

function behaviorsOf(o: Organism): string[] {
  const b: string[] = [];
  if (o.school > 0.45) b.push("стая");
  if (o.venom > 0.45) b.push("яд");
  if (o.spore > 0.45) b.push("споры");
  if (o.latch > 0.45) b.push("крюк");
  if (o.filter > 0.45) b.push("сито");
  if (o.sip > 0.45) b.push("сосун");
  if (o.hunt > 0.5 && o.speed < 0.45 && o.armor > 0.35) b.push("засада");
  if (o.dormant) b.push("циста");
  if (o.attached) b.push("на стенке");
  if (o.host >= 0) b.push("на хозяине");
  return b;
}

function asEco(o: Organism): EcoBody {
  return {
    photo: o.photo,
    graze: o.graze,
    hunt: o.hunt,
    scavenge: o.scavenge,
    filter: o.filter,
    sip: o.sip,
    venom: o.venom,
    armor: o.armor,
    latch: o.latch,
    radius: o.radius,
    lineage: o.lineage,
    dormant: o.dormant,
    favored: o.favored,
    host: o.host,
  };
}

function edibility(a: Organism, b: Organism) {
  return biteScore(asEco(a), asEco(b));
}

export class World {
  orgs: Organism[] = [];
  motes: Mote[] = [];
  detritus: Mote[] = [];
  plankton: Mote[] = [];
  nectar: Mote[] = [];
  spores: Spore[] = [];
  toxins: Toxin[] = [];
  puffs: Toxin[] = [];
  sparks: Spark[] = [];
  parcels: GeneParcel[] = [];
  pili: Pilus[] = [];
  light = { x: CX, y: CY - 180 };
  mutation = 1;
  chemistry = -0.12;
  lightPower = 1;
  orbit = true;
  season: SeasonId = "spring";
  weather: WeatherId = "clear";
  exposure = 0.72;
  mineralRich = 0.42;
  organic = 0.24;
  salt = 0.18;
  silt = 0.06;
  influx = 0.05;
  flood = 0;
  sediment = 0.08;
  /** Bulk solute masses (concentration × µL). Volume change does not create or destroy them. */
  private saltMass = 0.18;
  private mineralMass = 0.42;
  private organicMass = 0.24;
  private siltMass = 0.06;
  private geometry: DropletGeometry = geometryFromRadiusScale(1);
  private temperature = new TemperatureField(20);
  private velocityField = new VelocityField();
  private evaporation = new EvaporationModel();
  private substrate: SubstrateId = "glass";
  private contactAngle = CONTACT_ANGLE;
  private incline = 0;
  private inclineAz = 0;
  private dryLock = false;
  private evapBoost = 1;
  private airflow = 0;
  private airflowLeft = 0;
  private windX = 0;
  private windY = 0;
  private lastLossRate = 0;
  private netWaterRate = 0;
  private water: WaterLedger = { initial: 0, input: 0, evaporated: 0, overflow: 0 };
  chemicals = new ChemicalEnvironment();
  /** Biofilm, signals, phages and dormancy. The droplet still owns the fields. */
  readonly microbes = new MicrobialProcesses();
  private microClock: Record<string, number> = {};
  mode: SimMode = "sandbox";
  exchange: ExchangeMode = "open";
  /** Population rescue and free plankton trickle. Off in laboratory mode. */
  simulationAssist = true;
  /** Experiment lock. Weather, immigration and climate drift stay off. Sandbox never sets this. */
  protocolLock = false;
  /** Canvas keeps painting but does not advance time while an experiment owns the step. */
  experimentHold = false;
  private labEvaporate = false;
  private labHumidity: number | null = null;
  private birthCap = HARD_CAP;
  private labLog: SimEvent[] = [];
  fieldView: FieldView | null = null;
  flux = { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 };
  readonly rng: Rng;
  /** Mean of the oxygen field, 0–1. Feeds carrying capacity, not the old metabolic formulas. */
  private oxygenMean = 0.72;
  private mineralMoteOrigin: ResourceOrigin = "closed-cycle";
  private seepOrigin: ResourceOrigin = "open-input";
  private journal: SimEvent[] = [];
  private photoSum = 0;
  private respSum = 0;
  private birthSum = 0;
  private deathSum = 0;
  private predationSum = 0;
  private decompSum = 0;
  private predationRate = 0;
  private decompositionRate = 0;
  private mutationLog: MutationEvent[] = [];
  /** Temporary pH shock. Climate relaxes it. */
  private alkalinityBias = 0;
  private rateClock = 0;
  private rates = { birth: 0, death: 0, photo: 0, resp: 0 };
  private lastDeathNote = -20;
  private weatherLeft = 90;
  private outsideAcc = 0;
  private skyHold = { light: 0, temp: 0, chem: 0, vol: 0 };
  private lastVolume = 1;
  private snowBank = 0;
  private bioAcc = 0;
  private floodMark: "none" | "rise" | "full" | "ebb" = "none";
  private arriveClock = -30;
  private mineralUse = 0;
  private organicUse = 0;
  private exudate = 0;
  private shade = new Map<number, number>();
  private lastFace = -40;
  private lastHatch = -40;
  speed: SimSpeed = 1;
  paused = false;
  time = 0;
  selectedId: number | null = null;
  mateId: number | null = null;
  highlightLineage: number | null = null;
  /** Legacy metabolic factor. Physical temperature is temperatureC. */
  get temp() {
    return legacyTempFromC(this.temperature.celsius);
  }
  set temp(v: number) {
    const next = temperatureCFromLegacy(v);
    const jump = Math.abs(next - this.temperature.celsius);
    this.temperature.celsius = next;
    if (jump > 1.5) {
      this.temperature.surfaceC = next;
      this.temperature.substrateC = next;
    }
  }
  get temperatureC() {
    return this.temperature.celsius;
  }
  /** Radius scale. Physical volume is geometry.volumeUl (cubic in this scale). */
  get volume() {
    return this.geometry.radiusScale;
  }
  set volume(scale: number) {
    this.adoptVolume(scale, true);
  }
  /** `conserve` keeps solute mass, so a smaller drop is saltier. */
  adoptVolume(scale: number, conserve: boolean) {
    const theta = this.contactAngle || CONTACT_ANGLE;
    const next = geometryFromRadiusScale(clamp(scale, VOL_MIN, DROP_RADIUS_MAX), theta);
    this.commitGeometry(next, conserve, 0);
  }

  private commitGeometry(next: DropletGeometry, conserve: boolean, evaporatedUl: number, overflowUl = 0) {
    const before = this.geometry.volumeUl;
    if (conserve) this.rememberSolutes();
    let g = next;
    if (g.radiusScale < VOL_MIN || g.radiusScale > DROP_RADIUS_MAX) {
      g = geometryFromRadiusScale(clamp(g.radiusScale, VOL_MIN, DROP_RADIUS_MAX), g.contactAngle);
    }
    this.geometry = g;
    this.contactAngle = g.contactAngle;
    if (conserve) {
      this.projectSolutes();
      const after = this.geometry.volumeUl;
      if (before > 1e-8 && after > 1e-8 && Math.abs(after - before) / before > 1e-8) {
        this.chemicals.scaleDissolved(before / after);
      }
    } else this.rememberSolutes();
    this.noteWater(before, this.geometry.volumeUl, evaporatedUl, overflowUl);
  }

  private noteWater(before: number, after: number, evaporatedUl: number, overflowUl = 0) {
    const evap = Math.max(0, evaporatedUl);
    const over = Math.max(0, overflowUl);
    this.water.evaporated += evap;
    this.water.overflow += over;
    const other = after - before + evap + over;
    if (other >= 0) this.water.input += other;
    else this.water.overflow += -other;
  }

  private resetWaterBook() {
    this.water = { initial: this.geometry.volumeUl, input: 0, evaporated: 0, overflow: 0 };
  }
  get droplet(): DropletGeometry {
    return this.geometry;
  }

  private lineages = new Map<number, Lineage>();
  private phylogeny: {
    lineageId: number;
    parentLineageId: number | null;
    generation: number;
    name: string;
    extinct: boolean;
    extinctCause: string;
  }[] = [];
  private events: WorldEvent[] = [];
  private history: HistSample[] = [];
  private nextOrg = 1;
  private nextLineage = 1;
  private nameSerial = 1;
  private eventSeq = 1;
  private lastSpec = -20;
  private lastCross = -20;
  private lastHgt = -20;
  private hgtCounts = emptyHgt();
  private hgtClock: Record<HgtKind, number> = {
    transform: -30,
    conjugate: -30,
    transduce: -30,
    vesicle: -30,
    parasite: -30,
  };
  private mineralAcc = 0;
  private sampleAcc = 0;
  private stirPower = 0;
  private spatial = new UniformGrid<Organism>(CELL);
  private near: Organism[] = [];
  private pending: Organism[] = [];
  private moteMap = new Map<number, Mote[]>();
  private detMap = new Map<number, Mote[]>();
  private planMap = new Map<number, Mote[]>();
  private necMap = new Map<number, Mote[]>();
  private foodPool: Mote[][] = [];
  private foodPoolN = 0;
  private mated = new Set<number>();
  private bloomed = false;
  private planRescue = 0;
  private producers = 0;
  private latchers = 0;
  private venoms = 0;
  private headcount = 0;
  private rescueAcc = 0;
  private occupied = new Set<number>();
  /** Sandbox may leave full. Laboratory forces full inside setPerformanceMode. */
  performanceMode: PerformanceMode = "full";
  readonly meter = new StepMeter();

  constructor(seed = 1) {
    this.rng = new Rng(seed);
    bindSimRng(this.rng);
    this.genesis();
  }

  membraneRadius(a: number) {
    const t = this.time;
    const wobble =
      Math.sin(a * 3 + t * 0.65) * 0.028 +
      Math.sin(a * 5 - t * 0.42) * 0.016 +
      Math.sin(a * 2 + t * 0.22) * 0.02;
    return BASE_R * this.volume * (1 + wobble);
  }

  contains(x: number, y: number, margin: number) {
    const dx = x - CX;
    const dy = y - CY;
    const d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    return d <= this.membraneRadius(a) - margin;
  }

  genesis() {
    bindSimRng(this.rng);
    this.orgs = [];
    this.motes = [];
    this.detritus = [];
    this.plankton = [];
    this.nectar = [];
    this.spores = [];
    this.toxins = [];
    this.puffs = [];
    this.sparks = [];
    this.parcels = [];
    this.pili = [];
    this.pending = [];
    this.lineages.clear();
    this.events = [];
    this.history = [];
    this.time = 0;
    this.nextOrg = 1;
    this.nextLineage = 1;
    this.nameSerial = 1;
    this.eventSeq = 1;
    this.temp = 1;
    this.mutation = 1;
    this.chemistry = -0.12;
    this.substrate = "glass";
    this.contactAngle = CONTACT_ANGLE;
    this.incline = 0;
    this.inclineAz = 0;
    this.dryLock = false;
    this.evapBoost = 1;
    this.labEvaporate = false;
    this.labHumidity = null;
    this.protocolLock = false;
    this.experimentHold = false;
    this.birthCap = HARD_CAP;
    this.labLog = [];
    this.airflow = 0;
    this.airflowLeft = 0;
    this.windX = 0;
    this.windY = 0;
    this.lastLossRate = 0;
    this.netWaterRate = 0;
    this.volume = 1;
    this.lightPower = 1;
    this.orbit = true;
    this.season = "spring";
    this.weather = "clear";
    this.exposure = 0.72;
    this.mineralRich = 0.42;
    this.organic = 0.24;
    this.salt = 0.18;
    this.silt = 0.06;
    this.influx = 0.05;
    this.flood = 0;
    this.sediment = 0.08;
    this.weatherLeft = 75 + simRandom() * 40;
    this.outsideAcc = 0;
    this.skyHold = { light: 0, temp: 0, chem: 0, vol: 0 };
    this.lastVolume = 1;
    this.snowBank = 0;
    this.bioAcc = 0;
    this.floodMark = "none";
    this.arriveClock = -30;
    this.mineralUse = 0;
    this.organicUse = 0;
    this.exudate = 0;
    this.shade.clear();
    this.lastFace = -40;
    this.lastHatch = -40;
    this.speed = 1;
    this.paused = false;
    this.selectedId = null;
    this.mateId = null;
    this.highlightLineage = null;
    this.mineralAcc = 0;
    this.sampleAcc = 0;
    this.lastSpec = -20;
    this.lastCross = -20;
    this.lastHgt = -20;
    this.hgtCounts = emptyHgt();
    this.hgtClock = { transform: -30, conjugate: -30, transduce: -30, vesicle: -30, parasite: -30 };
    this.stirPower = 0;
    this.bloomed = false;
    this.planRescue = 0;
    this.rescueAcc = 0;
    this.light = { x: CX, y: CY - BASE_R * 0.55 };

    this.sowLine(PRESETS.algae, 14, 0.08);
    this.sowLine(PRESETS.spore, 4, 0.07);
    this.sowLine(PRESETS.grazer, 5, 0.08);
    this.sowLine(PRESETS.school, 6, 0.07);
    this.sowLine(PRESETS.filter, 5, 0.07);
    this.sowLine(PRESETS.sip, 3, 0.06);
    this.sowLine(PRESETS.symbiont, 3, 0.06);
    this.sowLine(PRESETS.scavenger, 3, 0.06);
    this.sowLine(PRESETS.jelly, 3, 0.05);
    this.sowLine(PRESETS.parasite, 2, 0.04);

    for (let i = 0; i < 78; i++) {
      const p = this.randomPoint(18);
      this.motes.push({ x: p.x, y: p.y, vx: 0, vy: 0, e: 8, life: 999 });
    }
    for (let i = 0; i < 18; i++) {
      const p = this.randomPoint(20);
      this.detritus.push({
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        e: 10 + simRandom() * 6,
        life: 14 + simRandom() * 16,
      });
    }
    this.seedPlankton(52);
    for (let i = 0; i < 10; i++) this.dropNectarNearLight();
    this.tickLight();
    this.recount();
    this.sampleAcc = 100;
    this.sample(0);
    this.rememberSolutes();
    this.chemicals.syncSolids(this.salt);
    this.microbes.clear();
    const anchors = this.orgs.filter((o) => !o.dead).map((o) => ({ x: o.x, y: o.y, lineage: o.lineage, armor: o.armor }));
    this.microbes.seed(12, { next: () => simRandom(), gauss: () => simGauss() }, anchors);
    this.resetWaterBook();
    this.markBooks();
    this.pushEvent("Капля зародилась. В воде планктон, нектар и споры");
    this.pushEvent("Снаружи: весна, ясно");
  }

  reset() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(SAVE_KEY_V1);
    } catch {
      /* ignore */
    }
    this.genesis();
  }

  togglePause() {
    this.paused = !this.paused;
  }

  setSpeed(speed: SimSpeed) {
    this.speed = speed;
    this.paused = false;
  }

  stir() {
    this.stirPower = 150;
    for (const o of this.orgs) {
      o.vx += (simRandom() - 0.5) * 80;
      o.vy += (simRandom() - 0.5) * 80;
      if (o.host >= 0 && simRandom() < 0.65) o.host = -1;
    }
  }

  moveLight(x: number, y: number) {
    const dx = x - CX;
    const dy = y - CY;
    const d = Math.hypot(dx, dy) || 1;
    const a = Math.atan2(dy, dx);
    const max = this.membraneRadius(a) - 16;
    const k = d > max ? max / d : 1;
    this.light.x = CX + dx * k;
    this.light.y = CY + dy * k;
    this.orbit = false;
  }

  dropNutrients(x: number, y: number) {
    for (let i = 0; i < 3; i++) {
      const px = x + (simRandom() - 0.5) * 28;
      const py = y + (simRandom() - 0.5) * 28;
      if (!this.contains(px, py, 10)) continue;
      if (this.motes.length >= MAX_MOTES) this.motes.shift();
      this.motes.push({ x: px, y: py, vx: (simRandom() - 0.5) * 20, vy: (simRandom() - 0.5) * 20, e: 9, life: 999 });
    }
  }

  dropToxin(x: number, y: number) {
    if (!this.contains(x, y, 8)) return;
    if (this.toxins.length > 0) {
      const last = this.toxins[this.toxins.length - 1]!;
      if (Math.hypot(last.x - x, last.y - y) < 24 && last.life > last.max - 0.4) return;
    }
    if (this.toxins.length >= 7) this.toxins.shift();
    this.toxins.push({ x, y, r: 78, power: 16, life: 7.5, max: 7.5 });
  }

  private inoculate(preset: Genome, amp: number): { traits: Genome; genes: PackedGenome } {
    const born = mutateGenes(encodeTraits(preset), amp, this.geneRng(), 0);
    const ph = realize(born.genome, NEUTRAL);
    return { traits: this.traitsFromPhenotype(preset, ph), genes: born.genome };
  }

  sow(preset: Genome, x: number, y: number) {
    if (!this.contains(x, y, 12) || this.living() >= this.birthCap) return;
    const born = this.inoculate(preset, 0.05);
    const id = this.foundLineage(born.traits, 1, true, null, born.genes);
    const o = this.makeOrg(born.traits, id, 1, born.genes);
    o.x = x;
    o.y = y;
    o.energy = 34;
    o.minerals = 0.85;
    this.contain(o);
    this.orgs.push(o);
    this.chemicals.books.carbonIn += o.structuralC + o.reduced;
    this.chemicals.books.nitrogenIn += o.structuralN + o.reducedN;
    this.chemicals.books.phosphorusIn += o.structuralP + o.reducedP;
    this.burst(o.x, o.y, o.hue);
    this.recount();
  }

  selectAt(x: number, y: number) {
    const hit = this.nearestOrg(x, y, 22);
    this.selectedId = hit ? hit.id : null;
  }

  crossAt(x: number, y: number) {
    const hit = this.nearestOrg(x, y, 26);
    if (!hit || hit.dead) return;
    const first = this.find(this.mateId);
    if (!first || first.id === hit.id) {
      if (hit.dormant) {
        this.pushEvent("Циста не скрещивается");
        return;
      }
      this.mateId = hit.id;
      this.selectedId = hit.id;
      this.burst(hit.x, hit.y, 326);
      return;
    }
    this.forceCross(first, hit);
  }

  private forceCross(a: Organism, b: Organism) {
    if (a.dormant || b.dormant) {
      this.pushEvent("Циста не скрещивается");
      return;
    }
    if (this.living() >= this.birthCap) {
      this.pushEvent("Слишком тесно — гибрид не поместился");
      return;
    }
    const born = this.inherit(a, b, Math.max(0.02, this.mutAmp(a) * 0.4));
    const child = this.placeChild(a, born.traits, Math.max(a.generation, b.generation) + 1, Math.max(16, (a.energy + b.energy) * 0.28), born.genes);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (this.contains(mx, my, child.radius + 4)) {
      child.x = mx;
      child.y = my;
      child.vx = (simRandom() - 0.5) * 10;
      child.vy = (simRandom() - 0.5) * 10;
    }
    a.energy = Math.max(8, a.energy * 0.62);
    b.energy = Math.max(8, b.energy * 0.62);
    a.children++;
    b.children++;
    const nearer = geneticDistance(child.genes, a.genes) <= geneticDistance(child.genes, b.genes) ? a : b;
    this.reline(child, nearer, true);
    this.markBirth(child.lineage);
    this.orgs.push(child);
    this.recount();
    const na = this.lineages.get(a.lineage)?.name ?? "род";
    const nb = this.lineages.get(b.lineage)?.name ?? "род";
    this.pushEvent(a.lineage === b.lineage ? `Скрещивание внутри ${na}` : `Скрещивание: ${na} × ${nb}`);
    this.lastCross = this.time;
    if (this.pili.length > 18) this.pili.shift();
    this.pili.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, life: 1.15, max: 1.15, hue: child.hue });
    this.burst(child.x, child.y, child.hue);
    this.mateId = null;
    this.selectedId = child.id;
  }

  favorAt(x: number, y: number) {
    const hit = this.nearestOrg(x, y, 22);
    if (!hit) return;
    hit.favored = !hit.favored;
    this.selectedId = hit.id;
    if (hit.favored) this.burst(hit.x, hit.y, 78);
  }

  feedSelected() {
    const o = this.find(this.selectedId);
    if (!o) return;
    o.energy = Math.min(88, o.energy + 30);
    o.minerals = 1;
    o.dormant = false;
    this.burst(o.x, o.y, o.hue);
  }

  splitSelected() {
    const o = this.find(this.selectedId);
    if (!o || this.living() >= this.birthCap) return;
    o.energy = Math.max(o.energy, 36);
    const child = this.birthFrom(o);
    if (child) {
      this.orgs.push(child);
      this.recount();
    }
  }

  shedSelected() {
    const o = this.find(this.selectedId);
    if (!o) return;
    this.spawnParcel(o, "dna", 14, 0.55);
    this.spawnParcel(o, "vesicle", 11, 0.65);
    o.energy = Math.max(4, o.energy - 2.5);
    this.burst(o.x, o.y, 190);
  }

  mutateSelected() {
    const o = this.find(this.selectedId);
    if (!o) return;
    this.ensureGenes(o);
    const born = mutateGenes(o.genes, 0.32, this.geneRng(), 0.5);
    o.genes = born.genome;
    this.paintPhenotype(o, this.expressionAt(o));
    this.reline(o, o, true);
    this.burst(o.x, o.y, o.hue);
    this.recount();
  }

  removeSelected() {
    const o = this.find(this.selectedId);
    if (!o) return;
    this.kill(o, true);
    this.compact();
    this.recount();
    this.selectedId = null;
  }

  holdSky(key: "light" | "temp" | "chem" | "vol") {
    this.skyHold[key] = 9;
  }

  /** Drop one genome into the community and return its lineage, or -1 if the drop is full. */
  introduce(preset: Genome, x = CX, y = CY - 30): number {
    if (!this.contains(x, y, 12)) {
      x = CX;
      y = CY;
    }
    if (this.living() >= this.birthCap) return -1;
    const born = this.inoculate(preset, 0.04);
    const id = this.foundLineage(born.traits, 1, true, null, born.genes);
    const o = this.makeOrg(born.traits, id, 1, born.genes);
    o.x = x;
    o.y = y;
    o.energy = 36;
    o.minerals = 0.8;
    this.contain(o);
    this.orgs.push(o);
    this.chemicals.books.carbonIn += o.structuralC + o.reduced;
    this.chemicals.books.nitrogenIn += o.structuralN + o.reducedN;
    this.chemicals.books.phosphorusIn += o.structuralP + o.reducedP;
    this.burst(o.x, o.y, o.hue);
    this.note("invasion", `${id}`);
    this.recount();
    return id;
  }

  disturb(kind: DisturbanceKind) {
    if (!DISTURBANCES.includes(kind)) return;
    const vol = Math.max(1e-6, this.geometry.volumeUl);
    if (kind === "oxygenCrash") {
      const before = this.chemicals.oxygen.mean();
      this.chemicals.oxygen.scale(oxygenCrashScale());
      const lost = (before - this.chemicals.oxygen.mean()) * vol;
      if (lost > 0) this.chemicals.books.oxygenOut += lost;
    } else if (kind === "nutrientPulse") {
      const doc = this.chemicals.doc.shiftMean(0.16);
      const nh4 = this.chemicals.ammonium.shiftMean(0.1);
      const p = this.chemicals.phosphate.shiftMean(0.08);
      if (doc > 0) this.chemicals.books.carbonIn += doc * vol;
      if (nh4 > 0) this.chemicals.books.nitrogenIn += nh4 * vol;
      if (p > 0) this.chemicals.books.phosphorusIn += p * vol;
    } else if (kind === "dilution") {
      this.holdSky("vol");
      this.adoptVolume(Math.min(DROP_RADIUS_MAX, this.volume * 1.35), true);
    } else if (kind === "drying") {
      this.holdSky("vol");
      this.adoptVolume(Math.max(VOL_MIN, this.volume * 0.8), true);
    } else if (kind === "rehydration") {
      this.holdSky("vol");
      this.adoptVolume(clamp(Math.max(this.volume, 1.05), VOL_MIN, DROP_RADIUS_MAX), true);
    } else if (kind === "temperatureShock") {
      this.temp = clamp(this.temp + (this.temp > 1 ? -0.32 : 0.32), 0.5, 1.55);
      this.holdSky("temp");
    } else if (kind === "lightChange") {
      this.lightPower = this.lightPower > 0.75 ? 0.28 : 1.2;
      this.holdSky("light");
    } else if (kind === "pHShock") {
      this.chemistry = clamp(this.chemistry + 0.45, -1, 1);
      this.alkalinityBias = -0.55;
      this.holdSky("chem");
      this.chemicals.refreshPH(Math.max(0.2, 1 - this.chemistry * 0.15 + this.alkalinityBias));
    } else if (kind === "salinityShock") {
      this.salt = clamp(this.salt + 0.28, 0, 1);
      this.chemicals.syncSolids(this.salt);
    }
    this.microbes.disrupt(kind, this.orgs, this.chemicals.eps, this.chemicals.doc);
    if (kind === "drying" || kind === "dilution" || kind === "salinityShock") {
      this.microSay("biofilmDetached", "Плёнку сорвало. Клетки снова в воде");
    }
    this.note("disturbance", kind);
  }

  setMode(mode: SimMode) {
    this.mode = mode;
    if (mode === "laboratory") {
      this.exchange = "closed";
      this.simulationAssist = false;
      this.flux = { gasExchange: false, rainInput: 0, dustInput: 0, nutrientInput: 0, organismInput: 0 };
      this.performanceMode = "full";
    } else {
      this.exchange = "open";
      this.simulationAssist = true;
      this.flux = { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 };
      this.setProtocolLock(false);
    }
    this.markBooks();
  }

  /** Fast and balanced change the clock. A laboratory run cannot ask for that. */
  setPerformanceMode(mode: PerformanceMode) {
    this.performanceMode = lockedMode(this.mode, mode);
  }

  noteFrame(frameMs: number, steps: number) {
    this.meter.noteFrame(frameMs, steps);
  }

  /**
   * Place many copies for a timing run. The sandbox cap is not raised
   * unless this is called, and the scientific fingerprint never calls it.
   */
  benchFill(count: number) {
    const n = Math.max(0, Math.floor(count));
    if (n <= 0) return;
    this.birthCap = Math.max(this.birthCap, n);
    const id = this.foundLineage(PRESETS.algae, 1, false, null);
    for (let i = 0; i < n && this.living() < this.birthCap; i++) this.seed(PRESETS.algae, id, 1, 0);
  }

  /** Freeze climate noise for a reproducible run. Does not by itself change the pond. */
  setProtocolLock(on: boolean) {
    this.protocolLock = on;
    this.experimentHold = on;
    if (on) {
      this.skyHold.light = 1e6;
      this.skyHold.temp = 1e6;
      this.skyHold.chem = 1e6;
      this.skyHold.vol = 1e6;
    }
  }

  /** Same genesis as `new World(seed)`. */
  reseed(seed: number) {
    this.rng.state = new Rng(seed).state;
    this.genesis();
  }

  setBirthCap(n: number) {
    if (!Number.isFinite(n)) return;
    this.birthCap = Math.max(40, Math.min(1200, Math.floor(n)));
  }

  /**
   * Apply a declared laboratory setup. Order is fixed: climate, chemistry, isolation,
   * populations, phages, then the books are marked so the run starts from this state.
   */
  applyLabControls(c: LabControls) {
    if (typeof c.birthCap === "number") this.setBirthCap(c.birthCap);
    if (typeof c.temperatureC === "number" && Number.isFinite(c.temperatureC)) {
      const t = clamp(c.temperatureC, 0, 45);
      this.temp = legacyTempFromC(t);
      this.temperature.surfaceC = t;
      this.temperature.substrateC = t;
      this.temperature.airC = t;
    }
    if (c.humidity === null) this.labHumidity = null;
    else if (typeof c.humidity === "number" && Number.isFinite(c.humidity)) this.labHumidity = clamp(c.humidity, 0, 1);
    if (typeof c.evaporate === "boolean") this.labEvaporate = c.evaporate;
    if (typeof c.evapBoost === "number" && Number.isFinite(c.evapBoost)) this.evapBoost = clamp(c.evapBoost, 0, 40);
    if (typeof c.light === "number" && Number.isFinite(c.light)) this.lightPower = clamp(c.light, 0.2, 1.35);
    if (typeof c.orbit === "boolean") this.orbit = c.orbit;
    if (typeof c.mutation === "number" && Number.isFinite(c.mutation)) this.mutation = clamp(c.mutation, 0, 4);
    if (typeof c.contactAngleDeg === "number" && Number.isFinite(c.contactAngleDeg)) {
      this.contactAngle = (clamp(c.contactAngleDeg, 16, 137) * Math.PI) / 180;
    }
    if (c.substrate === "glass" || c.substrate === "plastic" || c.substrate === "metal" || c.substrate === "mineral" || c.substrate === "organic" || c.substrate === "biofilm") {
      this.substrate = c.substrate;
    }
    if (typeof c.volumeUl === "number" && Number.isFinite(c.volumeUl)) {
      const next = geometryFromVolumeUl(Math.max(1e-4, c.volumeUl), this.contactAngle);
      this.commitGeometry(next, true, 0);
    } else if (typeof c.contactAngleDeg === "number" || c.substrate) {
      this.adoptVolume(this.volume, true);
    }
    if (typeof c.salt === "number" && Number.isFinite(c.salt)) {
      this.salt = clamp(c.salt, 0, 1);
      this.chemicals.syncSolids(this.salt);
    }
    if (typeof c.organic === "number" && Number.isFinite(c.organic)) {
      this.organic = clamp(c.organic, 0, 1);
      this.chemicals.doc.scaleToMean(this.organic);
    }
    if (typeof c.mineral === "number" && Number.isFinite(c.mineral)) this.mineralRich = clamp(c.mineral, 0, 1);
    if (typeof c.nitrogen === "number" && Number.isFinite(c.nitrogen)) {
      const n = clamp(c.nitrogen, 0, 1);
      this.chemicals.ammonium.scaleToMean(n * 0.62);
      this.chemicals.nitrate.scaleToMean(n * 0.38);
    }
    if (typeof c.phosphorus === "number" && Number.isFinite(c.phosphorus)) {
      this.chemicals.phosphate.scaleToMean(clamp(c.phosphorus, 0, 1));
    }
    if (typeof c.oxygen === "number" && Number.isFinite(c.oxygen)) this.chemicals.oxygen.scaleToMean(Math.max(0, c.oxygen));
    if (typeof c.co2 === "number" && Number.isFinite(c.co2)) {
      this.chemicals.carbonDioxide.scaleToMean(Math.max(0, c.co2));
      this.chemicals.refreshPH(this.chemicals.alkalinity);
    }
    if (typeof c.airflow === "number" && Number.isFinite(c.airflow)) {
      this.airflow = clamp(c.airflow, 0, 2);
      this.airflowLeft = this.airflow > 0 ? 1e6 : 0;
      this.windX = this.airflow > 0 ? 8 : 0;
      this.windY = 0;
    }
    if (typeof c.incline === "number" && Number.isFinite(c.incline)) this.incline = clamp(c.incline, 0, 0.45);
    if (c.isolate && c.book !== false) {
      this.motes = [];
      this.detritus = [];
      this.plankton = [];
      this.nectar = [];
      this.spores = [];
      this.toxins = [];
      this.puffs = [];
      this.parcels = [];
    }
    if (c.populations && c.populations.length > 0 && c.book !== false) this.replacePopulations(c.populations);
    if (typeof c.phageCount === "number" && Number.isFinite(c.phageCount) && c.book !== false) {
      this.microbes.clear();
      const n = Math.max(0, Math.min(480, Math.floor(c.phageCount)));
      if (n > 0) {
        const anchors = this.orgs.filter((o) => !o.dead).map((o) => ({ x: o.x, y: o.y, lineage: o.lineage, armor: o.armor }));
        this.microbes.seed(n, { next: () => simRandom(), gauss: () => simGauss() }, anchors);
      }
    }
    this.rememberSolutes();
    if (c.book !== false) {
      this.resetWaterBook();
      this.markBooks();
      this.clearLabLog();
    }
  }

  private replacePopulations(rows: LabPopulation[]) {
    for (const o of this.orgs) {
      if (!o.dead) this.kill(o, false, "starvation");
    }
    this.compact();
    this.recount();
    let requested = 0;
    for (const row of rows) requested += Math.max(0, Math.floor(row.count));
    if (requested > this.birthCap) this.setBirthCap(requested);
    for (const row of rows) {
      const preset = PRESETS[row.preset];
      if (!preset) continue;
      const n = Math.max(0, Math.floor(row.count));
      const id = this.foundLineage(preset, 1, false, null);
      for (let i = 0; i < n && this.living() < this.birthCap; i++) this.seed(preset, id, 1, 0.02);
    }
    this.recount();
  }

  labJournal(): SimEvent[] {
    return this.labLog.slice();
  }

  logLab(type: string, detail: string) {
    this.note(type, detail);
  }

  clearLabLog() {
    this.labLog = [];
  }

  conservation() {
    const stores = this.stores();
    const gap = this.chemicals.audit(this.geometry.volumeUl, stores.c, stores.n, stores.p);
    const books = this.chemicals.books;
    return {
      water: {
        initial: this.water.initial,
        input: this.water.input,
        output: this.water.evaporated,
        overflow: this.water.overflow,
        current: this.geometry.volumeUl,
        residual: this.waterAudit(),
      },
      carbon: { initial: books.carbon0, input: books.carbonIn, output: books.carbonOut, residual: gap.carbon },
      nitrogen: { initial: books.nitrogen0, input: books.nitrogenIn, output: books.nitrogenOut, residual: gap.nitrogen },
      phosphorus: { initial: books.phosphorus0, input: books.phosphorusIn, output: books.phosphorusOut, residual: gap.phosphorus },
      oxygen: { initial: books.oxygen0, input: books.oxygenIn, output: books.oxygenOut, residual: gap.oxygen },
      biomassPg: stores.pg,
    };
  }

  /** Visible numerical failures. Nothing here is repaired. */
  numerics(): string[] {
    const issues: string[] = [];
    const vol = this.geometry.volumeUl;
    if (!Number.isFinite(vol) || vol < 0) issues.push("negative volume");
    const t = this.temperature.celsius;
    if (!Number.isFinite(t) || t < -5 || t > 80) issues.push("unstable temperature");
    const means = [this.chemicals.oxygen.mean(), this.chemicals.doc.mean(), this.chemicals.phosphate.mean(), this.chemicals.carbonDioxide.mean()];
    for (const m of means) {
      if (!Number.isFinite(m)) issues.push("NaN concentration");
      else if (m < -1e-8) issues.push("negative concentration");
    }
    let badV = false;
    let negBio = false;
    for (const o of this.orgs) {
      if (o.dead) continue;
      if ((o.biomass ?? 0) < 0) negBio = true;
      if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.vx) || Math.hypot(o.vx, o.vy) > 8000) badV = true;
    }
    if (negBio) issues.push("negative biomass");
    if (badV) issues.push("unstable velocity");
    if (this.living() > this.birthCap + 80) issues.push("population explosion");
    return [...new Set(issues)];
  }

  setFieldView(view: FieldView | null) {
    this.fieldView = view;
  }

  /** Dry air over the drop. Climate stops topping it up, so water actually leaves. */
  beginDrying() {
    this.dryLock = true;
    this.evapBoost = 8;
    this.weather = "drought";
    this.exposure = Math.max(this.exposure, 0.9);
    this.airflow = 1;
    this.airflowLeft = 80;
    this.skyHold.vol = 0;
    this.microSay("drying", "Сухой воздух забирает воду. Капля сжимается и солонеет");
  }

  /** Fresh water in. Salts thin out. Sleeping cells are not shaken awake. */
  pourFresh(fraction = 0.5) {
    const before = this.geometry.volumeUl;
    const add = before * Math.max(0, fraction);
    const mixed = before + add;
    const tIn = Math.min(this.temperature.airC, this.temperature.celsius);
    if (mixed > 1e-8) {
      this.temperature.celsius = (this.temperature.celsius * before + tIn * add) / mixed;
      this.temperature.surfaceC = (this.temperature.surfaceC * before + tIn * add) / mixed;
    }
    this.dryLock = false;
    this.evapBoost = 1;
    this.stirPower = Math.max(this.stirPower, 36);
    const next = geometryFromVolumeUl(mixed, this.contactAngle);
    this.commitGeometry(next, true, 0);
    this.microSay("rehydration", "В каплю добавили воду. Соли меньше, спящие сами не ожили");
  }

  /** A shove moves water. It does not move cells by hand. */
  nudge(kind: "vibration" | "impact" | "tilt" | "airflow") {
    if (kind === "vibration") this.stirPower = Math.max(this.stirPower, 70);
    else if (kind === "impact") this.stirPower = Math.max(this.stirPower, 150);
    else if (kind === "tilt") {
      this.incline = Math.min(0.45, this.incline + 0.12);
      this.inclineAz = Math.atan2(this.light.y - CY, this.light.x - CX);
    } else {
      this.airflow = 1;
      this.airflowLeft = 24;
      this.windX = 12;
      this.windY = -3;
    }
    this.note("disturbance", kind);
  }

  waterAudit() {
    return waterGap(this.water, this.geometry.volumeUl);
  }

  fieldRaster() {
    if (!this.fieldView || this.fieldView === "flow") return null;
    const nx = this.chemicals.nx;
    const ny = this.chemicals.ny;
    if (this.fieldView === "nutrient") {
      const n = this.chemicals.columnMean("nitrogen");
      const p = this.chemicals.columnMean("phosphorus");
      const values = new Float64Array(n.length);
      for (let i = 0; i < n.length; i++) values[i] = Math.min(n[i] ?? 0, p[i] ?? 0);
      return { nx, ny, values, kind: this.fieldView };
    }
    if (this.fieldView === "eps") return { nx, ny, values: columnMeanOf(this.chemicals.eps), kind: this.fieldView };
    if (this.fieldView === "signal") {
      const a = columnMeanOf(this.chemicals.signalA);
      const b = columnMeanOf(this.chemicals.signalB);
      const c = columnMeanOf(this.chemicals.signalC);
      for (let i = 0; i < a.length; i++) a[i] = (a[i] ?? 0) + (b[i] ?? 0) + (c[i] ?? 0);
      return { nx, ny, values: a, kind: this.fieldView };
    }
    if (this.fieldView === "phage") {
      return {
        nx,
        ny,
        values: this.microbes.density(nx, ny, CX, CY, this.membraneRadius(0)),
        kind: this.fieldView,
      };
    }
    if (this.fieldView === "temp" || this.fieldView === "evap" || this.fieldView === "tension" || this.fieldView === "deposit") {
      return { nx, ny, values: this.physicsRaster(nx, ny, this.fieldView), kind: this.fieldView };
    }
    const name =
      this.fieldView === "co2" ? "carbonDioxide" : this.fieldView === "ph" ? "pH" : this.fieldView === "doc" ? "doc" : "oxygen";
    return { nx, ny, values: this.chemicals.columnMean(name), kind: this.fieldView };
  }

  sampleFlow(x: number, y: number) {
    return this.flowAt(x, y);
  }

  private physicsRaster(nx: number, ny: number, kind: "temp" | "evap" | "tension" | "deposit") {
    const values = new Float64Array(nx * ny);
    const radius = Math.max(1, this.geometry.footprintRadiusWorld);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x = CX + ((i + 0.5) / nx - 0.5) * radius * 2;
        const y = CY + ((j + 0.5) / ny - 0.5) * radius * 2;
        const radial = Math.min(1, Math.hypot(x - CX, y - CY) / radius);
        let v = 0;
        if (kind === "temp") v = this.temperature.surfaceC - edgeEvapWeight(radial) * 0.15;
        else if (kind === "evap") v = this.lastLossRate * edgeEvapWeight(radial);
        else if (kind === "tension") v = this.tensionAt(x, y, radial);
        else {
          v = depositionChance({
            radial,
            heightFrac: 0.1,
            speed: 2,
            adhesion: substrateOf(this.substrate).adhesion,
            eps: this.chemicals.eps.mean(),
            shear: this.stirPower,
          });
        }
        values[i + nx * j] = v;
      }
    }
    return values;
  }

  private markBooks() {
    const stores = this.stores();
    this.chemicals.mark(this.geometry.volumeUl, stores.c, stores.n, stores.p);
  }

  private stores() {
    let c = 0;
    let n = 0;
    let p = 0;
    let pg = 0;
    for (const o of this.orgs) {
      if (o.dead) continue;
      c += (o.structuralC || 0) + (o.reduced || 0);
      n += (o.structuralN || 0) + (o.reducedN || 0);
      p += (o.structuralP || 0) + (o.reducedP || 0);
      pg += o.biomass || 0;
    }
    for (const s of this.spores) {
      c += s.carbon || 0;
      n += s.n || 0;
      p += s.p || 0;
    }
    return { c, n, p, pg };
  }

  private note(type: string, detail: string) {
    const ev = { time: this.time, type, detail };
    this.journal.push(ev);
    if (this.journal.length > JOURNAL_CAP) this.journal.shift();
    if (this.protocolLock) {
      this.labLog.push(ev);
      if (this.labLog.length > LAB_LOG_CAP) this.labLog.shift();
    }
  }

  step(dt: number) {
    const meter = this.meter;
    meter.begin();
    bindSimRng(this.rng);
    meter.mark("physics");
    this.time += dt;
    this.tickClimate(dt);
    this.stirPower = Math.max(0, this.stirPower - dt * 46);
    this.tickLight();
    this.spawnMinerals(dt);
    this.moveMotes(this.motes, dt, false, false);
    this.moveMotes(this.detritus, dt, true, true);
    this.moveMotes(this.plankton, dt, false, false);
    this.moveMotes(this.nectar, dt, true, false);
    this.moveMotes(this.spores, dt, false, false);
    this.tickPlankton(dt);
    this.tickSpores(dt);
    this.fadeToxins(dt);
    this.fadePuffs(dt);
    this.indexFood();
    this.occupied.clear();
    for (const o of this.orgs) if (!o.dead && o.host >= 0) this.occupied.add(o.host);
    let latched = 0;
    let venoms = 0;
    for (const o of this.orgs) {
      if (o.dead) continue;
      if (o.latch > 0.55) latched++;
      if (o.venom > 0.62 && o.venom > o.filter && o.venom > o.hunt) venoms++;
    }
    this.latchers = latched;
    this.venoms = venoms;
    this.rebuildGrid();
    meter.mark("biology");
    this.headcount = 0;
    for (const o of this.orgs) if (!o.dead) this.headcount++;

    for (const o of this.orgs) {
      if (o.dead) continue;
      this.think(o, dt);
      this.metabolize(o, dt);
      this.contain(o);
    }
    this.rebuildGrid();
    meter.mark("ecology");
    this.countProducers();
    this.resolvePairs(dt);
    for (const o of this.orgs) if (!o.dead) this.contain(o);
    this.forage(dt);
    this.reap();
    this.tickParcels(dt);
    this.fadePili(dt);
    this.rebuildGrid();
    meter.mark("evolution");
    this.reproduce();
    this.compact();
    this.fadeSparks(dt);
    this.recount();
    this.sample(dt);
    this.tickBudget(dt);
    meter.mark("biology");
    this.tickMicrobes(dt);
    this.compact();
    this.recount();
    meter.mark("chemistry");
    this.tickChemistry(dt);
    this.rememberSolutes();
    meter.end();
  }

  snapshot(): Snapshot {
    const counts = {
      ...emptyHist(),
      total: 0,
      motes: this.motes.length,
      detritus: this.detritus.length,
      plankton: this.plankton.length,
      nectar: this.nectar.length,
      spores: this.spores.length,
    };
    let maxGeneration = 1;
    for (const o of this.orgs) {
      if (o.dead) continue;
      counts.total++;
      counts[roleOf(o)]++;
      if (o.generation > maxGeneration) maxGeneration = o.generation;
    }
    const lineages = [...this.lineages.values()]
      .filter((l) => l.alive > 0)
      .sort((a, b) => b.alive - a.alive)
      .map((l) => ({
        id: l.id,
        name: l.name,
        count: l.alive,
        hue: l.hue,
        generation: l.generation,
        role: roleOf(l.proto),
        parentName: l.parent != null ? (this.lineages.get(l.parent)?.name ?? null) : null,
      }));
    const selectedOrg = this.find(this.selectedId);
    const selectedLine = selectedOrg ? this.lineages.get(selectedOrg.lineage) : undefined;
    const focus = this.highlightLineage ?? selectedOrg?.lineage ?? null;
    let physiology: PhysiologyCard | null = null;
    if (selectedOrg) {
      const energies: number[] = [];
      const stresses: number[] = [];
      const growths: number[] = [];
      for (const mate of this.orgs) {
        if (mate.dead || mate.lineage !== selectedOrg.lineage) continue;
        energies.push(mate.energy);
        stresses.push(mate.phys?.memoryStress ?? 0);
        growths.push(mate.phys?.growth ?? 0);
      }
      physiology = describePhysiology(
        selectedOrg.phys ?? defaultPhys(),
        {
          carbon: selectedOrg.reduced,
          nitrogen: selectedOrg.reducedN,
          phosphorus: selectedOrg.reducedP,
          energy: selectedOrg.energy,
        },
        { energy: distribution(energies), stress: distribution(stresses), growth: distribution(growths) },
      );
    }
    return {
      time: this.time,
      day: Math.floor(this.time / 48) + 1,
      paused: this.paused,
      speed: this.speed,
      temp: this.temp,
      mutation: this.mutation,
      chemistry: this.chemistry,
      volume: this.volume,
      lightPower: this.lightPower,
      orbit: this.orbit,
      season: this.season,
      weather: this.weather,
      exposure: this.exposure,
      mineralRich: this.mineralRich,
      organic: this.organic,
      salt: this.salt,
      silt: this.silt,
      influx: this.influx,
      flood: this.flood,
      sediment: this.sediment,
      counts,
      species: lineages.length,
      maxGeneration,
      lineages,
      pedigree: this.pedigreeView(focus),
      events: this.events.slice(),
      history: this.history.slice(),
      highlightLineage: this.highlightLineage,
      mateId: this.find(this.mateId)?.id ?? null,
      hgt: this.hgtView(),
      medium: this.mediumView(),
      mode: this.mode,
      exchange: this.exchange,
      fieldView: this.fieldView,
      journal: this.journal.slice(-12),
      ecology: this.ecologyView(),
      genetics: this.geneticsView(),
      microbial: this.microbes.view(this.orgs, this.chemicals.eps.mean(), this.chemicals.signalMass()),
      physics: this.physicsView(),
      pace: this.meter.pace(counts.total, this.chemicals.cells(), this.performanceMode),
      selected: selectedOrg
        ? {
            id: selectedOrg.id,
            name: selectedLine?.name ?? "Неизвестный",
            lineageId: selectedOrg.lineage,
            generation: selectedOrg.generation,
            age: selectedOrg.age,
            energy: selectedOrg.energy,
            minerals: selectedOrg.minerals,
            children: selectedOrg.children,
            hue: selectedOrg.hue,
            role: roleOf(selectedOrg),
            favored: selectedOrg.favored,
            dormant: selectedOrg.dormant,
            behaviors: behaviorsOf(selectedOrg),
            traits: TRAITS.map((t) => ({ key: t.key, label: t.label, value: selectedOrg[t.key] })),
            ancestry: this.ancestryOf(selectedOrg.lineage),
            physiology: physiology ?? describePhysiology(defaultPhys(), { carbon: 0, nitrogen: 0, phosphorus: 0, energy: 0 }, null),
          }
        : null,
    };
  }

  private markBirth(id: number) {
    const line = this.lineages.get(id);
    if (line) line.births++;
    this.birthSum++;
  }

  private geneRng(): RngLike {
    return { next: () => simRandom(), gauss: () => simGauss() };
  }

  private expressionAt(o: Organism): ExpressionContext {
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    const uv = this.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
    const sample = this.chemicals.sampleAt(uv.u, uv.v, uv.w);
    return {
      oxygen: sample.oxygen,
      salt: sample.solids,
      light: this.lightAt(o.x, o.y),
      temperatureC: this.temperatureC,
      toxin: Math.min(1, this.toxinConcentration(o)),
      nutrient: Math.min(sample.nitrogen, sample.phosphorus, sample.doc + 0.15),
      density: Math.min(1, this.headcount / 200),
      pH: sample.pH,
    };
  }

  private ensureGenes(o: Organism) {
    if (!o.genes?.a) o.genes = encodeTraits(o);
  }

  /** Inherit alleles, then let the birthplace set expression. Plastic state is not copied. */
  private inherit(parent: Organism, mate: Organism | null, amp: number): { traits: Genome; genes: PackedGenome } {
    this.ensureGenes(parent);
    const rng = this.geneRng();
    const stress = Math.min(1.5, (parent.nutrientStress || 0) + (parent.hypoxia || 0) * 0.5);
    let genes: PackedGenome;
    if (mate) {
      this.ensureGenes(mate);
      genes = recombine(parent.genes, mate.genes, amp, rng);
    } else {
      const born = mutateGenes(parent.genes, amp, rng, stress);
      genes = born.genome;
      for (const event of born.events) {
        if (event.kind === "allele" || event.kind === "deletion" || event.kind === "regulatory") {
          this.mutationLog.push(event);
        }
      }
      if (this.mutationLog.length > 40) this.mutationLog.splice(0, this.mutationLog.length - 40);
    }
    const ph = realize(genes, this.expressionAt(parent));
    const traits = this.traitsFromPhenotype(parent, ph);
    return { traits, genes };
  }

  private traitsFromPhenotype(fallback: Genome, ph: ReturnType<typeof realize>): Genome {
    return {
      photo: ph.photo,
      graze: ph.graze,
      hunt: ph.hunt,
      scavenge: ph.scavenge,
      filter: ph.filter,
      sip: ph.sip,
      venom: ph.venom,
      school: ph.school,
      spore: ph.spore,
      latch: ph.latch,
      speed: ph.speed,
      sense: ph.sense,
      size: ph.size,
      armor: ph.armor,
      life: ph.life,
      mutate: ph.mutate,
      hue: Number.isFinite(ph.hue) ? ph.hue : fallback.hue,
    };
  }

  private paintPhenotype(o: Organism, env: ExpressionContext) {
    this.ensureGenes(o);
    const ph = realize(o.genes, env);
    const prev = o.size;
    o.photo = ph.photo;
    o.graze = ph.graze;
    o.hunt = ph.hunt;
    o.scavenge = ph.scavenge;
    o.filter = ph.filter;
    o.sip = ph.sip;
    o.venom = ph.venom;
    o.school = ph.school;
    o.spore = ph.spore;
    o.latch = ph.latch;
    o.speed = ph.speed;
    o.sense = ph.sense;
    o.size = ph.size;
    o.armor = ph.armor;
    o.life = ph.life;
    o.mutate = ph.mutate;
    o.hue = ph.hue;
    o.upkeep = ph.upkeep;
    if (Math.abs(prev - ph.size) > 0.02) {
      o.radius = radiusOf(o.size);
      o.biomass = biomassPg(o.radius);
      o.density = densityOf(o.photo, o.spore);
    }
  }

  private geneticsView(): GeneticsView {
    const living = this.orgs.filter((o) => !o.dead && o.genes?.a);
    const sample = living.length > 36 ? living.filter((_, i) => i % Math.ceil(living.length / 36) === 0) : living;
    const genes = sample.map((o) => o.genes).filter((g): g is PackedGenome => Boolean(g?.a));
    let extinct = 0;
    let dormantLines = 0;
    for (const line of this.lineages.values()) {
      if (line.extinct) extinct++;
      else if (line.alive === 0 && line.peak >= 4) dormantLines++;
    }
    const diversity = geneDiversity(genes);
    const size = genes.length ? genes.reduce((s, g) => s + locusCount(g), 0) / genes.length : 0;
    return {
      diversity,
      heterozygosity: heterozygosity(genes, "oxygen"),
      effectiveN: effectiveSize(living.length, diversity),
      migrations: living.reduce((s, o) => s + (o.migrations || 0), 0),
      tracked: genes.length,
      oxygenAffinity: alleleMean(genes, "oxygen"),
      genomeSize: size,
      extinct,
      dormantLines,
    };
  }

  /** Collapse a living population. Drift, not a chosen winner. */
  bottleneck(keep: number) {
    const living = this.orgs.filter((o) => !o.dead);
    const survivors = new Set(this.sampleIds(living, Math.max(0, keep)));
    for (const o of living) {
      if (survivors.has(o.id)) continue;
      this.kill(o, false, "starvation");
    }
    this.compact();
    this.recount();
    this.note("bottleneck", `осталось ${survivors.size}`);
  }

  private sampleIds(living: Organism[], keep: number): number[] {
    const bag = living.slice();
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(simRandom() * (i + 1));
      const tmp = bag[i]!;
      bag[i] = bag[j]!;
      bag[j] = tmp;
    }
    return bag.slice(0, Math.min(keep, bag.length)).map((o) => o.id);
  }

  /** Biased walk. The cell compares the cue ahead with memory and often tumbles the wrong way. */
  private chemotaxis(o: Organism, dt: number) {
    const heading = o.wander;
    const step = 12 + o.sense * 16;
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    const aheadUv = this.chemicals.coords(
      o.x + Math.cos(heading) * step,
      o.y + Math.sin(heading) * step,
      o.z,
      CX,
      CY,
      foot,
      height,
    );
    const hereUv = this.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
    const ahead = this.chemicals.sampleAt(aheadUv.u, aheadUv.v, aheadUv.w);
    const here = this.chemicals.sampleAt(hereUv.u, hereUv.v, hereUv.w);
    const seekDoc = o.photo < 0.55 || o.scavenge + o.filter + o.graze > 0.45;
    const doc = taxisStep(ahead.doc, o.cue, seekDoc);
    o.cue = doc.nextMemory;
    let x = 0;
    let y = 0;
    if (simRandom() < doc.tumble * dt * 1.4) o.wander += (simRandom() - 0.5) * Math.PI;
    else if (doc.bias > 0.05) {
      x += Math.cos(heading) * doc.bias * (0.25 + o.sense * 0.35);
      y += Math.sin(heading) * doc.bias * (0.25 + o.sense * 0.35);
    }
    const style = oxygenStyle(o);
    const score = (ox: number) => (style === "anaerobe" ? -ox : style === "microaerophile" ? -Math.abs(ox - 0.35) : ox);
    const air = taxisStep(score(ahead.oxygen), score(here.oxygen), true);
    if (simRandom() < air.tumble * dt * 0.8) o.wander += (simRandom() < 0.5 ? -1 : 1) * (0.6 + simRandom());
    else if (air.bias > 0.04) {
      x += Math.cos(heading) * air.bias * 0.45;
      y += Math.sin(heading) * air.bias * 0.45;
    }
    return { x, y };
  }

  private stick(o: Organism, zone: BoundaryZone, dt: number) {
    if (o.lastZone && o.lastZone !== zone) o.migrations++;
    o.lastZone = zone;
    const wall = zone === "bottom" || zone === "contact";
    const foot = this.geometry.footprintRadiusWorld;
    const uv = this.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, this.geometry.heightUm);
    const eps = this.chemicals.eps.sample(uv.u, uv.v, uv.w);
    const flow = this.flowAt(o.x, o.y);
    const shear = Math.hypot(flow.x, flow.y);
    const neighbors = this.countNear(o, 28);
    let shelter = 0;
    if (cheatsSignal(o.genes, o.school, o.armor, o.latch)) {
      let producers = 0;
      for (const n of this.near) {
        if (n.dead || n.id === o.id) continue;
        if (producesSignal(n.genes, n.school, n.armor)) producers++;
      }
      shelter = matrixShelter(true, eps, producers);
    }
    const wallGlue = 0.75 + substrateOf(this.substrate).adhesion * 0.45;
    const slip = 1.25 - substrateOf(this.substrate).adhesion * 0.45;
    if (o.attached) {
      const drop = detachChance(o, shear, eps, neighbors, this.stirPower) * (1 - shelter * 0.4) * slip;
      if (simRandom() < drop * dt) {
        o.attached = false;
        if (neighbors > 5 && simRandom() < 0.4) {
          const ang = simRandom() * Math.PI * 2;
          o.vx += Math.cos(ang) * 36;
          o.vy += Math.sin(ang) * 36;
          o.aggregate = this.time;
          this.microSay("biofilmDetached", "Клочок плёнки оторвался");
        } else this.microSay("cellDetached", "Клетка отлипла");
      }
    } else if (simRandom() < Math.min(0.92, adhesionChance(o, wall, eps, shear, neighbors) + shelter * 0.22) * wallGlue * dt) {
      o.attached = true;
      o.aggregate = 0;
      this.microSay("cellAttached", "Клетка села на стенку");
    }
    if (!o.attached) return;
    o.vx *= 0.1;
    o.vy *= 0.1;
    if (zone === "bottom") o.z = Math.min(o.z, this.geometry.heightUm * 0.06);
  }

  private shedEps(o: Organism, u: number, v: number, w: number, dt: number) {
    if (o.dormant || o.physio === "persister") return;
    const shed = epsShedMass(o.school, o.armor, o.latch, o.quorumOn, o.reduced, dt);
    if (shed <= 1e-12) return;
    o.reduced -= shed;
    const vol = Math.max(1e-6, this.geometry.volumeUl);
    this.chemicals.eps.addAt(u, v, w, (shed / vol) * this.chemicals.cells());
  }

  private toxinConcentration(o: Organism) {
    let c = 0;
    const hit = (tox: Toxin) => {
      const d = Math.hypot(o.x - tox.x, o.y - tox.y);
      if (d >= tox.r || tox.r <= 0) return;
      c += (1 - d / tox.r) * (tox.power / 16);
    };
    for (const tox of this.toxins) hit(tox);
    for (const tox of this.puffs) hit(tox);
    return c;
  }

  private trophicBucket(o: Organism): "phototroph" | "heterotroph" | "predator" | "decomposer" | "parasite" {
    const strategies: TrophicStrategy[] = strategiesOf(o);
    if (strategies.includes("parasite")) return "parasite";
    if (strategies.includes("predator")) return "predator";
    if (strategies.includes("decomposer") || strategies.includes("detritivore")) return "decomposer";
    if (strategies.includes("phototroph") || strategies.includes("mixotroph")) return "phototroph";
    return "heterotroph";
  }

  private ecologyView(): EcologyView {
    const trophic = {
      phototroph: 0,
      heterotroph: 0,
      predator: 0,
      decomposer: 0,
      parasite: 0,
      detritus: this.chemicals.detritusC / 4e-7,
    };
    const zones = { water: 0, surface: 0, substrate: 0 };
    let attached = 0;
    let total = 0;
    const acc = new Map<number, { individuals: number; biomass: number; x: number; y: number; school: number }>();
    for (const o of this.orgs) {
      if (o.dead) continue;
      const pg = o.biomass || 0;
      total += pg;
      trophic[this.trophicBucket(o)] += pg;
      const zone = zoneAt(o.x, o.y, o.z, CX, CY, this.geometry.footprintRadiusWorld, this.geometry.heightUm);
      if (zone === "surface") zones.surface++;
      else if (zone === "bottom" || zone === "contact") zones.substrate++;
      else zones.water++;
      if (o.attached) attached++;
      let row = acc.get(o.lineage);
      if (!row) {
        row = { individuals: 0, biomass: 0, x: 0, y: 0, school: o.school };
        acc.set(o.lineage, row);
      }
      row.individuals++;
      row.biomass += pg;
      row.x += o.x;
      row.y += o.y;
      row.school = Math.max(row.school, o.school);
    }
    const weights: number[] = [];
    const populations: Population[] = [];
    const aggregates: EcologyView["aggregates"] = [];
    const nodes: WebNode[] = [];
    for (const [id, row] of acc) {
      weights.push(row.biomass);
      const line = this.lineages.get(id);
      populations.push({
        lineageId: id,
        speciesId: id,
        individuals: row.individuals,
        biomass: row.biomass,
        births: line?.births ?? 0,
        deaths: line?.deaths ?? 0,
        growthRate: growthRate(line?.births ?? 0, line?.deaths ?? 0, row.individuals),
        x: row.x / Math.max(1, row.individuals),
        y: row.y / Math.max(1, row.individuals),
      });
      if (row.school > 0.45 && row.individuals >= 4) {
        aggregates.push({
          lineageId: id,
          members: row.individuals,
          biomass: row.biomass,
          x: row.x / row.individuals,
          y: row.y / row.individuals,
        });
      }
      if (line) {
        nodes.push({
          id,
          photo: line.proto.photo,
          hunt: line.proto.hunt,
          graze: line.proto.graze,
          scavenge: line.proto.scavenge,
          venom: line.proto.venom,
          latch: line.proto.latch,
        });
      }
    }
    populations.sort((a, b) => b.biomass - a.biomass);
    return {
      totalBiomass: total,
      richness: weights.length,
      lineageCount: this.lineages.size,
      shannon: shannon(weights),
      simpson: simpson(weights),
      evenness: evenness(weights),
      production: this.rates.photo,
      respiration: this.rates.resp,
      predation: this.predationRate,
      decomposition: this.decompositionRate,
      trophic,
      attached,
      zones,
      populations: populations.slice(0, 8),
      aggregates: aggregates.slice(0, 6),
      edges: webEdges(nodes).slice(0, 24),
    };
  }

  private physicsView(): PhysicsView {
    const phase = dropletPhase(this.volume, this.netWaterRate);
    return {
      phase,
      phaseLabel: phaseLabel(phase),
      contactAngle: (this.geometry.contactAngle * 180) / Math.PI,
      tension: surfaceTension(this.temperature.surfaceC, this.salt, this.chemicals.eps.mean()),
      surfaceC: this.temperature.surfaceC,
      bulkC: this.temperature.celsius,
      substrateC: this.temperature.substrateC,
      humidity:
        this.labHumidity != null
          ? this.labHumidity
          : this.dryLock
            ? Math.min(humidityOf(this.weather), 0.22)
            : humidityOf(this.weather),
      lossUlPerSec: this.lastLossRate * this.geometry.volumeUl,
      waterGap: waterGap(this.water, this.geometry.volumeUl),
      incline: (this.incline * 180) / Math.PI,
      substrate: this.substrate,
      drying: this.dryLock,
    };
  }

  private mediumView(): MediumView {
    const stores = this.stores();
    return {
      temperatureC: this.temperatureC,
      pH: this.chemicals.pHMean(),
      oxygen: this.chemicals.oxygen.mean(),
      co2: this.chemicals.carbonDioxide.mean(),
      doc: this.chemicals.doc.mean(),
      nitrogen: this.chemicals.nitrogenMean(),
      phosphorus: this.chemicals.phosphate.mean(),
      volumeUl: this.geometry.volumeUl,
      osmolarity: this.chemicals.dissolvedSolids.mean(),
      biomassPg: stores.pg,
      birthRate: this.rates.birth,
      deathRate: this.rates.death,
      respirationRate: this.rates.resp,
      photosynthesisRate: this.rates.photo,
    };
  }

  capture() {
    return {
        v: 4,
        time: this.time,
        nextOrg: this.nextOrg,
        nextLineage: this.nextLineage,
        nameSerial: this.nameSerial,
        eventSeq: this.eventSeq,
        temp: this.temp,
        mutation: this.mutation,
        chemistry: this.chemistry,
        volume: this.volume,
        lightPower: this.lightPower,
        orbit: this.orbit,
        season: this.season,
        weather: this.weather,
        exposure: this.exposure,
        mineralRich: this.mineralRich,
        organic: this.organic,
        salt: this.salt,
        silt: this.silt,
        influx: this.influx,
        flood: this.flood,
        sediment: this.sediment,
        weatherLeft: this.weatherLeft,
        rngState: this.rng.state,
        mode: this.mode,
        exchange: this.exchange,
        simulationAssist: this.simulationAssist,
        fieldView: this.fieldView,
        chem: this.chemicals.pack(),
        speed: this.speed,
        paused: this.paused,
        light: this.light,
        selectedId: this.selectedId,
        highlightLineage: this.highlightLineage,
        events: this.events,
        orgs: this.orgs.filter((o) => !o.dead),
        motes: this.motes,
        detritus: this.detritus,
        plankton: this.plankton,
        nectar: this.nectar,
        spores: this.spores,
        lineages: [...this.lineages.values()],
        hgt: this.hgtCounts,
        phages: this.microbes.capture(),
        substrate: this.substrate,
        contactAngle: this.contactAngle,
        incline: this.incline,
        dryLock: this.dryLock,
        surfaceC: this.temperature.surfaceC,
        bulkC: this.temperature.celsius,
        airC: this.temperature.airC,
        substrateC: this.temperature.substrateC,
        protocolLock: this.protocolLock,
        labEvaporate: this.labEvaporate,
        labHumidity: this.labHumidity,
        birthCap: this.birthCap,
        evapBoost: this.evapBoost,
        airflow: this.airflow,
        airflowLeft: this.airflowLeft,
        lastLossRate: this.lastLossRate,
        netWaterRate: this.netWaterRate,
        arriveClock: this.arriveClock,
        lastHgt: this.lastHgt,
        hgtClock: this.hgtClock,
        microClock: this.microClock,
        rateClock: this.rateClock,
        photoSum: this.photoSum,
        respSum: this.respSum,
        birthSum: this.birthSum,
        deathSum: this.deathSum,
      };
  }

  persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.capture()));
    } catch {
      /* quota or private mode */
    }
  }

  restore() {
    try {
      let raw = localStorage.getItem(SAVE_KEY);
      let fromOld = false;
      if (!raw) {
        raw = localStorage.getItem(SAVE_KEY_V1);
        fromOld = true;
      }
      if (!raw) return false;
      return this.applyCapture(raw, fromOld);
    } catch {
      this.genesis();
      return false;
    }
  }

  applyCapture(raw: string, fromOld = false) {
    try {
      const data = JSON.parse(raw) as {
        v?: number;
        orgs?: Organism[];
        motes?: Mote[];
        detritus?: Mote[];
        plankton?: Mote[];
        nectar?: Mote[];
        spores?: Spore[];
        lineages?: Lineage[];
        time?: number;
        nextOrg?: number;
        nextLineage?: number;
        nameSerial?: number;
        eventSeq?: number;
        temp?: number;
        mutation?: number;
        chemistry?: number;
        volume?: number;
        lightPower?: number;
        orbit?: boolean;
        season?: SeasonId;
        weather?: WeatherId;
        exposure?: number;
        mineralRich?: number;
        organic?: number;
        salt?: number;
        silt?: number;
        influx?: number;
        flood?: number;
        sediment?: number;
        weatherLeft?: number;
        rngState?: number;
        mode?: SimMode;
        exchange?: ExchangeMode;
        simulationAssist?: boolean;
        fieldView?: FieldView | null;
        chem?: ReturnType<ChemicalEnvironment["pack"]>;
        speed?: number;
        paused?: boolean;
        light?: { x: number; y: number };
        selectedId?: number | null;
        highlightLineage?: number | null;
        events?: WorldEvent[];
        hgt?: Partial<Record<HgtKind, number>>;
        phages?: ReturnType<MicrobialProcesses["capture"]>;
        substrate?: SubstrateId;
        contactAngle?: number;
        incline?: number;
        dryLock?: boolean;
        surfaceC?: number;
        bulkC?: number;
        airC?: number;
        substrateC?: number;
        protocolLock?: boolean;
        labEvaporate?: boolean;
        labHumidity?: number | null;
        birthCap?: number;
        evapBoost?: number;
        airflow?: number;
        airflowLeft?: number;
        lastLossRate?: number;
        netWaterRate?: number;
        arriveClock?: number;
        lastHgt?: number;
        hgtClock?: Record<HgtKind, number>;
        microClock?: Record<string, number>;
        rateClock?: number;
        photoSum?: number;
        respSum?: number;
        birthSum?: number;
        deathSum?: number;
      };
      if ((data.v !== 1 && data.v !== 2 && data.v !== 3 && data.v !== 4) || !data.orgs || data.orgs.length === 0 || !data.lineages) return false;
      this.genesis();
      this.orgs = data.orgs.map((o) => this.revive(o));
      this.motes = data.motes ?? [];
      this.detritus = data.detritus ?? [];
      this.plankton = data.plankton ?? [];
      this.nectar = data.nectar ?? [];
      this.spores = (data.spores ?? []).map((s) => ({
        ...s,
        genome: finishGenome(s.genome ?? {}),
        origin: finishGenome(s.origin ?? s.genome ?? {}),
        banked: Boolean(s.banked),
        carbon: typeof s.carbon === "number" ? s.carbon : 0,
        n: typeof s.n === "number" ? s.n : 0,
        p: typeof s.p === "number" ? s.p : 0,
        genes: s.genes,
      }));
      this.lineages.clear();
      for (const l of data.lineages) {
        this.lineages.set(l.id, {
          ...l,
          proto: finishGenome(l.proto ?? {}),
          parent: typeof l.parent === "number" ? l.parent : null,
          born: typeof l.born === "number" ? l.born : 0,
          births: typeof l.births === "number" ? l.births : 0,
          deaths: typeof l.deaths === "number" ? l.deaths : 0,
          anchor: l.anchor ?? encodeTraits(finishGenome(l.proto ?? {})),
          extinctAt: typeof l.extinctAt === "number" ? l.extinctAt : 0,
          extinctCause: typeof l.extinctCause === "string" ? l.extinctCause : "",
          lastDeath: typeof l.lastDeath === "string" ? l.lastDeath : "",
        });
      }
      this.time = data.time ?? 0;
      this.nextOrg = data.nextOrg ?? this.orgs.reduce((m, o) => Math.max(m, o.id + 1), 1);
      this.nextLineage = data.nextLineage ?? data.lineages.reduce((m, l) => Math.max(m, l.id + 1), 1);
      this.nameSerial = data.nameSerial ?? 1;
      this.eventSeq = data.eventSeq ?? 1;
      this.temp = data.temp ?? 1;
      this.mutation = data.mutation ?? 1;
      this.chemistry = data.chemistry ?? 0;
      this.lightPower = data.lightPower ?? 1;
      this.orbit = data.orbit ?? true;
      this.season = seasonOf(this.time);
      this.weather = data.weather && data.weather in WEATHER_LABEL ? data.weather : "clear";
      this.exposure = clamp(data.exposure ?? 0.72, 0, 1);
      this.mineralRich = clamp(data.mineralRich ?? 0.42, 0, 1);
      this.organic = clamp(data.organic ?? 0.24, 0, 1);
      this.salt = clamp(data.salt ?? 0.18, 0, 1);
      this.silt = clamp(data.silt ?? 0.06, 0, 1);
      this.influx = clamp(data.influx ?? 0.05, 0, 1);
      this.flood = clamp(data.flood ?? 0, 0, 1);
      this.sediment = clamp(data.sediment ?? 0.08, 0, 1);
      if (data.substrate && data.substrate in { glass: 1, plastic: 1, metal: 1, mineral: 1, organic: 1, biofilm: 1 }) {
        this.substrate = data.substrate;
      }
      this.contactAngle = typeof data.contactAngle === "number" ? data.contactAngle : substrateOf(this.substrate).contactAngle;
      this.incline = typeof data.incline === "number" ? data.incline : 0;
      this.dryLock = data.dryLock === true;
      this.evapBoost = typeof data.evapBoost === "number" ? data.evapBoost : this.dryLock ? 8 : 1;
      this.labEvaporate = data.labEvaporate === true;
      this.labHumidity = typeof data.labHumidity === "number" ? data.labHumidity : null;
      this.airflow = typeof data.airflow === "number" ? data.airflow : 0;
      this.airflowLeft = typeof data.airflowLeft === "number" ? data.airflowLeft : 0;
      this.adoptVolume(clamp(data.volume ?? 1, VOL_MIN, DROP_RADIUS_MAX), false);
      this.lastVolume = this.volume;
      this.weatherLeft = data.weatherLeft ?? 80;
      this.speed = nearestSpeed(data.speed);
      if (typeof data.rngState === "number" && Number.isFinite(data.rngState)) this.rng.state = data.rngState >>> 0;
      if (data.mode === "sandbox" || data.mode === "laboratory") this.mode = data.mode;
      if (data.exchange === "open" || data.exchange === "closed") this.exchange = data.exchange;
      if (typeof data.simulationAssist === "boolean") this.simulationAssist = data.simulationAssist;
      this.fieldView = data.fieldView ?? null;
      if (data.chem) this.chemicals.unpack(data.chem);
      else {
        this.chemicals.syncSolids(this.salt);
        this.chemicals.doc.scaleToMean(this.organic);
      }
      this.paused = Boolean(data.paused);
      if (data.light) this.light = data.light;
      this.selectedId = data.selectedId ?? null;
      this.highlightLineage = data.highlightLineage ?? null;
      this.events = data.events ?? [];
      if (data.hgt) {
        const base = emptyHgt();
        for (const k of Object.keys(base) as HgtKind[]) {
          const n = data.hgt[k];
          if (typeof n === "number" && Number.isFinite(n)) base[k] = n;
        }
        this.hgtCounts = base;
      }
      this.history = [];
      this.microbes.restore(data.phages);
      if (typeof data.bulkC === "number") this.temperature.celsius = data.bulkC;
      if (typeof data.airC === "number") this.temperature.airC = data.airC;
      if (typeof data.surfaceC === "number") this.temperature.surfaceC = data.surfaceC;
      if (typeof data.substrateC === "number") this.temperature.substrateC = data.substrateC;
      if (typeof data.birthCap === "number") this.setBirthCap(data.birthCap);
      this.setProtocolLock(data.protocolLock === true);
      this.lastLossRate = typeof data.lastLossRate === "number" ? data.lastLossRate : 0;
      this.netWaterRate = typeof data.netWaterRate === "number" ? data.netWaterRate : 0;
      this.arriveClock = typeof data.arriveClock === "number" ? data.arriveClock : -30;
      this.lastHgt = typeof data.lastHgt === "number" ? data.lastHgt : -20;
      if (data.hgtClock) this.hgtClock = { ...this.hgtClock, ...data.hgtClock };
      this.microClock = data.microClock && typeof data.microClock === "object" ? { ...data.microClock } : {};
      this.rateClock = typeof data.rateClock === "number" ? data.rateClock : 0;
      this.photoSum = typeof data.photoSum === "number" ? data.photoSum : 0;
      this.respSum = typeof data.respSum === "number" ? data.respSum : 0;
      this.birthSum = typeof data.birthSum === "number" ? data.birthSum : 0;
      this.deathSum = typeof data.deathSum === "number" ? data.deathSum : 0;
      this.resetWaterBook();
      if (fromOld) this.seedPlankton(22);
      this.recount();
      this.sample(0);
      this.markBooks();
      return true;
    } catch {
      this.genesis();
      return false;
    }
  }

  private revive(raw: Partial<Organism>): Organism {
    const g = finishGenome(raw);
    return {
      ...g,
      id: raw.id ?? this.nextOrg++,
      x: raw.x ?? CX,
      y: raw.y ?? CY,
      z: typeof raw.z === "number" ? raw.z : 300,
      vx: raw.vx ?? 0,
      vy: raw.vy ?? 0,
      vz: typeof raw.vz === "number" ? raw.vz : 0,
      angle: raw.angle ?? 0,
      wander: raw.wander ?? 0,
      energy: raw.energy ?? 24,
      age: raw.age ?? 0,
      minerals: raw.minerals ?? 0.6,
      generation: raw.generation ?? 1,
      lineage: raw.lineage ?? 1,
      children: raw.children ?? 0,
      favored: Boolean(raw.favored),
      dead: false,
      radius: radiusOf(g.size),
      focus: raw.focus ?? -1,
      dash: raw.dash ?? 0,
      host: typeof raw.host === "number" ? raw.host : -1,
      hostX: 0,
      hostY: 0,
      dormant: false,
      sated: typeof raw.sated === "number" ? raw.sated : 0,
      biomass: biomassPg(radiusOf(g.size)),
      density: typeof raw.density === "number" ? raw.density : densityOf(g.photo, g.spore),
      ...bodyStores(biomassPg(radiusOf(g.size))),
      structuralC: typeof raw.structuralC === "number" ? raw.structuralC : Math.min(poolCarbon(biomassPg(radiusOf(g.size))), Math.max(0, raw.reduced ?? 0)),
      structuralN: typeof raw.structuralN === "number" ? raw.structuralN : Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.16, Math.max(0, raw.reducedN ?? 0)),
      structuralP: typeof raw.structuralP === "number" ? raw.structuralP : Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.03, Math.max(0, raw.reducedP ?? 0)),
      reduced: typeof raw.structuralC === "number" ? Math.max(0, raw.reduced ?? 0) : Math.max(0, (raw.reduced ?? 0) - Math.min(poolCarbon(biomassPg(radiusOf(g.size))), Math.max(0, raw.reduced ?? 0))),
      reducedN: typeof raw.structuralN === "number" ? Math.max(0, raw.reducedN ?? 0) : Math.max(0, (raw.reducedN ?? 0) - Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.16, Math.max(0, raw.reducedN ?? 0))),
      reducedP: typeof raw.structuralP === "number" ? Math.max(0, raw.reducedP ?? 0) : Math.max(0, (raw.reducedP ?? 0) - Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.03, Math.max(0, raw.reducedP ?? 0))),
      hypoxia: typeof raw.hypoxia === "number" ? raw.hypoxia : 0,
      osmoticHurt: typeof raw.osmoticHurt === "number" ? raw.osmoticHurt : 0,
      heatHurt: typeof raw.heatHurt === "number" ? raw.heatHurt : 0,
      phHurt: typeof raw.phHurt === "number" ? raw.phHurt : 0,
      toxinStress: typeof raw.toxinStress === "number" ? raw.toxinStress : 0,
      nutrientStress: typeof raw.nutrientStress === "number" ? raw.nutrientStress : 0,
      wound: typeof raw.wound === "number" ? raw.wound : 0,
      phase: raw.phase === "stressed" || raw.phase === "dormant" || raw.phase === "dead" ? raw.phase : "active",
      attached: raw.attached === true,
      cue: typeof raw.cue === "number" && Number.isFinite(raw.cue) ? raw.cue : 0.24,
      genes: raw.genes?.a ? raw.genes : encodeTraits(g),
      parentId: typeof raw.parentId === "number" ? raw.parentId : -1,
      bornAt: typeof raw.bornAt === "number" ? raw.bornAt : 0,
      upkeep: typeof raw.upkeep === "number" ? raw.upkeep : 1,
      migrations: typeof raw.migrations === "number" ? raw.migrations : 0,
      lastZone: typeof raw.lastZone === "string" ? raw.lastZone : "",
      physio: raw.physio === "stressed" || raw.physio === "dormant" || raw.physio === "reviving" || raw.physio === "persister" ? raw.physio : "active",
      quorumOn: raw.quorumOn === true,
      revivalLeft: typeof raw.revivalLeft === "number" ? raw.revivalLeft : 0,
      lysogenic: raw.lysogenic === true,
      infection: raw.infection?.genome ? raw.infection : null,
      aggregate: typeof raw.aggregate === "number" ? raw.aggregate : 0,
      phys: normalizePhys(raw.phys),
    };
  }

  private sowLine(preset: Genome, n: number, amp: number) {
    const id = this.foundLineage(preset, 1, false, null);
    for (let i = 0; i < n; i++) this.seed(preset, id, 1, amp);
  }

  private tickLight() {
    if (!this.orbit) return;
    const a = this.time * ((Math.PI * 2) / 48);
    const rr = BASE_R * this.volume * 0.58;
    this.light.x = CX + Math.cos(a) * rr;
    this.light.y = CY + Math.sin(a) * rr * 0.86;
  }

  private lightAt(x: number, y: number) {
    const d = Math.hypot(x - this.light.x, y - this.light.y);
    const reach = (210 + this.lightPower * 120) * (0.72 + 0.2 * Math.min(this.volume, 2.4));
    const beam = Math.max(0, 1 - d / reach);
    const murk = 1 - this.silt * 0.62;
    const day = 0.14 + this.lightPower * 0.36;
    const open = day + beam * beam * this.lightPower * 0.82;
    const depth = (y - CY) / (this.membraneRadius(Math.PI / 2) + 1);
    const bent = depth > 0.42 ? clamp(1 - (depth - 0.42) * 0.85, 0.32, 1) : 1;
    const dim = Math.exp(-0.32 * this.shadeAt(x, y));
    const lit = open * murk * bent * dim;
    return Number.isFinite(lit) ? lit : day * murk;
  }

  private shadeAt(x: number, y: number) {
    const ix = Math.floor(x / CELL);
    const iy = Math.floor(y / CELL);
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) s += this.shade.get(ix + dx + (iy + dy) * 2048) ?? 0;
    }
    return s;
  }

  private think(o: Organism, dt: number) {
    if (o.host >= 0) {
      const h = this.find(o.host);
      const dist = h ? Math.hypot(h.x - o.x, h.y - o.y) : Infinity;
      const shake = h
        ? simRandom() < dt * (0.008 + h.speed * 0.08) * (h.favored ? 1.45 : 1) * (h.energy < 16 ? 1.8 : 1)
        : false;
      let rival = false;
      if (h && !shake) {
        for (const n of this.orgs) {
          if (n.id < o.id && n.host === h.id) {
            rival = true;
            break;
          }
        }
      }
      if (!h || h.dead || dist > h.radius + o.radius + 16 || shake || rival) {
        if (h && !rival) this.occupied.delete(h.id);
        if (h && shake) {
          o.vx = (o.x - h.x) * 3 + (simRandom() - 0.5) * 30;
          o.vy = (o.y - h.y) * 3 + (simRandom() - 0.5) * 30;
        }
        o.host = -1;
      } else {
        const ang = Math.atan2(o.y - h.y, o.x - h.x);
        const stick = h.radius + o.radius * 0.32;
        o.x = h.x + Math.cos(ang) * stick;
        o.y = h.y + Math.sin(ang) * stick;
        o.vx = h.vx;
        o.vy = h.vy;
        o.hostX = h.x;
        o.hostY = h.y;
        o.angle = ang;
        const drain = o.latch * (0.62 + (1 - h.armor) * 0.95) * dt * (h.favored ? 0.72 : 1);
        h.energy -= drain;
        o.energy = Math.min(90, o.energy + drain * 1.05);
        if (simRandom() < dt * 0.012 * (0.35 + o.mutate) * this.mutation) this.stealGene(o, h);
        return;
      }
    }

    const sense = 52 + o.sense * 180;
    this.collect(o.x, o.y, sense, this.near);
    let fx = 0;
    let fy = 0;
    let threatD = Infinity;
    let tx = 0;
    let ty = 0;
    let bestScore = 0;
    let prey: Organism | null = null;
    let preyDist = Infinity;
    let px = 0;
    let py = 0;
    const fleeR = 36 + o.radius * 2.2;

    for (const n of this.near) {
      if (n.id === o.id || n.dead) continue;
      const dx = n.x - o.x;
      const dy = n.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const eat = edibility(o, n);
      const hungry = o.venom > 0.65 && o.filter > 0.22 ? o.energy < 26 : o.energy < 55;
      if (hungry && eat > 0.3 && o.latch < 0.55) {
        const score = (eat * 90) / (d + 8);
        if (n.id === o.focus || (score > bestScore && (o.focus === -1 || score > bestScore + 0.4))) {
          bestScore = n.id === o.focus ? score + 1.4 : score;
          prey = n;
          preyDist = d;
          px = dx / d;
          py = dy / d;
        }
      }
      let fear = edibility(n, o);
      if (n.venom > 0.6 && n.speed < 0.42) fear *= 0.28;
      if (fear > 0.32 && d < threatD) {
        threatD = d;
        tx = -dx / d;
        ty = -dy / d;
      }
      if (n.venom > 0.62 && n.speed < 0.42 && o.radius < n.radius * 1.05 && o.hunt < 0.55 && d < sense * 0.62 && threatD > fleeR * 0.85) {
        const pull = n.venom * 0.48 * (1 - d / sense);
        fx += (dx / d) * pull;
        fy += (dy / d) * pull;
      }
    }
    o.focus = prey ? prey.id : -1;

    if (o.latch > 0.42) {
      let host: Organism | null = null;
      let hostScore = 0;
      let hx = 0;
      let hy = 0;
      for (const n of this.near) {
        if (n.id === o.id || n.dead || n.latch > 0.6 || n.venom > 0.55) continue;
        if (n.radius < o.radius * 1.12) continue;
        const dx = n.x - o.x;
        const dy = n.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        let score = (n.radius * (0.35 + n.energy / 120)) / (d + 8);
        if (n.photo > 0.45) score *= 1.8;
        else if (n.photo < 0.25) score *= 0.35;
        if (score > hostScore) {
          hostScore = score;
          host = n;
          hx = dx / d;
          hy = dy / d;
        }
      }
      if (host && !this.occupied.has(host.id)) {
        fx += hx * (1.15 + o.latch);
        fy += hy * (1.15 + o.latch);
        if (Math.hypot(host.x - o.x, host.y - o.y) < host.radius + o.radius + 3.5) {
          o.host = host.id;
          this.occupied.add(host.id);
        }
      }
    }

    if (threatD < fleeR) {
      const w = 1.65 * (1 - threatD / fleeR);
      fx += tx * w;
      fy += ty * w;
    }
    if (prey && bestScore > 0) {
      const pull = 0.85 + Math.min(1.2, bestScore);
      fx += px * pull;
      fy += py * pull;
    }

    if (o.school > 0.4 && o.latch < 0.4) {
      let ax = 0;
      let ay = 0;
      let cx = 0;
      let cy = 0;
      let n = 0;
      for (const nb of this.near) {
        if (nb.dead || nb.lineage !== o.lineage || nb.school < 0.25) continue;
        ax += nb.vx;
        ay += nb.vy;
        cx += nb.x;
        cy += nb.y;
        n++;
        if (n >= 6) break;
      }
      if (n > 0) {
        const am = Math.hypot(ax, ay) || 1;
        fx += (ax / am) * o.school * 0.95;
        fy += (ay / am) * o.school * 0.95;
        const dx = cx / n - o.x;
        const dy = cy / n - o.y;
        const dm = Math.hypot(dx, dy) || 1;
        if (dm > 18) {
          fx += (dx / dm) * o.school * 0.42;
          fy += (dy / dm) * o.school * 0.42;
        }
      }
    }

    const seek = (m: Mote | null, w: number) => {
      if (!m) return;
      const dx = m.x - o.x;
      const dy = m.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    };
    if (o.photo > 0.28 && o.minerals < 0.72) seek(this.nearestIn(this.moteMap, o.x, o.y, sense), 0.95);
    if (o.filter > 0.28) {
      const pull = o.venom > 0.6 ? 0.9 : 0.5 + o.filter * 0.65;
      seek(this.nearestIn(this.planMap, o.x, o.y, sense), pull);
    } else if (o.graze > 0.45 && !prey) seek(this.nearestIn(this.planMap, o.x, o.y, sense * 0.75), 0.32);
    if (o.sip > 0.32) seek(this.nearestIn(this.necMap, o.x, o.y, sense), 0.55 + o.sip * 0.75);
    if (o.scavenge > 0.32) seek(this.nearestIn(this.detMap, o.x, o.y, sense), 0.45 + o.scavenge * 0.7);
    if ((o.energy < 32 || o.scavenge > 0.4) && this.parcels.length > 0) {
      let best: GeneParcel | null = null;
      let bestD = sense * 0.45;
      for (const parcel of this.parcels) {
        if (parcel.life <= 0 || parcel.kind === "phage") continue;
        const d = Math.hypot(parcel.x - o.x, parcel.y - o.y);
        if (d < bestD) {
          best = parcel;
          bestD = d;
        }
      }
      if (best) {
        const dx = best.x - o.x;
        const dy = best.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        const w = o.energy < 28 ? 0.7 : 0.42;
        fx += (dx / d) * w;
        fy += (dy / d) * w;
      }
    }
    if ((o.scavenge > 0.45 || o.filter > 0.62) && this.spores.length > 0) {
      let best: Spore | null = null;
      let bestD = sense * 0.8;
      for (const s of this.spores) {
        if (s.life <= 0 || s.age < 36) continue;
        if (s.banked && o.scavenge < 0.94) continue;
        const d = Math.hypot(s.x - o.x, s.y - o.y);
        if (d < bestD) {
          best = s;
          bestD = d;
        }
      }
      if (best) seek(best, 0.7);
    }

    if (o.sip > 0.42 && o.photo < 0.5 && o.energy < 64) {
      let bestD = sense;
      let sx = 0;
      let sy = 0;
      let found = false;
      for (const n of this.near) {
        if (n.dead || n.photo < 0.45) continue;
        const dx = n.x - o.x;
        const dy = n.y - o.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < bestD) {
          bestD = d;
          sx = dx / d;
          sy = dy / d;
          found = true;
        }
      }
      if (found) {
        fx += sx * (0.65 + o.sip);
        fy += sy * (0.65 + o.sip);
      }
    }

    if (o.photo > 0.3 && o.minerals > 0.22 && o.filter < 0.45) {
      const dx = this.light.x - o.x;
      const dy = this.light.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const lit = this.lightAt(o.x, o.y);
      const away = lightAvoid(lit);
      if (d > 18) {
        const pull = (away ? -1.15 : 0.85) * o.photo;
        fx += (dx / d) * pull;
        fy += (dy / d) * pull;
      }
    }

    if (!o.dormant) {
      const tax = this.chemotaxis(o, dt);
      fx += tax.x;
      fy += tax.y;
    }

    const ambush = o.hunt > 0.5 && o.speed < 0.45 && o.armor > 0.35 && o.venom < 0.5;
    if (ambush && o.dash <= 0 && prey && preyDist < 34 + o.sense * 40) o.dash = 0.62;
    if (o.dash > 0) o.dash -= dt;

    if (o.physio === "reviving") o.dormant = true;

    o.wander += (simRandom() - 0.5) * dt * (o.dormant ? 0.15 : 5.5);
    const wanderW = o.dormant ? 0.05 : ambush && o.dash <= 0 ? 0.08 : 0.38;
    fx += Math.cos(o.wander) * wanderW;
    fy += Math.sin(o.wander) * wanderW;
    if (o.dormant) fy += 0.55;
    if (!o.dormant && o.photo > 0.45) {
      const deep = (o.y - CY) / (this.membraneRadius(Math.PI / 2) + 1);
      if (deep > 0.38) fy -= (deep - 0.2) * 1.6;
    }

    const mag = Math.hypot(fx, fy) || 1;
    let spd = ((18 + o.speed * 74) * mobilityFactor(this.temperatureC, this.salt * 0.55 + this.silt * 0.2)) / (0.78 + o.size * 0.5);
    if (o.dormant) spd *= 0.08;
    else if (ambush && o.dash <= 0) spd *= 0.16;
    else if (o.dash > 0) spd *= 2.7;
    const flow = this.flowAt(o.x, o.y);
    const dvx = (fx / mag) * spd + flow.x * (o.dormant ? 0.15 : 0.72);
    const dvy = (fy / mag) * spd + flow.y * (o.dormant ? 0.15 : 0.72);
    const accel = Math.min(1, dt * (o.dash > 0 ? 8 : 3.1));
    o.vx += (dvx - o.vx) * accel;
    o.vy += (dvy - o.vy) * accel;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    const visc = this.viscosityNow();
    const sigma = brownianSigmaWorld(this.temperature.at(o.z, this.geometry.heightUm), visc, o.radius * UM_PER_WORLD, dt);
    o.x += simGauss() * sigma;
    o.y += simGauss() * sigma;
    o.z += simGauss() * sigma * UM_PER_WORLD;
    const fluid = fluidDensityKgM3(this.salt, this.organic, this.chemicals.eps.mean());
    const sink = settlingVelocityUmPerSec(o.radius * UM_PER_WORLD, o.density, visc, fluid);
    o.z -= sink * dt * SETTLE_CLOCK;
    const zone = zoneAt(o.x, o.y, o.z, CX, CY, this.geometry.footprintRadiusWorld, this.geometry.heightUm);
    if (zone === "surface" && o.photo > 0.45 && !o.dormant) o.z = Math.min(this.geometry.heightUm, o.z + dt * 12);
    this.stick(o, zone, dt);

    if (Math.hypot(o.vx, o.vy) > 8) {
      const target = Math.atan2(o.vy, o.vx);
      let diff = target - o.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      o.angle += diff * Math.min(1, dt * 7);
    }
  }

  private stealGene(o: Organism, host: Organism) {
    const k = GENE_KEYS[Math.floor(simRandom() * GENE_KEYS.length)]!;
    this.ensureGenes(o);
    this.ensureGenes(host);
    const at = locusIndex(k as Locus);
    const hostAllele = at >= 0 ? (host.genes.a[at] ?? host[k]) : host[k];
    const moved = transferAllele(o.genes, k as Locus, hostAllele, "transform");
    if (!moved.ok) return;
    o.genes = moved.genome;
    this.paintPhenotype(o, this.expressionAt(o));
    this.hgtCounts.parasite++;
    if (this.time - this.hgtClock.parasite > 14) {
      const pn = this.lineages.get(o.lineage)?.name ?? "паразит";
      const hn = this.lineages.get(host.lineage)?.name ?? "хозяин";
      this.pushEvent(`С хозяина: ${pn} списал «${traitLabel(k)}» у ${hn}`);
      if (this.protocolLock) this.note("hgt", k);
      this.hgtClock.parasite = this.time;
      this.lastHgt = this.time;
    }
  }

  private metabolize(o: Organism, dt: number) {
    const light = this.lightAt(o.x, o.y);
    const dissolved = 0.28 + 0.72 * Math.sqrt(Math.max(0, this.mineralRich));
    const mineralFactor = (0.15 + 0.85 * o.minerals) * dissolved;
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    const uv = this.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
    const sample = this.chemicals.sampleAt(uv.u, uv.v, uv.w);
    const localT = this.temperature.at(o.z, height);
    this.paintPhenotype(o, {
      oxygen: sample.oxygen,
      salt: sample.solids,
      light,
      temperatureC: localT,
      toxin: Math.min(1, this.toxinConcentration(o)),
      nutrient: Math.min(sample.nitrogen, sample.phosphorus, sample.doc + 0.15),
      density: Math.min(1, this.headcount / 200),
      pH: sample.pH,
    });
    const localSalt = sample.solids;
    const wasDormant = o.dormant;
    if (this.weather === "snow" && (o.spore > 0.32 || (o.photo > 0.5 && o.life > 0.5))) o.dormant = true;
    const harsh =
      this.weather === "snow" ||
      this.weather === "frost" ||
      (this.weather === "drought" && localSalt > 0.45) ||
      localSalt > 0.72;
    const canRest = o.spore > 0.38 || (o.photo > 0.55 && o.life > 0.55);
    if (!o.dormant && canRest && harsh && o.host < 0 && !o.favored) o.dormant = true;
    if (!wasDormant && o.dormant) this.note("dormancy", "клетка залегла");
    o.biomass = biomassPg(o.radius);
    o.density = densityOf(o.photo, o.spore);
    const mass = maintenanceFactor(o.radius, radiusOf(0.4));
    const meta = assimilate(
      {
        photo: o.photo,
        scavenge: o.scavenge,
        filter: o.filter,
        hunt: o.hunt,
        speed: o.speed,
        size: o.size,
        armor: o.armor,
        life: o.life,
        mutate: o.mutate,
        school: o.school,
        venom: o.venom,
        latch: o.latch,
        graze: o.graze,
        sip: o.sip,
        light,
        zUm: o.z,
        heightUm: height,
        turbidity: this.silt * 1.15 + sample.doc * 0.45 + Math.max(0, this.chemistry) * 0.2,
        mineralFactor,
        temperatureC: localT,
        medium: {
          oxygen: sample.oxygen,
          co2: sample.co2,
          doc: sample.doc,
          nitrogen: sample.nitrogen,
          phosphorus: sample.phosphorus,
          solids: sample.solids,
          pH: sample.pH,
        },
        favored: o.favored,
        dormant: o.dormant,
        weatherSnow: this.weather === "snow",
        lightPower: this.lightPower,
        headcount: this.headcount,
        latchers: this.latchers,
        venoms: this.venoms,
        toxinCost: this.toxinLoad(o),
        limitation: "multiplicative",
      },
      mass,
      o.energy,
    );
    let photo = meta.photosynthesis;
    let hetero = meta.heterotrophy;
    let maintenance = meta.maintenance;
    const maxD = Math.max(o.photo, o.graze, o.hunt, o.scavenge, o.filter, o.sip, o.latch, o.venom);
    const sumD = o.photo + o.graze + o.hunt + o.scavenge + o.filter + o.sip + o.latch + o.venom;
    if (maxD > 0.72 && sumD - maxD < 1.05) {
      photo *= 1.06;
      hetero *= 1.06;
    }
    if (o.host >= 0) maintenance *= 0.55;
    if (o.latch > 0.5 && o.host < 0) maintenance *= 1.02;
    if (o.infection && !o.lysogenic) maintenance *= 1.18;
    maintenance *= o.upkeep || 1;
    const crowd = this.countNear(o, 22);
    if (crowd > 5) maintenance *= 1 + (crowd - 5) * 0.035;
    const nutrient = Math.min(sample.nitrogen, sample.phosphorus);
    photo *= uptakeFactor(o, nutrient, 0.3);
    if (o.photo < 0.5) hetero *= uptakeFactor(o, sample.doc, 0.24);
    const genes = o.genes;
    const plan = planPhysiology({
      photo: o.photo,
      scavenge: o.scavenge,
      filter: o.filter,
      graze: o.graze,
      hunt: o.hunt,
      sip: o.sip,
      spore: o.spore,
      speed: o.speed,
      sense: o.sense,
      armor: o.armor,
      venom: o.venom,
      latch: o.latch,
      school: o.school,
      oxygenAllele: genes?.a ? allele(genes, "oxygen") : 0.5,
      heatAllele: genes?.a ? allele(genes, "heat") : 0.34,
      resistant: Boolean(genes?.mobile?.some((m) => m.id === "resist")),
      persister: o.physio === "persister",
      energy: o.energy,
      carbonReserve: o.reduced,
      nitrogenReserve: o.reducedN,
      phosphorusReserve: o.reducedP,
      structuralCarbon: Math.max(1e-12, o.structuralC || poolCarbon(o.biomass || 0)),
      local: {
        oxygen: sample.oxygen,
        co2: sample.co2,
        doc: sample.doc,
        nitrogen: sample.nitrogen,
        phosphorus: sample.phosphorus,
        light,
        pH: sample.pH,
        temperature: localT,
        osmolarity: sample.solids,
      },
      velocity: Math.hypot(o.vx, o.vy),
      seeking: !o.dormant && o.sense > 0.15,
      producingToxin: o.venom > 0.62,
      quorum: o.quorumOn,
      photoRate: photo,
      heteroRate: hetero,
      phys: o.phys ?? defaultPhys(),
      dt,
    });
    photo *= plan.photoScale;
    hetero *= plan.heteroScale;
    maintenance += plan.maintenanceAdd;
    o.phys = plan.phys;
    const harm = toxinHarm(this.toxinConcentration(o), o.armor);
    const damageLossFrac = Math.min(0.05, Math.max(0, plan.damageAdded) * 0.05);
    const damageC = Math.min(Math.max(0, o.structuralC), Math.max(0, o.structuralC) * damageLossFrac);
    const damageN = Math.min(Math.max(0, o.structuralN), Math.max(0, o.structuralN) * damageLossFrac);
    const damageP = Math.min(Math.max(0, o.structuralP), Math.max(0, o.structuralP) * damageLossFrac);
    if (damageC + damageN + damageP > 0) {
      o.structuralC -= damageC;
      o.structuralN -= damageN;
      o.structuralP -= damageP;
      this.chemicals.bury(damageC, damageN, damageP);
    }
    const paid = this.chemicals.commit({
      u: uv.u,
      v: uv.v,
      w: uv.w,
      photo,
      hetero,
      maintenance,
      dt,
      volumeUl: this.geometry.volumeUl,
      reduced: o.reduced,
      reducedN: o.reducedN,
      reducedP: o.reducedP,
      dormant: false,
      ferment: plan.ferment,
    });
    const repairC = Math.min(Math.max(0, paid.reduced), Math.max(0, plan.repair.carbon));
    const repairN = Math.min(Math.max(0, paid.reducedN), Math.max(0, plan.repair.nitrogen));
    const repairP = Math.min(Math.max(0, paid.reducedP), Math.max(0, plan.repair.phosphorus));
    o.reduced = Math.max(0, paid.reduced - repairC);
    o.reducedN = Math.max(0, paid.reducedN - repairN);
    o.reducedP = Math.max(0, paid.reducedP - repairP);
    o.structuralC += repairC;
    o.structuralN += repairN;
    o.structuralP += repairP;
    const pScale = photo > 1e-8 ? paid.photo / photo : 0;
    const hScale = hetero > 1e-8 ? paid.hetero / hetero : 0;
    const gain = photo * pScale + hetero * hScale;
    o.energy = Math.min(90, Math.max(0, o.energy + (gain - maintenance) * dt + plan.energyDelta));
    o.hypoxia = clamp(o.hypoxia + meta.damage.hypoxia * dt, 0, 1.4);
    o.osmoticHurt = clamp(o.osmoticHurt + meta.damage.osmotic * dt, 0, 1.4);
    o.heatHurt = clamp(o.heatHurt + meta.damage.heat * dt, 0, 1.4);
    o.phHurt = clamp(o.phHurt + meta.damage.ph * dt, 0, 1.4);
    o.nutrientStress = meta.state.nutrientStress;
    o.toxinStress = meta.state.toxinStress;
    if (harm > 0) {
      o.toxinStress = clamp(o.toxinStress + harm * dt * 0.25, 0, 1.4);
      o.energy = Math.max(0, o.energy - harm * dt * 0.8);
    }
    o.phase = o.dormant ? "dormant" : meta.state.phase;
    o.wound = Math.max(0, o.wound - dt);
    this.photoSum += photo * pScale * dt;
    this.respSum += (hetero * hScale + paid.respired) * dt;
    const ageRate = temperatureResponse(this.temperatureC) * 1.05 * (o.favored ? 0.62 : 1) * (o.dormant ? 0.32 : 1);
    o.age += dt * ageRate;
    if (!o.dormant && o.photo > 0.2 && o.minerals < 0.86 && Number.isFinite(dissolved)) {
      const uptake = dt * o.photo * dissolved * (0.86 - o.minerals) * 0.42;
      o.minerals = Math.min(1, o.minerals + uptake);
      this.mineralUse += uptake * 0.0018;
    }
    const photoDraw = o.photo * light * dissolved * dt * 0.00003 * (o.dormant ? 0.05 : 1);
    this.mineralUse += Number.isFinite(photoDraw) ? photoDraw : 0;
    o.minerals = Math.max(0, o.minerals - dt * (0.016 * o.photo * (0.35 + light) + 0.002));
    this.shedEps(o, uv.u, uv.v, uv.w, dt);

    if (o.photo > 0.45 && o.energy > 22 && this.nectar.length < MAX_NECTAR && simRandom() < dt * 0.35 * o.photo) {
      o.energy -= 1.1;
      const a = simRandom() * Math.PI * 2;
      this.nectar.push({
        x: o.x + Math.cos(a) * (o.radius + 4),
        y: o.y + Math.sin(a) * (o.radius + 4),
        vx: Math.cos(a) * 10,
        vy: Math.sin(a) * 10,
        e: 6 + o.photo * 5,
        life: 11 + simRandom() * 8,
      });
    }

    if (!o.dormant && o.host < 0 && o.energy > 14 && this.parcels.length < MAX_PARCELS) {
      const bud = dt * 0.0032 * (0.35 + o.mutate) * this.mutation;
      if (simRandom() < bud) {
        o.energy -= 1.3;
        this.spawnParcel(o, "vesicle", 12 + simRandom() * 4, 0.75);
      }
    }
  }

  private maybeConjugate(a: Organism, b: Organism, dt: number) {
    if (a.dormant || b.dormant) return;
    if (edibility(a, b) > 0.72 || edibility(b, a) > 0.72) return;
    const rate = 0.08 * this.mutation * (0.45 + (a.mutate + b.mutate) * 0.45);
    if (simRandom() > rate * dt) return;
    const donor = a.mutate + simRandom() * 0.12 >= b.mutate ? a : b;
    const recip = donor === a ? b : a;
    this.ensureGenes(donor);
    this.ensureGenes(recip);
    const gene = surplusGene(donor, recip, {
      armor: this.touchingToxin(recip) ? 0.42 : 0,
      photo: this.lightAt(recip.x, recip.y) > 0.55 ? 0.22 : 0,
    });
    if (!gene) return;
    const alike = Math.exp(-0.7 * geneticDistance(donor.genes, recip.genes));
    if (simRandom() > 0.78 * alike) return;
    const at = locusIndex(gene as Locus);
    const value = at >= 0 ? (donor.genes.a[at] ?? donor[gene]) : donor[gene];
    const moved = this.integrate(recip, gene, value, donor.lineage, donor.hue, "conjugate", gene);
    if (!moved) return;
    recip.genes = conjugateMobile(recip.genes, donor.genes, this.geneRng());
    donor.energy = Math.max(2, donor.energy - 1.05);
    if (this.pili.length > 18) this.pili.shift();
    this.pili.push({
      x1: donor.x,
      y1: donor.y,
      x2: recip.x,
      y2: recip.y,
      life: 0.7,
      max: 0.7,
      hue: donor.hue,
    });
  }

  private shedGenes(o: Organism, lysis: boolean) {
    if (simRandom() < 0.62) this.spawnParcel(o, "dna", 7 + simRandom() * 5, 0.45);
    const phage = lysis ? 0.3 : 0.05;
    if (simRandom() < phage) this.spawnParcel(o, "phage", 5.5 + simRandom() * 3, 1.15);
  }

  private spawnParcel(o: Organism, kind: ParcelKind, life: number, speed: number) {
    if (this.parcels.length >= MAX_PARCELS) this.parcels.shift();
    const gene = pickFragment(o);
    this.ensureGenes(o);
    const locus = gene as Locus;
    const at = locusIndex(locus);
    const allele = at >= 0 ? (o.genes.a[at] ?? o[gene]) : o[gene];
    const ang = simRandom() * Math.PI * 2;
    const spd = (10 + simRandom() * 16) * speed;
    this.parcels.push({
      x: o.x + Math.cos(ang) * (o.radius + 3),
      y: o.y + Math.sin(ang) * (o.radius + 3),
      vx: Math.cos(ang) * spd + o.vx * 0.25,
      vy: Math.sin(ang) * spd + o.vy * 0.25,
      life,
      max: life,
      kind,
      gene,
      value: o[gene],
      donor: cloneGenome(o),
      donorLineage: o.lineage,
      hue: o.hue,
      locus: gene,
      allele,
    });
  }

  private competence(o: Organism) {
    let c = 0.04 + o.mutate * 0.05;
    if (o.energy < 30) c += 0.3;
    if (o.scavenge > 0.45) c += 0.1;
    if (this.temp > 1.22 || this.temp < 0.78) c += 0.12;
    if (this.touchingToxin(o)) c += 0.4 * (1 - o.armor * 0.35);
    return Math.min(0.92, c);
  }

  private touchingToxin(o: Organism) {
    for (const tox of this.toxins) {
      if (Math.hypot(o.x - tox.x, o.y - tox.y) < tox.r) return true;
    }
    return false;
  }

  private tickParcels(dt: number) {
    for (const parcel of this.parcels) {
      const flow = this.flowAt(parcel.x, parcel.y);
      parcel.vx += flow.x * dt * 0.8 + (simRandom() - 0.5) * 10 * dt;
      parcel.vy += flow.y * dt * 0.8 + (simRandom() - 0.5) * 10 * dt;
      parcel.vx *= 0.985;
      parcel.vy *= 0.985;
      parcel.x += parcel.vx * dt;
      parcel.y += parcel.vy * dt;
      if (!this.contains(parcel.x, parcel.y, 6)) {
        const dx = parcel.x - CX;
        const dy = parcel.y - CY;
        const d = Math.hypot(dx, dy) || 1;
        const a = Math.atan2(dy, dx);
        const max = this.membraneRadius(a) - 8;
        parcel.x = CX + (dx / d) * max;
        parcel.y = CY + (dy / d) * max;
      }
      let decay = 1;
      if (parcel.kind === "dna") decay += Math.max(0, this.temp - 1) * 0.9 - this.chemistry * 0.15;
      parcel.life -= dt * decay;
    }

    if (this.parcels.length > 0) {
      for (const o of this.orgs) {
        if (o.dead || o.dormant) continue;
        for (const parcel of this.parcels) {
          if (parcel.life <= 0) continue;
          const reach = o.radius + (parcel.kind === "phage" ? 7 : 5);
          if (Math.hypot(parcel.x - o.x, parcel.y - o.y) > reach) continue;
          if (this.tryUptake(o, parcel, dt)) {
            parcel.life = 0;
            break;
          }
        }
      }
    }
    if (this.parcels.length > 0) this.parcels = this.parcels.filter((p) => p.life > 0);
  }

  private tryUptake(o: Organism, parcel: GeneParcel, dt: number) {
    const dist = genomeDistance(parcel.donor, o);
    if (parcel.donorLineage === o.lineage && dist < 0.08) return false;
    if (parcel.kind === "dna") {
      const rate = this.competence(o) * 1.7 * this.mutation;
      if (simRandom() > rate * dt) return false;
      if (simRandom() > Math.exp(-3.6 * dist)) return simRandom() < 0.7;
      return this.integrate(o, parcel.gene, parcel.allele ?? parcel.value, parcel.donorLineage, parcel.hue, "transform", parcel.locus);
    }
    if (parcel.kind === "phage") {
      if (dist > 0.72) return false;
      const rate = (1 - dist / 0.72) * 2.4 * this.mutation;
      if (simRandom() > rate * dt) return false;
      o.energy = Math.max(1, o.energy - 0.7);
      this.integrate(o, parcel.gene, parcel.allele ?? parcel.value, parcel.donorLineage, parcel.hue, "transduce", parcel.locus);
      return true;
    }
    const rate = 1.6 * Math.exp(-0.85 * dist) * (0.45 + o.mutate * 0.3) * this.mutation;
    if (simRandom() > rate * dt) return false;
    return this.integrate(o, parcel.gene, parcel.allele ?? parcel.value, parcel.donorLineage, parcel.hue, "vesicle", parcel.locus);
  }

  private integrate(
    o: Organism,
    gene: keyof Genome,
    value: number,
    donorLineage: number,
    hue: number,
    kind: HgtKind,
    locus?: string,
  ) {
    this.ensureGenes(o);
    const name = (locus && locusIndex(locus as Locus) >= 0 ? locus : gene) as Locus;
    const kindName: TransferKind = kind === "parasite" || kind === "conjugate" ? "conjugate" : kind === "transduce" ? "transduce" : kind === "vesicle" ? "vesicle" : "transform";
    const moved = transferAllele(o.genes, name, value, kindName);
    if (!moved.ok) return false;
    o.genes = moved.genome;
    this.paintPhenotype(o, this.expressionAt(o));
    o.energy = Math.max(1, o.energy - 0.35);
    this.hgtCounts[kind]++;
    this.announceHgt(o, donorLineage, gene, kind);
    this.burst(o.x, o.y, hue);
    return true;
  }

  private announceHgt(recipient: Organism, donorLineage: number, gene: keyof Genome, kind: HgtKind) {
    if (this.time - this.hgtClock[kind] < 11) return;
    this.hgtClock[kind] = this.time;
    this.lastHgt = this.time;
    const rn = this.lineages.get(recipient.lineage)?.name ?? "клетка";
    const dn = this.lineages.get(donorLineage)?.name ?? "чужой";
    const label = traitLabel(gene);
    const same = donorLineage === recipient.lineage;
    const text = same
      ? kind === "transform"
        ? `Трансформация внутри ${rn}: ген «${label}»`
        : kind === "conjugate"
          ? `Конъюгация внутри ${rn}: ген «${label}»`
          : kind === "transduce"
            ? `Трансдукция внутри ${rn}: ген «${label}»`
            : `Везикула внутри ${rn}: ген «${label}»`
      : kind === "transform"
        ? `Трансформация: ${rn} встроил «${label}» из ДНК ${dn}`
        : kind === "conjugate"
          ? `Конъюгация: ${dn} → ${rn}, ген «${label}»`
          : kind === "transduce"
            ? `Трансдукция: фаг внёс «${label}» из ${dn} в ${rn}`
            : `Везикула: ${rn} принял «${label}» от ${dn}`;
    this.pushEvent(text);
  }

  private hgtView(): HgtView {
    let dna = 0;
    let phage = 0;
    let vesicles = 0;
    for (const parcel of this.parcels) {
      if (parcel.kind === "dna") dna++;
      else if (parcel.kind === "phage") phage++;
      else vesicles++;
    }
    return { ...this.hgtCounts, dna, phage, vesicles };
  }

  private fadePili(dt: number) {
    for (const pilus of this.pili) pilus.life -= dt;
    if (this.pili.length > 0) this.pili = this.pili.filter((p) => p.life > 0);
  }

  private toxinLoad(o: Organism) {
    let cost = 0;
    for (const tox of this.toxins) cost += this.cloudCost(o, tox);
    for (const tox of this.puffs) cost += this.cloudCost(o, tox);
    return cost;
  }

  private cloudCost(o: Organism, tox: Toxin) {
    const d = Math.hypot(o.x - tox.x, o.y - tox.y);
    if (d >= tox.r) return 0;
    return (1 - d / tox.r) * tox.power * (1 - o.armor * 0.72);
  }

  private resolvePairs(dt: number) {
    for (const a of this.orgs) {
      if (a.dead) continue;
      const reach = a.radius + 28;
      this.collect(a.x, a.y, reach, this.near);
      for (const b of this.near) {
        if (b.dead || b.id <= a.id) continue;
        if (a.host === b.id || b.host === a.id) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const contact = a.radius + b.radius;
        if (dist < contact * 1.15) this.trade(a, b, dist, contact, dt);
        const eAB = edibility(a, b);
        const eBA = edibility(b, a);
        const eating = eAB > 0.3 || eBA > 0.3;
        const aHungry = a.energy < 60;
        const bHungry = b.energy < 60;
        let aAtt = eAB >= eBA;
        if (aAtt && !aHungry && bHungry && eBA > 0.3) aAtt = false;
        if (!aAtt && !bHungry && aHungry && eAB > 0.3) aAtt = true;
        const attacker = aAtt ? a : b;
        const attackerHungry = attacker === a ? aHungry : bHungry;
        if (dist < contact * 0.98 && eating && attackerHungry && attacker.sated < 0.4) {
          const prey = aAtt ? b : a;
          const e = aAtt ? eAB : eBA;
          let dps = e * (6.4 + attacker.radius * 0.35);
          if (prey.photo >= 0.45 && this.producers < 40) dps *= 0.35 + this.producers / 70;
          const flow = this.flowAt(attacker.x, attacker.y);
          const enc = encounterWeight(
            Math.max(0, dist - contact),
            Math.hypot(attacker.vx, attacker.vy) / 70,
            Math.hypot(flow.x, flow.y),
          );
          const cap = captureProbability(asEco(attacker), asEco(prey));
          const scale = (0.55 + 0.45 * cap) * (0.65 + 0.35 * enc);
          const avail = Math.max(0, prey.reduced);
          const want = dps * 0.5 * 0.000045 * scale;
          const takeC = Math.min(avail, want);
          if (takeC > 1e-12 && avail > 0) {
            const share = takeC / avail;
            const takeN = Math.max(0, prey.reducedN) * share;
            const takeP = Math.max(0, prey.reducedP) * share;
            prey.reduced -= takeC;
            prey.reducedN -= takeN;
            prey.reducedP -= takeP;
            const meal = partitionMeal(takeC, 0.42 + attacker.hunt * 0.15);
            const keptFrac = meal.kept / takeC;
            attacker.reduced += meal.kept;
            attacker.reducedN += takeN * keptFrac;
            attacker.reducedP += takeP * keptFrac;
            this.chemicals.bury(meal.waste, takeN * (1 - keptFrac), takeP * (1 - keptFrac));
            const energy = takeC / 0.000045;
            prey.energy -= energy;
            attacker.energy = Math.min(90, attacker.energy + energy * 0.9);
            attacker.sated = 0.5;
            this.predationSum += takeC;
          }
          prey.wound = 2.2;
          if (prey.venom > 0.35) {
            attacker.energy -= prey.venom * (4.2 + prey.radius * 0.15) * dt;
            this.puff(prey.x, prey.y, prey.venom);
          }
          if (simRandom() < dt * 2.2) this.burst(prey.x, prey.y, prey.hue);
        } else if (dist < contact) {
          if (a.venom > 0.6 && a.venom > b.venom + 0.15) {
            const sting = a.venom * 1.45 * dt * (1 - b.armor * 0.45);
            b.energy -= sting;
            b.wound = Math.max(b.wound, 1.2);
            this.puff(b.x, b.y, a.venom * 0.7);
          } else if (b.venom > 0.6 && b.venom > a.venom + 0.15) {
            const sting = b.venom * 1.45 * dt * (1 - a.armor * 0.45);
            a.energy -= sting;
            a.wound = Math.max(a.wound, 1.2);
            this.puff(a.x, a.y, b.venom * 0.7);
          }
        }
        const minDist = contact * (eating ? 0.58 : 0.9);
        if (dist < minDist) {
          const push = ((minDist - dist) / dist) * 18;
          a.x -= dx * push * 0.5;
          a.y -= dy * push * 0.5;
          b.x += dx * push * 0.5;
          b.y += dy * push * 0.5;
        }
      }
    }
  }

  private trade(a: Organism, b: Organism, dist: number, contact: number, dt: number) {
    if (dist > contact * 1.15) return;
    const light = this.lightAt((a.x + b.x) / 2, (a.y + b.y) / 2);
    if (a.sip > 0.4 && b.sip > 0.4 && a.photo > 0.32 && b.photo > 0.32) {
      const gift = light * 1.35 * dt;
      a.energy = Math.min(90, a.energy + gift);
      b.energy = Math.min(90, b.energy + gift);
    }
    const sip = (guest: Organism, host: Organism) => {
      if (guest.sip < 0.45 || guest.photo > 0.48 || host.photo < 0.45 || host.energy < 16) return;
      const pull = (0.65 + guest.sip) * dt;
      host.energy -= pull * 0.5;
      guest.energy = Math.min(90, guest.energy + pull);
      if (guest.minerals > 0.2) host.minerals = Math.min(1, host.minerals + dt * 0.035);
    };
    sip(a, b);
    sip(b, a);
    if (dist < contact * 1.02) this.maybeConjugate(a, b, dt);
  }

  private puff(x: number, y: number, venom: number) {
    if (venom < 0.45 || this.puffs.length >= MAX_PUFFS) return;
    if (simRandom() > 0.35) return;
    const life = 1.15;
    this.puffs.push({ x, y, r: 20 + venom * 16, power: 5 + venom * 7, life, max: life });
  }

  private forage(dt: number) {
    for (const o of this.orgs) {
      if (o.dead || o.host >= 0 || o.dormant) continue;
      if (o.sated > 0) o.sated -= dt;
      if (o.photo > 0.25 && o.minerals < 0.92) {
        const m = this.nearestIn(this.moteMap, o.x, o.y, o.radius + 16);
        if (m) {
          o.minerals = Math.min(1, o.minerals + 0.55);
          o.energy = Math.min(90, o.energy + 1.5);
          m.life = 0;
          this.burst(m.x, m.y, 58);
        }
      }
      if (o.sated <= 0 && (o.filter > 0.22 || (o.venom > 0.55 && o.hunt > 0.3))) {
        const m = this.nearestIn(this.planMap, o.x, o.y, o.radius + (o.venom > 0.6 ? 28 : 18));
        if (m) {
          const bite = o.filter > 0.22 ? o.filter : 0.35;
          const reach = o.venom > 0.6 ? 1.15 : 1;
          o.energy = Math.min(90, o.energy + m.e * (0.8 + bite) * reach);
          o.sated = o.venom > 0.55 ? 0.45 : 0.85;
          m.life = 0;
          this.burst(m.x, m.y, 186);
        }
      } else if (o.sated <= 0 && o.graze > 0.55 && o.venom < 0.4 && simRandom() < 0.35) {
        const m = this.nearestIn(this.planMap, o.x, o.y, o.radius + 10);
        if (m) {
          o.energy = Math.min(90, o.energy + m.e * o.graze * 0.45);
          o.sated = 0.7;
          m.life = 0;
        }
      }
      if (o.sated <= 0 && o.sip > 0.28) {
        const m = this.nearestIn(this.necMap, o.x, o.y, o.radius + 14);
        if (m) {
          o.energy = Math.min(90, o.energy + m.e * (0.7 + o.sip));
          o.sated = 0.4;
          m.life = 0;
          this.burst(m.x, m.y, 326);
        }
      } else if (o.graze > 0.55 || o.photo > 0.7) {
        const m = this.nearestIn(this.necMap, o.x, o.y, o.radius + 10);
        if (m) {
          o.energy = Math.min(90, o.energy + m.e * 0.45);
          m.life = 0;
        }
      }
      if (o.scavenge > 0.28 || o.filter > 0.6) {
        const m = this.nearestIn(this.detMap, o.x, o.y, o.radius + 14);
        if (m) {
          const k = o.scavenge > o.filter ? o.scavenge : o.filter * 0.4;
          o.energy = Math.min(90, o.energy + m.e * k * 0.95);
          m.life = 0;
          this.burst(m.x, m.y, o.hue);
        }
      }
      if (o.sated <= 0 && (o.scavenge > 0.35 || o.filter > 0.5 || o.graze > 0.7)) {
        let best: Spore | null = null;
        let bestD = o.radius + 12;
        for (const s of this.spores) {
          if (s.life <= 0 || s.age < 36) continue;
          if (s.banked && o.scavenge < 0.94) continue;
          const d = Math.hypot(s.x - o.x, s.y - o.y);
          if (d < bestD) {
            best = s;
            bestD = d;
          }
        }
        if (best) {
          const carbon = Math.max(0, best.carbon || 0);
          if (carbon > 0) {
            const meal = partitionMeal(carbon, 0.4 + o.scavenge * 0.15);
            const keptFrac = meal.kept / carbon;
            o.reduced += meal.kept;
            o.reducedN += Math.max(0, best.n || 0) * keptFrac;
            o.reducedP += Math.max(0, best.p || 0) * keptFrac;
            this.chemicals.bury(meal.waste, Math.max(0, best.n || 0) * (1 - keptFrac), Math.max(0, best.p || 0) * (1 - keptFrac));
          }
          best.carbon = 0;
          best.n = 0;
          best.p = 0;
          o.energy = Math.min(90, o.energy + (8 + best.e) * 0.85);
          o.sated = 1.6;
          best.life = 0;
          this.burst(best.x, best.y, best.genome.hue);
        }
      }
      void dt;
    }
    this.motes = this.motes.filter((m) => m.life > 0);
    this.detritus = this.detritus.filter((m) => m.life > 0);
    this.plankton = this.plankton.filter((m) => m.life > 0);
    this.nectar = this.nectar.filter((m) => m.life > 0);
    this.spores = this.spores.filter((m) => m.life > 0);
  }

  private reap() {
    for (const o of this.orgs) {
      if (o.dead) continue;
      const cause = this.deathCause(o);
      if (cause) this.kill(o, cause !== "age", cause);
    }
  }

  private reproduce() {
    let alive = 0;
    for (const o of this.orgs) if (!o.dead) alive++;
    const shares = emptyHist();
    for (const o of this.orgs) if (!o.dead) shares[roleOf(o)]++;
    const eco = this.carryingCapacity();
    const pressure = Math.max(0, (alive - eco * 0.45) / Math.max(40, eco * 0.4));
    this.mated.clear();
    for (const o of this.orgs) {
      if (o.dead || o.dormant || o.physio === "persister" || (o.phys?.damage ?? 0) > 1 || o.nutrientStress > 0.85) continue;
      if (this.mated.has(o.id)) continue;
      const over = alive + this.pending.length - this.birthCap;
      if (over >= 36) break;
      if (over >= 0 && shares[roleOf(o)] / alive > 0.28) continue;
      const neighbors = this.countNear(o, 42);
      const scarce = this.producers < 48 && o.photo >= 0.5;
      const rare = scarce ? 0.55 : 1;
      const onHost = o.host >= 0;
      const latchTax = o.latch > 0.55 ? (onHost ? 0.8 : 1.12) : 1;
      const packed = neighbors * (1 + pressure * 0.2);
      const local = onHost ? Math.min(packed, 3) : packed;
      const threshold = (24 + o.size * 12 + local * 4.5) * rare * latchTax * (1 + Math.min(pressure, 1.3) * 0.16);
      let room = Math.max(4, (o.latch > 0.55 ? 12 : 7) - pressure * 0.85);
      if (scarce) room += 5;
      if (alive > 80 && shares[roleOf(o)] / alive > 0.42) room = Math.max(1.5, room * 0.5);
      const minAge = o.latch > 0.55 ? 6.5 : 5.5;
      if (o.energy < threshold || o.age < minAge || (!onHost && neighbors > room)) continue;
      const childReserveFraction = o.genes?.mode === "fission" ? 0.46 : 0.34;
      if (!reserveCanBuild(childReserveFraction, o.reduced, o.reducedN, o.reducedP, Math.max(1e-12, o.structuralC))) continue;
      const childEnergy = onHost ? Math.max(22, o.energy * 0.4) : o.energy * 0.42;
      o.energy *= onHost ? 0.62 : 0.5;

      if (o.spore > 0.62 && simRandom() < o.spore * 0.82) {
        const born = this.inherit(o, null, this.mutAmp(o));
        this.launchSpore(o, born.traits, born.genes);
        o.children++;
        continue;
      }

      const mate = this.pickMate(o);
      if (mate) {
        this.mated.add(o.id);
        this.mated.add(mate.id);
        const born = this.inherit(o, mate, this.mutAmp(o));
        const child = this.placeChild(o, born.traits, Math.max(o.generation, mate.generation) + 1, childEnergy, born.genes);
        mate.energy = Math.max(8, mate.energy * 0.74);
        o.children++;
        mate.children++;
        const diverged = geneticDistance(born.genes, o.genes) >= SPEC;
        this.reline(child, o, true);
        this.markBirth(child.lineage);
        this.note("birth", "скрещивание");
        if (!diverged && o.lineage !== mate.lineage && this.time - this.lastCross > 12) {
          const na = this.lineages.get(o.lineage)?.name ?? "род";
          const nb = this.lineages.get(mate.lineage)?.name ?? "род";
          this.pushEvent(`Скрещивание: ${na} × ${nb}`);
          this.lastCross = this.time;
        }
        this.pending.push(child);
        continue;
      }

      const child = this.birthFrom(o, childEnergy);
      if (child) {
        o.children++;
        this.markBirth(child.lineage);
        this.note("birth", "деление");
        this.pending.push(child);
      }
    }
  }

  private pickMate(o: Organism): Organism | null {
    this.ensureGenes(o);
    if (!canMate(o.genes) || o.energy < 42 || o.latch > 0.7) return null;
    this.collect(o.x, o.y, 36 + o.radius, this.near);
    let best: Organism | null = null;
    let bestD = 99;
    for (const n of this.near) {
      if (n.dead || n.id === o.id || n.dormant || n.energy < 36 || n.age < 6) continue;
      if (this.mated.has(n.id) || n.latch > 0.7) continue;
      this.ensureGenes(n);
      if (!canMate(n.genes)) continue;
      if (Math.abs(n.size - o.size) > 0.48) continue;
      const dist = geneticDistance(o.genes, n.genes);
      const limit = o.lineage === n.lineage ? 0.62 : 0.48;
      if (dist > limit || reproductiveCompatibility(o.genes, n.genes) < 0.4 || dist >= bestD) continue;
      bestD = dist;
      best = n;
    }
    if (!best || simRandom() > 0.62) return null;
    return best;
  }

  private deathCause(o: Organism): DeathCause | null {
    if (o.hypoxia > 1) return "hypoxia";
    if (o.osmoticHurt > 1) return "osmoticStress";
    if (o.heatHurt > 1) return "temperature";
    if (o.phHurt > 1) return "pH";
    const span = o.dormant ? 48 + o.life * 300 : 20 + o.life * 64;
    if (o.energy <= 0) {
      if (o.wound > 0) return "predation";
      if (o.toxinStress > 0.55) return "toxicity";
      if (o.hypoxia > 0.7) return "hypoxia";
      if (o.osmoticHurt > 0.7) return "osmoticStress";
      if (o.heatHurt > 0.7) return "temperature";
      if (o.phHurt > 0.7) return "pH";
      return "starvation";
    }
    if (o.age > span) return "age";
    return null;
  }

  private kill(o: Organism, lysis = false, cause: DeathCause = "starvation") {
    if (o.dead) return;
    this.maybeBank(o);
    o.dead = true;
    const bits = o.radius > 11 ? 3 : 2;
    for (let i = 0; i < bits; i++) {
      if (this.detritus.length >= MAX_DET) break;
      this.detritus.push({
        x: o.x + (simRandom() - 0.5) * o.radius,
        y: o.y + (simRandom() - 0.5) * o.radius,
        vx: (simRandom() - 0.5) * 16,
        vy: (simRandom() - 0.5) * 16,
        e: 8 + o.radius * 0.45,
        life: 36 + simRandom() * 40,
      });
    }
    if (o.photo > 0.4 && this.nectar.length < MAX_NECTAR) {
      this.nectar.push({
        x: o.x,
        y: o.y,
        vx: (simRandom() - 0.5) * 12,
        vy: (simRandom() - 0.5) * 12,
        e: 7,
        life: 8 + simRandom() * 6,
      });
    }
    this.shedGenes(o, lysis);
    this.releaseBody(o);
    const line = this.lineages.get(o.lineage);
    if (line) {
      line.deaths++;
      line.lastDeath = this.extinctionCause(cause, o);
    }
    this.deathSum++;
    this.note("death", cause);
    if (this.time - this.lastDeathNote > 10) {
      this.pushEvent(this.deathLine(cause));
      this.lastDeathNote = this.time;
    }
    this.burst(o.x, o.y, o.hue);
  }

  private extinctionCause(cause: DeathCause, o: Organism) {
    if (cause === "predation" || cause === "lysis") return "predation";
    if (cause === "toxicity") return "disease";
    if (cause === "starvation") return o.upkeep > 1.22 ? "genetic load" : "resource depletion";
    if (cause === "age") return "drift";
    return "environmental shock";
  }

  private deathLine(cause: DeathCause) {
    switch (cause) {
      case "hypoxia":
        return "Клетке не хватило кислорода";
      case "osmoticStress":
        return "Соль выжала клетку";
      case "temperature":
        return "Температура добила клетку";
      case "pH":
        return "Среда стала слишком едкой";
      case "toxicity":
        return "Клетку отравили";
      case "predation":
        return "Клетку съели";
      case "lysis":
        return "Фаг разорвал клетку";
      case "age":
        return "Клетка умерла от старости";
      default:
        return "Клетка умерла от голода";
    }
  }

  private releaseBody(o: Organism) {
    this.chemicals.bury(Math.max(0, o.structuralC) + Math.max(0, o.reduced), Math.max(0, o.structuralN) + Math.max(0, o.reducedN), Math.max(0, o.structuralP) + Math.max(0, o.reducedP));
    o.structuralC = 0;
    o.structuralN = 0;
    o.structuralP = 0;
    o.reduced = 0;
    o.reducedN = 0;
    o.reducedP = 0;
    const body = (0.0014 + o.photo * 0.0009 + o.radius * 0.00004) * maintenanceFactor(o.radius, radiusOf(0.4));
    this.bury(body * 0.14);
  }

  private maybeBank(o: Organism) {
    const chance = o.spore > 0.45 ? 0.72 : o.photo > 0.55 ? 0.55 : 0;
    if (chance <= 0 || simRandom() > chance) return;
    const born = this.inherit(o, null, this.mutAmp(o) * 0.35);
    this.launchSpore(o, born.traits, born.genes);
  }

  private mutAmp(parent: Organism) {
    const line = this.lineages.get(parent.lineage);
    const founder = line && line.alive <= 2 ? 1.15 : 1;
    return 0.011 * (0.35 + parent.mutate * 0.65) * this.mutation * founder * (0.92 + (this.temp - 1) * 0.2);
  }

  private placeChild(parent: Organism, g: Genome, generation: number, energy: number, genes?: PackedGenome) {
    const o = this.makeOrg(g, parent.lineage, generation, genes);
    o.parentId = parent.id;
    const ang = simRandom() * Math.PI * 2;
    o.x = parent.x + Math.cos(ang) * (parent.radius + 4);
    o.y = parent.y + Math.sin(ang) * (parent.radius + 4);
    o.z = parent.z;
    o.vx = Math.cos(ang) * 14;
    o.vy = Math.sin(ang) * 14;
    o.energy = energy;
    o.minerals = parent.minerals * 0.7;
    o.favored = parent.favored && simRandom() < 0.35;
    if (parent.lysogenic && parent.infection) {
      o.infection = {
        genome: { ...parent.infection.genome },
        elapsed: 0,
        lysogenic: true,
      };
      o.lysogenic = true;
    }
    this.contain(o);
    const fraction = parent.genes?.mode === "fission" ? 0.46 : 0.34;
    const childC = Math.min(Math.max(0, parent.reduced), Math.max(0, parent.structuralC) * fraction);
    const childN = Math.min(Math.max(0, parent.reducedN), Math.max(0, parent.structuralN) * fraction);
    const childP = Math.min(Math.max(0, parent.reducedP), Math.max(0, parent.structuralP) * fraction);
    parent.reduced -= childC;
    parent.reducedN -= childN;
    parent.reducedP -= childP;
    o.structuralC = childC;
    o.structuralN = childN;
    o.structuralP = childP;
    o.reduced = 0;
    o.reducedN = 0;
    o.reducedP = 0;
    this.burst(o.x, o.y, o.hue);
    return o;
  }

  private birthFrom(parent: Organism, energy?: number) {
    const born = this.inherit(parent, null, this.mutAmp(parent));
    const o = this.placeChild(parent, born.traits, parent.generation + 1, energy ?? Math.max(16, parent.energy * 0.45), born.genes);
    this.reline(o, parent, true);
    return o;
  }

  private launchSpore(parent: Organism, g: Genome, genes?: PackedGenome) {
    if (this.spores.length >= MAX_SPORES) {
      let victim = 0;
      const rank = (p: Spore) => (p.banked ? 2 : 0) + Math.min(p.age / 90, 1.2);
      for (let i = 1; i < this.spores.length; i++) {
        if (rank(this.spores[i]!) < rank(this.spores[victim]!)) victim = i;
      }
      const gone = this.spores[victim];
      if (gone) this.chemicals.bury(gone.carbon || 0, gone.n || 0, gone.p || 0);
      this.spores.splice(victim, 1);
    }
    const ang = simRandom() * Math.PI * 2;
    const spd = 26 + simRandom() * 28;
    const share = (key: "reduced" | "reducedN" | "reducedP") => {
      const bit = Math.max(0, parent[key]) * 0.22;
      parent[key] -= bit;
      return bit;
    };
    this.spores.push({
      x: parent.x + Math.cos(ang) * (parent.radius + 3),
      y: parent.y + Math.sin(ang) * (parent.radius + 3),
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      e: 8,
      life: 520 + simRandom() * 380,
      age: 0,
      hatch: 40 + simRandom() * 70,
      genome: g,
      origin: cloneGenome(parent),
      lineage: parent.lineage,
      generation: parent.generation + 1,
      banked: false,
      carbon: share("reduced"),
      n: share("reducedN"),
      p: share("reducedP"),
      genes,
    });
    this.burst(parent.x, parent.y, g.hue);
  }

  private reline(o: Organism, _reference: Genome, announce: boolean) {
    const current = this.lineages.get(o.lineage);
    const proto = current?.proto;
    const dist =
      current?.anchor && o.genes?.a ? geneticDistance(o.genes, current.anchor) : proto ? genomeDistance(o, proto) : 0;
    const compat = current?.anchor && o.genes?.a ? reproductiveCompatibility(o.genes, current.anchor) : 1;
    const far = dist >= 0.48 && compat < 0.62 && (current?.peak ?? 0) >= 8;
    if (far && current && o.genes?.a) {
      let join: Lineage | null = null;
      let joinDist = 0.42;
      for (const line of this.lineages.values()) {
        if (line.id === current.id || line.parent !== current.id || !line.anchor || line.extinct) continue;
        const d = geneticDistance(o.genes, line.anchor);
        if (d < joinDist && reproductiveCompatibility(o.genes, line.anchor) >= 0.5) {
          joinDist = d;
          join = line;
        }
      }
      if (join) {
        o.lineage = join.id;
        return;
      }
    }
    const split = far && this.time - this.lastSpec > 28;
    if (proto && current && !split) {
      const before = roleOf(proto);
      const pull = dist < 0.48 ? 0.055 : 0.012;
      for (const k of GENE_KEYS) proto[k] = clamp(proto[k] * (1 - pull) + o[k] * pull, 0, 1);
      const after = roleOf(proto);
      if (
        before !== after &&
        proto[after] > proto[before] + 0.05 &&
        current.alive >= 4 &&
        this.time - this.lastFace > 30
      ) {
        this.pushEvent(`${current.name} сменил облик: ${ROLE_LABEL[before]} → ${ROLE_LABEL[after]}`);
        this.lastFace = this.time;
      }
      return;
    }
    const say = announce && (current?.peak ?? 0) >= 8 && this.time - this.lastSpec > 20;
    const parentId = o.lineage;
    const id = this.foundLineage(o, o.generation, say, parentId, o.genes);
    o.lineage = id;
    const born = this.lineages.get(id);
    if (born) o.hue = born.hue;
  }

  private foundLineage(g: Genome, generation: number, announce: boolean, parent: number | null, anchor?: PackedGenome) {
    const id = this.nextLineage++;
    let hue = g.hue;
    if (announce) {
      const shift = 22 + simRandom() * 28;
      hue = (hue + (simRandom() < 0.5 ? -shift : shift) + 360) % 360;
    }
    const root = ROOTS[Math.floor(hue / (360 / ROOTS.length)) % ROOTS.length]!;
    const name = `${root}-${this.nameSerial++}`;
    const proto = cloneGenome(g);
    proto.hue = hue;
    const from = parent != null ? this.lineages.get(parent) : undefined;
    this.lineages.set(id, {
      id,
      name,
      hue,
      proto,
      peak: 0,
      alive: 0,
      generation,
      extinct: false,
      parent: from ? parent : null,
      born: this.time,
      births: 0,
      deaths: 0,
      anchor: anchor ?? encodeTraits(proto),
      extinctAt: 0,
      extinctCause: "",
      lastDeath: "",
    });
    if (announce) {
      this.lastSpec = this.time;
      const role = ROLE_LABEL[roleOf(proto)];
      this.pushEvent(from ? `Новый вид: ${name} от ${from.name}, ${role}` : `Новый вид: ${name}, ${role}`);
      if (this.protocolLock) this.note("speciation", name);
    }
    return id;
  }

  private ancestryOf(lineageId: number) {
    const names: string[] = [];
    let id: number | null = this.lineages.get(lineageId)?.parent ?? null;
    let guard = 0;
    while (id != null && guard++ < 40) {
      const line = this.lineages.get(id);
      if (!line) break;
      names.push(line.name);
      id = line.parent;
    }
    names.reverse();
    return names.length > 0 ? names.join(" → ") : "основатель";
  }

  private pedigreeView(focusId: number | null): PedigreeNode[] {
    const focus = focusId != null ? this.lineages.get(focusId) : undefined;
    if (!focus) return [];
    const chain: Lineage[] = [];
    const seen = new Set<number>();
    let cur: Lineage | undefined = focus;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.push(cur);
      cur = cur.parent != null ? this.lineages.get(cur.parent) : undefined;
    }
    chain.reverse();
    const node = (l: Lineage, depth: number, kind: PedigreeNode["kind"]): PedigreeNode => ({
      id: l.id,
      name: l.name,
      hue: l.hue,
      role: roleOf(l.proto),
      alive: l.alive,
      extinct: l.extinct || l.alive === 0,
      depth,
      kind,
    });
    const nodes = chain.map((l, i) => node(l, i, l.id === focus.id ? "focus" : "ancestor"));
    const depth = chain.length - 1;
    if (focus.parent != null) {
      for (const l of this.lineages.values()) {
        if (l.parent === focus.parent && l.id !== focus.id && l.alive > 0) nodes.push(node(l, depth, "sibling"));
      }
    }
    for (const l of this.lineages.values()) {
      if (l.parent === focus.id && l.alive > 0) nodes.push(node(l, depth + 1, "child"));
    }
    return nodes;
  }

  private seed(base: Genome, lineage: number, generation: number, amp: number) {
    const born = this.inoculate(base, amp);
    const o = this.makeOrg(born.traits, lineage, generation, born.genes);
    const p = this.randomPoint(o.radius + 8);
    o.x = p.x;
    o.y = p.y;
    o.energy = 22 + simRandom() * 14;
    o.minerals = 0.55 + simRandom() * 0.4;
    o.age = simRandom() * 6;
    this.orgs.push(o);
  }

  private makeOrg(g: Genome, lineage: number, generation: number, genes?: PackedGenome): Organism {
    return {
      ...g,
      id: this.nextOrg++,
      x: CX,
      y: CY,
      z: this.geometry.heightUm * 0.62,
      vx: 0,
      vy: 0,
      vz: 0,
      angle: simRandom() * Math.PI * 2,
      wander: simRandom() * Math.PI * 2,
      energy: 24,
      age: 0,
      minerals: 0.6,
      generation,
      lineage,
      children: 0,
      favored: false,
      dead: false,
      radius: radiusOf(g.size),
      focus: -1,
      dash: 0,
      host: -1,
      hostX: 0,
      hostY: 0,
      dormant: false,
      sated: 0,
      biomass: biomassPg(radiusOf(g.size)),
      density: densityOf(g.photo, g.spore),
      ...bodyStores(biomassPg(radiusOf(g.size))),
      attached: false,
      cue: 0.24,
      genes: genes ?? encodeTraits(g),
      parentId: -1,
      bornAt: this.time,
      upkeep: 1,
      migrations: 0,
      lastZone: "",
      ...freshPhysio(),
    };
  }

  private applyGenome(o: Organism, g: Genome) {
    for (const k of GENE_KEYS) o[k] = g[k];
    o.hue = g.hue;
    o.radius = radiusOf(o.size);
    o.biomass = biomassPg(o.radius);
    o.density = densityOf(o.photo, o.spore);
  }

  private contain(o: Organism) {
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y)) {
      o.x = CX;
      o.y = CY;
      o.vx = 0;
      o.vy = 0;
      return;
    }
    const dx = o.x - CX;
    const dy = o.y - CY;
    const d = Math.hypot(dx, dy) || 0.001;
    const a = Math.atan2(dy, dx);
    const max = this.membraneRadius(a) - o.radius - 2;
    if (d > max) {
      const nx = dx / d;
      const ny = dy / d;
      o.x = CX + nx * max;
      o.y = CY + ny * max;
      const vn = o.vx * nx + o.vy * ny;
      if (vn > 0) {
        o.vx -= vn * nx * 1.35;
        o.vy -= vn * ny * 1.35;
      }
    }
    if (!Number.isFinite(o.z)) o.z = this.geometry.heightUm * 0.55;
    const h = this.geometry.heightUm;
    if (o.z < 0) o.z = 0;
    else if (o.z > h) o.z = h;
  }

  private tickClimate(dt: number) {
    if (this.protocolLock) {
      if (this.dryLock || this.labEvaporate) this.integrateWater(dt);
      return;
    }
    const season = seasonOf(this.time);
    const seasonChanged = season !== this.season;
    this.season = season;
    this.weatherLeft -= dt;
    const rolled = this.weatherLeft <= 0;
    if (rolled) this.rollWeather();
    if ((seasonChanged || rolled) && this.time > 1.5) this.announceSky();

    const rising = this.weather === "rain";
    const dry = this.weather === "drought" || this.weather === "dust" || this.temp > 1.12;
    const floodRate = rising ? 0.055 * (0.4 + this.exposure) : dry ? 0.08 : 0.03;
    this.flood = clamp(this.flood + (this.floodGoal() - this.flood) * (1 - Math.exp(-dt * floodRate)), 0, 1);

    const goal = this.climateGoal();
    const k = 1 - Math.exp(-dt * 0.05 * this.exposure);
    this.skyHold.light -= dt;
    this.skyHold.temp -= dt;
    this.skyHold.chem -= dt;
    this.skyHold.vol -= dt;
    if (this.skyHold.light <= 0) this.lightPower = clamp(this.lightPower + (goal.light - this.lightPower) * k, 0.2, 1.35);
    if (this.skyHold.temp <= 0) this.temp = clamp(this.temp + (goal.temp - this.temp) * k, 0.5, 1.55);
    this.temperature.airC = temperatureCFromLegacy(goal.temp);
    if (this.airflowLeft > 0) {
      this.airflowLeft -= dt;
      if (this.airflowLeft <= 0 && !this.dryLock) {
        this.airflow = 0;
        this.windX = 0;
        this.windY = 0;
      }
    }
    if (this.skyHold.chem <= 0) this.chemistry = clamp(this.chemistry + (goal.chem - this.chemistry) * k, -1, 1);
    if (this.skyHold.vol <= 0) this.integrateWater(dt);
    this.lastVolume = this.volume;
    this.mixMedium(dt);
    if (this.weather === "snow") this.snowBank = Math.min(48, this.snowBank + dt * (0.4 + this.exposure));
    this.narrateFlood();
    this.seepFromSky(dt);
    this.settleBiology(dt);
  }

  private floodGoal() {
    if (this.weather !== "rain") return 0;
    if (this.exposure < 0.18) return 0.05;
    return clamp((this.exposure - 0.15) / 0.58, 0, 1);
  }

  private volumeGoal() {
    const base = SEASON_BASE[this.season];
    const shift = WEATHER_SHIFT[this.weather];
    const seasonal = clamp(base.vol + shift.vol, 0.84, 1.08);
    return clamp(seasonal + this.flood * (DROP_RADIUS_MAX - seasonal), VOL_MIN, DROP_RADIUS_MAX);
  }

  private rememberSolutes() {
    const v = Math.max(1e-6, this.geometry.volumeUl);
    this.saltMass = this.salt * v;
    this.mineralMass = this.mineralRich * v;
    this.organicMass = this.organic * v;
    this.siltMass = this.silt * v;
  }

  private projectSolutes() {
    const v = Math.max(1e-6, this.geometry.volumeUl);
    this.salt = clamp(this.saltMass / v, 0, 1);
    this.mineralRich = clamp(this.mineralMass / v, 0, 1);
    this.organic = clamp(this.organicMass / v, 0, 1);
    this.silt = clamp(this.siltMass / v, 0, 1);
  }

  private integrateWater(dt: number) {
    const slices = Math.min(6, Math.max(1, Math.ceil(dt / 0.05)));
    const h = dt / slices;
    for (let i = 0; i < slices; i++) this.integrateWaterSlice(h);
  }

  private integrateWaterSlice(dt: number) {
    const refill = this.exchange === "open" && this.flux.rainInput > 0 && !this.dryLock;
    const canEvap = refill || this.dryLock || this.labEvaporate;
    if (!refill && !canEvap) return;
    const bounds = volumeUlBounds(VOL_MIN, DROP_RADIUS_MAX);
    const before = this.geometry.volumeUl;
    let ul = before;
    if (refill) {
      const goalUl = geometryFromRadiusScale(this.volumeGoal(), this.contactAngle).volumeUl;
      const relax = 1 - Math.exp(-dt * 0.28);
      ul += (goalUl - ul) * relax;
    }
    const humidity =
      this.labHumidity != null
        ? this.labHumidity
        : this.dryLock
          ? Math.min(humidityOf(this.weather), 0.22)
          : humidityOf(this.weather);
    const lossPerSec = canEvap
      ? this.evaporation.lossUlPerSec({
          temperatureC: this.temperature.surfaceC,
          humidity,
          surfaceAreaUm2: this.geometry.surfaceAreaUm2,
          volumeUl: ul,
          airflow: this.airflow,
          solute: this.salt,
          pressureKPa: 101.3,
        }) * (this.dryLock || this.labEvaporate ? this.evapBoost : 1)
      : 0;
    const lostWanted = Math.min(ul * 0.2, Math.max(0, lossPerSec) * dt);
    const afterIn = ul;
    const wanted = afterIn - lostWanted;
    const stored = Math.min(bounds.max, Math.max(bounds.min, wanted));
    const left = Math.max(0, afterIn - stored);
    const evaporated = Math.min(lostWanted, left);
    const overflow = Math.max(0, left - evaporated);
    const theta = livingAngle(substrateOf(this.substrate).contactAngle, this.chemicals.eps.mean());
    const shaped = geometryFromVolumeUl(stored, theta);
    this.commitGeometry(shaped, true, evaporated, overflow);
    const drop = Math.min(0.35, evaporativeCooling(evaporated, Math.max(1e-6, before)));
    this.temperature.surfaceC = relaxTemperature(this.temperature.surfaceC - drop * 1.7, this.temperature.airC, 1.3, dt);
    this.temperature.celsius = relaxTemperature(
      this.temperature.celsius - drop * 0.4,
      (this.temperature.surfaceC + this.temperature.substrateC) / 2,
      0.7,
      dt,
    );
    this.temperature.substrateC = relaxTemperature(this.temperature.substrateC, this.temperature.airC, 0.2, dt);
    this.lastLossRate = before > 1e-8 ? evaporated / dt / before : 0;
    this.netWaterRate = before > 1e-8 ? (this.geometry.volumeUl - before) / dt / before : 0;
  }

  private microSay(kind: string, text: string) {
    const prev = this.microClock[kind] ?? -99;
    if (this.time - prev < 16) return;
    this.microClock[kind] = this.time;
    this.note(kind, text);
    this.pushEvent(text);
  }

  private containPhage(p: { x: number; y: number; vx: number; vy: number }) {
    if (this.contains(p.x, p.y, 6)) return;
    const dx = p.x - CX;
    const dy = p.y - CY;
    const d = Math.hypot(dx, dy) || 1;
    const a = Math.atan2(dy, dx);
    const max = this.membraneRadius(a) - 8;
    p.x = CX + (dx / d) * max;
    p.y = CY + (dy / d) * max;
    p.vx *= -0.4;
    p.vy *= -0.4;
  }

  private tickMicrobes(dt: number) {
    const harsh =
      this.weather === "snow" ||
      this.weather === "frost" ||
      this.temp < 0.72 ||
      this.salt > 0.62 ||
      (this.weather === "drought" && this.salt > 0.4);
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    this.microbes.tick({
      dt,
      orgs: this.orgs,
      harsh,
      volumeUl: this.geometry.volumeUl,
      signals: [this.chemicals.signalA, this.chemicals.signalB, this.chemicals.signalC],
      sampleSignal: (o) => {
        const uv = this.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
        return [
          this.chemicals.signalA.sample(uv.u, uv.v, uv.w),
          this.chemicals.signalB.sample(uv.u, uv.v, uv.w),
          this.chemicals.signalC.sample(uv.u, uv.v, uv.w),
        ];
      },
      sampleUv: (o) => this.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height),
      cells: this.chemicals.cells(),
      heightUm: height,
      cellSize: CELL,
      epsAt: (x, y) => {
        const uv = this.chemicals.coords(x, y, 0, CX, CY, foot, height);
        return this.chemicals.eps.sample(uv.u, uv.v, uv.w);
      },
      rng: { next: () => simRandom(), gauss: () => simGauss() },
      flow: (x, y) => this.flowAt(x, y),
      kill: (o) => {
        const host = this.orgs.find((body) => body.id === o.id);
        if (host) this.kill(host, false, "lysis");
      },
      transduce: (host, locus, alleleValue) => {
        const key = GENE_KEYS[locus];
        if (!key) return;
        const body = this.orgs.find((n) => n.id === host.id);
        if (!body) return;
        this.collect(host.x, host.y, 40, this.near);
        const neighbor = this.near.find((n) => n.id !== host.id && !n.dead);
        if (!neighbor) return;
        this.integrate(neighbor, key, alleleValue, body.lineage, body.hue, "transduce", key);
      },
      say: (kind, text) => this.microSay(kind, text),
    });
    for (const p of this.microbes.phages) this.containPhage(p);
  }

  private tickChemistry(dt: number) {
    const spacing = (this.geometry.footprintRadiusUm * 2) / this.chemicals.nx;
    const vol = Math.max(1e-6, this.geometry.volumeUl);
    this.chemicals.alkalinity = Math.max(0.2, 1 - this.chemistry * 0.15 + this.alkalinityBias);
    this.alkalinityBias *= Math.exp(-dt * 0.12);
    let decompPg = 0;
    for (const o of this.orgs) if (!o.dead && o.scavenge > 0.35) decompPg += o.biomass || 0;
    this.decompSum += this.chemicals.decompose(dt, this.temperatureC, vol, decompMultiplier(decompPg));
    this.chemicals.relaxEps(dt);
    this.chemicals.relaxSignals(dt);
    this.chemicals.nitrify(dt, this.temperatureC, vol);
    const open = this.exchange === "open" && this.flux.gasExchange;
    this.chemicals.exchangeGases(dt, {
      temperatureC: this.temperatureC,
      dissolvedSolids: this.chemicals.dissolvedSolids.mean(),
      mixing: 0.3 + Math.min(1.2, this.stirPower / 36) + (this.weather === "rain" ? 0.4 : 0),
      surfaceAreaUm2: this.geometry.surfaceAreaUm2,
      volumeUl: vol,
      open,
    });
    if (this.exchange === "open" && this.flux.nutrientInput > 0) {
      const recipe = this.mediumRecipe();
      this.chemicals.externalNutrients(
        dt,
        {
          doc: Math.min(1, Math.max(0, recipe.organic + this.chemistry * 0.2)),
          ammonium: recipe.mineral * 0.45,
          nitrate: recipe.mineral * 0.28,
          phosphate: recipe.mineral * 0.55,
          solids: this.chemicals.dissolvedSolids.mean(),
        },
        this.exposure,
        vol,
        true,
      );
    }
    const loss = this.lastLossRate * vol;
    const lift = Math.min(0.06, (loss * dt) / Math.max(0.05, vol));
    const gel = this.chemicals.eps.mean();
    const docD = this.chemicals.doc.diffusion;
    this.chemicals.doc.diffusion = docD / (1 + gel * 2);
    const resist = matrixResistance(this.chemicals.eps);
    this.chemicals.diffuse(dt, spacing, lift, resist);
    this.chemicals.doc.diffusion = docD;
    this.organic = clamp(this.chemicals.doc.mean(), 0, 1);
    this.salt = clamp(this.chemicals.dissolvedSolids.mean(), 0, 1);
    this.oxygenMean = clamp(this.chemicals.oxygen.mean(), 0, 1.8);
    this.rateClock += dt;
    if (this.rateClock >= 1) {
      const w = this.rateClock;
      this.rates = {
        birth: this.birthSum / w,
        death: this.deathSum / w,
        photo: this.photoSum / w,
        resp: this.respSum / w,
      };
      this.predationRate = this.predationSum / w;
      this.decompositionRate = this.decompSum / w;
      this.birthSum = 0;
      this.deathSum = 0;
      this.photoSum = 0;
      this.respSum = 0;
      this.predationSum = 0;
      this.decompSum = 0;
      this.rateClock = 0;
    }
  }

  carryingCapacity() {
    const ref = geometryFromRadiusScale(1).volumeUl;
    const v = this.geometry.volumeUl / ref;
    const space = 150 * Math.cbrt(v * v);
    const nutrients = 70 + 160 * Math.sqrt(Math.max(0, this.mineralRich)) * (0.45 + this.organic);
    const air = 50 + 70 * this.oxygenMean;
    return Math.max(40, Math.min(TECHNICAL_CAP, space + nutrients + air));
  }

  private viscosityNow() {
    const dissolved = this.salt * 0.6 + this.silt * 0.25 + this.organic * 0.15;
    return waterViscosity(this.temperatureC, dissolved) * (1 + this.chemicals.eps.mean() * 0.85);
  }

  private flowAt(x: number, y: number, z = 0) {
    const base = this.velocityField.sample(x, y, z, {
      cx: CX,
      cy: CY,
      radius: this.geometry.footprintRadiusWorld,
      stir: this.stirPower,
      mobility: mobilityFactor(this.temperatureC, this.salt * 0.6 + this.silt * 0.25),
      time: this.time,
    });
    const dx = x - CX;
    const dy = y - CY;
    const d = Math.hypot(dx, dy) || 1;
    const radial = d / Math.max(1, this.geometry.footprintRadiusWorld);
    const mob = mobilityFactor(this.temperature.surfaceC, this.salt);
    let ax = this.windX * this.airflow * 0.12;
    let ay = this.windY * this.airflow * 0.12;
    const ring = coffeeSpeed(this.lastLossRate, radial, mob);
    if (ring > 0) {
      ax += (dx / d) * ring;
      ay += (dy / d) * ring;
    }
    const height = this.geometry.heightUm;
    const onSurface = z <= 0 || z > height * 0.55;
    if (onSurface) {
      const step = 16;
      const here = this.tensionAt(x, y, radial);
      const east = this.tensionAt(x + step, y, radial);
      const north = this.tensionAt(x, y + step, radial);
      const share = z <= 0 ? 0.35 : 1;
      ax += marangoniVelocity(here, east, this.viscosityNow()) * share;
      ay += marangoniVelocity(here, north, this.viscosityNow()) * share;
    }
    const slope = slopeDrift(this.incline, this.inclineAz, mob);
    ax += slope.x;
    ay += slope.y;
    const add = Math.hypot(ax, ay);
    if (add > 16) {
      ax *= 16 / add;
      ay *= 16 / add;
    }
    return { x: base.x + ax, y: base.y + ay, z: base.z };
  }

  private tensionAt(x: number, y: number, radial: number) {
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    const uv = this.chemicals.coords(x, y, height * 0.9, CX, CY, foot, height);
    const solids = this.chemicals.dissolvedSolids.sample(uv.u, uv.v, uv.w);
    const eps = this.chemicals.eps.sample(uv.u, uv.v, uv.w);
    const edge = Math.min(1, edgeEvapWeight(radial) / 3.2);
    const local = this.temperature.surfaceC - edge * Math.max(0, this.temperature.celsius - this.temperature.surfaceC) * 0.45;
    return surfaceTension(local, solids, eps);
  }

  private mixMedium(dt: number) {
    if (this.exchange !== "open") return;
    const recipe = this.mediumRecipe();
    const k = 1 - Math.exp(-dt * 0.014 * (0.35 + this.exposure));
    const pull = (cur: number, goal: number) => clamp(cur + (goal - cur) * k, 0, 1);
    this.mineralRich = pull(this.mineralRich, recipe.mineral);
    this.salt = pull(this.salt, recipe.salt);
    this.silt = pull(this.silt, recipe.silt);
    this.influx = pull(this.influx, recipe.influx);
    this.chemicals.syncSolids(this.salt);
  }

  private mediumRecipe() {
    switch (this.weather) {
      case "rain":
        return { mineral: 0.4, organic: 0.32, salt: 0.05, silt: 0.08, influx: 0.38 };
      case "snow":
        return { mineral: 0.18, organic: 0.12, salt: 0.08, silt: 0.04, influx: 0.2 };
      case "dust":
        return { mineral: 0.84, organic: 0.38, salt: 0.72, silt: 0.9, influx: 0.78 };
      case "drought":
        return { mineral: 0.28, organic: 0.16, salt: 0.8, silt: 0.22, influx: 0.06 };
      case "frost":
        return { mineral: 0.26, organic: 0.14, salt: 0.28, silt: 0.07, influx: 0.05 };
      case "bloom":
        return { mineral: 0.58, organic: 0.76, salt: 0.14, silt: 0.1, influx: 0.3 };
      case "haze":
        return { mineral: 0.36, organic: 0.22, salt: 0.32, silt: 0.58, influx: 0.1 };
      default:
        return { mineral: 0.4, organic: 0.26, salt: 0.18, silt: 0.06, influx: 0.04 };
    }
  }

  private announceSky() {
    if (this.weather === "snow") this.pushEvent("Снег лёг на каплю. Холод запирает обмен.");
    else if (this.weather === "dust") this.pushEvent("Пыль села на воду. Мутнее, соль и минералы растут.");
    else if (this.weather === "rain") this.pushEvent("Дождь. Снаружи пришла вода, капля может разлиться.");
    else this.pushEvent(`Снаружи: ${SEASON_LABEL[this.season]}, ${WEATHER_LABEL[this.weather]}`);
  }

  private narrateFlood() {
    const area = this.volume * this.volume;
    if (this.weather === "rain" && this.flood > 0.16 && this.floodMark === "none") {
      this.pushEvent("Вода прибывает. Соли и муть расходятся по капле.");
      this.floodMark = "rise";
    }
    if (area > 8.4 && this.floodMark !== "full") {
      this.pushEvent("Капля выросла почти в десять раз. Жизнь разошлась по большой воде.");
      this.floodMark = "full";
    }
    if (this.weather !== "rain" && area < 2.1 && (this.floodMark === "rise" || this.floodMark === "full")) {
      this.pushEvent("Вода ушла. Капля сжимается, соли снова густеют.");
      this.floodMark = "ebb";
    }
    if (this.flood < 0.06 && this.weather !== "rain") this.floodMark = "none";
  }

  private climateGoal() {
    const base = SEASON_BASE[this.season];
    const shift = WEATHER_SHIFT[this.weather];
    let chem = base.chem + shift.chem + (this.organic - this.mineralRich) * 0.45 + this.salt * 0.08;
    if (this.weather === "rain") chem *= 0.55;
    return {
      light: clamp(base.light + shift.light, 0.2, 1.35),
      temp: clamp(base.temp + shift.temp, 0.5, 1.55),
      chem: clamp(chem, -1, 1),
      vol: this.volumeGoal(),
    };
  }

  private rollWeather() {
    const prev = this.weather;
    const table = WEATHER_WEIGHTS[this.season];
    let total = 0;
    for (const [, w] of table) total += w;
    let pick = simRandom() * total;
    let next: WeatherId = table[0]![0];
    for (const [id, w] of table) {
      pick -= w;
      if (pick <= 0) {
        next = id;
        break;
      }
    }
    if (next === prev) next = table[(table.findIndex((row) => row[0] === next) + 1) % table.length]![0];
    if (this.exchange === "open" && prev === "snow" && next !== "snow" && this.snowBank > 4) {
      this.flood = Math.min(1, this.flood + Math.min(0.32, this.snowBank / 80));
      this.influx = Math.min(1, this.influx + 0.42);
      this.mineralRich = Math.min(1, this.mineralRich + 0.14);
      const docIn = Math.min(1, this.organic + 0.08) - this.organic;
      this.organic = Math.min(1, this.organic + docIn);
      this.chemicals.doc.addUniform(docIn);
      this.chemicals.books.carbonIn += docIn * Math.max(1e-6, this.geometry.volumeUl);
      this.salt *= 0.7;
      this.chemicals.syncSolids(this.salt);
      this.pushEvent("Снег стаял. Талая вода принесла минералы и чужие споры.");
      this.snowBank = 0;
    }
    this.weather = next;
    this.weatherLeft = 70 + simRandom() * 80;
  }

  private seepFromSky(dt: number) {
    if (this.exchange !== "open") return;
    this.outsideAcc += dt * (0.2 + this.exposure);
    if (this.outsideAcc < 7 || this.exposure < 0.12) return;
    this.outsideAcc = 0;
    const arrive = this.flux.organismInput > 0;
    if (this.weather === "rain") {
      this.seepMinerals(4);
      if (arrive) this.seedPlankton(3);
      this.seepDetritus(1);
    } else if (this.weather === "dust") {
      this.seepMinerals(3);
      this.seepDetritus(2);
    } else if (this.weather === "snow") {
      if (arrive && simRandom() < 0.4) this.seedPlankton(1);
    } else if (this.weather === "bloom") {
      this.seepMinerals(2);
      if (arrive) this.seedPlankton(3);
    } else if (this.weather === "haze") this.seepHaze();
    else if (this.weather === "drought" && this.nectar.length > 2) this.nectar.pop();
  }

  private settleBiology(dt: number) {
    if (this.exchange !== "open" || this.flux.organismInput <= 0) return;
    if (this.influx < 0.12 || this.living() >= this.birthCap - 12) return;
    const pace = this.weather === "dust" ? 0.42 : this.weather === "rain" ? 0.14 : 0.18;
    this.bioAcc += dt * this.influx * pace * (0.35 + this.exposure);
    if (this.bioAcc < 4.2) return;
    this.bioAcc = 0;
    this.influx = Math.max(0, this.influx - 0.08);
    const dust = this.weather === "dust";
    const cold = this.weather === "snow" || this.temp < 0.7;
    const roll = simRandom();
    const base = dust
      ? roll < 0.4
        ? PRESETS.scavenger
        : roll < 0.7
          ? PRESETS.algae
          : roll < 0.86
            ? PRESETS.grazer
            : PRESETS.filter
      : cold
        ? PRESETS.spore
        : roll < 0.46
          ? PRESETS.algae
          : roll < 0.68
            ? PRESETS.filter
            : roll < 0.84
              ? PRESETS.grazer
              : roll < 0.94
                ? PRESETS.hunter
                : PRESETS.parasite;
    const born = this.inoculate(base, 0.18);
    const g = born.traits;
    const genes = born.genes;
    const pigment = locusIndex("pigment");
    genes.a[pigment] = (((genes.a[pigment] ?? 0) * 360 + 36 + simRandom() * 90) % 360) / 360;
    g.hue = (genes.a[pigment] ?? 0) * 360;
    if (dust) {
      g.armor = clamp(g.armor + 0.22, 0, 1);
      const i = locusIndex("armor");
      genes.a[i] = clamp((genes.a[i] ?? 0) + 0.22, 0, 1);
    }
    if (cold) {
      g.spore = clamp(g.spore + 0.24, 0, 1);
      g.life = clamp(g.life + 0.12, 0, 1);
      const spore = locusIndex("spore");
      const life = locusIndex("life");
      genes.a[spore] = clamp((genes.a[spore] ?? 0) + 0.24, 0, 1);
      genes.a[life] = clamp((genes.a[life] ?? 0) + 0.12, 0, 1);
    }
    const id = this.foundLineage(g, 1, false, null, genes);
    const o = this.makeOrg(g, id, 1, genes);
    const p = this.rimInside();
    if (!p) return;
    o.x = p.x;
    o.y = p.y;
    o.energy = cold ? 14 : 30;
    o.minerals = dust ? 0.9 : 0.55;
    o.dormant = cold;
    o.vx = (CX - p.x) * 0.05;
    o.vy = (CY - p.y) * 0.05;
    this.orgs.push(o);
    this.chemicals.books.carbonIn += o.structuralC + o.reduced;
    this.chemicals.books.nitrogenIn += o.structuralN + o.reducedN;
    this.chemicals.books.phosphorusIn += o.structuralP + o.reducedP;
    this.burst(o.x, o.y, o.hue);
    if (this.time - this.arriveClock > 16) {
      const name = this.lineages.get(id)?.name ?? "чужая клетка";
      const how = dust ? "в пыли" : cold ? "со снегом" : "с водой";
      this.pushEvent(`Снаружи ${how} пришла ${name}`);
      this.arriveClock = this.time;
    }
  }

  private rimInside() {
    const a = simRandom() * Math.PI * 2;
    const r = this.membraneRadius(a) * 0.9;
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r;
    return this.contains(x, y, 8) ? { x, y } : null;
  }

  private seepMinerals(n: number) {
    if (this.seepOrigin !== "open-input") return;
    for (let i = 0; i < n; i++) {
      if (this.motes.length >= MAX_MOTES) return;
      const p = this.rimInside();
      if (!p) continue;
      this.motes.push({
        x: p.x,
        y: p.y,
        vx: (CX - p.x) * 0.03,
        vy: (CY - p.y) * 0.03,
        e: 8,
        life: 999,
      });
    }
  }

  private seepDetritus(n: number) {
    for (let i = 0; i < n; i++) {
      if (this.detritus.length >= MAX_DET) return;
      const p = this.rimInside();
      if (!p) continue;
      this.detritus.push({
        x: p.x,
        y: p.y,
        vx: (CX - p.x) * 0.02,
        vy: (CY - p.y) * 0.02,
        e: 9 + simRandom() * 5,
        life: 16 + simRandom() * 14,
      });
    }
  }

  private seepHaze() {
    if (this.toxins.length >= 2) return;
    const p = this.rimInside();
    if (!p) return;
    this.toxins.push({ x: p.x, y: p.y, r: 52, power: 6.5, life: 6, max: 6 });
  }

  private spawnMinerals(dt: number) {
    if (this.mineralMoteOrigin !== "closed-cycle") return;
    this.mineralAcc += dt;
    const cap = Math.floor(48 + 40 * this.volume);
    let interval = this.motes.length < cap ? 0.2 : 0.85;
    if (this.motes.length < 16) interval = 0.1;
    if (this.mineralAcc < interval || this.motes.length >= MAX_MOTES || this.mineralRich < 0.16) return;
    this.mineralAcc = 0;
    const burst = this.motes.length < 18 ? 2 : 1;
    this.mineralRich = clamp(this.mineralRich - 0.0011 * burst, 0, 1);
    for (let i = 0; i < burst; i++) {
      const a = simRandom() * Math.PI * 2;
      const r = this.membraneRadius(a) * (0.2 + simRandom() * 0.7);
      this.motes.push({
        x: CX + Math.cos(a) * r,
        y: CY + Math.sin(a) * r,
        vx: 0,
        vy: 0,
        e: 8,
        life: 999,
      });
    }
  }

  private seedPlankton(n: number) {
    for (let i = 0; i < n && this.plankton.length < MAX_PLANK; i++) {
      const a = simRandom() * Math.PI * 2;
      const r = this.membraneRadius(a) * (0.15 + simRandom() * 0.7);
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r;
      if (!this.contains(x, y, 8)) continue;
      this.plankton.push({
        x,
        y,
        vx: (simRandom() - 0.5) * 8,
        vy: (simRandom() - 0.5) * 8,
        e: 4 + simRandom() * 2.5,
        life: 18 + simRandom() * 12,
      });
    }
  }

  private dropNectarNearLight() {
    const a = simRandom() * Math.PI * 2;
    const r = 30 + simRandom() * 80;
    this.nectar.push({
      x: this.light.x + Math.cos(a) * r,
      y: this.light.y + Math.sin(a) * r,
      vx: 0,
      vy: 0,
      e: 7,
      life: 12 + simRandom() * 8,
    });
  }

  private tickPlankton(dt: number) {
    const cap = Math.min(MAX_PLANK, Math.floor(78 + 48 * this.volume * (0.55 + this.lightPower * 0.45)));
    const born: Mote[] = [];
    for (const p of this.plankton) {
      const light = this.lightAt(p.x, p.y);
      if (light < 0.55) {
        const dx = this.light.x - p.x;
        const dy = this.light.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        p.vx += (dx / dist) * dt * 22;
        p.vy += (dy / dist) * dt * 22;
      }
      if (light < 0.16) p.life -= dt * 0.2;
      else p.life = Math.min(36, p.life + dt * 0.15);
      const scarce = this.plankton.length < 40 ? 2.2 : 1;
      if (this.plankton.length + born.length < cap && light > 0.32 && simRandom() < dt * 0.7 * scarce * Math.max(light, 0.45) * (0.8 + this.temp * 0.2)) {
        born.push({
          x: p.x + (simRandom() - 0.5) * 18,
          y: p.y + (simRandom() - 0.5) * 18,
          vx: (simRandom() - 0.5) * 12,
          vy: (simRandom() - 0.5) * 12,
          e: 4 + simRandom() * 2,
          life: 16 + simRandom() * 10,
        });
      }
    }
    for (const b of born) {
      if (this.contains(b.x, b.y, 8)) this.plankton.push(b);
    }
    if (!this.bloomed && this.plankton.length > 100) {
      this.bloomed = true;
      this.pushEvent("Цветение планктона");
    }
    if (this.plankton.length < 40) this.bloomed = false;
    if (this.simulationAssist && this.plankton.length < 28) {
      const trickle = (28 - this.plankton.length) * dt * 0.22;
      if (simRandom() < trickle) {
        const a = simRandom() * Math.PI * 2;
        const r = 24 + simRandom() * 70;
        const x = this.light.x + Math.cos(a) * r;
        const y = this.light.y + Math.sin(a) * r;
        if (this.contains(x, y, 8) && this.plankton.length < MAX_PLANK) {
          this.plankton.push({
            x,
            y,
            vx: (simRandom() - 0.5) * 8,
            vy: (simRandom() - 0.5) * 8,
            e: 4.5,
            life: 20,
          });
        }
      }
    }
  }

  private tickSpores(dt: number) {
    const floor = CY + this.membraneRadius(Math.PI / 2) * 0.5;
    for (const s of this.spores) {
      if (s.life <= 0) continue;
      s.age += dt;
      const sink =
        settlingVelocityUmPerSec(
          5,
          densityOf(s.genome.photo, Math.max(s.genome.spore, 0.7)),
          this.viscosityNow(),
          fluidDensityKgM3(this.salt, this.organic, this.chemicals.eps.mean()),
        ) * SETTLE_CLOCK;
      const terminal = sink / UM_PER_WORLD;
      s.vy += (terminal - s.vy) * Math.min(1, dt * 1.4);
      s.vx *= 0.992;
      if (s.y > floor) s.banked = true;
      s.life -= dt * (s.banked ? 0.28 : 1);
      if (s.life <= 0) {
        this.chemicals.bury(s.carbon || 0, s.n || 0, s.p || 0);
        s.carbon = 0;
        s.n = 0;
        s.p = 0;
        this.bury(0.00045);
        continue;
      }
      const ripe = s.age > s.hatch;
      const cold = this.weather === "snow" || this.weather === "frost" || this.temp < 0.78;
      const fertile = this.mineralRich > 0.08 || this.organic > 0.06;
      if (!ripe || cold || !fertile || this.living() >= this.birthCap - 4) continue;
      const o = this.makeOrg(s.genome, s.lineage, s.generation, s.genes);
      o.x = s.x;
      o.y = s.y;
      o.structuralC = s.carbon || 0;
      o.structuralN = s.n || 0;
      o.structuralP = s.p || 0;
      o.reduced = 0;
      o.reducedN = 0;
      o.reducedP = 0;
      s.carbon = 0;
      s.n = 0;
      s.p = 0;
      o.energy = 26;
      o.minerals = Math.max(0.55, 0.35 + this.mineralRich * 0.45);
      this.contain(o);
      this.reline(o, s.origin, true);
      this.markBirth(o.lineage);
      this.pending.push(o);
      this.burst(s.x, s.y, s.genome.hue);
      if (this.producers < 8 && this.time - this.lastHatch > 24) {
        this.pushEvent("Из осадка проросли споры");
        this.lastHatch = this.time;
      }
      s.life = 0;
    }
  }

  private moveMotes(list: Mote[], dt: number, decay: boolean, convert: boolean) {
    for (const m of list) {
      const flow = this.flowAt(m.x, m.y);
      m.vx += flow.x * dt * 0.8 + (simRandom() - 0.5) * 8 * dt;
      m.vy += flow.y * dt * 0.8 + (simRandom() - 0.5) * 8 * dt;
      m.vx *= 0.98;
      m.vy *= 0.98;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      const radial = Math.hypot(m.x - CX, m.y - CY) / Math.max(1, this.geometry.footprintRadiusWorld);
      const sit = depositionChance({
        radial,
        heightFrac: 0.08,
        speed: Math.hypot(m.vx, m.vy),
        adhesion: substrateOf(this.substrate).adhesion,
        eps: this.chemicals.eps.mean(),
        shear: this.stirPower,
      });
      if (sit > 0.55 && resuspensionRate(this.stirPower, substrateOf(this.substrate).adhesion) < 0.25) {
        m.vx *= 0.25;
        m.vy *= 0.25;
      }
      if (!this.contains(m.x, m.y, 6)) {
        const dx = m.x - CX;
        const dy = m.y - CY;
        const d = Math.hypot(dx, dy) || 1;
        const a = Math.atan2(dy, dx);
        const max = this.membraneRadius(a) - 8;
        m.x = CX + (dx / d) * max;
        m.y = CY + (dy / d) * max;
      }
      if (decay) {
        m.life -= dt * (this.temp > 1.05 ? 1.25 : 0.7);
        if (m.life <= 0 && convert) {
          const bite = m.e * 0.00022;
          this.organic = clamp(this.organic + bite, 0, 1);
          this.mineralRich = clamp(this.mineralRich + bite * 0.45, 0, 1);
          this.bury(bite * 0.18);
        }
      }
    }
  }

  private fadeToxins(dt: number) {
    for (const t of this.toxins) t.life -= dt;
    this.toxins = this.toxins.filter((t) => t.life > 0);
  }

  private fadePuffs(dt: number) {
    for (const t of this.puffs) t.life -= dt;
    this.puffs = this.puffs.filter((t) => t.life > 0);
  }

  private fadeSparks(dt: number) {
    for (const s of this.sparks) s.life -= dt;
    if (this.sparks.length > 40) this.sparks.splice(0, this.sparks.length - 40);
    this.sparks = this.sparks.filter((s) => s.life > 0);
  }

  private burst(x: number, y: number, hue: number) {
    if (this.sparks.length > 48) this.sparks.shift();
    this.sparks.push({ x, y, hue, life: 0.45, max: 0.45 });
  }

  private compact() {
    if (this.pending.length) {
      for (const c of this.pending) this.orgs.push(c);
      this.pending.length = 0;
    }
    let w = 0;
    for (const o of this.orgs) if (!o.dead) this.orgs[w++] = o;
    this.orgs.length = w;
  }

  private recount() {
    for (const l of this.lineages.values()) l.alive = 0;
    for (const o of this.orgs) {
      if (o.dead) continue;
      const l = this.lineages.get(o.lineage);
      if (!l) continue;
      l.alive++;
      if (l.alive > l.peak) l.peak = l.alive;
      if (o.generation > l.generation) l.generation = o.generation;
    }
    for (const l of this.lineages.values()) {
      if (l.extinct || l.alive > 0 || l.peak < 4) continue;
      let spores = 0;
      for (const s of this.spores) if (s.lineage === l.id && s.life > 0) spores++;
      if (extinctionState(l.alive, 0, spores, l.peak) !== "extinct") continue;
      l.extinct = true;
      l.extinctAt = this.time;
      l.extinctCause = l.lastDeath || "drift";
      this.pushEvent(`${l.name} исчез`);
    }
    if (this.highlightLineage != null && !this.lineages.get(this.highlightLineage)) this.highlightLineage = null;
    this.pruneLineages();
  }

  private pruneLineages() {
    if (this.lineages.size < 160) return;
    const keep = new Set<number>();
    const hold = (start: number) => {
      let id: number | null = start;
      let guard = 0;
      while (id != null && guard++ < 40 && !keep.has(id)) {
        keep.add(id);
        id = this.lineages.get(id)?.parent ?? null;
      }
    };
    if (this.highlightLineage != null) hold(this.highlightLineage);
    for (const l of this.lineages.values()) {
      if (l.alive > 0 || this.time - l.born < 640) hold(l.id);
    }
    for (const id of this.lineages.keys()) {
      if (keep.has(id)) continue;
      const line = this.lineages.get(id);
      if (line && this.phylogeny.length < 240) {
        this.phylogeny.push({
          lineageId: line.id,
          parentLineageId: line.parent,
          generation: line.generation,
          name: line.name,
          extinct: line.extinct,
          extinctCause: line.extinctCause,
        });
      }
      this.lineages.delete(id);
    }
  }

  private countProducers() {
    let n = 0;
    for (const o of this.orgs) {
      if (!o.dead && o.photo >= 0.5 && o.photo >= o.graze && o.photo >= o.hunt && o.photo >= o.filter) n++;
    }
    this.producers = n;
  }

  private bury(amount: number) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.sediment = clamp(this.sediment + amount, 0, 1);
  }

  private tickBudget(dt: number) {
    if (!Number.isFinite(this.mineralUse)) this.mineralUse = 0;
    if (!Number.isFinite(this.organicUse)) this.organicUse = 0;
    if (!Number.isFinite(this.exudate)) this.exudate = 0;
    this.mineralRich = clamp(this.mineralRich - this.mineralUse, 0, 1);
    this.organic = clamp(this.organic - this.organicUse + this.exudate, 0, 1);
    this.mineralUse = 0;
    this.organicUse = 0;
    this.exudate = 0;
    const release = this.sediment * dt * 0.0026;
    this.sediment = Math.max(0, this.sediment - release);
    this.mineralRich = clamp(this.mineralRich + release * 0.62, 0, 1);
    this.organic = clamp(this.organic + release * 0.34, 0, 1);
  }

  private sample(dt: number) {
    this.sampleAcc += dt;
    if (this.sampleAcc < 1.4 && this.history.length > 0) return;
    this.sampleAcc = 0;
    const s = emptyHist();
    for (const o of this.orgs) {
      if (!o.dead) s[roleOf(o)]++;
    }
    this.history.push(s);
    if (this.history.length > 96) this.history.shift();
  }

  lineageName(id: number) {
    return this.lineages.get(id)?.name ?? "";
  }

  private pushEvent(text: string) {
    this.events.push({ id: this.eventSeq++, text });
    if (this.events.length > 14) this.events.shift();
  }

  private find(id: number | null) {
    if (id == null) return null;
    for (const o of this.orgs) if (o.id === id && !o.dead) return o;
    return null;
  }

  private nearestOrg(x: number, y: number, slop: number) {
    let best: Organism | null = null;
    let bestD = Infinity;
    for (const o of this.orgs) {
      if (o.dead) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < o.radius + slop && d < bestD) {
        best = o;
        bestD = d;
      }
    }
    return best;
  }

  private indexFood() {
    this.foodPoolN = 0;
    this.fillFood(this.motes, this.moteMap);
    this.fillFood(this.detritus, this.detMap);
    this.fillFood(this.plankton, this.planMap);
    this.fillFood(this.nectar, this.necMap);
  }

  private fillFood(list: Mote[], map: Map<number, Mote[]>) {
    map.clear();
    for (const m of list) {
      if (m.life <= 0) continue;
      const k = Math.floor(m.x / CELL) + Math.floor(m.y / CELL) * 2048;
      let bucket = map.get(k);
      if (!bucket) {
        bucket = this.foodPool[this.foodPoolN];
        if (!bucket) {
          bucket = [];
          this.foodPool[this.foodPoolN] = bucket;
        } else bucket.length = 0;
        this.foodPoolN++;
        map.set(k, bucket);
      }
      bucket.push(m);
    }
  }

  private nearestIn(map: Map<number, Mote[]>, x: number, y: number, rad: number): Mote | null {
    let best: Mote | null = null;
    let bestD = rad;
    const x0 = Math.floor((x - rad) / CELL);
    const x1 = Math.floor((x + rad) / CELL);
    const y0 = Math.floor((y - rad) / CELL);
    const y1 = Math.floor((y + rad) / CELL);
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const cell = map.get(ix + iy * 2048);
        if (!cell) continue;
        for (const m of cell) {
          if (m.life <= 0) continue;
          const dx = m.x - x;
          const dy = m.y - y;
          const d = Math.hypot(dx, dy);
          if (d < bestD) {
            best = m;
            bestD = d;
          }
        }
      }
    }
    return best;
  }

  private living() {
    let n = this.pending.length;
    for (const o of this.orgs) if (!o.dead) n++;
    return n;
  }

  private countNear(o: Organism, rad: number) {
    this.collect(o.x, o.y, rad, this.near);
    let n = 0;
    for (const other of this.near) if (other.id !== o.id && !other.dead) n++;
    return n;
  }

  private rebuildGrid() {
    this.spatial.clear();
    for (const o of this.orgs) {
      if (o.dead) continue;
      this.spatial.insert(o);
    }
    this.shade.clear();
    for (const o of this.orgs) {
      if (o.dead || o.photo < 0.28) continue;
      const k = Math.floor(o.x / CELL) + Math.floor(o.y / CELL) * 2048;
      this.shade.set(k, (this.shade.get(k) ?? 0) + o.photo * 0.08);
    }
  }

  private collect(x: number, y: number, rad: number, into: Organism[]) {
    this.spatial.queryRadius(x, y, rad, into);
  }

  private randomPoint(margin: number) {
    for (let i = 0; i < 24; i++) {
      const x = CX + (simRandom() - 0.5) * 2 * BASE_R * this.volume;
      const y = CY + (simRandom() - 0.5) * 2 * BASE_R * this.volume;
      if (this.contains(x, y, margin)) return { x, y };
    }
    return { x: CX, y: CY };
  }
}
