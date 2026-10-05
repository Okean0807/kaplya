/** Mulberry32. The state is a uint32 and is part of the save. */
export class Rng {
  state: number;

  constructor(seed: number) {
    const s = seed >>> 0;
    this.state = s === 0 ? 0x6d2b79f5 : s;
  }

  nextU32(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    return this.nextU32() / 4294967296;
  }

  gauss(): number {
    let u = this.next();
    const v = this.next();
    if (u < 1e-12) u = 1e-12;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * v);
  }
}

let bound = new Rng(1);

export function bindSimRng(rng: Rng) {
  bound = rng;
}

export function simRandom(): number {
  return bound.next();
}

export function simGauss(): number {
  return bound.gauss();
}
