import { Rng } from "../physics/rng.ts";
import {
  cloneGenome,
  mutate,
  type MutationEvent,
  type PackedGenome,
  type ReproductionMode,
} from "./genome.ts";
import { contextualGrowth, realize, type ExpressionContext } from "./realize.ts";
import { alleleMean, geneDiversity, heterozygosity, sampleSurvivors } from "./population.ts";

export type Experiment = {
  pop: number;
  generations: number;
  env: ExpressionContext;
  mutation: number;
  seed: number;
  genome: PackedGenome;
  /** Mixed start. When set, these genomes are copied around the population instead of one clone. */
  founders?: PackedGenome[];
  /** wright keeps N fixed. demographic can crash to zero. */
  dynamics?: "wright" | "demographic";
  bottleneck?: { generation: number; keep: number };
  carrying?: number;
};

export type GenerationRecord = {
  generation: number;
  meanFitness: number;
  size: number;
  diversity: number;
  heterozygosity: number;
  alleles: Record<string, number>;
};

export type EvolutionReport = {
  history: GenerationRecord[];
  final: PackedGenome[];
  events: MutationEvent[];
  mode: ReproductionMode;
};

function pick(pop: PackedGenome[], scores: number[], rng: Rng): PackedGenome {
  let total = 0;
  for (const s of scores) total += s;
  let r = rng.next() * total;
  for (let i = 0; i < pop.length; i++) {
    r -= scores[i] ?? 0;
    if (r <= 0) return pop[i]!;
  }
  return pop[pop.length - 1]!;
}

function record(pop: PackedGenome[], env: ExpressionContext, generation: number): GenerationRecord {
  const fits = pop.map((g) => contextualGrowth(realize(g, env), env));
  const meanFitness = fits.length ? fits.reduce((s, v) => s + v, 0) / fits.length : 0;
  return {
    generation,
    meanFitness,
    size: pop.length,
    diversity: geneDiversity(pop),
    heterozygosity: heterozygosity(pop, "oxygen"),
    alleles: {
      oxygen: alleleMean(pop, "oxygen"),
      photo: alleleMean(pop, "photo"),
      scavenge: alleleMean(pop, "scavenge"),
      speed: alleleMean(pop, "speed"),
      heat: alleleMean(pop, "heat"),
      pigment: alleleMean(pop, "pigment"),
    },
  };
}

/** Variation, inheritance, and differential reproduction. Nothing is improved on a timer. */
export function runEvolution(exp: Experiment): EvolutionReport {
  const rng = new Rng(exp.seed);
  const bridge = { next: () => rng.next(), gauss: () => rng.gauss() };
  let pop: PackedGenome[] = [];
  const founders = exp.founders && exp.founders.length > 0 ? exp.founders : [exp.genome];
  for (let i = 0; i < exp.pop; i++) pop.push(cloneGenome(founders[i % founders.length]!));
  const events: MutationEvent[] = [];
  const history: GenerationRecord[] = [record(pop, exp.env, 0)];
  const dynamics = exp.dynamics ?? "wright";
  const carrying = exp.carrying ?? exp.pop;
  for (let gen = 1; gen <= exp.generations; gen++) {
    if (exp.bottleneck && exp.bottleneck.generation === gen) {
      pop = sampleSurvivors(pop, exp.bottleneck.keep, bridge);
    }
    if (pop.length === 0) {
      history.push(record(pop, exp.env, gen));
      break;
    }
    const scores = pop.map((g) => Math.max(0.012, contextualGrowth(realize(g, exp.env), exp.env)));
    const next: PackedGenome[] = [];
    if (dynamics === "wright") {
      const n = Math.max(1, carrying);
      for (let i = 0; i < n; i++) {
        const parent = pick(pop, scores, rng);
        const born = mutate(parent, exp.mutation, bridge, 0);
        events.push(...born.events);
        next.push(born.genome);
      }
    } else {
      for (let i = 0; i < pop.length; i++) {
        const score = scores[i] ?? 0;
        const expect = score * 1.7;
        const kids = expect >= 1 ? 1 + (rng.next() < expect - 1 ? 1 : 0) : rng.next() < expect ? 1 : 0;
        for (let k = 0; k < kids && next.length < carrying * 3; k++) {
          const born = mutate(pop[i]!, exp.mutation, bridge, 0);
          events.push(...born.events);
          next.push(born.genome);
        }
      }
    }
    pop = next;
    history.push(record(pop, exp.env, gen));
  }
  return { history, final: pop, events, mode: exp.genome.mode };
}
