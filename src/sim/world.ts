import * as organisms from "./world/organisms.ts";
import * as interactions from "./world/interactions.ts";
import * as reproduction from "./world/reproduction.ts";
import * as hgt from "./world/hgt.ts";
import * as particles from "./world/particles.ts";
import * as climate from "./world/climate.ts";
import * as persistence from "./world/persistence.ts";
import * as views from "./world/views.ts";
import type { LabControls, LabPopulation } from "./lab/controls.ts";
import { biomassPg } from "./physics/biomass.ts";
import { type BoundaryZone } from "./physics/boundary.ts";
import { geometryFromRadiusScale, geometryFromVolumeUl, volumeUlBounds, CONTACT_ANGLE, type DropletGeometry } from "./physics/droplet.ts";
import { EvaporationModel, humidityOf } from "./physics/evaporation.ts";
import { bindSimRng, Rng, simGauss, simRandom } from "./physics/rng.ts";
import { densityOf } from "./physics/sediment.ts";
import { TemperatureField } from "./physics/temperature.ts";
import { legacyTempFromC, temperatureCFromLegacy } from "./physics/units.ts";
import { VelocityField } from "./physics/velocity.ts";
import { mobilityFactor, waterViscosity } from "./physics/viscosity.ts";
import { ChemicalEnvironment, poolCarbon } from "./chemistry/environment.ts";
import { type DeathCause, type LifePhase } from "./chemistry/metabolism.ts";
import type { ResourceOrigin } from "./physics/resources.ts";
import { encodeTraits, geneticDistance, locusIndex, mutate as mutateGenes, recombine, type MutationEvent, type PackedGenome, type RngLike } from "./genetics/genome.ts";
import { extinctionState } from "./genetics/population.ts";
import { NEUTRAL, realize, type ExpressionContext } from "./genetics/realize.ts";
import { adhesionChance, detachChance, matrixResistance, matrixShelter } from "./microbial/biofilm.ts";
import { MicrobialProcesses } from "./microbial/processes.ts";
import { cheatsSignal, producesSignal } from "./microbial/signals.ts";
import type { Infection, MicrobialView, PhysioState } from "./microbial/types.ts";
import {
  coffeeSpeed,
  edgeEvapWeight,
  evaporativeCooling,
  livingAngle,
  marangoniVelocity,
  relaxTemperature,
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
  type EcoBody,
} from "./ecology/foodweb.ts";
import { type Population } from "./ecology/metrics.ts";
import { oxygenStyle, taxisStep } from "./ecology/taxis.ts";
import { strategiesOf, type TrophicStrategy } from "./ecology/trophic.ts";
import { UniformGrid } from "./perf/spatial.ts";
import { StepMeter, type PaceView } from "./perf/profile.ts";
import { lockedMode, type PerformanceMode } from "./perf/modes.ts";
import { JOURNAL_CAP, LAB_LOG_CAP } from "./perf/retention.ts";
import {
  defaultPhys,
  epsShedMass,
  type CellPhys,
  type PhysiologyCard,
} from "./physiology/model.ts";

export const WORLD = 1000;
export const CX = 500;
export const CY = 500;
export const BASE_R = 392;
export const CELL = 56;
/** FPS safety limit. Ecological room is carryingCapacity(). */
const TECHNICAL_CAP = 520;
const HARD_CAP = TECHNICAL_CAP;
export const MAX_MOTES = 210;
export const MAX_DET = 170;
export const MAX_PLANK = 150;
export const MAX_NECTAR = 90;
export const MAX_SPORES = 72;
export const MAX_PUFFS = 12;
export const MAX_PARCELS = 56;
export const SPEC = 0.24;
export const SAVE_KEY = "kaplya-world-v2";
export const SAVE_KEY_V1 = "kaplya-world-v1";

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
export const VOL_MIN = 0.24;
/** Wall-clock scale of ×1: one drop-second takes ten real seconds, so a day lasts about eight minutes. */
export const REAL_PACE = 0.1;
export const SPEEDS = [1, 5, 10, 20, 50, 100] as const;
export type SimSpeed = (typeof SPEEDS)[number];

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

export type Mote = {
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

export type Toxin = {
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

export type Lineage = {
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

export const GENE_KEYS: (keyof Genome)[] = [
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

export function finishGenome(g: Partial<Genome>): Genome {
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

export const ROOTS = [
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

export const TRAITS: { key: keyof Genome; label: string }[] = [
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

export function nearestSpeed(n: number | undefined): SimSpeed {
  if (n === 3) return 5;
  if (n === 8) return 10;
  for (const speed of SPEEDS) if (speed === n) return speed;
  return 1;
}

export function seasonOf(time: number): SeasonId {
  const day = Math.floor(time / 48);
  return SEASON_ORDER[Math.floor(day / SEASON_DAYS) % SEASON_ORDER.length] ?? "spring";
}

export function clamp(v: number, a: number, b: number) {
  if (!Number.isFinite(v)) return (a + b) * 0.5;
  return v < a ? a : v > b ? b : v;
}

export function columnMeanOf(field: { nx: number; ny: number; nz: number; get(i: number, j: number, k: number): number }) {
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

export function radiusOf(size: number) {
  return 4.6 + size * 12;
}

const INITIAL_RESERVE_FRACTION = 0.2;

export function bodyStores(biomass: number) {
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

export function emptyHist(): HistSample {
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

export function cloneGenome(g: Genome): Genome {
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

export function emptyHgt(): Record<HgtKind, number> {
  return { transform: 0, conjugate: 0, transduce: 0, vesicle: 0, parasite: 0 };
}

export function traitLabel(key: keyof Genome) {
  for (const t of TRAITS) if (t.key === key) return t.label.toLowerCase();
  return "ген";
}

export function pickFragment(g: Genome): keyof Genome {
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

export function surplusGene(donor: Genome, recip: Genome, bias: { armor: number; photo: number }): keyof Genome | null {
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

export function behaviorsOf(o: Organism): string[] {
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

export function asEco(o: Organism): EcoBody {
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

export function edibility(a: Organism, b: Organism) {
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
  /** @internal world module */
  geometry: DropletGeometry = geometryFromRadiusScale(1);
  /** @internal world module */
  temperature = new TemperatureField(20);
  private velocityField = new VelocityField();
  private evaporation = new EvaporationModel();
  /** @internal world module */
  substrate: SubstrateId = "glass";
  /** @internal world module */
  contactAngle = CONTACT_ANGLE;
  /** @internal world module */
  incline = 0;
  private inclineAz = 0;
  /** @internal world module */
  dryLock = false;
  /** @internal world module */
  evapBoost = 1;
  /** @internal world module */
  airflow = 0;
  /** @internal world module */
  airflowLeft = 0;
  /** @internal world module */
  windX = 0;
  /** @internal world module */
  windY = 0;
  /** @internal world module */
  lastLossRate = 0;
  /** @internal world module */
  netWaterRate = 0;
  /** @internal world module */
  water: WaterLedger = { initial: 0, input: 0, evaporated: 0, overflow: 0 };
  chemicals = new ChemicalEnvironment();
  /** Biofilm, signals, phages and dormancy. The droplet still owns the fields. */
  readonly microbes = new MicrobialProcesses();
  /** @internal world module */
  microClock: Record<string, number> = {};
  mode: SimMode = "sandbox";
  exchange: ExchangeMode = "open";
  /** Population rescue and free plankton trickle. Off in laboratory mode. */
  simulationAssist = true;
  /** Experiment lock. Weather, immigration and climate drift stay off. Sandbox never sets this. */
  protocolLock = false;
  /** Canvas keeps painting but does not advance time while an experiment owns the step. */
  experimentHold = false;
  /** @internal world module */
  labEvaporate = false;
  /** @internal world module */
  labHumidity: number | null = null;
  /** @internal world module */
  birthCap = HARD_CAP;
  private labLog: SimEvent[] = [];
  fieldView: FieldView | null = null;
  flux = { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 };
  readonly rng: Rng;
  /** Mean of the oxygen field, 0–1. Feeds carrying capacity, not the old metabolic formulas. */
  private oxygenMean = 0.72;
  /** @internal world module */
  mineralMoteOrigin: ResourceOrigin = "closed-cycle";
  /** @internal world module */
  seepOrigin: ResourceOrigin = "open-input";
  /** @internal world module */
  journal: SimEvent[] = [];
  /** @internal world module */
  photoSum = 0;
  /** @internal world module */
  respSum = 0;
  /** @internal world module */
  birthSum = 0;
  /** @internal world module */
  deathSum = 0;
  /** @internal world module */
  predationSum = 0;
  private decompSum = 0;
  /** @internal world module */
  predationRate = 0;
  /** @internal world module */
  decompositionRate = 0;
  private mutationLog: MutationEvent[] = [];
  /** Temporary pH shock. Climate relaxes it. */
  private alkalinityBias = 0;
  /** @internal world module */
  rateClock = 0;
  /** @internal world module */
  rates = { birth: 0, death: 0, photo: 0, resp: 0 };
  /** @internal world module */
  lastDeathNote = -20;
  /** @internal world module */
  weatherLeft = 90;
  /** @internal world module */
  outsideAcc = 0;
  /** @internal world module */
  skyHold = { light: 0, temp: 0, chem: 0, vol: 0 };
  /** @internal world module */
  lastVolume = 1;
  /** @internal world module */
  snowBank = 0;
  private bioAcc = 0;
  /** @internal world module */
  floodMark: "none" | "rise" | "full" | "ebb" = "none";
  /** @internal world module */
  arriveClock = -30;
  /** @internal world module */
  mineralUse = 0;
  private organicUse = 0;
  private exudate = 0;
  /** @internal world module */
  shade = new Map<number, number>();
  /** @internal world module */
  lastFace = -40;
  /** @internal world module */
  lastHatch = -40;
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

  /** @internal world module */
  resetWaterBook() {
    this.water = { initial: this.geometry.volumeUl, input: 0, evaporated: 0, overflow: 0 };
  }
  get droplet(): DropletGeometry {
    return this.geometry;
  }

  /** @internal world module */
  lineages = new Map<number, Lineage>();
  /** @internal world module */
  phylogeny: {
    lineageId: number;
    parentLineageId: number | null;
    generation: number;
    name: string;
    extinct: boolean;
    extinctCause: string;
  }[] = [];
  /** @internal world module */
  events: WorldEvent[] = [];
  /** @internal world module */
  history: HistSample[] = [];
  /** @internal world module */
  nextOrg = 1;
  /** @internal world module */
  nextLineage = 1;
  /** @internal world module */
  nameSerial = 1;
  /** @internal world module */
  eventSeq = 1;
  /** @internal world module */
  lastSpec = -20;
  /** @internal world module */
  lastCross = -20;
  /** @internal world module */
  lastHgt = -20;
  /** @internal world module */
  hgtCounts = emptyHgt();
  /** @internal world module */
  hgtClock: Record<HgtKind, number> = {
    transform: -30,
    conjugate: -30,
    transduce: -30,
    vesicle: -30,
    parasite: -30,
  };
  /** @internal world module */
  mineralAcc = 0;
  private sampleAcc = 0;
  /** @internal world module */
  stirPower = 0;
  private spatial = new UniformGrid<Organism>(CELL);
  /** @internal world module */
  near: Organism[] = [];
  /** @internal world module */
  pending: Organism[] = [];
  /** @internal world module */
  moteMap = new Map<number, Mote[]>();
  /** @internal world module */
  detMap = new Map<number, Mote[]>();
  /** @internal world module */
  planMap = new Map<number, Mote[]>();
  /** @internal world module */
  necMap = new Map<number, Mote[]>();
  /** @internal world module */
  foodPool: Mote[][] = [];
  /** @internal world module */
  foodPoolN = 0;
  /** @internal world module */
  mated = new Set<number>();
  /** @internal world module */
  bloomed = false;
  private planRescue = 0;
  /** @internal world module */
  producers = 0;
  /** @internal world module */
  latchers = 0;
  /** @internal world module */
  venoms = 0;
  /** @internal world module */
  headcount = 0;
  private rescueAcc = 0;
  /** @internal world module */
  occupied = new Set<number>();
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
    return views.conservation(this);
  }

  /** Visible numerical failures. Nothing here is repaired. */
  numerics(): string[] {
    return views.numerics(this);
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
    return views.fieldRaster(this);
  }

  sampleFlow(x: number, y: number) {
    return this.flowAt(x, y);
  }

  private physicsRaster(nx: number, ny: number, kind: "temp" | "evap" | "tension" | "deposit") {
    return views.physicsRaster(this, nx, ny, kind);
  }

  /** @internal world module */
  markBooks() {
    const stores = this.stores();
    this.chemicals.mark(this.geometry.volumeUl, stores.c, stores.n, stores.p);
  }

  /** @internal world module */
  stores() {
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

  /** @internal world module */
  note(type: string, detail: string) {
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
    return views.snapshot(this);
  }

  /** @internal world module */
  markBirth(id: number) {
    const line = this.lineages.get(id);
    if (line) line.births++;
    this.birthSum++;
  }

  /** @internal world module */
  geneRng(): RngLike {
    return { next: () => simRandom(), gauss: () => simGauss() };
  }

  /** @internal world module */
  expressionAt(o: Organism): ExpressionContext {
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

  /** @internal world module */
  ensureGenes(o: Organism) {
    if (!o.genes?.a) o.genes = encodeTraits(o);
  }

  /** Inherit alleles, then let the birthplace set expression. Plastic state is not copied. */
  /** @internal world module */
  inherit(parent: Organism, mate: Organism | null, amp: number): { traits: Genome; genes: PackedGenome } {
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

  /** @internal world module */
  paintPhenotype(o: Organism, env: ExpressionContext) {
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
    return views.geneticsView(this);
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
  /** @internal world module */
  chemotaxis(o: Organism, dt: number) {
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

  /** @internal world module */
  stick(o: Organism, zone: BoundaryZone, dt: number) {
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

  /** @internal world module */
  shedEps(o: Organism, u: number, v: number, w: number, dt: number) {
    if (o.dormant || o.physio === "persister") return;
    const shed = epsShedMass(o.school, o.armor, o.latch, o.quorumOn, o.reduced, dt);
    if (shed <= 1e-12) return;
    o.reduced -= shed;
    const vol = Math.max(1e-6, this.geometry.volumeUl);
    this.chemicals.eps.addAt(u, v, w, (shed / vol) * this.chemicals.cells());
  }

  /** @internal world module */
  toxinConcentration(o: Organism) {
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

  /** @internal world module */
  trophicBucket(o: Organism): "phototroph" | "heterotroph" | "predator" | "decomposer" | "parasite" {
    const strategies: TrophicStrategy[] = strategiesOf(o);
    if (strategies.includes("parasite")) return "parasite";
    if (strategies.includes("predator")) return "predator";
    if (strategies.includes("decomposer") || strategies.includes("detritivore")) return "decomposer";
    if (strategies.includes("phototroph") || strategies.includes("mixotroph")) return "phototroph";
    return "heterotroph";
  }

  private ecologyView(): EcologyView {
    return views.ecologyView(this);
  }

  private physicsView(): PhysicsView {
    return views.physicsView(this);
  }

  private mediumView(): MediumView {
    return views.mediumView(this);
  }

  capture() {
    return persistence.capture(this);
  }

  persist() {
    return persistence.persist(this);
  }

  restore() {
    return persistence.restore(this);
  }

  applyCapture(raw: string, fromOld = false) {
    return persistence.applyCapture(this, raw, fromOld);
  }

  private revive(raw: Partial<Organism>): Organism {
    return persistence.revive(this, raw);
  }

  private sowLine(preset: Genome, n: number, amp: number) {
    const id = this.foundLineage(preset, 1, false, null);
    for (let i = 0; i < n; i++) this.seed(preset, id, 1, amp);
  }

  private tickLight() {
    return climate.tickLight(this);
  }

  /** @internal world module */
  lightAt(x: number, y: number) {
    return climate.lightAt(this, x, y);
  }

  private shadeAt(x: number, y: number) {
    return climate.shadeAt(this, x, y);
  }

  private think(o: Organism, dt: number) {
    return organisms.think(this, o, dt);
  }

  private stealGene(o: Organism, host: Organism) {
    return organisms.stealGene(this, o, host);
  }

  private metabolize(o: Organism, dt: number) {
    return organisms.metabolize(this, o, dt);
  }

  /** @internal world module */
  maybeConjugate(a: Organism, b: Organism, dt: number) {
    return hgt.maybeConjugate(this, a, b, dt);
  }

  /** @internal world module */
  shedGenes(o: Organism, lysis: boolean) {
    return hgt.shedGenes(this, o, lysis);
  }

  /** @internal world module */
  spawnParcel(o: Organism, kind: ParcelKind, life: number, speed: number) {
    return hgt.spawnParcel(this, o, kind, life, speed);
  }

  private competence(o: Organism) {
    return hgt.competence(this, o);
  }

  /** @internal world module */
  touchingToxin(o: Organism) {
    for (const tox of this.toxins) {
      if (Math.hypot(o.x - tox.x, o.y - tox.y) < tox.r) return true;
    }
    return false;
  }

  private tickParcels(dt: number) {
    return hgt.tickParcels(this, dt);
  }

  private tryUptake(o: Organism, parcel: GeneParcel, dt: number) {
    return hgt.tryUptake(this, o, parcel, dt);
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
    return hgt.integrate(this, o, gene, value, donorLineage, hue, kind, locus);
  }

  private announceHgt(recipient: Organism, donorLineage: number, gene: keyof Genome, kind: HgtKind) {
    return hgt.announceHgt(this, recipient, donorLineage, gene, kind);
  }

  private hgtView(): HgtView {
    return views.hgtView(this);
  }

  private fadePili(dt: number) {
    return hgt.fadePili(this, dt);
  }

  private toxinLoad(o: Organism) {
    return organisms.toxinLoad(this, o);
  }

  private cloudCost(o: Organism, tox: Toxin) {
    return organisms.cloudCost(this, o, tox);
  }

  private resolvePairs(dt: number) {
    return interactions.resolvePairs(this, dt);
  }

  private trade(a: Organism, b: Organism, dist: number, contact: number, dt: number) {
    return interactions.trade(this, a, b, dist, contact, dt);
  }

  private puff(x: number, y: number, venom: number) {
    return interactions.puff(this, x, y, venom);
  }

  private forage(dt: number) {
    return interactions.forage(this, dt);
  }

  private reap() {
    return reproduction.reap(this);
  }

  private reproduce() {
    return reproduction.reproduce(this);
  }

  private pickMate(o: Organism): Organism | null {
    return reproduction.pickMate(this, o);
  }

  private deathCause(o: Organism): DeathCause | null {
    return reproduction.deathCause(this, o);
  }

  private kill(o: Organism, lysis = false, cause: DeathCause = "starvation") {
    return reproduction.kill(this, o, lysis, cause);
  }

  /** @internal world module */
  extinctionCause(cause: DeathCause, o: Organism) {
    if (cause === "predation" || cause === "lysis") return "predation";
    if (cause === "toxicity") return "disease";
    if (cause === "starvation") return o.upkeep > 1.22 ? "genetic load" : "resource depletion";
    if (cause === "age") return "drift";
    return "environmental shock";
  }

  /** @internal world module */
  deathLine(cause: DeathCause) {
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
    return reproduction.releaseBody(this, o);
  }

  /** @internal world module */
  maybeBank(o: Organism) {
    const chance = o.spore > 0.45 ? 0.72 : o.photo > 0.55 ? 0.55 : 0;
    if (chance <= 0 || simRandom() > chance) return;
    const born = this.inherit(o, null, this.mutAmp(o) * 0.35);
    this.launchSpore(o, born.traits, born.genes);
  }

  /** @internal world module */
  mutAmp(parent: Organism) {
    const line = this.lineages.get(parent.lineage);
    const founder = line && line.alive <= 2 ? 1.15 : 1;
    return 0.011 * (0.35 + parent.mutate * 0.65) * this.mutation * founder * (0.92 + (this.temp - 1) * 0.2);
  }

  private placeChild(parent: Organism, g: Genome, generation: number, energy: number, genes?: PackedGenome) {
    return reproduction.placeChild(this, parent, g, generation, energy, genes);
  }

  private birthFrom(parent: Organism, energy?: number) {
    return reproduction.birthFrom(this, parent, energy);
  }

  private launchSpore(parent: Organism, g: Genome, genes?: PackedGenome) {
    return reproduction.launchSpore(this, parent, g, genes);
  }

  /** @internal world module */
  reline(o: Organism, _reference: Genome, announce: boolean) {
    return reproduction.reline(this, o, _reference, announce);
  }

  private foundLineage(g: Genome, generation: number, announce: boolean, parent: number | null, anchor?: PackedGenome) {
    return reproduction.foundLineage(this, g, generation, announce, parent, anchor);
  }

  /** @internal world module */
  ancestryOf(lineageId: number) {
    return reproduction.ancestryOf(this, lineageId);
  }

  private pedigreeView(focusId: number | null): PedigreeNode[] {
    return views.pedigreeView(this, focusId);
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

  /** @internal world module */
  makeOrg(g: Genome, lineage: number, generation: number, genes?: PackedGenome): Organism {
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

  /** @internal world module */
  contain(o: Organism) {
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
    return climate.tickClimate(this, dt);
  }

  private floodGoal() {
    return climate.floodGoal(this);
  }

  private volumeGoal() {
    return climate.volumeGoal(this);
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

  /** @internal world module */
  integrateWater(dt: number) {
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

  /** @internal world module */
  viscosityNow() {
    const dissolved = this.salt * 0.6 + this.silt * 0.25 + this.organic * 0.15;
    return waterViscosity(this.temperatureC, dissolved) * (1 + this.chemicals.eps.mean() * 0.85);
  }

  /** @internal world module */
  flowAt(x: number, y: number, z = 0) {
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

  /** @internal world module */
  tensionAt(x: number, y: number, radial: number) {
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    const uv = this.chemicals.coords(x, y, height * 0.9, CX, CY, foot, height);
    const solids = this.chemicals.dissolvedSolids.sample(uv.u, uv.v, uv.w);
    const eps = this.chemicals.eps.sample(uv.u, uv.v, uv.w);
    const edge = Math.min(1, edgeEvapWeight(radial) / 3.2);
    const local = this.temperature.surfaceC - edge * Math.max(0, this.temperature.celsius - this.temperature.surfaceC) * 0.45;
    return surfaceTension(local, solids, eps);
  }

  /** @internal world module */
  mixMedium(dt: number) {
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
    return climate.announceSky(this);
  }

  private narrateFlood() {
    return climate.narrateFlood(this);
  }

  private climateGoal() {
    return climate.climateGoal(this);
  }

  private rollWeather() {
    return climate.rollWeather(this);
  }

  private seepFromSky(dt: number) {
    return climate.seepFromSky(this, dt);
  }

  /** @internal world module */
  settleBiology(dt: number) {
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

  /** @internal world module */
  rimInside() {
    const a = simRandom() * Math.PI * 2;
    const r = this.membraneRadius(a) * 0.9;
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r;
    return this.contains(x, y, 8) ? { x, y } : null;
  }

  private seepMinerals(n: number) {
    return particles.seepMinerals(this, n);
  }

  private seepDetritus(n: number) {
    return particles.seepDetritus(this, n);
  }

  private seepHaze() {
    return particles.seepHaze(this);
  }

  private spawnMinerals(dt: number) {
    return particles.spawnMinerals(this, dt);
  }

  private seedPlankton(n: number) {
    return particles.seedPlankton(this, n);
  }

  private dropNectarNearLight() {
    return particles.dropNectarNearLight(this);
  }

  private tickPlankton(dt: number) {
    return particles.tickPlankton(this, dt);
  }

  private tickSpores(dt: number) {
    return particles.tickSpores(this, dt);
  }

  private moveMotes(list: Mote[], dt: number, decay: boolean, convert: boolean) {
    return particles.moveMotes(this, list, dt, decay, convert);
  }

  private fadeToxins(dt: number) {
    return particles.fadeToxins(this, dt);
  }

  private fadePuffs(dt: number) {
    return particles.fadePuffs(this, dt);
  }

  private fadeSparks(dt: number) {
    return particles.fadeSparks(this, dt);
  }

  /** @internal world module */
  burst(x: number, y: number, hue: number) {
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

  /** @internal world module */
  recount() {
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
    return reproduction.pruneLineages(this);
  }

  private countProducers() {
    let n = 0;
    for (const o of this.orgs) {
      if (!o.dead && o.photo >= 0.5 && o.photo >= o.graze && o.photo >= o.hunt && o.photo >= o.filter) n++;
    }
    this.producers = n;
  }

  /** @internal world module */
  bury(amount: number) {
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

  /** @internal world module */
  sample(dt: number) {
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

  /** @internal world module */
  pushEvent(text: string) {
    this.events.push({ id: this.eventSeq++, text });
    if (this.events.length > 14) this.events.shift();
  }

  /** @internal world module */
  find(id: number | null) {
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
    return particles.indexFood(this);
  }

  private fillFood(list: Mote[], map: Map<number, Mote[]>) {
    return particles.fillFood(this, list, map);
  }

  /** @internal world module */
  nearestIn(map: Map<number, Mote[]>, x: number, y: number, rad: number): Mote | null {
    return particles.nearestIn(this, map, x, y, rad);
  }

  /** @internal world module */
  living() {
    let n = this.pending.length;
    for (const o of this.orgs) if (!o.dead) n++;
    return n;
  }

  /** @internal world module */
  countNear(o: Organism, rad: number) {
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

  /** @internal world module */
  collect(x: number, y: number, rad: number, into: Organism[]) {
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
