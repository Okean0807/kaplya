/**
 * Molecular illustration of one cell: DNA → mRNA → protein → function, in arbitrary units.
 * The droplet model has none of these quantities. This module only starts from a copy of what the model knows about a
 * cell, runs on its own clock and random numbers, and never sees the World.
 */
import type { CellDetails } from "../ui/inspect.ts";
import { GENE_PRODUCT, type LabLocus } from "./genes.ts";
import { planOf, type CellPlan } from "./genes.ts";
import { createLabRng, nextRandom, type LabRng } from "./rng.ts";

export const LAB_DT = 1 / 30;
export const MAX_LESIONS = 40;
/** Breaks that the repair machinery handles at the same time; the others wait. */
export const REPAIR_SLOTS = 6;
export const HISTORY_EVERY = 15;
const HISTORY_CAP = 120;
const LOG_CAP = 40;

const TX_RATE = 0.35;
const EXPORT_RATE = 0.8;
const TL_RATE = 0.1;
const PROTEIN_DECAY = 0.1;
const REPAIR_RATE = 0.25;
const MRNA_DECAY: Record<CellPlan, number> = { prokaryote: 0.35, eukaryote: 0.18 };

export type GeneControl = "off" | "low" | "normal" | "high";
export const CONTROL_FACTOR: Record<GeneControl, number> = { off: 0, low: 0.35, normal: 1, high: 2 };

export type LabGene = {
  locus: LabLocus;
  label: string;
  protein: string;
  /** Copied from the droplet model. */
  allele: number;
  expression: number;
  present: boolean;
  /** False only for catalase before the first contact with H₂O₂: the model has no such allele yet. */
  known: boolean;
  control: GeneControl;
  /** Illustration: current synthesis rate and pools. */
  tx: number;
  nuclear: number;
  mrna: number;
  level: number;
  /** Protein level at the start, the 100 % mark. */
  start: number;
};

export type Lesion = { id: number; gene: number; repair: number; cause: "uv" | "ros" | "own" };
export type LabInfection = { stage: "latent" | "lytic"; progress: number };
export type LabSample = { time: number; dna: number; mrna: number; protein: number; atp: number; ros: number };
export type LabLogItem = { time: number; text: string };

export type CellLab = {
  cellId: number;
  domain: CellPlan;
  tick: number;
  time: number;
  rng: LabRng;
  genes: LabGene[];
  lesions: Lesion[];
  nextLesion: number;
  repaired: number;
  /** Energy supply of the cell, from the droplet model, 0.25..1. */
  supply: number;
  rosBase: number;
  atp: number;
  ros: number;
  uv: number;
  peroxide: number;
  copper: number;
  txBlock: number;
  tlBlock: number;
  infection: LabInfection | null;
  viability: number;
  alive: boolean;
  startMrna: number;
  startProtein: number;
  history: LabSample[];
  log: LabLogItem[];
};

export type LabAction =
  | { type: "uv" | "peroxide" | "copper" | "txBlock" | "tlBlock"; level: number }
  | { type: "infect" }
  | { type: "wash" }
  | { type: "gene"; locus: LabLocus; control: GeneControl };

export function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

const atpFactor = (atp: number) => clamp01(atp * 1.6);
const promoter = (g: LabGene) => (g.present ? Math.min(1.4, Math.max(0, g.expression)) * (0.25 + 0.75 * clamp01(g.allele)) : 0);

function hashSeed(id: number, lineage: number): number {
  return (Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(lineage + 7, 0x85ebca6b)) >>> 0;
}

/** Copy of the cell at this moment. Nothing in the result refers to `details`. */
export function createCellLab(details: CellDetails): CellLab {
  const domain = planOf(details.domain);
  const supply = 0.25 + 0.75 * clamp01(details.energy / 60);
  const genes: LabGene[] = details.loci.map((l) => ({
    locus: l.locus,
    label: l.label,
    protein: GENE_PRODUCT[l.locus].protein,
    allele: l.allele,
    expression: l.expression,
    present: l.present,
    known: true,
    control: "normal",
    tx: 0,
    nuclear: 0,
    mrna: 0,
    level: 0,
    start: 0,
  }));
  if (!genes.some((g) => g.locus === "catalase")) {
    genes.push({
      locus: "catalase", label: "Каталаза", protein: GENE_PRODUCT.catalase.protein,
      allele: 0.4, expression: 1, present: true, known: false, control: "normal",
      tx: 0, nuclear: 0, mrna: 0, level: 0, start: 0,
    });
  }
  const factor = atpFactor(supply);
  for (const g of genes) {
    g.tx = TX_RATE * promoter(g) * factor;
    g.nuclear = domain === "eukaryote" ? g.tx / EXPORT_RATE : 0;
    g.mrna = g.tx / MRNA_DECAY[domain];
    g.level = (TL_RATE * g.mrna * factor) / PROTEIN_DECAY;
    g.start = g.level;
  }
  const rosBase = 0.2 * clamp01(details.physiology.ros);
  const lab: CellLab = {
    cellId: details.id,
    domain,
    tick: 0,
    time: 0,
    rng: createLabRng(hashSeed(details.id, details.lineageId)),
    genes,
    lesions: [],
    nextLesion: 1,
    repaired: 0,
    supply,
    rosBase,
    atp: supply,
    ros: rosBase,
    uv: 0,
    peroxide: 0,
    copper: 0,
    txBlock: 0,
    tlBlock: 0,
    infection: details.infection ? { stage: details.infection.lysogenic ? "latent" : "lytic", progress: 0.05 } : null,
    viability: 1,
    alive: true,
    startMrna: 0,
    startProtein: 0,
    history: [],
    log: [],
  };
  lab.startMrna = mrnaTotal(lab);
  lab.startProtein = proteinTotal(lab);
  lab.history.push(sampleOf(lab));
  return lab;
}

export function mrnaTotal(lab: CellLab): number {
  return lab.genes.reduce((s, g) => s + g.nuclear + g.mrna, 0);
}

export function proteinTotal(lab: CellLab): number {
  return lab.genes.reduce((s, g) => s + g.level, 0);
}

/** Protein of a gene relative to the start: 1 = as at the start, 0 = none. */
export function functionOf(lab: CellLab, locus: LabLocus): number {
  const g = lab.genes.find((x) => x.locus === locus);
  return !g || g.start <= 1e-9 ? 0 : g.level / g.start;
}

export function dnaIntegrity(lab: CellLab): number {
  return 1 - new Set(lab.lesions.map((l) => l.gene)).size / lab.genes.length;
}

/** Share of the ribosomes that work for the cell, 0..1. */
export function translationActivity(lab: CellLab): number {
  if (!lab.alive) return 0;
  return atpFactor(lab.atp) * (1 - lab.tlBlock) * (1 - hijack(lab));
}

export function mrnaDecayRate(domain: CellPlan): number {
  return MRNA_DECAY[domain];
}

function hijack(lab: CellLab): number {
  return lab.infection?.stage === "lytic" ? Math.min(0.8, lab.infection.progress) : 0;
}

function sampleOf(lab: CellLab): LabSample {
  return {
    time: lab.time,
    dna: dnaIntegrity(lab),
    mrna: lab.startMrna > 0 ? mrnaTotal(lab) / lab.startMrna : 0,
    protein: lab.startProtein > 0 ? proteinTotal(lab) / lab.startProtein : 0,
    atp: lab.atp,
    ros: lab.ros,
  };
}

function say(lab: CellLab, text: string) {
  lab.log.push({ time: lab.time, text });
  if (lab.log.length > LOG_CAP) lab.log.shift();
}

/** Share of UV that the pigment stops, 0..0.6. */
function pigmentShade(lab: CellLab): number {
  const pigment = lab.genes.find((g) => g.locus === "pigment");
  return pigment?.present ? 0.6 * clamp01(pigment.allele) * Math.min(1, functionOf(lab, "pigment")) : 0;
}

function breakDna(lab: CellLab, cause: Lesion["cause"]) {
  if (lab.lesions.length >= MAX_LESIONS) return;
  const gene = Math.min(lab.genes.length - 1, Math.floor(nextRandom(lab.rng) * lab.genes.length));
  lab.lesions.push({ id: lab.nextLesion++, gene, repair: 0, cause });
}

export function applyLabAction(lab: CellLab, action: LabAction) {
  if (!lab.alive) return;
  if (action.type === "gene") {
    const g = lab.genes.find((x) => x.locus === action.locus);
    if (!g || !g.present || g.control === action.control) return;
    g.control = action.control;
    const word: Record<GeneControl, string> = { off: "выключен", low: "ослаблен", normal: "работает как в капле", high: "усилен" };
    say(lab, `Ген «${g.label}» ${word[action.control]}`);
  } else if (action.type === "infect") {
    infect(lab);
  } else if (action.type === "wash") {
    lab.peroxide = lab.copper = lab.txBlock = lab.tlBlock = lab.uv = 0;
    say(lab, "Клетка промыта: веществ и блокаторов больше нет");
  } else {
    const level = clamp01(action.level);
    lab[action.type] = action.type === "txBlock" || action.type === "tlBlock" ? level : clamp01(lab[action.type] + level);
    const text: Record<typeof action.type, string> = {
      uv: "Вспышка УФ: на ДНК появятся разрывы",
      peroxide: "Добавлена H₂O₂: растут АФК, каталаза её разлагает",
      copper: "Добавлена Cu²⁺: АФК держатся, пока медь не смыта",
      txBlock: level > 0 ? "Транскрипция заблокирована: новая мРНК не строится" : "Блок транскрипции снят",
      tlBlock: level > 0 ? "Трансляция заблокирована: рибосомы замерли на мРНК" : "Блок трансляции снят",
    };
    say(lab, text[action.type]);
    if (action.type === "uv") {
      const hits = Math.ceil(6 * level * (1 - pigmentShade(lab)));
      for (let i = 0; i < hits; i++) breakDna(lab, "uv");
    }
  }
}

function infect(lab: CellLab) {
  const name = lab.domain === "prokaryote" ? "Фаг" : "Вирус";
  if (lab.infection) {
    say(lab, `${name} уже внутри`);
    return;
  }
  const armor = lab.genes.find((g) => g.locus === "armor");
  const shield = armor?.present ? 0.6 * clamp01(armor.allele) : 0;
  if (nextRandom(lab.rng) < shield) {
    say(lab, `${name} не прошёл: помешала клеточная стенка`);
    return;
  }
  lab.infection = { stage: "lytic", progress: 0.05 };
  say(lab, `${name} внутри: рибосомы начинают строить его белки`);
}

/** One fixed step of LAB_DT. A dead cell stays as it was. */
export function stepCellLab(lab: CellLab) {
  if (!lab.alive) return;
  const dt = LAB_DT;
  lab.tick++;
  lab.time = lab.tick * dt;

  const catalase = lab.genes.find((g) => g.locus === "catalase");
  const catalaseWork = (catalase?.level ?? 0) * 0.5;
  lab.uv *= Math.exp(-0.25 * dt);
  lab.peroxide *= Math.exp(-(0.03 + catalaseWork) * dt);
  const rosGoal = lab.rosBase + 1.3 * lab.peroxide + 0.8 * lab.copper;
  lab.ros += (rosGoal - lab.ros) * (1 - Math.exp(-1.5 * dt));

  const hazards: [Lesion["cause"], number][] = [
    ["uv", 1.2 * lab.uv * (1 - pigmentShade(lab))],
    ["ros", 0.9 * Math.max(0, lab.ros - 0.25)],
    ["own", 0.01],
  ];
  for (const [cause, rate] of hazards) {
    if (nextRandom(lab.rng) < 1 - Math.exp(-rate * dt)) breakDna(lab, cause);
  }

  const energy = atpFactor(lab.atp);
  const working = Math.min(REPAIR_SLOTS, lab.lesions.length);
  for (let i = 0; i < working; i++) lab.lesions[i]!.repair += REPAIR_RATE * energy * dt;
  const before = lab.lesions.length;
  lab.lesions = lab.lesions.filter((l) => l.repair < 1);
  lab.repaired += before - lab.lesions.length;
  if (before > 0 && lab.lesions.length === 0) say(lab, "Вся ДНК починена");

  const taken = hijack(lab);
  const broken = new Set(lab.lesions.map((l) => l.gene));
  const decay = MRNA_DECAY[lab.domain];
  const ribosomes = translationActivity(lab);
  lab.genes.forEach((g, i) => {
    g.tx = broken.has(i) ? 0 : TX_RATE * promoter(g) * CONTROL_FACTOR[g.control] * (1 - lab.txBlock) * (1 - taken) * energy;
    let into = g.tx;
    if (lab.domain === "eukaryote") {
      const out = g.nuclear * (1 - Math.exp(-EXPORT_RATE * dt));
      g.nuclear += g.tx * dt - out;
      into = out / dt;
    }
    g.mrna = Math.max(0, g.mrna * Math.exp(-decay * dt) + into * dt);
    g.level = Math.max(0, g.level * Math.exp(-PROTEIN_DECAY * dt) + TL_RATE * g.mrna * ribosomes * dt);
  });

  const respiration = Math.min(1.2, functionOf(lab, "oxygen"));
  const atpGoal = clamp01(lab.supply * (0.15 + 0.85 * respiration) * (1 - 0.4 * clamp01(lab.ros)) - 0.03 * working);
  lab.atp += (atpGoal - lab.atp) * (1 - Math.exp(-0.8 * dt));

  stepInfection(lab, dt);
  if (!lab.alive) return;

  const harm = 0.012 * Math.max(0, lab.lesions.length - 8) + 0.12 * clamp01((0.12 - lab.atp) / 0.12) + 0.06 * Math.max(0, lab.ros - 0.9);
  lab.viability = clamp01(lab.viability + (harm > 0 ? -harm : 0.02) * dt);
  if (lab.viability <= 0) {
    lab.alive = false;
    say(lab, "Клетка погибла на стенде. В капле она жива");
  }
  if (lab.tick % HISTORY_EVERY === 0 || !lab.alive) {
    lab.history.push(sampleOf(lab));
    if (lab.history.length > HISTORY_CAP) lab.history.shift();
  }
}

function stepInfection(lab: CellLab, dt: number) {
  const virus = lab.infection;
  if (!virus) return;
  if (virus.stage === "latent") {
    if (lab.lesions.length < 5) return;
    virus.stage = "lytic";
    say(lab, "Много разрывов ДНК разбудили спящий вирус");
  }
  virus.progress += 0.05 * atpFactor(lab.atp) * (1 - lab.tlBlock) * (1 - lab.txBlock) * dt;
  if (virus.progress < 1) return;
  virus.progress = 1;
  lab.alive = false;
  lab.viability = 0;
  lab.history.push(sampleOf(lab));
  say(lab, "Лизис: новые частицы разорвали клетку. В капле она жива");
}
