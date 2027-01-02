import * as lake from "./world/lake.ts";
import * as chemistryStep from "./world/chemistry-step.ts";
import * as microbes from "./world/microbes.ts";
import * as water from "./world/water.ts";
import * as organisms from "./world/organisms.ts";
import * as interactions from "./world/interactions.ts";
import * as reproduction from "./world/reproduction.ts";
import * as hgt from "./world/hgt.ts";
import * as particles from "./world/particles.ts";
import * as climate from "./world/climate.ts";
import * as persistence from "./world/persistence.ts";
import * as views from "./world/views.ts";
import * as sandbox from "./world/sandbox.ts";
import * as surgery from "./world/surgery.ts";
import * as toys from "./world/toys.ts";
export * from "./world/shared.ts";
import type { Domain } from "./chemistry/phase12.ts";
import { sameKind, type CellForm } from "./chemistry/phase21.ts";
import { foundingKind, speciesByName } from "./world/species21.ts";
import { isBloodForm } from "./world/species22.ts";
import { bloodParts, type BloodState } from "./blood/blood.ts";
import { treat, type ClinicId } from "./blood/clinic.ts";
import { typeDrop, type BloodGroup } from "./blood/vessel.ts";
import { BASE_R, CELL, CX, CY, DROP_RADIUS_MAX, GENE_KEYS, HARD_CAP, MAX_MOTES, PRESETS, SAVE_KEY, SAVE_KEY_V1, TECHNICAL_CAP, VOL_MIN, bodyStores, clamp, emptyHgt, emptyHist, freshPhysio, radiusOf, roleOf } from "./world/shared.ts";
import type { EcologyView, ExchangeMode, FieldView, GeneParcel, GeneticsView, Genome, HgtKind, HgtView, HistSample, Lineage, MediumView, Mote, Organism, ParcelKind, PedigreeNode, PhysicsView, Pilus, SeasonId, SimEvent, SimMode, SimSpeed, Snapshot, Spark, Spore, Toxin, WeatherId, WorldEvent } from "./world/shared.ts";
import type { LabControls, LabPopulation } from "./lab/controls.ts";
import { biomassPg } from "./physics/biomass.ts";
import { type BoundaryZone } from "./physics/boundary.ts";
import { geometryFromRadiusScale, geometryFromVolumeUl, CONTACT_ANGLE, type DropletGeometry } from "./physics/droplet.ts";
import { EvaporationModel } from "./physics/evaporation.ts";
import { bindSimRng, Rng, simGauss, simRandom } from "./physics/rng.ts";
import { densityOf } from "./physics/sediment.ts";
import { TemperatureField } from "./physics/temperature.ts";
import { legacyTempFromC, temperatureCFromLegacy } from "./physics/units.ts";
import { VelocityField } from "./physics/velocity.ts";
import { mobilityFactor, waterViscosity } from "./physics/viscosity.ts";
import { ChemicalEnvironment } from "./chemistry/environment.ts";
import { substanceOf, type SubstanceId } from "./chemistry/substances.ts";
import { type DeathCause } from "./chemistry/metabolism.ts";
import { mutationBoost } from "./chemistry/phase20.ts";
import type { ActivityBook } from "./world/activity.ts";
import { uvPulse } from "./world/molecular.ts";
import type { ResourceOrigin } from "./physics/resources.ts";
import { encodeTraits, geneticDistance, mutate as mutateGenes, recombine, type MutationEvent, type PackedGenome, type RngLike } from "./genetics/genome.ts";
import { extinctionState } from "./genetics/population.ts";
import { NEUTRAL, realize, type ExpressionContext } from "./genetics/realize.ts";
import { adhesionChance, detachChance, matrixShelter } from "./microbial/biofilm.ts";
import { hostsVirus } from "./microbial/euk-virus.ts";
import type { VirusKind } from "./microbial/types.ts";
import { MicrobialProcesses } from "./microbial/processes.ts";
import { cheatsSignal, producesSignal } from "./microbial/signals.ts";
import {
  coffeeSpeed,
  edgeEvapWeight,
  marangoniVelocity,
  slopeDrift,
  substrateOf,
  surfaceTension,
  waterGap,
  type SubstrateId,
  type WaterLedger,
} from "./physics/surface.ts";
import { oxygenCrashScale, DISTURBANCES, type DisturbanceKind } from "./ecology/disturbance.ts";
import { oxygenStyle, taxisStep } from "./ecology/taxis.ts";
import { strategiesOf, type TrophicStrategy } from "./ecology/trophic.ts";
import { UniformGrid } from "./perf/spatial.ts";
import { StepMeter } from "./perf/profile.ts";
import { lockedMode, type PerformanceMode } from "./perf/modes.ts";
import { JOURNAL_CAP, LAB_LOG_CAP } from "./perf/retention.ts";
import {
  epsShedMass,
} from "./physiology/model.ts";

/** Dissolved solids of a new pond drop. */
const POND_SALT = 0.18;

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
  /** @internal world module */
  saltMass = 0.18;
  /** @internal world module */
  mineralMass = 0.42;
  /** @internal world module */
  organicMass = 0.24;
  /** @internal world module */
  siltMass = 0.06;
  /** @internal world module */
  geometry: DropletGeometry = geometryFromRadiusScale(1);
  /** @internal world module */
  temperature = new TemperatureField(20);
  private velocityField = new VelocityField();
  /** @internal world module */
  evaporation = new EvaporationModel();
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
  /** Phase 22: the plasma world. null in the water drop. */
  blood: BloodState | null = null;
  /** Air bubbles that the person has put into the drop («Чайник»); null while there are none. */
  bubbles: toys.ToyBubble[] | null = null;
  /** Salt crystals on the floor (A086); null while there are none. */
  crystals: lake.Crystal[] | null = null;
  /** Spots of oil film on the surface (A087); null while there are none. */
  oil: lake.OilSpot[] | null = null;
  /** Salt that the water of a lake keeps coming back to (A088); null for an ordinary drop. */
  brine: number | null = null;
  /** Read-only record of what the cells do, for the views (Phase 24). Never in a save, never read by the model. */
  activity: ActivityBook | null = null;
  flux = { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 };
  readonly rng: Rng;
  /** Mean of the oxygen field, 0–1. Feeds carrying capacity, not the old metabolic formulas. */
  /** @internal world module */
  oxygenMean = 0.72;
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
  /** @internal world module */
  decompSum = 0;
  /** @internal world module */
  predationRate = 0;
  /** @internal world module */
  decompositionRate = 0;
  private mutationLog: MutationEvent[] = [];
  /** Temporary pH shock. Climate relaxes it. */
  /** @internal world module */
  alkalinityBias = 0;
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
  /** @internal world module */
  bioAcc = 0;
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

  /** @internal world module */
  commitGeometry(next: DropletGeometry, conserve: boolean, evaporatedUl: number, overflowUl = 0, runoffUl = 0, quietUl = 0) {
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
      // Phase 24: in water even the smallest change is followed, so that the books close; blood keeps its old threshold
      if (before > 1e-8 && after > 1e-8 && Math.abs(after - before) / before > (this.blood ? 1e-8 : 0)) {
        this.chemicals.scaleDissolved(before / after);
      }
      if (this.exchange === "open" && !this.blood && before > 1e-8 && after > 1e-8) {
        const left = Math.max(evaporatedUl + overflowUl + runoffUl, before - after);
        this.chemicals.gasWithWater(before, after, left, this.temperature.celsius, quietUl);
        // evaporated water leaves what is dissolved behind, water that runs off takes it along (A059, A077)
        const share = Math.min(1, (overflowUl + runoffUl) / before);
        if (share > 0) {
          this.chemicals.runOff(share, after);
          this.salt *= 1 - share;
          this.mineralRich *= 1 - share;
          this.organic *= 1 - share;
        }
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

  /** The object already holds a drop, so the next genesis has to leave nothing of it behind. */
  private used = false;

  /**
   * What genesis() does not set anew goes back to the values of a new object. Without this a second drop in the same World
   * kept the chemistry, the substances, the journal and the climate of the first one. View preferences (field view,
   * performance mode) belong to the person and stay.
   */
  private wipe() {
    this.chemicals = new ChemicalEnvironment();
    // the first genesis of a new world leaves the solids at the salt of the pond; a reused object must not differ by a bit
    this.chemicals.syncSolids(POND_SALT);
    this.geometry = geometryFromRadiusScale(1);
    this.temperature = new TemperatureField(20);
    this.mode = "sandbox";
    this.exchange = "open";
    this.simulationAssist = true;
    this.flux = { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 };
    this.journal = [];
    this.mutationLog = [];
    this.phylogeny = [];
    this.microClock = {};
    this.oxygenMean = 0.72;
    this.mineralMoteOrigin = "closed-cycle";
    this.seepOrigin = "open-input";
    this.photoSum = 0;
    this.respSum = 0;
    this.birthSum = 0;
    this.deathSum = 0;
    this.predationSum = 0;
    this.decompSum = 0;
    this.predationRate = 0;
    this.decompositionRate = 0;
    this.alkalinityBias = 0;
    this.rateClock = 0;
    this.rates = { birth: 0, death: 0, photo: 0, resp: 0 };
    this.lastDeathNote = -20;
    this.producers = 0;
    this.latchers = 0;
    this.venoms = 0;
    this.headcount = 0;
    this.mated.clear();
    this.occupied.clear();
  }

  genesis() {
    bindSimRng(this.rng);
    if (this.used) this.wipe();
    this.used = true;
    this.blood = null;
    this.bubbles = null;
    this.crystals = null;
    this.oil = null;
    this.brine = null;
    this.chemicals.heldC = 0;
    this.chemicals.heldN = 0;
    this.chemicals.heldO = 0;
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
    this.salt = POND_SALT;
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

    this.mixAges();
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

  /**
   * Pipette (stage A1): add `amount` of a registry substance (pool units; see chemistry/substances.ts) at world
   * point (x, y) at height `zUm` above the substrate (default: mid-height). Instant, into the cells of the 16×16×GRID_NZ (6)
   * grid around the point (assumption A010). Uses no random numbers. Returns the booked amount (0 if refused:
   * point outside the drop, unknown or non-pipette substance, amount ≤ 0).
   */
  addSubstance(id: SubstanceId, amount: number, x: number, y: number, zUm?: number): number {
    const def = substanceOf(id);
    if (!def || !def.pipette || !this.contains(x, y, 0)) return 0;
    const foot = this.geometry.footprintRadiusWorld;
    const height = this.geometry.heightUm;
    const uv = this.chemicals.coords(x, y, zUm ?? height * 0.5, CX, CY, foot, height);
    const booked = this.chemicals.addSubstance(id, amount, uv.u, uv.v, uv.w, this.geometry.volumeUl);
    if (booked > 0 && id === "dissolvedSolids") this.salt = clamp(this.chemicals.dissolvedSolids.mean(), 0, 1);
    if (booked > 0) this.logLab("pipette", id);
    return booked;
  }

  /**
   * Phase 13: add a pipette substance uniformly across the entire 16×16×GRID_NZ droplet grid (well-mixed laboratory dose).
   * Uses no random numbers and books exact C/N/P/O₂ and lazy substance mass.
   */
  addSubstanceUniform(id: SubstanceId, amount: number): number {
    const def = substanceOf(id);
    if (!def || !def.pipette) return 0;
    const booked = this.chemicals.addSubstanceUniform(id, amount, this.geometry.volumeUl);
    if (booked > 0 && id === "dissolvedSolids") this.salt = clamp(this.chemicals.dissolvedSolids.mean(), 0, 1);
    if (booked > 0) this.logLab("pipette", id);
    return booked;
  }

  /** Phase 17: the same dose spread over the free surface (top layer of the chemistry grid). No random numbers. */
  addSubstanceSurface(id: SubstanceId, amount: number): number {
    const booked = this.chemicals.addSubstanceSurface(id, amount, this.geometry.volumeUl);
    if (booked > 0 && id === "dissolvedSolids") this.salt = clamp(this.chemicals.dissolvedSolids.mean(), 0, 1);
    if (booked > 0) this.logLab("pipette", id);
    return booked;
  }

  /** Phase 17: free phages from the pipette, near living cells within reach of (x, y). Phages carry no booked matter. */
  releasePhages(count: number, x: number, y: number, reach = Infinity): number {
    const n = Math.min(60, Math.max(0, Math.floor(count)));
    if (n === 0) return 0;
    const anchors = this.orgs
      .filter((o) => !o.dead && Math.hypot(o.x - x, o.y - y) <= reach)
      .map((o) => ({ x: o.x, y: o.y, lineage: o.lineage, armor: o.armor }));
    if (anchors.length === 0) return 0;
    bindSimRng(this.rng);
    this.microbes.seed(n, { next: () => simRandom(), gauss: () => simGauss() }, anchors);
    this.logLab("pipette", "phage");
    return n;
  }

  /** Phase 21A: viruses of complex cells, only near cells that can host them. Returns the number released; 0 without a host. */
  releaseViruses(kind: VirusKind, count: number, x: number, y: number, reach = Infinity): number {
    const n = Math.min(60, Math.max(0, Math.floor(count)));
    const anchors = this.orgs.filter((o) => !o.dead && Math.hypot(o.x - x, o.y - y) <= reach && hostsVirus(kind, { domain: o.domain, engulf: Math.max(o.graze, o.hunt, o.filter), walled: o.form === "yeast" }));
    if (n === 0 || anchors.length === 0) return 0;
    bindSimRng(this.rng);
    this.microbes.seedViruses(kind, n, { next: () => simRandom(), gauss: () => simGauss() }, anchors);
    this.logLab("pipette", `virus:${kind}`);
    return n;
  }

  /** Phase 20 (A031): UV pulse at (x, y), dose 0..3. Returns the number of cells hit; 0 when refused. */
  uvPulse(x: number, y: number, radius: number, dose: number): number {
    return uvPulse(this, x, y, radius, dose);
  }

  /** @internal world module */
  inoculate(preset: Genome, amp: number): { traits: Genome; genes: PackedGenome; domain: Domain; form?: CellForm } {
    const born = mutateGenes(encodeTraits(preset), amp, this.geneRng(), 0);
    const kind = foundingKind(preset);
    if (kind.form === "yeast") born.genome.mode = "budding";
    const ph = realize(born.genome, NEUTRAL);
    return { traits: this.traitsFromPhenotype(preset, ph), genes: born.genome, ...kind };
  }

  /** `zUm`: height above the substrate; without it the cell starts where makeOrg puts it. */
  sow(preset: Genome, x: number, y: number, zUm?: number) {
    if (!this.contains(x, y, 12) || this.living() >= this.birthCap) return;
    bindSimRng(this.rng);
    const born = this.inoculate(preset, 0.05);
    const id = this.foundLineage(born.traits, 1, true, null, born.genes);
    const o = this.makeOrg(born.traits, id, 1, born.genes, born.domain, born.form);
    o.x = x;
    o.y = y;
    if (zUm !== undefined && Number.isFinite(zUm)) o.z = zUm;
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
    if (surgery.barren(a) || surgery.barren(b)) {
      this.pushEvent("Без ДНК и рибосом клетку не скрестить");
      return;
    }
    if (!sameKind(a, b)) {
      this.pushEvent("Эти клетки слишком разные: скрестить их нельзя");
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
    if (!o || this.living() >= this.birthCap || surgery.barren(o)) return;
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

  // --- the hand of the person on one cell («Чайник»); `step` never calls these ---
  /** Carry a cell to a place inside the drop. It is left there at rest. */
  placeCell(id: number, x: number, y: number, zUm?: number): boolean {
    return sandbox.placeCell(this, id, x, y, zUm);
  }

  /** Size, energy, health and speed of a cell as shares of their safe ranges. Reads only. */
  cellDials(id: number): sandbox.CellDials | null {
    return sandbox.cellDials(this, id);
  }

  setCellDial(id: number, dial: sandbox.CellDial, share: number): boolean {
    return sandbox.setCellDial(this, id, dial, share);
  }

  /** A twin beside the cell; null when the drop is full. */
  cloneCell(id: number): Organism | null {
    return sandbox.cloneCell(this, id);
  }

  removeCell(id: number): boolean {
    return sandbox.removeCell(this, id);
  }

  /** Take one part out of a living cell in its section; the cell lives on without what the part did. */
  removePart(id: number, part: string): boolean {
    return surgery.removePart(this, id, part);
  }

  restorePart(id: number, part: string): boolean {
    return surgery.restorePart(this, id, part);
  }

  /** The same for one piece of a part that the section draws as `of` pieces; `null` takes the next one. */
  removePiece(id: number, part: string, piece: number | null, of: number): boolean {
    return surgery.removePiece(this, id, part, piece, of);
  }

  restorePiece(id: number, part: string, of: number): boolean {
    return surgery.restorePiece(this, id, part, of);
  }

  // --- toys of «Чайник»; `step` knows only the bubbles, and only while there are some ---
  /** Stir, gather or scatter what swims near a point for `seconds` of the person's time. Moves things and nothing else. */
  churn(kind: toys.Churn, x: number, y: number, seconds: number): number {
    return toys.churn(this, kind, x, y, seconds);
  }

  /** Beam of mutations: the ids of the cells that it changed. Those in `skip` are left alone. */
  mutateNear(x: number, y: number, skip?: ReadonlySet<number>): number[] {
    return toys.mutateNear(this, x, y, skip);
  }

  /** One touch of a tool of the clinic: an illness, a drug, a cell or a procedure in the plasma (A058). */
  treat(id: ClinicId, x: number, y: number, stroke = false, donor?: BloodGroup): boolean {
    return treat(this, id, x, y, stroke, donor);
  }

  /** The transfusion is taken in hand: the plasma drop gets its group (A069). Null in the water drop. */
  typeDrop(): BloodGroup | null {
    return typeDrop(this);
  }

  /** Laser: cuts the cell under the point in two; a small, sleeping or already cut one bursts. */
  zap(x: number, y: number): toys.Zapped | null {
    return toys.zap(this, x, y);
  }

  /** Air bubble that the cells go around; a second press on it pops it. */
  toggleBubble(x: number, y: number): "placed" | "popped" | null {
    return toys.toggleBubble(this, x, y);
  }

  /** A crystal of salt on the floor of the drop (A086). */
  putCrystal(x: number, y: number): "placed" | null {
    return lake.putCrystal(this, x, y);
  }

  /** A spot of oil film (A087); a second press on it takes it away. */
  toggleOil(x: number, y: number): "placed" | "removed" | null {
    return lake.toggleOil(this, x, y);
  }

  soothe(x: number, y: number): number {
    return toys.soothe(this, x, y);
  }

  chill(x: number, y: number): number {
    return toys.chill(this, x, y);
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
    const o = this.makeOrg(born.traits, id, 1, born.genes, born.domain, born.form);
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
    if (typeof c.eps === "number" && Number.isFinite(c.eps) && c.eps >= 0) {
      // Phase 11: starting slime (EPS) level for the copper experiments; booked by markBooks() below
      this.chemicals.eps.addUniform(clamp(c.eps, 0, 1) - this.chemicals.eps.mean());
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
    if (c.populations && c.populations.length > 0 && c.book !== false) this.replacePopulations(c.populations);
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
    if (typeof c.phageCount === "number" && Number.isFinite(c.phageCount) && c.book !== false) {
      this.microbes.clear();
      const n = Math.max(0, Math.min(480, Math.floor(c.phageCount)));
      if (n > 0) {
        const anchors = this.orgs.filter((o) => !o.dead).map((o) => ({ x: o.x, y: o.y, lineage: o.lineage, armor: o.armor }));
        this.microbes.seed(n, { next: () => simRandom(), gauss: () => simGauss() }, anchors);
      }
    }
    if (c.book !== false) {
      if (c.envelopedCount) this.releaseViruses("enveloped", c.envelopedCount, CX, CY);
      if (c.giantCount) this.releaseViruses("giant", c.giantCount, CX, CY);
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
      const preset = speciesByName(row.preset);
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

  /**
   * Phase 11: balance of the lazy substances that have their own books (copper, antibiotic). Pool units
   * (mean concentration x uL). Null while no such substance was ever added.
   */
  lazyBalance(): { copper: number; antibiotic: number; copperIn: number; antibioticIn: number } | null {
    const lazy = this.chemicals.lazy;
    if (!lazy) return null;
    let inCells = 0;
    for (const o of this.orgs) if (!o.dead && o.cu) inCells += o.cu;
    const v = this.geometry.volumeUl;
    return {
      copper: lazy.copperResidual(v, inCells),
      antibiotic: lazy.drugResidual(v),
      copperIn: lazy.books.copperIn,
      antibioticIn: lazy.books.antibioticIn,
    };
  }

  /** Phase 17: residual of every reagent's own ledger, pool units. Null while none was ever added. */
  reagentBalance() {
    const lazy = this.chemicals.lazy;
    return lazy?.hasReagents() ? lazy.reagentResiduals(this.geometry.volumeUl) : null;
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

  /** A step that has begun and rests between two pieces. */
  private parts: Generator<void, void> | null = null;
  private inStep = false;

  step(dt: number) {
    this.finishStep();
    this.beginStep(dt);
    this.finishStep();
  }

  /** The drop is between the pieces of a step. */
  get midStep(): boolean {
    return this.parts !== null && !this.inStep;
  }

  /** Begin a step that `runStep` does piece by piece. `step` does the same in one go. */
  beginStep(dt: number) {
    this.finishStep();
    this.parts = this.stepParts(dt);
  }

  /** Go on with the step while `more` says so. True when no step is left. */
  runStep(more: () => boolean): boolean {
    if (!this.parts || this.inStep) return true;
    // another drop may have been stepped between the pieces
    bindSimRng(this.rng);
    this.meter.resume();
    this.inStep = true;
    try {
      while (!this.parts.next().done) {
        if (!more()) {
          this.meter.rest();
          return false;
        }
      }
      this.parts = null;
      return true;
    } catch (error) {
      this.parts = null;
      throw error;
    } finally {
      this.inStep = false;
    }
  }

  /** Whatever reads the whole drop or changes it needs a whole step. */
  finishStep() {
    if (this.parts && !this.inStep) this.runStep(() => true);
  }

  /** The step in pieces: `runStep` may rest at every `yield`. The order and the numbers do not depend on the rests. */
  private *stepParts(dt: number): Generator<void, void> {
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
    yield;
    this.tickPlankton(dt);
    this.tickSpores(dt);
    this.fadeToxins(dt);
    this.fadePuffs(dt);
    this.indexFood();
    yield;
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
      if (o.dead || isBloodForm(o.form)) continue;
      this.think(o, dt);
      this.metabolize(o, dt);
      if (o.lost || o.cuts) surgery.sufferCuts(this, o, dt);
      this.contain(o);
      yield;
    }
    if (this.blood) yield* bloodParts(this, dt);
    yield;
    this.rebuildGrid();
    meter.mark("ecology");
    this.countProducers();
    this.resolvePairs(dt);
    for (const o of this.orgs) if (!o.dead) this.contain(o);
    if (this.bubbles) toys.holdBubbles(this);
    if (this.crystals) lake.tickCrystals(this, dt);
    yield;
    this.forage(dt);
    this.reap();
    this.tickParcels(dt);
    this.fadePili(dt);
    this.rebuildGrid();
    meter.mark("evolution");
    yield;
    this.reproduce();
    this.compact();
    yield;
    this.fadeSparks(dt);
    this.recount();
    this.sample(dt);
    this.tickBudget(dt);
    meter.mark("biology");
    yield;
    this.tickMicrobes(dt);
    this.compact();
    this.recount();
    this.activity?.sweep(this.orgs, this.time);
    meter.mark("chemistry");
    yield;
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
    // only food and air steer a cell; `sampleAt` would read every field and work out pH as well
    const aheadDoc = this.chemicals.doc.sample(aheadUv.u, aheadUv.v, aheadUv.w);
    const aheadOxygen = this.chemicals.oxygen.sample(aheadUv.u, aheadUv.v, aheadUv.w);
    const hereOxygen = this.chemicals.oxygen.sample(hereUv.u, hereUv.v, hereUv.w);
    const seekDoc = o.photo < 0.55 || o.scavenge + o.filter + o.graze > 0.45;
    const doc = taxisStep(aheadDoc, o.cue, seekDoc);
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
    const air = taxisStep(score(aheadOxygen), score(hereOxygen), true);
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
      this.collect(o.x, o.y, 28, this.near);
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
  shedEps(o: Organism, u: number, v: number, w: number, dt: number): number {
    if (o.dormant || o.physio === "persister") return 0;
    const shed = epsShedMass(o.school, o.armor, o.latch, o.quorumOn, o.reduced, dt);
    if (shed <= 1e-12) return 0;
    o.reduced -= shed;
    const vol = Math.max(1e-6, this.geometry.volumeUl);
    this.chemicals.eps.addAt(u, v, w, (shed / vol) * this.chemicals.cells());
    return shed;
  }

  /** @internal world module */
  toxinConcentration(o: Organism) {
    let c = 0;
    const hit = (tox: Toxin) => {
      const dx = o.x - tox.x;
      const dy = o.y - tox.y;
      if (dx * dx + dy * dy > tox.r * tox.r * 1.01) return;
      const d = Math.hypot(dx, dy);
      if (d >= tox.r || tox.r <= 0) return;
      c += (1 - d / tox.r) * (tox.power / 16);
    };
    for (const tox of this.toxins) hit(tox);
    if (!organisms.makesVenom(o)) for (const tox of this.puffs) hit(tox);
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

  /** A083: the first algae of a drop are of all ages up to 0.8 of a life, so they do not grow old and die together. */
  mixAges() {
    const algae = this.orgs.filter((o) => !o.dead && o.photo >= 0.45);
    algae.forEach((o, k) => {
      o.age = ((k + 0.5) / algae.length) * (20 + o.life * 64) * 0.8;
    });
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

  /** @internal world module */
  integrate(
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

  /** @internal world module */
  kill(o: Organism, lysis = false, cause: DeathCause = "starvation") {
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
      case "oxidative":
        return "Окисление разрушило клетку";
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
    if (surgery.barren(o)) return;
    const chance = o.spore > 0.45 ? 0.72 : o.photo > 0.55 ? 0.55 : 0;
    if (chance <= 0 || simRandom() > chance) return;
    const born = this.inherit(o, null, this.mutAmp(o) * 0.35);
    this.launchSpore(o, born.traits, born.genes);
  }

  /** @internal world module */
  mutAmp(parent: Organism) {
    const line = this.lineages.get(parent.lineage);
    const founder = line && line.alive <= 2 ? 1.15 : 1;
    const amp = 0.011 * (0.35 + parent.mutate * 0.65) * this.mutation * founder * (0.92 + (this.temp - 1) * 0.2);
    // Phase 20 (A030): unrepaired DNA breaks make larger mutations; no extra random numbers
    return parent.mol ? amp * mutationBoost(parent.mol.dna) : amp;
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

  /** @internal world module */
  foundLineage(g: Genome, generation: number, announce: boolean, parent: number | null, anchor?: PackedGenome) {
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
    const o = this.makeOrg(born.traits, lineage, generation, born.genes, born.domain, born.form);
    const p = this.randomPoint(o.radius + 8);
    o.x = p.x;
    o.y = p.y;
    o.energy = 22 + simRandom() * 14;
    o.minerals = 0.55 + simRandom() * 0.4;
    o.age = simRandom() * 6;
    this.orgs.push(o);
  }

  /** @internal world module */
  makeOrg(g: Genome, lineage: number, generation: number, genes: PackedGenome | undefined, domain: Domain, form?: CellForm): Organism {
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
      domain,
      ...(form ? { form } : {}),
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

  /** @internal world module */
  volumeGoal() {
    return climate.volumeGoal(this);
  }

  private rememberSolutes() {
    return chemistryStep.rememberSolutes(this);
  }

  private projectSolutes() {
    return chemistryStep.projectSolutes(this);
  }

  /** @internal world module */
  integrateWater(dt: number) {
    return water.integrateWater(this, dt);
  }

  private integrateWaterSlice(dt: number) {
    return water.integrateWaterSlice(this, dt);
  }

  private microSay(kind: string, text: string) {
    return microbes.microSay(this, kind, text);
  }

  private containPhage(p: { x: number; y: number; vx: number; vy: number }) {
    return microbes.containPhage(this, p);
  }

  private tickMicrobes(dt: number) {
    return microbes.tickMicrobes(this, dt);
  }

  private tickChemistry(dt: number) {
    return chemistryStep.tickChemistry(this, dt);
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
      const viscosity = this.viscosityNow();
      ax += marangoniVelocity(here, east, viscosity) * share;
      ay += marangoniVelocity(here, north, viscosity) * share;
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
    return water.mixMedium(this, dt);
  }

  /** @internal world module */
  mediumRecipe() {
    return water.mediumRecipe(this);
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
    return water.settleBiology(this, dt);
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
    return this.spatial.countRadius(o.x, o.y, rad, (other) => other.id === o.id || other.dead);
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

  randomPoint(margin: number) {
    for (let i = 0; i < 24; i++) {
      const x = CX + (simRandom() - 0.5) * 2 * BASE_R * this.volume;
      const y = CY + (simRandom() - 0.5) * 2 * BASE_R * this.volume;
      if (this.contains(x, y, margin)) return { x, y };
    }
    return { x: CX, y: CY };
  }
}

/**
 * The hands of the person and everything that reads the whole drop. A step that rests between two pieces is finished
 * first, so none of them ever meets half a step. Three are left out on purpose: `placeCell`, `moveLight` and `churn` follow
 * a finger on every frame, only move things that are in the water, and a step that goes on around them is still a whole step.
 */
export const WHOLE_STEP = [
  "addSubstance", "addSubstanceSurface", "addSubstanceUniform", "adoptVolume", "applyCapture", "applyLabControls", "beginDrying", "capture", "chill",
  "cloneCell", "crossAt", "disturb", "dropNutrients", "dropToxin", "favorAt", "feedSelected", "genesis", "holdSky", "markBooks", "mixAges", "mutateNear", "mutateSelected",
  "nudge", "persist", "pourFresh", "putCrystal", "releasePhages", "releaseViruses", "removeCell", "removePart", "removePiece", "restorePiece", "removeSelected", "reseed", "reset", "restore", "restorePart",
  "setCellDial", "setMode", "shedSelected", "soothe", "sow", "splitSelected", "stir", "toggleBubble", "toggleOil", "togglePause", "treat", "typeDrop", "uvPulse", "zap",
] as const satisfies readonly (keyof World)[];

for (const name of WHOLE_STEP) {
  const proto = World.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
  const plain = proto[name]!;
  proto[name] = function (this: World, ...args: unknown[]) {
    this.finishStep();
    return plain.apply(this, args);
  };
}
