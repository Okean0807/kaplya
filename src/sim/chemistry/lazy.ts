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
import { CALCIUM_EXCHANGE_RATE, D_HARDNESS } from "./hardness.ts";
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
import { DAYLIGHT, layerLight, PHOTOLYSIS_RATE, UV_PHOTOLYSIS } from "./phase24.ts";

/** Phase 17 reagents and the hardness of Phase 18. */
export type ReagentId = "acid" | "base" | "bicarbonate" | "peroxide" | "chelator" | "hardness";
export const REAGENT_IDS: readonly ReagentId[] = ["acid", "base", "bicarbonate", "peroxide", "chelator", "hardness"];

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
  hardness: D_HARDNESS,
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
  /** Phase 24. Destroyed by the enzyme of cleaners; its remains are harmless and carry no C, N or P. */
  antibioticDegraded = 0;
  /** Destroyed by light and UV on top of the usual decay. */
  antibioticPhotolysed = 0;
  /** Carried away by the water that runs off the drop. */
  antibioticOut = 0;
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
  /** Phase 18: Ca²⁺ + Mg²⁺. */
  hardnessIn = 0;
  /** H⁺ + OH⁻ → H₂O. */
  neutralized = 0;
  /** H⁺ + HCO₃⁻ → CO₂ + H₂O. */
  acidToCo2 = 0;
  /** OH⁻ + CO₂ → HCO₃⁻. */
  baseToBicarbonate = 0;
  /** H₂O₂ → H₂O + ½ O₂: by itself and light, and by the catalase of cells. */
  peroxideDecayed = 0;
  peroxideCatalase = 0;
  /** Phase 24: carried away by the water that runs off the drop. */
  peroxideOut = 0;
}

/** Books of Phase 24. A save names them only when something is written there, so that every other save stays as it was. */
const NEW_BOOKS: ReadonlySet<string> = new Set(["antibioticDegraded", "antibioticPhotolysed", "antibioticOut", "peroxideOut"]);
const withoutEmpty = <T extends object>(books: T): T => Object.fromEntries(Object.entries(books).filter(([k, v]) => v !== 0 || !NEW_BOOKS.has(k))) as T;

export type LazyPack = {
  fields: Partial<Record<LazyId, number[]>>;
  copperEps?: number[];
  books: LazyBooks;
  /** Phase 17, only in drops that received one of its reagents. */
  copperChelate?: number[];
  /** Phase 18, only in drops that received both EDTA and hardness. */
  calciumChelate?: number[];
  reagentBooks?: ReagentBooks;
};

export class LazySubstances {
  readonly fields: Partial<Record<LazyId, ScalarField>> = {};
  /** Copper held by EPS, per grid cell. Immobile (no diffusion). */
  copperEps: ScalarField | null = null;
  books = new LazyBooks();
  /** Copper held by the chelator (Cu-EDTA). Dissolved and mobile, not toxic. */
  copperChelate: ScalarField | null = null;
  /** Ca- and Mg-EDTA. Appears once the drop has both EDTA and hardness. */
  calciumChelate: ScalarField | null = null;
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
      if (this.fields.chelator && this.fields.hardness && !this.calciumChelate) {
        this.calciumChelate = new ScalarField(this.nx, this.ny, this.nz, 0, D_CHELATOR);
      }
    }
    return f;
  }

  /** Evaporation and rain: mass stays, concentration follows V_old / V_new. */
  scale(factor: number) {
    for (const id of LAZY_IDS) this.fields[id]?.scale(factor);
    this.copperEps?.scale(factor);
    this.copperChelate?.scale(factor);
    this.calciumChelate?.scale(factor);
  }

  hasReagents(): boolean {
    return REAGENT_IDS.some((id) => this.fields[id] !== undefined);
  }

  /** True once an acid, a base or bicarbonate was added: from then on pH follows the charge balance. */
  hasIons(): boolean {
    return this.fields.acid !== undefined || this.fields.base !== undefined || this.fields.bicarbonate !== undefined;
  }

  diffuse(dt: number, spacingUm: number, resistance?: ArrayLike<number>, dzUm?: number) {
    for (const id of LAZY_IDS) this.fields[id]?.diffuse(dt, spacingUm, resistance, dzUm);
    this.copperChelate?.diffuse(dt, spacingUm, resistance, dzUm);
    this.calciumChelate?.diffuse(dt, spacingUm, resistance, dzUm);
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

  /**
   * Phase 18 (A028), instead of chelate() when hardness is present: Ca²⁺/Mg²⁺ and Cu²⁺ share the free EDTA in proportion
   * to their concentrations, and Cu²⁺ slowly displaces Ca²⁺ from the complex. False when the drop has no such pair.
   */
  chelateHardness(dt: number): boolean {
    const ca = this.fields.hardness;
    const edta = this.fields.chelator;
    const held = this.calciumChelate;
    const bound = this.copperChelate;
    if (!ca || !edta || !held || !bound) return false;
    if (dt <= 0) return true;
    const free = this.fields.copper;
    const k = 1 - Math.exp(-CHELATION_RATE * dt);
    const kx = 1 - Math.exp(-CALCIUM_EXCHANGE_RATE * dt);
    for (let i = 0; i < ca.values.length; i++) {
      const h = ca.values[i] ?? 0;
      const e = edta.values[i] ?? 0;
      const cu = free?.values[i] ?? 0;
      const c = held.values[i] ?? 0;
      const rivals = h + cu;
      const pull = rivals > 0 ? (Math.min(e, rivals) * k) / rivals : 0;
      const taken = pull * h;
      const caught = pull * cu;
      const swap = Math.min(c, cu - caught) * kx;
      ca.values[i] = h - taken + swap;
      edta.values[i] = Math.max(0, e - taken - caught);
      held.values[i] = c + taken - swap;
      if (free) {
        free.values[i] = cu - caught - swap;
        bound.values[i] = (bound.values[i] ?? 0) + caught + swap;
      }
    }
    for (const f of [ca, edta, held, bound, free]) f?.touch();
    return true;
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
      peroxide: held("peroxide") + b.peroxideDecayed + b.peroxideCatalase + b.peroxideOut - b.peroxideIn,
      chelator: held("chelator") + ((this.copperChelate?.mean() ?? 0) + (this.calciumChelate?.mean() ?? 0)) * v - b.chelatorIn,
      hardness: held("hardness") + (this.calciumChelate?.mean() ?? 0) * v - b.hardnessIn,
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

  /** Phase 24 (A062): light above the ordinary daylight breaks the drug, most of all near the surface. */
  photolyseDrug(dt: number, light: number, volumeUl: number): number {
    const over = light - DAYLIGHT;
    return over > 0 && dt > 0 ? this.burnDrug((k) => 1 - Math.exp(-PHOTOLYSIS_RATE * over * layerLight(k, this.nz) * dt), volumeUl) : 0;
  }

  /** A UV pulse over the columns within `reach` (in widths of the grid) of the point (u, v). */
  uvDrug(u: number, v: number, reach: number, dose: number, volumeUl: number): number {
    const near = (i: number, j: number) => Math.hypot((i + 0.5) / this.nx - u, (j + 0.5) / this.ny - v) <= reach;
    return this.burnDrug((k) => 1 - Math.exp(-UV_PHOTOLYSIS * Math.max(0, dose) * layerLight(k, this.nz)), volumeUl, near);
  }

  private burnDrug(share: (layer: number) => number, volumeUl: number, near?: (i: number, j: number) => boolean): number {
    const a = this.fields.antibiotic;
    if (!a) return 0;
    let gone = 0;
    for (let k = 0, idx = 0; k < this.nz; k++) {
      const part = share(k);
      for (let j = 0; j < this.ny; j++)
        for (let i = 0; i < this.nx; i++, idx++) {
          const have = a.values[idx] ?? 0;
          if (have <= 0 || (near && !near(i, j))) continue;
          a.values[idx] = have * (1 - part);
          gone += have - (a.values[idx] ?? 0);
        }
    }
    a.touch();
    const mass = (gone / a.values.length) * Math.max(1e-6, volumeUl);
    this.books.antibioticPhotolysed += mass;
    return mass;
  }

  /**
   * Phase 24 (A059): water that runs off takes its share of the drug, of H₂O₂ and of the free copper. What slime and EDTA hold stays.
   * A077: so do glucose, bicarbonate, acid, base and hardness. The books of the last four hold what came in less what ran off.
   * `volumeUl` is the volume after the change, when the concentrations are already scaled to it.
   * Returns the carbon and the oxygen that left, for the books of the drop.
   */
  washOut(share: number, volumeUl: number) {
    const take = (f: ScalarField | undefined) => {
      if (!f) return 0;
      const before = f.mean();
      f.scale(1 - share);
      return (before - f.mean()) * volumeUl;
    };
    this.books.antibioticOut += take(this.fields.antibiotic);
    this.books.copperOut += take(this.fields.copper);
    const oxygen = take(this.fields.peroxide);
    this.reagentBooks.peroxideOut += oxygen;
    const bicarbonate = take(this.fields.bicarbonate);
    this.reagentBooks.bicarbonateIn -= bicarbonate;
    this.reagentBooks.acidIn -= take(this.fields.acid);
    this.reagentBooks.baseIn -= take(this.fields.base);
    this.reagentBooks.hardnessIn -= take(this.fields.hardness);
    return { carbon: take(this.fields.glucose) + bicarbonate, oxygen };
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

  /** Drug that is no longer dissolved, whatever the way. */
  private drugGone(): number {
    const b = this.books;
    return b.antibioticDecayed + b.antibioticBound + b.antibioticDegraded + b.antibioticPhotolysed + b.antibioticOut;
  }

  drugResidual(volumeUl: number): number {
    const v = Math.max(1e-6, volumeUl);
    return (this.fields.antibiotic?.mean() ?? 0) * v + this.drugGone() - this.books.antibioticIn;
  }

  pack(): LazyPack {
    const out: LazyPack = { fields: {}, books: withoutEmpty(this.books) };
    for (const id of LAZY_IDS) {
      const f = this.fields[id];
      if (f) out.fields[id] = Array.from(f.values);
    }
    if (this.copperEps) out.copperEps = Array.from(this.copperEps.values);
    if (this.copperChelate) out.copperChelate = Array.from(this.copperChelate.values);
    if (this.calciumChelate) out.calciumChelate = Array.from(this.calciumChelate.values);
    if (this.hasReagents()) out.reagentBooks = withoutEmpty(this.reagentBooks);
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
    if (this.calciumChelate && raw.calciumChelate) fill(this.calciumChelate, raw.calciumChelate);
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
