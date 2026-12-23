/** Random numbers of the cell laboratory. The state lives in the laboratory, never in the world. */
export type LabRng = { state: number };

export function createLabRng(seed: number): LabRng {
  return { state: seed >>> 0 || 0x9e3779b9 };
}

/** Uniform in [0, 1), mulberry32. */
export function nextRandom(rng: LabRng): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(rng.state ^ (rng.state >>> 15), 1 | rng.state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
