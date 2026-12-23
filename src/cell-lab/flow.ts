/**
 * Visible mRNA of the cell section. Each particle follows the same kinetics as the pools of sim.ts: it appears at the
 * transcription rate, disappears at the mRNA decay rate and is read at the speed of the ribosomes. So a block looks on
 * the picture as it does on the charts.
 */
import { createLabRng, nextRandom, type LabRng } from "./rng.ts";
import { LAB_DT, mrnaDecayRate, translationActivity, type CellLab } from "./sim.ts";

export type FlowStage = "made" | "moving" | "bound";

export type Transcript = {
  id: number;
  /** Index in lab.genes, -1 for viral mRNA. */
  gene: number;
  stage: FlowStage;
  /** Progress of the stage, 0..1. */
  t: number;
  /** Fixed random number of the particle: choice of pore, ribosome and offset. */
  dice: number;
  /** Length of the growing protein, 0..1; starts again after each finished one. */
  peptide: number;
};

export type MrnaFlow = { rng: LabRng; nextId: number; due: number; viralDue: number; items: Transcript[]; made: number };

/** Particles in the cytoplasm of an untouched cell. */
export const FLOW_TARGET = 24;
const FLOW_CAP = 70;
const MADE_SECONDS = { prokaryote: 0.5, eukaryote: 1.1 } as const;
const MOVE_SECONDS = 1.3;
const READ_SECONDS = 2.2;

export function createFlow(lab: CellLab): MrnaFlow {
  const flow: MrnaFlow = { rng: createLabRng(lab.cellId * 31 + 17), nextId: 1, due: 0, viralDue: 0, items: [], made: 0 };
  for (let i = 0; i < FLOW_TARGET; i++) {
    const p = spawn(flow, pickGene(lab, flow.rng));
    p.stage = "bound";
    p.peptide = nextRandom(flow.rng);
  }
  flow.made = 0;
  return flow;
}

function pickGene(lab: CellLab, rng: LabRng): number {
  let left = nextRandom(rng) * lab.genes.reduce((s, g) => s + g.tx, 0);
  for (let i = 0; i < lab.genes.length; i++) {
    left -= lab.genes[i]!.tx;
    if (left < 0) return i;
  }
  return lab.genes.length - 1;
}

function spawn(flow: MrnaFlow, gene: number): Transcript {
  const p: Transcript = { id: flow.nextId++, gene, stage: "made", t: 0, dice: nextRandom(flow.rng), peptide: 0 };
  flow.items.push(p);
  flow.made++;
  return p;
}

export function stepFlow(flow: MrnaFlow, lab: CellLab) {
  if (!lab.alive) return;
  const dt = LAB_DT;
  const decay = mrnaDecayRate(lab.domain);
  const tx = lab.genes.reduce((s, g) => s + g.tx, 0);
  if (lab.startMrna > 0) flow.due += (tx / lab.startMrna) * FLOW_TARGET * dt;
  const lytic = lab.infection?.stage === "lytic" ? lab.infection.progress : 0;
  flow.viralDue += 5 * lytic * (1 - lab.txBlock) * dt;
  while (flow.due >= 1) {
    flow.due--;
    if (flow.items.length < FLOW_CAP) spawn(flow, pickGene(lab, flow.rng));
  }
  while (flow.viralDue >= 1) {
    flow.viralDue--;
    if (flow.items.length < FLOW_CAP) {
      const p = spawn(flow, -1);
      p.stage = "moving";
    }
  }
  const reading = translationActivity(lab) / READ_SECONDS;
  const viralReading = ((1 - lab.tlBlock) * lytic) / READ_SECONDS;
  const lost = 1 - Math.exp(-decay * dt);
  flow.items = flow.items.filter((p) => {
    if (p.stage === "made") {
      p.t += dt / MADE_SECONDS[lab.domain];
      if (p.t >= 1) {
        p.t = 0;
        // bacteria read mRNA at the nucleoid while it is still being made; in eukaryotes it leaves through a pore first
        p.stage = lab.domain === "prokaryote" ? "bound" : "moving";
      }
      return true;
    }
    if (p.stage === "moving") {
      p.t += dt / MOVE_SECONDS;
      if (p.t >= 1) p.stage = "bound";
    } else {
      p.peptide = (p.peptide + (p.gene < 0 ? viralReading : reading) * dt) % 1;
    }
    return nextRandom(flow.rng) >= lost;
  });
}
