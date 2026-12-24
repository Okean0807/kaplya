import type { World } from "../world.ts";
import type { MeasurementPoint, SimulationEvent, SimulationEventType, TimeSeries } from "./model.ts";
import { downsample } from "./stats.ts";
import { substanceOf, type SubstanceId } from "../chemistry/substances.ts";

export const MAX_SERIES_POINTS = 240;

export type LabReading = {
  time: number;
  volumeUl: number;
  radius: number;
  heightUm: number;
  contactAngleDeg: number;
  surfaceAreaUm2: number;
  temperatureC: number;
  surfaceC: number;
  evaporationUlPerSec: number;
  humidity: number;
  oxygen: number;
  co2: number;
  doc: number;
  pH: number;
  nitrogen: number;
  phosphorus: number;
  osmolarity: number;
  biomassPg: number;
  population: number;
  dormant: number;
  attached: number;
  eps: number;
  signal: number;
  phages: number;
  viruses: number;
  infected: number;
  lysisRate: number;
  shannon: number;
  simpson: number;
  evenness: number;
  richness: number;
  diversity: number;
  heterozygosity: number;
  genomeSize: number;
  mutation: number;
  birthRate: number;
  deathRate: number;
  photosynthesis: number;
  respiration: number;
  predation: number;
  hgt: number;
  extinct: number;
  waterGap: number;
  carbonGap: number;
  nitrogenGap: number;
  phosphorusGap: number;
  oxygenGap: number;
  flow: number;
  fitness: number;
  trophicPhoto: number;
  trophicHetero: number;
  trophicPredator: number;
  biofilm: number;
  carbonIn: number;
  carbonOut: number;
  /** Phase 11. Zero while the pipette substance has never been added (the field does not exist). */
  glucose: number;
  antibiotic: number;
  copper: number;
  copperInCells: number;
  copperOnEps: number;
  persisters: number;
  cellDamage: number;
  drugGrowth: number;
  divisions: number;
  /** Mean energy of the live cells. */
  cellEnergy: number;
  /** Phase 17 and 18. Zero while the reagent has never been added. */
  acid: number;
  base: number;
  bicarbonate: number;
  peroxide: number;
  chelator: number;
  copperChelated: number;
  hardness: number;
  /** Mean catalase allele (A027) of the live cells that carry one. NaN before the first contact with H₂O₂. */
  catalase: number;
  rng: number;
};

function cellStats(world: World): { persisters: number; damage: number; growth: number; cu: number; divisions: number; energy: number; catalase: number } {
  let live = 0;
  let energy = 0;
  let persisters = 0;
  let damage = 0;
  let growthSum = 0;
  let cu = 0;
  let alleles = 0;
  let carriers = 0;
  for (const o of world.orgs) {
    if (o.dead) continue;
    live++;
    energy += o.energy;
    if (o.physio === "persister") persisters++;
    damage += o.phys?.damage ?? 0;
    growthSum += o.growthMult ?? 1;
    cu += o.cu ?? 0;
    if (o.genes?.catalase !== undefined) {
      alleles += o.genes.catalase;
      carriers++;
    }
  }
  let divisions = 0;
  for (const l of world.lineages.values()) divisions += l.births;
  return { persisters, damage: live ? damage / live : 0, growth: live ? growthSum / live : 1, cu, divisions, energy: live ? energy / live : 0, catalase: carriers ? alleles / carriers : Number.NaN };
}

export function readWorld(world: World): LabReading {
  const snap = world.snapshot();
  const lazy = world.chemicals.lazy;
  const cells = cellStats(world);
  const books = world.conservation();
  const flow = world.sampleFlow(500, 500);
  const hgt = Object.values(snap.hgt).reduce((s, n) => s + (typeof n === "number" ? n : 0), 0);
  const birth = snap.medium.birthRate;
  const death = snap.medium.deathRate;
  return {
    time: snap.time,
    volumeUl: snap.medium.volumeUl,
    radius: snap.volume,
    heightUm: world.droplet.heightUm,
    contactAngleDeg: snap.physics.contactAngle,
    surfaceAreaUm2: world.droplet.surfaceAreaUm2,
    temperatureC: snap.medium.temperatureC,
    surfaceC: snap.physics.surfaceC,
    evaporationUlPerSec: snap.physics.lossUlPerSec,
    humidity: snap.physics.humidity,
    oxygen: snap.medium.oxygen,
    co2: snap.medium.co2,
    doc: snap.medium.doc,
    pH: snap.medium.pH,
    nitrogen: snap.medium.nitrogen,
    phosphorus: snap.medium.phosphorus,
    osmolarity: snap.medium.osmolarity,
    biomassPg: snap.medium.biomassPg,
    population: snap.counts.total,
    dormant: snap.microbial.dormant,
    attached: snap.microbial.attachedBiomass,
    eps: snap.microbial.eps,
    signal: snap.microbial.signal,
    phages: snap.microbial.phages,
    viruses: snap.microbial.viruses ?? 0,
    infected: snap.microbial.infected,
    lysisRate: snap.microbial.lysisRate,
    shannon: snap.ecology.shannon,
    simpson: snap.ecology.simpson,
    evenness: snap.ecology.evenness,
    richness: snap.ecology.richness,
    diversity: snap.genetics.diversity,
    heterozygosity: snap.genetics.heterozygosity,
    genomeSize: snap.genetics.genomeSize,
    mutation: snap.mutation,
    birthRate: birth,
    deathRate: death,
    photosynthesis: snap.medium.photosynthesisRate,
    respiration: snap.medium.respirationRate,
    predation: snap.ecology.predation,
    hgt,
    extinct: snap.genetics.extinct,
    waterGap: books.water.residual,
    carbonGap: books.carbon.residual,
    nitrogenGap: books.nitrogen.residual,
    phosphorusGap: books.phosphorus.residual,
    oxygenGap: books.oxygen.residual,
    flow: Math.hypot(flow.x, flow.y),
    fitness: birth / (birth + death + 0.001),
    trophicPhoto: snap.ecology.trophic.phototroph,
    trophicHetero: snap.ecology.trophic.heterotroph,
    trophicPredator: snap.ecology.trophic.predator,
    biofilm: snap.microbial.biofilmBiomass,
    carbonIn: books.carbon.input,
    carbonOut: books.carbon.output,
    glucose: lazy?.fields.glucose?.mean() ?? 0,
    antibiotic: lazy?.fields.antibiotic?.mean() ?? 0,
    copper: lazy?.fields.copper?.mean() ?? 0,
    copperInCells: cells.cu / world.geometry.volumeUl,
    copperOnEps: lazy?.copperEps?.mean() ?? 0,
    persisters: cells.persisters,
    cellDamage: cells.damage,
    drugGrowth: cells.growth,
    divisions: cells.divisions,
    cellEnergy: cells.energy,
    acid: lazy?.fields.acid?.mean() ?? 0,
    base: lazy?.fields.base?.mean() ?? 0,
    bicarbonate: lazy?.fields.bicarbonate?.mean() ?? 0,
    peroxide: lazy?.fields.peroxide?.mean() ?? 0,
    chelator: lazy?.fields.chelator?.mean() ?? 0,
    copperChelated: lazy?.copperChelate?.mean() ?? 0,
    hardness: lazy?.fields.hardness?.mean() ?? 0,
    catalase: cells.catalase,
    rng: world.rng.state >>> 0,
  };
}

export type MeasurementSpec = {
  id: string;
  name: string;
  unit: string;
  group: "physical" | "chemical" | "biological" | "ecological" | "evolutionary" | "biofilm" | "phage" | "balance";
  read: (s: LabReading) => number;
};

/** Name of a dissolved substance measurement: the registry formula (O₂, CO₂, DOC, EPS). */
const formulaOf = (id: SubstanceId) => substanceOf(id)?.formula ?? id;

export const MEASUREMENTS: MeasurementSpec[] = [
  { id: "volume", name: "Объём", unit: "µL", group: "physical", read: (s) => s.volumeUl },
  { id: "radius", name: "Радиус", unit: "масштаб", group: "physical", read: (s) => s.radius },
  { id: "height", name: "Высота", unit: "µm", group: "physical", read: (s) => s.heightUm },
  { id: "contactAngle", name: "Краевой угол", unit: "°", group: "physical", read: (s) => s.contactAngleDeg },
  { id: "surfaceArea", name: "Поверхность", unit: "µm²", group: "physical", read: (s) => s.surfaceAreaUm2 },
  { id: "temperature", name: "Температура", unit: "°C", group: "physical", read: (s) => s.temperatureC },
  { id: "evaporation", name: "Испарение", unit: "µL/s", group: "physical", read: (s) => s.evaporationUlPerSec },
  { id: "humidity", name: "Влажность", unit: "1", group: "physical", read: (s) => s.humidity },
  { id: "flow", name: "Скорость течения", unit: "мир/с", group: "physical", read: (s) => s.flow },
  { id: "oxygen", name: formulaOf("oxygen"), unit: "1", group: "chemical", read: (s) => s.oxygen },
  { id: "co2", name: formulaOf("carbonDioxide"), unit: "1", group: "chemical", read: (s) => s.co2 },
  { id: "doc", name: formulaOf("doc"), unit: "1", group: "chemical", read: (s) => s.doc },
  { id: "pH", name: "pH", unit: "pH", group: "chemical", read: (s) => s.pH },
  { id: "nitrogen", name: "Азот", unit: "1", group: "chemical", read: (s) => s.nitrogen },
  { id: "phosphorus", name: "Фосфор", unit: "1", group: "chemical", read: (s) => s.phosphorus },
  { id: "osmolarity", name: "Осмолярность", unit: "1", group: "chemical", read: (s) => s.osmolarity },
  { id: "biomass", name: "Биомасса", unit: "pg", group: "biological", read: (s) => s.biomassPg },
  { id: "population", name: "Население", unit: "клетки", group: "biological", read: (s) => s.population },
  { id: "dormant", name: "Спящие", unit: "клетки", group: "biological", read: (s) => s.dormant },
  { id: "birthRate", name: "Рождения", unit: "1/с", group: "biological", read: (s) => s.birthRate },
  { id: "deathRate", name: "Смерти", unit: "1/с", group: "biological", read: (s) => s.deathRate },
  { id: "shannon", name: "Шеннон", unit: "нат", group: "ecological", read: (s) => s.shannon },
  { id: "simpson", name: "Симпсон", unit: "1", group: "ecological", read: (s) => s.simpson },
  { id: "evenness", name: "Ровность", unit: "1", group: "ecological", read: (s) => s.evenness },
  { id: "richness", name: "Виды", unit: "роды", group: "ecological", read: (s) => s.richness },
  { id: "trophicPhoto", name: "Фототрофы", unit: "pg", group: "ecological", read: (s) => s.trophicPhoto },
  { id: "trophicHetero", name: "Гетеротрофы", unit: "pg", group: "ecological", read: (s) => s.trophicHetero },
  { id: "trophicPredator", name: "Хищники", unit: "pg", group: "ecological", read: (s) => s.trophicPredator },
  { id: "predation", name: "Хищничество", unit: "C/с", group: "ecological", read: (s) => s.predation },
  { id: "fitness", name: "Приспособленность", unit: "1", group: "evolutionary", read: (s) => s.fitness },
  { id: "diversity", name: "Генетическое разнообразие", unit: "1", group: "evolutionary", read: (s) => s.diversity },
  { id: "heterozygosity", name: "Гетерозиготность", unit: "1", group: "evolutionary", read: (s) => s.heterozygosity },
  { id: "genomeSize", name: "Размер генома", unit: "локусы", group: "evolutionary", read: (s) => s.genomeSize },
  { id: "mutation", name: "Темп мутаций", unit: "×", group: "evolutionary", read: (s) => s.mutation },
  { id: "hgt", name: "Переносы генов", unit: "события", group: "evolutionary", read: (s) => s.hgt },
  { id: "eps", name: formulaOf("eps"), unit: "1", group: "biofilm", read: (s) => s.eps },
  { id: "biofilm", name: "Плёнка", unit: "pg", group: "biofilm", read: (s) => s.biofilm },
  { id: "attached", name: "Прикреплённые", unit: "pg", group: "biofilm", read: (s) => s.attached },
  { id: "signal", name: "Сигнал", unit: "1", group: "biofilm", read: (s) => s.signal },
  { id: "phages", name: "Фаги", unit: "частицы", group: "phage", read: (s) => s.phages },
  { id: "viruses", name: "Вирусы сложных клеток", unit: "частицы", group: "phage", read: (s) => s.viruses },
  { id: "infected", name: "Заражённые", unit: "клетки", group: "phage", read: (s) => s.infected },
  { id: "lysis", name: "Лизис", unit: "1/с", group: "phage", read: (s) => s.lysisRate },
  { id: "carbonGap", name: "Остаток углерода", unit: "масса", group: "balance", read: (s) => s.carbonGap },
  { id: "waterGap", name: "Остаток воды", unit: "µL", group: "balance", read: (s) => s.waterGap },
  { id: "photosynthesis", name: "Фотосинтез", unit: "1/с", group: "biological", read: (s) => s.photosynthesis },
  { id: "respiration", name: "Дыхание", unit: "1/с", group: "biological", read: (s) => s.respiration },
  { id: "glucose", name: "C₆H₁₂O₆", unit: "отн. ед.", group: "chemical", read: (s) => s.glucose },
  { id: "antibiotic", name: "Антибиотик", unit: "отн. ед.", group: "chemical", read: (s) => s.antibiotic },
  { id: "copper", name: "Cu²⁺", unit: "отн. ед.", group: "chemical", read: (s) => s.copper },
  { id: "copperInCells", name: "Cu в клетках", unit: "отн. ед.", group: "chemical", read: (s) => s.copperInCells },
  { id: "copperOnEps", name: "Cu на слизи", unit: "отн. ед.", group: "chemical", read: (s) => s.copperOnEps },
  { id: "persisters", name: "Персистеры", unit: "клетки", group: "biological", read: (s) => s.persisters },
  { id: "cellDamage", name: "Повреждения клеток", unit: "1", group: "biological", read: (s) => s.cellDamage },
  { id: "drugGrowth", name: "Скорость роста под препаратом", unit: "×", group: "biological", read: (s) => s.drugGrowth },
  { id: "cellEnergy", name: "Энергия клетки (средняя)", unit: "энергия", group: "biological", read: (s) => s.cellEnergy },
  { id: "divisions", name: "Деления (накоплено)", unit: "события", group: "biological", read: (s) => s.divisions },
  { id: "acid", name: formulaOf("acid"), unit: "отн. ед.", group: "chemical", read: (s) => s.acid },
  { id: "base", name: formulaOf("base"), unit: "отн. ед.", group: "chemical", read: (s) => s.base },
  { id: "bicarbonate", name: formulaOf("bicarbonate"), unit: "отн. ед.", group: "chemical", read: (s) => s.bicarbonate },
  { id: "peroxide", name: formulaOf("peroxide"), unit: "отн. ед.", group: "chemical", read: (s) => s.peroxide },
  { id: "chelator", name: "ЭДТА свободная", unit: "отн. ед.", group: "chemical", read: (s) => s.chelator },
  { id: "copperChelated", name: "Cu в комплексе с ЭДТА", unit: "отн. ед.", group: "chemical", read: (s) => s.copperChelated },
  { id: "hardness", name: "Ca²⁺ + Mg²⁺ свободные", unit: "отн. ед.", group: "chemical", read: (s) => s.hardness },
  { id: "catalase", name: "Аллель каталазы (средний)", unit: "0–1", group: "evolutionary", read: (s) => s.catalase },
];

const BY_ID = new Map(MEASUREMENTS.map((m) => [m.id, m]));

export function measurementOf(id: string): MeasurementSpec | undefined {
  return BY_ID.get(id);
}

export class SeriesBuffer {
  private rows = new Map<string, MeasurementPoint[]>();
  private ids: string[];

  constructor(ids: string[]) {
    this.ids = ids;
    for (const id of ids) this.rows.set(id, []);
  }

  push(time: number, reading: LabReading) {
    for (const id of this.ids) {
      const spec = BY_ID.get(id);
      const row = this.rows.get(id);
      if (!spec || !row) continue;
      const value = spec.read(reading);
      row.push({ experimentTime: time, value: Number.isFinite(value) ? value : Number.NaN });
      if (row.length > MAX_SERIES_POINTS * 2) {
        this.rows.set(id, downsample(row, MAX_SERIES_POINTS));
      }
    }
  }

  series(): TimeSeries[] {
    const out: TimeSeries[] = [];
    for (const id of this.ids) {
      const spec = BY_ID.get(id);
      const points = this.rows.get(id) ?? [];
      out.push({
        measurementId: id,
        unit: spec?.unit ?? "",
        points: downsample(points, MAX_SERIES_POINTS),
      });
    }
    return out;
  }
}

const EVENT_MAP: Record<string, SimulationEventType> = {
  birth: "DIVISION",
  death: "DEATH",
  dormancy: "DORMANCY_ENTER",
  drying: "DRYING",
  rehydration: "REHYDRATION",
  disturbance: "DISTURBANCE",
  speciation: "SPECIATION",
  hgt: "HGT",
  invasion: "DISTURBANCE",
  bottleneck: "EXTINCTION",
  biofilmDetached: "BIOFILM_DETACHMENT",
  lysis: "PHAGE_LYSIS",
};

export function eventsFromJournal(rows: { time: number; type: string; detail: string }[]): SimulationEvent[] {
  return rows.map((row, i) => ({
    id: `e${i}`,
    time: row.time,
    type: EVENT_MAP[row.type] ?? "CHEMICAL_SHIFT",
    data: { detail: row.detail, source: row.type },
  }));
}
