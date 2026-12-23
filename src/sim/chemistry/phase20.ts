/**
 * Phase 20 (A030, A031): DNA breaks, mRNA pools and translation of one cell. Pure kinetics: no World, no random numbers.
 *
 * A cell gets a profile only at its first stress (oxidative damage, UV or an antibiotic). Before that its levels are the
 * steady ones, `steadyProfile`, so worlds without stress are computed and saved as before.
 * DNA breaks cost energy to repair, raise the size of mutations and, when very many, damage the cell.
 * The mRNA pools and translation are a readout: they do not act on the cell, because the brake of the antibiotic (A012)
 * and the price of catalase (A027) are already in the model.
 */

export type MolProfile = {
  /** Unrepaired DNA breaks, 0..DNA_MAX. */
  dna: number;
  /** mRNA pools, 0..1. */
  growth: number;
  stress: number;
  repair: number;
  eps: number;
  /** Activity of the ribosomes, 0..1. An antibiotic lowers it and leaves the mRNA. */
  translation: number;
};

/** What the readout follows, taken from the cell. */
export type MolSignals = {
  growth: number;
  ros: number;
  eps: number;
  /** Growth multiplier of the antibiotic (A012), 1 without it. */
  drugGrowth: number;
  /** Metabolic scale of the resting states, 1 for an active cell. */
  activity: number;
};

export const DNA_MAX = 40;
/** Breaks per unit of oxidative damage. */
export const DNA_BREAKS_PER_DAMAGE = 30;
/** Fastest repair, breaks per second, and the number of breaks at half of it. */
export const DNA_REPAIR_RATE = 1.5;
export const DNA_REPAIR_K = 2;
/** Energy for one repaired break. */
export const DNA_REPAIR_COST = 0.3;
/** Above this many breaks the cell itself is damaged (death stays with A026). */
export const DNA_CRITICAL = 25;
export const DNA_CRITICAL_RATE = 0.05;
export const MRNA_TAU = 4;
export const TRANSLATION_TAU = 2;
export const UV_MAX_DOSE = 3;
export const UV_BREAKS = 1.2;
export const UV_ROS = 0.5;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Share of the fastest repair the cell can afford: energy, its repair allele (as in `mutate`) and its activity. */
export function repairCapacity(energy: number, mutate: number, activity: number): number {
  return clamp01((energy - 8) / 16) * (1 - 0.45 * clamp01(mutate)) * clamp01(activity);
}

/** One step of the breaks: they come with oxidative damage and leave by saturating repair. Exponential, so stable for any dt. */
export function dnaStep(dna: number, oxidative: number, capacity: number, dt: number): { dna: number; repaired: number } {
  if (!(dt > 0)) return { dna, repaired: 0 };
  const gain = (Math.max(0, oxidative) * DNA_BREAKS_PER_DAMAGE) / dt;
  const fix = (DNA_REPAIR_RATE * capacity) / (DNA_REPAIR_K + dna);
  const loss = gain / DNA_MAX + fix;
  if (loss <= 0) return { dna, repaired: 0 };
  const steady = gain / loss;
  const next = Math.min(DNA_MAX, Math.max(0, steady + (dna - steady) * Math.exp(-loss * dt)));
  const mean = steady + ((dna - next) / (loss * dt));
  return { dna: next, repaired: Math.max(0, fix * mean * dt) };
}

/** Damage of the cell per second from a genome in pieces. */
export function criticalDamage(dna: number): number {
  return DNA_CRITICAL_RATE * Math.max(0, dna - DNA_CRITICAL);
}

/** Unrepaired breaks at division make the mutations of the child larger, up to four times. */
export function mutationBoost(dna: number): number {
  const d = Math.max(0, dna);
  return 1 + (3 * d) / (d + 10);
}

type Readout = Omit<MolProfile, "dna">;
const emptyReadout = (): Readout => ({ growth: 0, stress: 0, repair: 0, eps: 0, translation: 0 });
const TARGET = emptyReadout();

export function mrnaTargets(dna: number, s: MolSignals, out: Readout = emptyReadout()): Readout {
  const activity = clamp01(s.activity);
  const ros = Math.max(0, s.ros);
  const breaks = Math.max(0, dna);
  out.growth = clamp01(s.growth) * activity;
  out.stress = (ros / (ros + 0.4)) * activity;
  out.repair = (breaks / (breaks + 3)) * activity;
  out.eps = clamp01(s.eps) * activity;
  out.translation = clamp01(s.drugGrowth) * activity;
  return out;
}

export function steadyProfile(dna: number, s: MolSignals): MolProfile {
  return { dna, ...mrnaTargets(dna, s) };
}

/** Moves the readout towards its targets, in place and without allocating. */
export function relaxReadout(m: MolProfile, s: MolSignals, dt: number): void {
  const t = mrnaTargets(m.dna, s, TARGET);
  const k = 1 - Math.exp(-dt / MRNA_TAU);
  m.growth += (t.growth - m.growth) * k;
  m.stress += (t.stress - m.stress) * k;
  m.repair += (t.repair - m.repair) * k;
  m.eps += (t.eps - m.eps) * k;
  m.translation += (t.translation - m.translation) * (1 - Math.exp(-dt / TRANSLATION_TAU));
}

/** Breaks and reactive oxygen right after a UV pulse. */
export function uvHit(dna: number, ros: number, dose: number): { dna: number; ros: number } {
  const d = Math.min(UV_MAX_DOSE, Math.max(0, dose));
  return {
    dna: DNA_MAX - (DNA_MAX - Math.min(DNA_MAX, Math.max(0, dna))) * Math.exp(-d * UV_BREAKS),
    ros: Math.min(1.5, Math.max(0, ros) + d * UV_ROS),
  };
}

/** Phage mRNA is not stored: it follows the infection that the model already keeps. */
export function phageMrna(infection: { elapsed: number; lysogenic: boolean; genome: { latent: number } } | null): number {
  if (!infection || infection.lysogenic) return 0;
  return clamp01(infection.elapsed / Math.max(1e-6, infection.genome.latent));
}
