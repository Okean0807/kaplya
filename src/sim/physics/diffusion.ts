/** Explicit diffusion of a scalar on a uniform grid. Neumann (no-flux) boundaries. */
export class ScalarField {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly values: Float64Array;
  /** µm²/s */
  diffusion: number;
  /** Bumps when the values change, so a cached mean cannot outlive a write. */
  generation = 0;
  private meanValid = false;
  private meanValue = 0;
  private scratch: Float64Array | null = null;

  constructor(nx: number, ny: number, nz: number, fill: number, diffusion: number) {
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
    this.values = new Float64Array(nx * ny * nz);
    this.values.fill(fill);
    this.diffusion = diffusion;
  }

  private index(i: number, j: number, k: number) {
    return i + this.nx * (j + this.ny * k);
  }

  get(i: number, j: number, k: number) {
    return this.values[this.index(i, j, k)] ?? 0;
  }

  /** Drop the cached mean. Direct `values[i] =` writes must call this too. */
  touch() {
    this.generation++;
    this.meanValid = false;
  }

  mean(): number {
    if (this.meanValid) return this.meanValue;
    let s = 0;
    const values = this.values;
    for (let i = 0; i < values.length; i++) s += values[i] ?? 0;
    this.meanValue = s / values.length;
    this.meanValid = true;
    return this.meanValue;
  }

  scaleToMean(target: number) {
    const m = this.mean();
    if (m < 1e-8) {
      this.values.fill(target);
      this.touch();
      return;
    }
    const k = target / m;
    for (let i = 0; i < this.values.length; i++) this.values[i] = (this.values[i] ?? 0) * k;
    this.touch();
  }

  /** Move a fraction of each column toward the top layer. Mean is unchanged. */
  liftToSurface(fraction: number) {
    const f = Math.min(0.5, Math.max(0, fraction));
    if (f <= 0) return;
    const top = this.nz - 1;
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        let pile = 0;
        for (let k = 0; k < top; k++) {
          const idx = this.index(i, j, k);
          const take = (this.values[idx] ?? 0) * f;
          this.values[idx] = (this.values[idx] ?? 0) - take;
          pile += take;
        }
        const t = this.index(i, j, top);
        this.values[t] = (this.values[t] ?? 0) + pile;
      }
    }
    this.touch();
  }

  sample(u: number, v: number, w: number): number {
    const nx = this.nx;
    const ny = this.ny;
    const nz = this.nz;
    const values = this.values;
    const x = Math.min(nx - 1.001, Math.max(0, u * nx));
    const y = Math.min(ny - 1.001, Math.max(0, v * ny));
    const z = Math.min(nz - 1.001, Math.max(0, w * nz));
    const i = Math.floor(x);
    const j = Math.floor(y);
    const k = Math.floor(z);
    const tx = x - i;
    const ty = y - j;
    const tz = z - k;
    const i1 = Math.min(nx - 1, i + 1);
    const j1 = Math.min(ny - 1, j + 1);
    const k1 = Math.min(nz - 1, k + 1);
    const c000 = values[i + nx * (j + ny * k)] ?? 0;
    const c100 = values[i1 + nx * (j + ny * k)] ?? 0;
    const c010 = values[i + nx * (j1 + ny * k)] ?? 0;
    const c110 = values[i1 + nx * (j1 + ny * k)] ?? 0;
    const c001 = values[i + nx * (j + ny * k1)] ?? 0;
    const c101 = values[i1 + nx * (j + ny * k1)] ?? 0;
    const c011 = values[i + nx * (j1 + ny * k1)] ?? 0;
    const c111 = values[i1 + nx * (j1 + ny * k1)] ?? 0;
    const c00 = c000 * (1 - tx) + c100 * tx;
    const c10 = c010 * (1 - tx) + c110 * tx;
    const c01 = c001 * (1 - tx) + c101 * tx;
    const c11 = c011 * (1 - tx) + c111 * tx;
    const c0 = c00 * (1 - ty) + c10 * ty;
    const c1 = c01 * (1 - ty) + c11 * ty;
    return c0 * (1 - tz) + c1 * tz;
  }

  addAt(u: number, v: number, w: number, amount: number) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor(u * this.nx)));
    const j = Math.min(this.ny - 1, Math.max(0, Math.floor(v * this.ny)));
    const k = Math.min(this.nz - 1, Math.max(0, Math.floor(w * this.nz)));
    const idx = this.index(i, j, k);
    this.values[idx] = (this.values[idx] ?? 0) + amount;
    this.touch();
  }

  /** ∂C/∂t = source − sink, applied apart from transport. Negative values are clipped. */
  applyReaction(rate: ArrayLike<number>, dt: number) {
    if (dt === 0) return;
    const n = Math.min(this.values.length, rate.length);
    for (let i = 0; i < n; i++) {
      const next = (this.values[i] ?? 0) + (rate[i] ?? 0) * dt;
      this.values[i] = next > 0 ? next : 0;
    }
    this.touch();
  }

  /** Same increment on every cell. This changes the mean by `delta`. */
  addUniform(delta: number) {
    if (delta === 0) return;
    for (let i = 0; i < this.values.length; i++) {
      const next = (this.values[i] ?? 0) + delta;
      this.values[i] = next > 0 ? next : 0;
    }
    this.touch();
  }

  scale(factor: number) {
    if (factor === 1) return;
    for (let i = 0; i < this.values.length; i++) this.values[i] = Math.max(0, (this.values[i] ?? 0) * factor);
    this.touch();
  }

  /** Move the mean by `delta`. A negative shift cannot cross zero. Returns the applied change. */
  shiftMean(delta: number): number {
    if (delta === 0 || !Number.isFinite(delta)) return 0;
    if (delta > 0) {
      this.addUniform(delta);
      return delta;
    }
    const m = this.mean();
    if (m <= 1e-12) return 0;
    const take = Math.min(-delta, m);
    this.scale((m - take) / m);
    return -take;
  }

  /** ∂C/∂t = D ∇²C. Pairwise edge flux keeps the closed field mean exactly conserved. */
  diffuse(dt: number, spacingUm: number, resistance?: ArrayLike<number>) {
    if (dt <= 0 || this.diffusion <= 0) return;
    const dx2 = spacingUm * spacingUm;
    const dIndex = this.diffusion / dx2;
    const limit = 0.15 / Math.max(1e-9, dIndex);
    const steps = Math.max(1, Math.ceil(dt / limit));
    const h = dt / steps;
    const values = this.values;
    if (!this.scratch || this.scratch.length !== values.length) this.scratch = new Float64Array(values.length);
    const next = this.scratch;
    const nx = this.nx;
    const ny = this.ny;
    const nz = this.nz;
    const plane = nx * ny;
    const conductance = (a: number, b: number) => {
      const ra = resistance ? Math.min(0.92, Math.max(0, resistance[a] ?? 0)) : 0;
      const rb = resistance ? Math.min(0.92, Math.max(0, resistance[b] ?? 0)) : 0;
      return 1 - (ra + rb) * 0.5;
    };
    for (let s = 0; s < steps; s++) {
      next.set(values);
      for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
          for (let i = 0; i < nx; i++) {
            const idx = i + nx * (j + ny * k);
            const c = values[idx] ?? 0;
            if (i + 1 < nx) {
              const ni = idx + 1;
              const flux = h * dIndex * conductance(idx, ni) * ((values[ni] ?? 0) - c);
              next[idx] += flux;
              next[ni] -= flux;
            }
            if (j + 1 < ny) {
              const ni = idx + nx;
              const flux = h * dIndex * conductance(idx, ni) * ((values[ni] ?? 0) - c);
              next[idx] += flux;
              next[ni] -= flux;
            }
            if (k + 1 < nz) {
              const ni = idx + plane;
              const flux = h * dIndex * conductance(idx, ni) * ((values[ni] ?? 0) - c);
              next[idx] += flux;
              next[ni] -= flux;
            }
          }
        }
      }
      values.set(next);
    }
    this.touch();
  }

  /**
   * Load packed values from a save. Exact copy when length matches; when saved under a
   * different vertical layer count `oldNz`, projects each column onto `this.nz` by exact
   * interval overlap so the column mean (and total dissolved mass) is conserved to machine precision.
   */
  loadPacked(data: number[] | undefined) {
    if (!data || data.length === 0) return;
    if (data.length === this.values.length) {
      for (let i = 0; i < data.length; i++) {
        const v = data[i];
        this.values[i] = typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0;
      }
      this.touch();
      return;
    }
    const plane = this.nx * this.ny;
    if (data.length % plane !== 0) return;
    const oldNz = data.length / plane;
    const newNz = this.nz;
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const col = i + this.nx * j;
        for (let k = 0; k < newNz; k++) {
          const z0 = k / newNz;
          const z1 = (k + 1) / newNz;
          let acc = 0;
          for (let ok = 0; ok < oldNz; ok++) {
            const o0 = ok / oldNz;
            const o1 = (ok + 1) / oldNz;
            const overlap = Math.min(z1, o1) - Math.max(z0, o0);
            if (overlap <= 0) continue;
            const raw = data[col + plane * ok];
            const val = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, raw) : 0;
            acc += overlap * val;
          }
          this.values[col + plane * k] = acc * newNz;
        }
      }
    }
    this.touch();
  }
}
