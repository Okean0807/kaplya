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
import {
  CHELATION_RATE,
  CO2_HYDROXYL_RATE,
  D_ACID,
  D_BASE,
  D_BICARBONATE,
  D_CHELATOR,
  D_PEROXIDE,
  peroxideDecayRate,
} from "./phase17.ts";

/** Phase 17 reagents. */
export type ReagentId = "acid" | "base" | "bicarbonate" | "peroxide" | "chelator";
export const REAGENT_IDS: readonly ReagentId[] = ["acid", "base", "bicarbonate", "peroxide", "chelator"];

/** Substances that exist only after their first pipette dose (Phase 11, then Phase 17). */
export type LazyId = "glucose" | "antibiotic" | "copper" | ReagentId;
export const LAZY_IDS: readonly LazyId[] = ["glucose", "antibiotic", "copper", ...REAGENT_IDS];

const DIFFUSION: Record<LazyId, number> = {
  glucose: D_GLUCOSE,
  antibiotic: D_ANTIBIOTIC,
  copper: D_COPPER,
  acid: D_ACID,
  base: D_BASE,
  bicarbonate: D_BICARBONATE,
  peroxide: D_PEROXIDE,
  chelator: D_CHELATOR,
};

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

/**
 * Ledgers of the Phase 17 reagents, pool units. The carbon of bicarbonate and the oxygen of H₂O₂ are also in
 * MatterBooks (carbonIn, oxygenIn); these books close each reagent on its own.
 */
export class ReagentBooks {
  acidIn = 0;
  baseIn = 0;
  bicarbonateIn = 0;
  peroxideIn = 0;
  chelatorIn = 0;
  /** H⁺ + OH⁻ → H₂O. */
  neutralized = 0;
  /** H⁺ + HCO₃⁻ → CO₂ + H₂O. */
  acidToCo2 = 0;
  /** OH⁻ + CO₂ → HCO₃⁻. */
  baseToBicarbonate = 0;
  /** H₂O₂ → H₂O + ½ O₂: by itself and light, and by the catalase of cells. */
  peroxideDecayed = 0;
  peroxideCatalase = 0;
}

export type LazyPack = {
  fields: Partial<Record<LazyId, number[]>>;
  copperEps?: number[];
  books: LazyBooks;
  /** Phase 17, only in drops that received one of its reagents. */
  copperChelate?: number[];
  reagentBooks?: ReagentBooks;
};

export class LazySubstances {
  readonly fields: Partial<Record<LazyId, ScalarField>> = {};
  /** Copper held by EPS, per grid cell. Immobile (no diffusion). */
  copperEps: ScalarField | null = null;
  books = new LazyBooks();
  /** Copper held by the chelator (Cu-EDTA). Dissolved and mobile, not toxic. */
  copperChelate: ScalarField | null = null;
  reagentBooks = new ReagentBooks();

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
      if (id === "chelator") this.copperChelate = new ScalarField(this.nx, this.ny, this.nz, 0, D_CHELATOR);
      if (id === "copper") this.copperEps = new ScalarField(this.nx, this.ny, this.nz, 0, 0);
    }
    return f;
  }

  /** Evaporation and rain: mass stays, concentration follows V_old / V_new. */
  scale(factor: number) {
    for (const id of LAZY_IDS) this.fields[id]?.scale(factor);
    this.copperEps?.scale(factor);
    this.copperChelate?.scale(factor);
  }

  hasReagents(): boolean {
    return REAGENT_IDS.some((id) => this.fields[id] !== undefined);
  }

  /** True once an acid, a base or bicarbonate was added: from then on pH follows the charge balance. */
  hasIons(): boolean {
    return this.fields.acid !== undefined || this.fields.base !== undefined || this.fields.bicarbonate !== undefined;
  }

  diffuse(dt: number, spacingUm: number, resistance?: ArrayLike<number>) {
    for (const id of LAZY_IDS) this.fields[id]?.diffuse(dt, spacingUm, resistance);
    this.copperChelate?.diffuse(dt, spacingUm, resistance);
  }

  /**
   * Acid-base reactions, per grid cell: neutralization and H⁺ + HCO₃⁻ → CO₂ are instant, OH⁻ + CO₂ → HCO₃⁻ has a rate.
   * Carbon only moves between CO₂ and HCO₃⁻.
   */
  reactIons(dt: number, co2: ScalarField, volumeUl: number) {
    const acid = this.fields.acid;
    const base = this.fields.base;
    if (dt <= 0 || (!acid && !base)) return;
    const bicarb = this.fields.bicarbonate ?? this.ensure("bicarbonate");
    const n = co2.values.length;
    const k = 1 - Math.exp(-CO2_HYDROXYL_RATE * dt);
    let water = 0;
    let gas = 0;
    let fixed = 0;
    for (let i = 0; i < n; i++) {
      let h = acid?.values[i] ?? 0;
      let oh = base?.values[i] ?? 0;
      let b = bicarb.values[i] ?? 0;
      let c = co2.values[i] ?? 0;
      const met = Math.min(h, oh);
      h -= met;
      oh -= met;
      const out = Math.min(h, b);
      h -= out;
      b -= out;
      c += out;
      const into = Math.min(oh, c) * k;
      oh -= into;
      c -= into;
      b += into;
      water += met;
      gas += out;
      fixed += into;
      if (acid) acid.values[i] = h;
      if (base) base.values[i] = oh;
      bicarb.values[i] = b;
      co2.values[i] = c;
    }
    acid?.touch();
    base?.touch();
    bicarb.touch();
    co2.touch();
    const perCell = Math.max(1e-6, volumeUl) / n;
    this.reagentBooks.neutralized += water * perCell;
    this.reagentBooks.acidToCo2 += gas * perCell;
    this.reagentBooks.baseToBicarbonate += fixed * perCell;
  }

  /** H₂O₂ → H₂O + ½ O₂ without cells. Returns the oxygen that went into water (pool units; the caller books it). */
  decayPeroxide(dt: number, light: number, oxygen: ScalarField, volumeUl: number): number {
    const p = this.fields.peroxide;
    if (!p || dt <= 0) return 0;
    const share = 1 - Math.exp(-peroxideDecayRate(light) * dt);
    let gone = 0;
    for (let i = 0; i < p.values.length; i++) {
      const lost = (p.values[i] ?? 0) * share;
      p.values[i] = (p.values[i] ?? 0) - lost;
      oxygen.values[i] = (oxygen.values[i] ?? 0) + lost * 0.5;
      gone += lost;
    }
    p.touch();
    oxygen.touch();
    const mass = (gone * Math.max(1e-6, volumeUl)) / p.values.length;
    this.reagentBooks.peroxideDecayed += mass;
    return mass * 0.5;
  }

  /** Cu²⁺ + EDTA → Cu-EDTA, 1 : 1 per grid cell. Copper on slime comes back through sorbCopper as free Cu falls. */
  chelate(dt: number) {
    const free = this.fields.copper;
    const edta = this.fields.chelator;
    const bound = this.copperChelate;
    if (!free || !edta || !bound || dt <= 0) return;
    const k = 1 - Math.exp(-CHELATION_RATE * dt);
    for (let i = 0; i < free.values.length; i++) {
      const d = Math.min(free.values[i] ?? 0, edta.values[i] ?? 0) * k;
      if (d <= 0) continue;
      free.values[i] = (free.values[i] ?? 0) - d;
      edta.values[i] = (edta.values[i] ?? 0) - d;
      bound.values[i] = (bound.values[i] ?? 0) + d;
    }
    free.touch();
    edta.touch();
    bound.touch();
  }

  /** What is held now + what reacted - what came in, per reagent. Zero when matter is conserved. */
  reagentResiduals(volumeUl: number): Record<ReagentId, number> {
    const v = Math.max(1e-6, volumeUl);
    const held = (id: ReagentId) => (this.fields[id]?.mean() ?? 0) * v;
    const b = this.reagentBooks;
    return {
      acid: held("acid") + b.neutralized + b.acidToCo2 - b.acidIn,
      base: held("base") + b.neutralized + b.baseToBicarbonate - b.baseIn,
      bicarbonate: held("bicarbonate") + b.acidToCo2 - b.baseToBicarbonate - b.bicarbonateIn,
      peroxide: held("peroxide") + b.peroxideDecayed + b.peroxideCatalase - b.peroxideIn,
      chelator: held("chelator") + (this.copperChelate?.mean() ?? 0) * v - b.chelatorIn,
    };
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

  /** Free + EPS-bound + detritus (+ chelated) copper, pool units. Cells are added by the caller. */
  copperInWater(volumeUl: number): number {
    const v = Math.max(1e-6, volumeUl);
    const free = (this.fields.copper?.mean() ?? 0) * v + (this.copperEps?.mean() ?? 0) * v + this.books.copperDetritus;
    return this.copperChelate ? free + this.copperChelate.mean() * v : free;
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
    if (this.copperChelate) out.copperChelate = Array.from(this.copperChelate.values);
    if (this.hasReagents()) out.reagentBooks = { ...this.reagentBooks };
    return out;
  }

  unpack(raw: Partial<LazyPack> | undefined) {
    if (!raw || typeof raw !== "object") return;
    const fill = (f: ScalarField, data: number[] | undefined) => {
      f.loadPacked(data);
    };
    for (const id of LAZY_IDS) {
      const data = raw.fields?.[id];
      if (data) fill(this.ensure(id), data);
    }
    if (this.copperEps && raw.copperEps) fill(this.copperEps, raw.copperEps);
    if (this.copperChelate && raw.copperChelate) fill(this.copperChelate, raw.copperChelate);
    if (raw.reagentBooks && typeof raw.reagentBooks === "object") {
      for (const k of Object.keys(this.reagentBooks) as (keyof ReagentBooks)[]) {
        const v = raw.reagentBooks[k];
        if (typeof v === "number" && Number.isFinite(v)) this.reagentBooks[k] = v;
      }
    }
    if (raw.books && typeof raw.books === "object") {
      for (const k of Object.keys(this.books) as (keyof LazyBooks)[]) {
        const v = raw.books[k];
        if (typeof v === "number" && Number.isFinite(v)) this.books[k] = v;
      }
    }
  }
}
