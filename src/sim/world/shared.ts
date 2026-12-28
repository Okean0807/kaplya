import { simRandom } from "../physics/rng.ts";
import { poolCarbon } from "../chemistry/environment.ts";
import { type LifePhase } from "../chemistry/metabolism.ts";
import { type PackedGenome } from "../genetics/genome.ts";
import type { Domain } from "../chemistry/phase12.ts";
import type { CellForm } from "../chemistry/phase21.ts";
import type { MolProfile } from "../chemistry/phase20.ts";
import type { Infection, MicrobialView, PhysioState } from "../microbial/types.ts";
import {
  type DropletPhase,
  type SubstrateId,
} from "../physics/surface.ts";
import {
  biteScore,
  type EcoBody,
} from "../ecology/foodweb.ts";
import { type Population } from "../ecology/metrics.ts";
import { type PaceView } from "../perf/profile.ts";
import {
  defaultPhys,
  type CellPhys,
  type PhysiologyCard,
} from "../physiology/model.ts";

export const WORLD = 1000;
export const CX = 500;
export const CY = 500;
export const BASE_R = 392;
export const CELL = 56;
/** FPS safety limit. Ecological room is carryingCapacity(). */
export const TECHNICAL_CAP = 520;
export const HARD_CAP = TECHNICAL_CAP;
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

export const SEASON_ORDER: SeasonId[] = ["spring", "summer", "autumn", "winter"];
export const SEASON_DAYS = 12;
/** Natural rain/flood target ceiling in sandbox climate (kept at sqrt(10) from v1.0). */
export const FLOOD_RADIUS_MAX = Math.sqrt(10);
/** Maximum explicit droplet radius scale (~52 uL on glass 68 deg, Phase 15). */
export const DROP_RADIUS_MAX = Math.sqrt(20);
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
  /** Phase 11, set only after the cell met copper / an antibiotic. Absent in worlds that never had them. */
  cu?: number;
  growthMult?: number;
  drugHold?: boolean;
  /** Phase 20 (A030), set only after the first stress: oxidative damage, UV or an antibiotic. */
  mol?: MolProfile;
  /** Phase 12 (A017), 21B (A034). Set by the founding preset, inherited vertically only. Not a locus. */
  domain: Domain;
  /** Phase 21B (A035). Present only in yeast; inherited like the domain. */
  form?: CellForm;
  /** Parts that the person took out in the section («Чайник», `surgery.ts`). Absent in every other cell; not inherited. */
  lost?: string[];
  /** Parts of which only some pieces were taken out; as rare as `lost` and not inherited either. */
  cuts?: Record<string, { of: number; gone: number[] }>;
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
  /** Height of its middle above the glass, µm (Phase 25). `x` and `y` are the view from above, as for a cell. */
  z: number;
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
  domain: Domain;
  form?: CellForm;
};

export type Toxin = {
  x: number;
  y: number;
  r: number;
  power: number;
  life: number;
  max: number;
};

export type Spark = {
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
  | "ammonium"
  | "nitrate"
  | "phosphate"
  | "salt"
  | "glucose"
  | "antibiotic"
  | "copper"
  | "acid"
  | "base"
  | "bicarbonate"
  | "peroxide"
  | "chelator"
  | "hardness"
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

export const GENE_DEFAULT: Genome = {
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

/**
 * Domain of each founding preset (A017). Domain is not a genome trait: it is a property of the founding lineage,
 * inherited vertically only. The reason is the ecological role, since the role sets what the cell can be:
 * - eukaryote: algae (oxygenic alga), spore (an encysting phototroph, ambiguous: bacterial endospores exist, but a
 *   photoautotroph that forms cysts is taken as an alga), grazer / school / filter (phagotrophy and ciliary
 *   filtering are eukaryotic), hunter / ambush / jelly (large phagotrophic predators; Bdellovibrio-like bacterial
 *   hunters exist, ambiguous, the large body size decides), omnivore (a mixotrophic protist).
 * - prokaryote: sip (osmotroph, small), scavenger (saprotroph, the bacteria of the laboratory), symbiont
 *   (ambiguous: photo 0.4 with sip 0.82 reads as a small photoheterotroph, prokaryote by size and uptake mode),
 *   parasite (ambiguous: the smallest body, attaches; a rickettsia-like parasite, prokaryote).
 */
export const PRESET_DOMAIN: Record<string, Domain> = {
  algae: "eukaryote",
  spore: "eukaryote",
  grazer: "eukaryote",
  school: "eukaryote",
  filter: "eukaryote",
  sip: "prokaryote",
  symbiont: "prokaryote",
  scavenger: "prokaryote",
  hunter: "eukaryote",
  ambush: "eukaryote",
  jelly: "eukaryote",
  parasite: "prokaryote",
  omnivore: "eukaryote",
};

const PRESET_BY_OBJECT = new Map<Genome, Domain>(Object.entries(PRESETS).map(([name, g]) => [g, PRESET_DOMAIN[name] ?? "prokaryote"]));

/** Domain of a founding preset object; an unknown genome object is a prokaryote (documented default). */
export function presetDomain(g: Genome): Domain {
  return PRESET_BY_OBJECT.get(g) ?? "prokaryote";
}

/**
 * Old saves have no domain. It is derived once, from the preset nearest to the lineage founder's traits;
 * if no preset is close (distance > 0.35), the cell is a prokaryote.
 */
export function inferDomain(proto: Genome): Domain {
  let best: Domain = "prokaryote";
  let d = 0.35;
  for (const [name, g] of Object.entries(PRESETS)) {
    const x = genomeDistance(g, proto);
    if (x < d) {
      d = x;
      best = PRESET_DOMAIN[name] ?? "prokaryote";
    }
  }
  return best;
}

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

export function freshPhysio() {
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

export const INITIAL_RESERVE_FRACTION = 0.2;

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
  const out = finishGenome(g);
  if (typeof g.hue === "number" && g.hue >= 0 && g.hue < 360) out.hue = g.hue;
  // Phase 20: a copy in a spore or a DNA parcel must not share the profile that the living cell keeps updating
  delete (out as Partial<Organism>).mol;
  // a daughter builds every part anew from its genes
  delete (out as Partial<Organism>).lost;
  delete (out as Partial<Organism>).cuts;
  return out;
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
  // an organism already has every field of EcoBody: no copies, this runs for each pair of neighbours
  return biteScore(a, b);
}

