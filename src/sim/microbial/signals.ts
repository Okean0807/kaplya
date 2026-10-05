import { allele, type PackedGenome } from "../genetics/genome.ts";
import type { SignalChannel } from "./types.ts";

export const ACTIVATE = 0.055;
export const DEACTIVATE = 0.026;

/** Three dissolved signals. A cell speaks one and listens hardest to its own. */
export function signalChannel(lineage: number): SignalChannel {
  const n = Math.abs(lineage | 0) % 3;
  return (n === 1 ? 1 : n === 2 ? 2 : 0) as SignalChannel;
}

export function producesSignal(genes: PackedGenome | undefined, school: number, armor: number): boolean {
  const eps = genes ? allele(genes, "eps") : school * 0.45 + armor * 0.2;
  return eps > 0.2 || school > 0.62;
}

/** Uses the matrix without paying for the signal. */
export function cheatsSignal(genes: PackedGenome | undefined, school: number, armor: number, latch: number): boolean {
  return !producesSignal(genes, school, armor) && (latch > 0.35 || school > 0.28 || armor > 0.45);
}

/** Carbon taken from the cell. Cheaters pay nothing. */
export function signalCarbon(producer: boolean, dt: number): number {
  if (!producer || dt <= 0) return 0;
  return dt * 3.2e-7;
}

/**
 * Stays on between the two thresholds.
 * A small wobble around one line does not flicker the behaviour.
 */
export function quorumStep(on: boolean, level: number, activate = ACTIVATE, deactivate = DEACTIVATE): boolean {
  if (!on && level >= activate) return true;
  if (on && level <= deactivate) return false;
  return on;
}

/** Own signal is loud. A foreign one is a whisper unless the cell is sensitive. */
export function receptorGain(own: SignalChannel, heard: SignalChannel, sense: number): number {
  if (own === heard) return 1;
  if (sense > 0.62) return 0.38;
  return 0.06;
}

export function heardLevel(own: SignalChannel, local: readonly [number, number, number], sense: number): number {
  let s = 0;
  for (let i = 0; i < 3; i++) {
    const ch = i as SignalChannel;
    s += (local[i] ?? 0) * receptorGain(own, ch, sense);
  }
  return s;
}
