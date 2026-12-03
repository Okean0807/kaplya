import { ScalarField } from "../physics/diffusion.ts";
import {
  CU_DETRITUS_RATE,
  CU_EPS_RATE,
  D_ANTIBIOTIC,
  D_COPPER,
  D_GLUCOSE,
  copperOnEps,
  decayFraction,
} from "./phase11.ts";

/** Phase 11 substances that exist only after their first pipette dose. */
export type LazyId = "glucose" | "antibiotic" | "copper";
export const LAZY_IDS: readonly LazyId[] = ["glucose", "antibiotic", "copper"];

const DIFFUSION: Record<LazyId, number> = { glucose: D_GLUCOSE, antibiotic: D_ANTIBIOTIC, copper: D_COPPER };

/**
 * Ledgers of the lazy substances, pool units (mean concentration x volume, uL).
 * Glucose is carbon: its input goes to MatterBooks.carbonIn like DOC, so it needs no book here.
 */
export class LazyBooks {
  antibioticIn = 0;
  antibioticDecayed = 0;
  /** Drug taken up and held by cells (does not come back). */
  antibioticBound = 0;
  copperIn = 0;
  copperOut = 0;
  /** Copper sorbed on detritus (not released again). */
  copperDetritus = 0;
}

export type LazyPack = {
  fields: Partial<Record<LazyId, number[]>>;
  copperEps?: number[];
  books: LazyBooks;
};

export class LazySubstances {
  readonly fields: Partial<Record<LazyId, ScalarField>> = {};
  /** Copper held by EPS, per grid cell. Immobile (no diffusion). */
  copperEps: ScalarField | null = null;
  books = new LazyBooks();

  readonly nx: number;
  readonly ny: number;
  readonly nz: number;

  constructor(nx: number, ny: number, nz: number) {
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
  }

  ensure(id: LazyId): ScalarField {
    let f = this.fields[id];
    if (!f) {
      f = new ScalarField(this.nx, this.ny, this.nz, 0, DIFFUSION[id]);
      this.fields[id] = f;
      if (id === "copper") this.copperEps = new ScalarField(this.nx, this.ny, this.nz, 0, 0);
    }
    return f;
  }

  /** Evaporation and rain: mass stays, concentration follows V_old / V_new. */
  scale(factor: number) {
    for (const id of LAZY_IDS) this.fields[id]?.scale(factor);
    this.copperEps?.scale(factor);
  }

  diffuse(dt: number, spacingUm: number, resistance?: ArrayLike<number>) {
    for (const id of LAZY_IDS) this.fields[id]?.diffuse(dt, spacingUm, resistance);
  }

  /** First-order decay of the drug. Returns the mass that decayed (pool units). */
  decayDrug(dt: number, volumeUl: number, halfLifeS?: number): number {
    const a = this.fields.antibiotic;
    if (!a) return 0;
    const before = a.mean();
    if (before <= 0) return 0;
    const applied = -a.shiftMean(-before * decayFraction(dt, halfLifeS));
    const mass = applied * Math.max(1e-6, volumeUl);
    this.books.antibioticDecayed += mass;
    return mass;
  }

  /**
   * Copper sorption. EPS: reversible, per cell, Langmuir toward copperOnEps; if EPS fades the excess returns to the
   * free pool. Detritus: irreversible, uniform. Nothing is created or lost: free + EPS + detritus changes only by transfer.
   */
  sorbCopper(dt: number, eps: ScalarField, detritusC: number, volumeUl: number) {
    const free = this.fields.copper;
    const bound = this.copperEps;
    if (!free || !bound || dt <= 0) return;
    const k = 1 - Math.exp(-CU_EPS_RATE * dt);
    const fv = free.values;
    const bv = bound.values;
    for (let i = 0; i < fv.length; i++) {
      const f = fv[i] ?? 0;
      const b = bv[i] ?? 0;
      const target = copperOnEps(eps.values[i] ?? 0, f);
      let d = (target - b) * k;
      if (d > f) d = f;
      if (d < -b) d = -b;
      if (d !== 0) {
        fv[i] = f - d;
        bv[i] = b + d;
      }
    }
    free.touch();
    bound.touch();
    const mean = free.mean();
    if (mean > 0 && detritusC > 0) {
      const frac = 1 - Math.exp(-CU_DETRITUS_RATE * detritusC * dt);
      const taken = -free.shiftMean(-mean * frac);
      this.books.copperDetritus += taken * Math.max(1e-6, volumeUl);
    }
  }

  /** Free + EPS-bound + detritus copper, pool units. Cells are added by the caller. */
  copperInWater(volumeUl: number): number {
    const v = Math.max(1e-6, volumeUl);
    return (this.fields.copper?.mean() ?? 0) * v + (this.copperEps?.mean() ?? 0) * v + this.books.copperDetritus;
  }

  /** residual = what is held now - what came in + what left. Zero when matter is conserved. */
  copperResidual(volumeUl: number, inCells: number): number {
    return this.copperInWater(volumeUl) + inCells - this.books.copperIn + this.books.copperOut;
  }

  drugResidual(volumeUl: number): number {
    const v = Math.max(1e-6, volumeUl);
    return (this.fields.antibiotic?.mean() ?? 0) * v + this.books.antibioticDecayed + this.books.antibioticBound - this.books.antibioticIn;
  }

  pack(): LazyPack {
    const out: LazyPack = { fields: {}, books: { ...this.books } };
    for (const id of LAZY_IDS) {
      const f = this.fields[id];
      if (f) out.fields[id] = Array.from(f.values);
    }
    if (this.copperEps) out.copperEps = Array.from(this.copperEps.values);
    return out;
  }

  unpack(raw: Partial<LazyPack> | undefined) {
    if (!raw || typeof raw !== "object") return;
    const fill = (f: ScalarField, data: number[] | undefined) => {
      if (!data || data.length !== f.values.length) return;
      for (let i = 0; i < data.length; i++) {
        const v = data[i];
        f.values[i] = typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0;
      }
      f.touch();
    };
    for (const id of LAZY_IDS) {
      const data = raw.fields?.[id];
      if (data) fill(this.ensure(id), data);
    }
    if (this.copperEps && raw.copperEps) fill(this.copperEps, raw.copperEps);
    if (raw.books && typeof raw.books === "object") {
      for (const k of Object.keys(this.books) as (keyof LazyBooks)[]) {
        const v = raw.books[k];
        if (typeof v === "number" && Number.isFinite(v)) this.books[k] = v;
      }
    }
  }
}
