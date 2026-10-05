import { allele, geneticDistance, locusIndex, type Locus, type PackedGenome, type RngLike } from "./genome.ts";

export function alleleMean(pop: PackedGenome[], locus: Locus): number {
  if (pop.length === 0) return 0;
  let s = 0;
  for (const g of pop) s += allele(g, locus);
  return s / pop.length;
}

/** Continuous stand-in: 1 − Σ p² over four allele bins. */
export function heterozygosity(pop: PackedGenome[], locus: Locus): number {
  if (pop.length === 0) return 0;
  const bins = [0, 0, 0, 0];
  for (const g of pop) {
    const a = allele(g, locus);
    const bin = Math.min(3, Math.floor(a * 4));
    bins[bin] = (bins[bin] ?? 0) + 1;
  }
  let h = 1;
  for (const n of bins) {
    const p = n / pop.length;
    h -= p * p;
  }
  return Math.max(0, h);
}

export function geneDiversity(pop: PackedGenome[]): number {
  const n = pop.length;
  if (n < 2) return 0;
  const step = n > 28 ? Math.ceil(n / 28) : 1;
  let s = 0;
  let k = 0;
  for (let i = 0; i < n; i += step) {
    for (let j = i + step; j < n; j += step) {
      s += geneticDistance(pop[i]!, pop[j]!);
      k++;
    }
  }
  return k > 0 ? s / k : 0;
}

export function effectiveSize(individuals: number, diversity: number): number {
  if (individuals <= 0) return 0;
  return individuals / (1 + Math.max(0, diversity));
}

export function extinctionState(alive: number, dormant: number, spores: number, peak: number): "active" | "dormant" | "extinct" | "none" {
  if (alive > 0) return "active";
  if (dormant > 0 || spores > 0) return "dormant";
  if (peak >= 4) return "extinct";
  return "none";
}

export function sampleSurvivors<T>(pop: T[], keep: number, rng: RngLike): T[] {
  const bag = pop.slice();
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = bag[i]!;
    bag[i] = bag[j]!;
    bag[j] = tmp;
  }
  return bag.slice(0, Math.max(0, Math.min(keep, bag.length)));
}

export function exchangeMigrants(a: PackedGenome[], b: PackedGenome[], rate: number, rng: RngLike) {
  const move = (from: PackedGenome[], to: PackedGenome[]) => {
    const stay: PackedGenome[] = [];
    for (const g of from) {
      if (rng.next() < rate) to.push(g);
      else stay.push(g);
    }
    return stay;
  };
  const nextB = b.slice();
  const nextA = move(a, nextB);
  const back: PackedGenome[] = [];
  const stayedB = move(nextB, back);
  return { a: nextA.concat(back), b: stayedB };
}

export function founderMeans(source: number[], n: number, rng: RngLike): number {
  if (source.length === 0 || n <= 0) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += source[Math.floor(rng.next() * source.length)] ?? 0;
  return s / n;
}

export function frequencyOf(pop: PackedGenome[], locus: Locus, above: number): number {
  if (pop.length === 0) return 0;
  let n = 0;
  for (const g of pop) if (allele(g, locus) > above) n++;
  return n / pop.length;
}

export function mobileFrequency(pop: PackedGenome[], id: string): number {
  if (pop.length === 0) return 0;
  let n = 0;
  for (const g of pop) if (g.mobile.some((m) => m.id === id)) n++;
  return n / pop.length;
}

export function locusOn(pop: PackedGenome[], locus: Locus): number {
  const i = locusIndex(locus);
  if (pop.length === 0 || i < 0) return 0;
  let n = 0;
  for (const g of pop) if ((g.on & (1 << i)) !== 0) n++;
  return n / pop.length;
}

