import { MASS_PER_ENERGY_HETERO, MASS_PER_ENERGY_PHOTO } from "./phase12.ts";
import { ScalarField } from "../physics/diffusion.ts";
import { GasExchangeModel, type GasState } from "./gas.ts";
import { co2Solubility, monod, oxygenSolubility, phFromCo2, temperatureResponse } from "./rates.ts";
import { PIPETTE_MAX_MEAN, substanceOf, type BaseSubstanceId, type SubstanceId } from "./substances.ts";
import { LAZY_IDS, LazySubstances, type LazyId, type LazyPack } from "./lazy.ts";
import { catalaseRate, phWithIons } from "./phase17.ts";
import { layerShare } from "./phase19.ts";
import { degradeShare, ENZYME_REACH } from "./phase24.ts";

export type DissolvedName =
  | "oxygen"
  | "carbonDioxide"
  | "doc"
  | "ammonium"
  | "nitrate"
  | "phosphate"
  | "dissolvedSolids";

export type ExternalNutrients = {
  doc: number;
  ammonium: number;
  nitrate: number;
  phosphate: number;
  solids: number;
};

/**
 * Pool-unit ledgers. Dissolved mass is mean × µL.
 * External fluxes are the only legitimate sources and sinks.
 */
export class MatterBooks {
  carbonIn = 0;
  carbonOut = 0;
  nitrogenIn = 0;
  nitrogenOut = 0;
  phosphorusIn = 0;
  phosphorusOut = 0;
  oxygenIn = 0;
  oxygenOut = 0;
  waterIn = 0;
  waterOut = 0;
  carbon0 = 0;
  nitrogen0 = 0;
  phosphorus0 = 0;
  oxygen0 = 0;
  marked = false;
}

export type CommitRequest = {
  u: number;
  v: number;
  w: number;
  /** Energy-rates per second, already limited by the Monod laws. */
  photo: number;
  /** Phase 24: more CO₂ and O₂ per unit of light energy while oxygen is low. */
  photoBoost?: number;
  hetero: number;
  maintenance: number;
  dt: number;
  volumeUl: number;
  reduced: number;
  reducedN: number;
  reducedP: number;
  dormant: boolean;
  /** Share of heterotrophy that does not wait on O₂. 0 keeps the old aerobic path. */
  ferment?: number;
  /** Phase 11: part of the heterotrophic energy request paid from glucose instead of DOC. Absent or 0 = none. */
  heteroGlucose?: number;
  /** Phase 12 (A012): bacteriostatic multiplier on biomass synthesis (reduced C/N/P). Absent or >= 1 = unchanged. */
  synthesisScale?: number;
  /** A085: share of the eaten organic carbon that becomes body; the salt lover in the light keeps more. Absent = 0.42. */
  keep?: number;
};

export type CommitResult = {
  reduced: number;
  reducedN: number;
  reducedP: number;
  photo: number;
  hetero: number;
  respired: number;
  /** Phase 11: energy paid from glucose. Only present when glucose was requested. */
  glucose?: number;
};

/** A diffused field with the coefficient and reference concentration from the substance registry. */
function fieldOf(id: BaseSubstanceId, nx: number, ny: number, nz: number) {
  const def = substanceOf(id);
  if (!def) throw new Error(`unknown substance ${id}`);
  return new ScalarField(nx, ny, nz, def.reference, def.diffusionUm2PerS);
}

/** Structural carbon in the same pool units as concentration × µL. */
export function poolCarbon(biomassPg: number) {
  return Math.max(0, biomassPg) * 4e-7;
}

/**
 * Dissolved chemistry on one grid.
 * Inorganic carbon is the CO₂ field (DIC proxy). pH is derived, not diffused.
 * Nitrogen is ammonium + nitrate. Phosphorus is phosphate.
 */
/** Vertical chemistry grid layers (Phase 16 raises GRID_NZ from 4 to 6 with anisotropic TDMA vertical diffusion). */
export const GRID_NZ = 6;

export class ChemicalEnvironment {
  readonly nx = 16;
  readonly ny = 16;
  readonly nz = GRID_NZ;
  readonly oxygen: ScalarField;
  readonly carbonDioxide: ScalarField;
  readonly doc: ScalarField;
  readonly ammonium: ScalarField;
  readonly nitrate: ScalarField;
  readonly phosphate: ScalarField;
  readonly dissolvedSolids: ScalarField;
  /** Extracellular polymer. Carbon excreted by cells, slower than DOC. */
  readonly eps: ScalarField;
  /** Three quorum signals. Carbon paid by the sender, returned to DOC as they fade. */
  readonly signalA: ScalarField;
  readonly signalB: ScalarField;
  readonly signalC: ScalarField;
  /** Derived each refresh. Not an independent concentration. */
  readonly pH: Float64Array;
  detritusC = 0.015;
  detritusN = 0.006;
  detritusP = 0.003;
  /** Oxygen atoms still bound in water. Photosynthesis borrows them. */
  waterOxygen = 8;
  alkalinity = 1;
  books = new MatterBooks();
  /** Phase 11 substances (glucose, antibiotic, copper). null until the first dose of any of them. */
  /** Phase 22: carbon, nitrogen and oxygen held outside the fields and the cells (cytokines, oxygen bound by erythrocytes). Zero in water. */
  heldC = 0;
  heldN = 0;
  heldO = 0;
  lazy: LazySubstances | null = null;
  private readonly gas = new GasExchangeModel();

  constructor() {
    const n = this.nx * this.ny * this.nz;
    this.oxygen = fieldOf("oxygen", this.nx, this.ny, this.nz);
    this.carbonDioxide = fieldOf("carbonDioxide", this.nx, this.ny, this.nz);
    this.doc = fieldOf("doc", this.nx, this.ny, this.nz);
    this.ammonium = fieldOf("ammonium", this.nx, this.ny, this.nz);
    this.nitrate = fieldOf("nitrate", this.nx, this.ny, this.nz);
    this.phosphate = fieldOf("phosphate", this.nx, this.ny, this.nz);
    this.dissolvedSolids = fieldOf("dissolvedSolids", this.nx, this.ny, this.nz);
    this.eps = fieldOf("eps", this.nx, this.ny, this.nz);
    this.signalA = fieldOf("signalA", this.nx, this.ny, this.nz);
    this.signalB = fieldOf("signalB", this.nx, this.ny, this.nz);
    this.signalC = fieldOf("signalC", this.nx, this.ny, this.nz);
    this.pH = new Float64Array(n);
    this.refreshPH(1);
  }

  /** DIC. Same storage as carbon dioxide — a second copy would double-count carbon. */
  get inorganicCarbon(): ScalarField {
    return this.carbonDioxide;
  }

  cells() {
    return this.nx * this.ny * this.nz;
  }

  private index(u: number, v: number, w: number) {
    const i = Math.min(this.nx - 1, Math.max(0, Math.floor(u * this.nx)));
    const j = Math.min(this.ny - 1, Math.max(0, Math.floor(v * this.ny)));
    const k = Math.min(this.nz - 1, Math.max(0, Math.floor(w * this.nz)));
    return i + this.nx * (j + this.ny * k);
  }

  coords(x: number, y: number, zUm: number, cx: number, cy: number, footprint: number, heightUm: number) {
    const span = Math.max(1, footprint * 2);
    const u = (x - (cx - footprint)) / span;
    const v = (y - (cy - footprint)) / span;
    const w = heightUm > 0 ? zUm / heightUm : 0.5;
    return { u, v, w };
  }

  sampleAt(u: number, v: number, w: number) {
    const co2 = this.carbonDioxide.sample(u, v, w);
    const ammonium = this.ammonium.sample(u, v, w);
    const nitrate = this.nitrate.sample(u, v, w);
    return {
      oxygen: this.oxygen.sample(u, v, w),
      co2,
      doc: this.doc.sample(u, v, w),
      ammonium,
      nitrate,
      nitrogen: ammonium + nitrate,
      phosphorus: this.phosphate.sample(u, v, w),
      solids: this.dissolvedSolids.sample(u, v, w),
      pH: this.lazy?.hasIons() ? this.ionPH(u, v, w, co2) : phFromCo2(co2, this.alkalinity),
    };
  }

  /** Phase 17: pH of a point in a drop that received acid, base or bicarbonate. */
  private ionPH(u: number, v: number, w: number, co2: number): number {
    const f = this.lazy!.fields;
    return phWithIons(co2, this.alkalinity, f.acid?.sample(u, v, w) ?? 0, f.base?.sample(u, v, w) ?? 0, f.bicarbonate?.sample(u, v, w) ?? 0);
  }

  nitrogenMean() {
    return this.ammonium.mean() + this.nitrate.mean();
  }

  pHMean() {
    let s = 0;
    for (let i = 0; i < this.pH.length; i++) s += this.pH[i] ?? 7;
    return s / this.pH.length;
  }

  refreshPH(alkalinity: number) {
    this.alkalinity = Math.max(0.25, alkalinity);
    const n = this.cells();
    if (this.lazy?.hasIons()) {
      const { acid, base, bicarbonate } = this.lazy.fields;
      for (let i = 0; i < n; i++) {
        this.pH[i] = phWithIons(
          this.carbonDioxide.values[i] ?? 0,
          this.alkalinity,
          acid?.values[i] ?? 0,
          base?.values[i] ?? 0,
          bicarbonate?.values[i] ?? 0,
        );
      }
      return;
    }
    for (let i = 0; i < n; i++) this.pH[i] = phFromCo2(this.carbonDioxide.values[i] ?? 0, this.alkalinity);
  }

  /** Evaporation and rain: dissolved mass stays, concentration follows  V_old / V_new. */
  scaleDissolved(factor: number) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.oxygen.scale(factor);
    this.carbonDioxide.scale(factor);
    this.doc.scale(factor);
    this.ammonium.scale(factor);
    this.nitrate.scale(factor);
    this.phosphate.scale(factor);
    this.dissolvedSolids.scale(factor);
    this.eps.scale(factor);
    this.signalA.scale(factor);
    this.signalB.scale(factor);
    this.signalC.scale(factor);
    this.lazy?.scale(factor);
  }

  /**
   * Phase 24 (A059): gases follow the water of an open drop. What leaves takes its share of O₂ and CO₂, what comes in is in balance
   * with the air. Call it after the volume has changed and `scaleDissolved` has run; both volumes in µL.
   * `quiet`: the part of the inflow that seeps in slowly and brings no gas.
   */
  gasWithWater(before: number, after: number, left: number, temperatureC: number, quiet = 0) {
    const inflow = Math.max(0, after - before + left - quiet);
    const lost = Math.min(1, Math.max(0, left) / before);
    for (const oxygen of [true, false]) {
      const field = oxygen ? this.oxygen : this.carbonDioxide;
      const held = field.mean();
      if (lost > 0) field.scale(1 - lost);
      const gone = (held - field.mean()) * after;
      const target = oxygen ? oxygenSolubility(temperatureC, 0) : co2Solubility(temperatureC, 0);
      const came = inflow > 0 ? field.shiftMean((target * inflow) / after) * after : 0;
      if (oxygen) {
        this.books.oxygenOut += gone;
        this.books.oxygenIn += came;
      } else {
        this.books.carbonOut += gone;
        this.books.carbonIn += came;
      }
    }
  }

  /**
   * A077: water that runs off an open drop takes its share of everything dissolved, and the books see it leave. Slime (EPS) and
   * detritus stay. Call it after the volume has changed and `scaleDissolved` has run; `volumeUl` is the volume after the change.
   */
  runOff(share: number, volumeUl: number) {
    const take = (f: ScalarField) => {
      const held = f.mean();
      f.scale(1 - share);
      return (held - f.mean()) * volumeUl;
    };
    this.books.carbonOut += take(this.doc) + take(this.signalA) + take(this.signalB) + take(this.signalC);
    this.books.nitrogenOut += take(this.ammonium) + take(this.nitrate);
    this.books.phosphorusOut += take(this.phosphate);
    this.dissolvedSolids.scale(1 - share);
    if (!this.lazy) return;
    const { carbon, oxygen } = this.lazy.washOut(share, volumeUl);
    this.books.carbonOut += carbon;
    this.books.oxygenOut += oxygen;
  }

  syncSolids(bulk: number) {
    this.dissolvedSolids.scaleToMean(Math.max(0, bulk));
  }

  carbonMass(volumeUl: number, reduced: number) {
    let mass =
      (this.carbonDioxide.mean() + this.doc.mean() + this.eps.mean() + this.signalMass()) * volumeUl +
      this.detritusC +
      this.heldC +
      Math.max(0, reduced);
    const glucose = this.lazy?.fields.glucose;
    if (glucose) mass += glucose.mean() * volumeUl;
    const bicarbonate = this.lazy?.fields.bicarbonate;
    if (bicarbonate) mass += bicarbonate.mean() * volumeUl;
    return mass;
  }

  nitrogenMass(volumeUl: number, reducedN: number) {
    return this.nitrogenMean() * volumeUl + this.detritusN + this.heldN + Math.max(0, reducedN);
  }

  phosphorusMass(volumeUl: number, reducedP: number) {
    return this.phosphate.mean() * volumeUl + this.detritusP + Math.max(0, reducedP);
  }

  oxygenMass(volumeUl: number) {
    const mass = this.oxygen.mean() * volumeUl + this.waterOxygen + this.heldO;
    const peroxide = this.lazy?.fields.peroxide;
    return peroxide ? mass + peroxide.mean() * volumeUl : mass;
  }

  mark(volumeUl: number, reduced: number, reducedN = 0, reducedP = 0) {
    this.books.carbon0 = this.carbonMass(volumeUl, reduced);
    this.books.nitrogen0 = this.nitrogenMass(volumeUl, reducedN);
    this.books.phosphorus0 = this.phosphorusMass(volumeUl, reducedP);
    this.books.oxygen0 = this.oxygenMass(volumeUl);
    this.books.carbonIn = 0;
    this.books.carbonOut = 0;
    this.books.nitrogenIn = 0;
    this.books.nitrogenOut = 0;
    this.books.phosphorusIn = 0;
    this.books.phosphorusOut = 0;
    this.books.oxygenIn = 0;
    this.books.oxygenOut = 0;
    this.books.marked = true;
  }


  audit(volumeUl: number, reduced: number, reducedN = 0, reducedP = 0) {
    const carbon = this.carbonMass(volumeUl, reduced) - this.books.carbon0 - this.books.carbonIn + this.books.carbonOut;
    const nitrogen = this.nitrogenMass(volumeUl, reducedN) - this.books.nitrogen0 - this.books.nitrogenIn + this.books.nitrogenOut;
    const phosphorus =
      this.phosphorusMass(volumeUl, reducedP) - this.books.phosphorus0 - this.books.phosphorusIn + this.books.phosphorusOut;
    const oxygen = this.oxygenMass(volumeUl) - this.books.oxygen0 - this.books.oxygenIn + this.books.oxygenOut;
    return { carbon, nitrogen, phosphorus, oxygen };
  }

  private takeCell(field: ScalarField, idx: number, want: number) {
    if (want <= 0) return 0;
    const have = field.values[idx] ?? 0;
    const got = Math.min(want, have * 0.5);
    field.values[idx] = have - got;
    field.touch();
    return got;
  }

  private giveCell(field: ScalarField, idx: number, amount: number) {
    if (amount <= 0) return;
    field.values[idx] = (field.values[idx] ?? 0) + amount;
    field.touch();
  }

  private takeInorganicNutrients(idx: number, retainedCarbonCell: number): number {
    if (retainedCarbonCell <= 0) return 0;
    const nNeed = retainedCarbonCell * 0.16;
    const pNeed = retainedCarbonCell * 0.03;
    const nAmmonium = this.takeCell(this.ammonium, idx, nNeed);
    const nNitrate = nAmmonium + 1e-15 < nNeed ? this.takeCell(this.nitrate, idx, nNeed - nAmmonium) : 0;
    const nGot = nAmmonium + nNitrate;
    const pGot = this.takeCell(this.phosphate, idx, pNeed);
    const factor = Math.min(nNeed > 0 ? nGot / nNeed : 1, pNeed > 0 ? pGot / pNeed : 1, 1);
    if (factor < 1) {
      const nReturn = Math.max(0, nGot - nNeed * factor);
      if (nReturn > 0) {
        const ammoniumReturn = nGot > 0 ? nReturn * (nAmmonium / nGot) : 0;
        this.giveCell(this.ammonium, idx, ammoniumReturn);
        this.giveCell(this.nitrate, idx, nReturn - ammoniumReturn);
      }
      this.giveCell(this.phosphate, idx, Math.max(0, pGot - pNeed * factor));
    }
    return factor;
  }

  /** Gas in the grid cell of a point, pool units. Reads only. */
  massAt(gas: "oxygen" | "carbonDioxide", u: number, v: number, w: number, volumeUl: number): number {
    return ((this[gas].values[this.index(u, v, w)] ?? 0) / this.cells()) * Math.max(1e-6, volumeUl);
  }

  /**
   * Move carbon, nutrients and oxygen for one organism.
   * Returns how much of the requested photo and hetero energy the local cell could pay for.
   */
  commit(req: CommitRequest): CommitResult {
    const idx = this.index(req.u, req.v, req.w);
    const vol = Math.max(1e-6, req.volumeUl);
    const n = this.cells();
    const rest = req.dormant ? 0.05 : 1;
    const dt = Math.max(0, req.dt);
    let reduced = Math.max(0, req.reduced);
    let reducedN = Math.max(0, req.reducedN);
    let reducedP = Math.max(0, req.reducedP);

    const massOf = (cellDelta: number) => (cellDelta / n) * vol;
    const cellOf = (mass: number) => (mass / vol) * n;
    // Phase 12 (A012): bacteriostatic drug slows biomass synthesis (anabolic uptake into reduced C/N/P).
    // Absent or >= 1 leaves the arithmetic untouched so drug-free worlds stay bitwise identical.
    const synth = req.synthesisScale !== undefined && req.synthesisScale < 1 ? Math.max(0, req.synthesisScale) : 1;

    let photoOut = 0;
    if (req.photo > 0) {
      const base = req.photo * MASS_PER_ENERGY_PHOTO * dt * rest * (req.photoBoost ?? 1);
      const cellWant = cellOf(synth < 1 ? base * synth : base);
      const co2 = this.takeCell(this.carbonDioxide, idx, cellWant);
      const retainedCarbon = co2 * 0.84;
      const pNeed = retainedCarbon * 0.03;
      const nNeed = retainedCarbon * 0.16;
      const pGot = this.takeCell(this.phosphate, idx, pNeed);
      let nGot = this.takeCell(this.ammonium, idx, nNeed);
      if (nGot + 1e-15 < nNeed) nGot += this.takeCell(this.nitrate, idx, nNeed - nGot);
      const fracN = nNeed > 1e-12 ? Math.min(1, nGot / nNeed) : 1;
      const fracP = pNeed > 1e-12 ? Math.min(1, pGot / pNeed) : 1;
      const frac = Math.min(fracN, fracP);
      const used = co2 * frac;
      this.giveCell(this.carbonDioxide, idx, co2 - used);
      this.giveCell(this.phosphate, idx, pGot - pNeed * frac);
      const nKeep = nNeed * frac;
      const nBack = nGot - nKeep;
      if (nBack > 0) this.giveCell(this.ammonium, idx, nBack);
      const mass = massOf(used);
      const nMass = massOf(nNeed * frac);
      const pMass = massOf(pNeed * frac);
      reduced += mass * 0.84;
      reducedN += nMass;
      reducedP += pMass;
      this.doc.addUniform((mass * 0.16) / vol);
      const o2Cell = used * 1.05;
      this.giveCell(this.oxygen, idx, o2Cell);
      this.waterOxygen = Math.max(0, this.waterOxygen - massOf(o2Cell));
      photoOut = req.photo * (cellWant > 0 ? used / cellWant : 0);
    }

    const fermentFrac = Math.min(1, Math.max(0, req.ferment ?? 0));
    const heteroAerobic = req.hetero * (1 - fermentFrac);
    const heteroFerm = req.hetero * fermentFrac;
    let heteroOut = 0;
    if (heteroAerobic > 0) {
      const base = heteroAerobic * MASS_PER_ENERGY_HETERO * dt * rest;
      const cell = cellOf(synth < 1 ? base * synth : base);
      const doc = this.takeCell(this.doc, idx, cell);
      const keep = req.keep ?? 0.42;
      // what is not kept is burned, and the oxygen goes with what is burned
      const o2Share = req.keep === undefined ? 0.9 : (0.9 * (1 - keep)) / 0.58;
      const o2Need = doc * o2Share;
      const o2 = this.takeCell(this.oxygen, idx, o2Need);
      const frac = doc > 1e-12 ? Math.min(1, o2 / Math.max(1e-12, o2Need)) : 0;
      const oxygenPaid = frac;
      const oxygenUsed = doc * oxygenPaid;
      const nutrientFactor = this.takeInorganicNutrients(idx, oxygenUsed * keep);
      const used = oxygenUsed * nutrientFactor;
      if (used < doc) this.giveCell(this.doc, idx, doc - used);
      if (oxygenUsed > used) this.giveCell(this.oxygen, idx, (oxygenUsed - used) * o2Share);
      const mass = massOf(used);
      const kept = mass * keep;
      const burned = mass - kept;
      reduced += kept;
      reducedN += kept * 0.16;
      reducedP += kept * 0.03;
      this.giveCell(this.carbonDioxide, idx, cellOf(burned));
      this.waterOxygen += massOf(used * o2Share);
      heteroOut += heteroAerobic * (cell > 0 ? used / cell : 0);
    }
    if (heteroFerm > 0) {
      const base = heteroFerm * MASS_PER_ENERGY_HETERO * dt * rest;
      const cell = cellOf(synth < 1 ? base * synth : base);
      const doc = this.takeCell(this.doc, idx, cell);
      const nutrientFactor = this.takeInorganicNutrients(idx, doc * 0.22);
      const used = doc * nutrientFactor;
      if (used < doc) this.giveCell(this.doc, idx, doc - used);
      const mass = massOf(used);
      const kept = mass * 0.22;
      const burned = mass - kept;
      reduced += kept;
      reducedN += kept * 0.16;
      reducedP += kept * 0.03;
      if (burned > 0) this.giveCell(this.carbonDioxide, idx, cellOf(burned));
      heteroOut += heteroFerm * (cell > 0 ? used / cell : 0) * 0.55;
    }

    // Phase 11: glucose takes the same two paths as DOC (aerobic, and the fermentation fallback), same stoichiometry.
    let glucoseOut = 0;
    const glucoseField = this.lazy?.fields.glucose;
    const glucoseRate = glucoseField ? (req.heteroGlucose ?? 0) : 0;
    if (glucoseField && glucoseRate > 0) {
      const aerobicG = glucoseRate * (1 - fermentFrac);
      const fermG = glucoseRate * fermentFrac;
      if (aerobicG > 0) {
        const base = aerobicG * MASS_PER_ENERGY_HETERO * dt * rest;
        const cell = cellOf(synth < 1 ? base * synth : base);
        const taken = this.takeCell(glucoseField, idx, cell);
        const o2Need = taken * 0.9;
        const o2 = this.takeCell(this.oxygen, idx, o2Need);
        const frac = taken > 1e-12 ? Math.min(1, o2 / Math.max(1e-12, o2Need)) : 0;
        const oxygenUsed = taken * frac;
        const nutrientFactor = this.takeInorganicNutrients(idx, oxygenUsed * 0.42);
        const used = oxygenUsed * nutrientFactor;
        if (used < taken) this.giveCell(glucoseField, idx, taken - used);
        if (oxygenUsed > used) this.giveCell(this.oxygen, idx, (oxygenUsed - used) * 0.9);
        const mass = massOf(used);
        const kept = mass * 0.42;
        reduced += kept;
        reducedN += kept * 0.16;
        reducedP += kept * 0.03;
        this.giveCell(this.carbonDioxide, idx, cellOf(mass - kept));
        this.waterOxygen += massOf(used * 0.9);
        glucoseOut += aerobicG * (cell > 0 ? used / cell : 0);
      }
      if (fermG > 0) {
        const base = fermG * MASS_PER_ENERGY_HETERO * dt * rest;
        const cell = cellOf(synth < 1 ? base * synth : base);
        const taken = this.takeCell(glucoseField, idx, cell);
        const nutrientFactor = this.takeInorganicNutrients(idx, taken * 0.22);
        const used = taken * nutrientFactor;
        if (used < taken) this.giveCell(glucoseField, idx, taken - used);
        const mass = massOf(used);
        const kept = mass * 0.22;
        reduced += kept;
        reducedN += kept * 0.16;
        reducedP += kept * 0.03;
        if (mass - kept > 0) this.giveCell(this.carbonDioxide, idx, cellOf(mass - kept));
        glucoseOut += fermG * (cell > 0 ? used / cell : 0) * 0.55;
      }
    }

    let respired = 0;
    if (req.maintenance > 0) {
      const massWant = req.maintenance * 1.6e-6 * dt * rest;
      let mass = Math.min(reduced, massWant);
      reduced -= mass;
      let fromDoc = 0;
      if (mass < massWant) {
        const need = massWant - mass;
        const got = this.takeCell(this.doc, idx, cellOf(need));
        fromDoc = massOf(got);
        mass += fromDoc;
      }
      const o2Need = cellOf(mass);
      const o2 = this.takeCell(this.oxygen, idx, o2Need);
      const paid = o2Need > 0 ? o2 / o2Need : 0;
      const burned = mass * paid;
      const leftover = mass - burned;
      if (fromDoc > 0 && leftover > 0) {
        const back = Math.min(fromDoc, leftover);
        this.giveCell(this.doc, idx, cellOf(back));
        reduced += leftover - back;
      } else {
        reduced += leftover;
      }
      if (burned > 0) {
        this.giveCell(this.carbonDioxide, idx, cellOf(burned));
        this.waterOxygen += massOf(o2);
        respired = req.maintenance * paid;
      }
    }

    const result: CommitResult = {
      reduced: Math.max(0, reduced),
      reducedN: Math.max(0, reducedN),
      reducedP: Math.max(0, reducedP),
      photo: photoOut,
      hetero: heteroOut,
      respired,
    };
    if (glucoseRate > 0) result.glucose = glucoseOut;
    return result;
  }

  bury(carbon: number, nitrogen: number, phosphorus: number) {
    this.detritusC += Math.max(0, carbon);
    this.detritusN += Math.max(0, nitrogen);
    this.detritusP += Math.max(0, phosphorus);
  }

  /** Aerobic decomposition. Carbon stays in DOC or returns as CO₂. */
  decompose(dt: number, temperatureC: number, volumeUl: number, biotic = 1) {
    if (dt <= 0 || this.detritusC <= 0) return 0;
    const q = temperatureResponse(temperatureC);
    const air = 0.2 + 0.8 * monod(this.oxygen.mean(), 0.1);
    const k = 0.02 * q * air * Math.max(0.15, biotic);
    const take = this.detritusC * (1 - Math.exp(-k * dt));
    if (take <= 0) return 0;
    const share = this.detritusC > 0 ? take / this.detritusC : 0;
    this.detritusC -= take;
    const nTake = this.detritusN * share;
    const pTake = this.detritusP * share;
    this.detritusN -= nTake;
    this.detritusP -= pTake;
    const toDoc = take * 0.72;
    const toCo2 = take - toDoc;
    const vol = Math.max(1e-6, volumeUl);
    this.doc.shiftMean(toDoc / vol);
    this.carbonDioxide.shiftMean(toCo2 / vol);
    const o2 = this.oxygen.shiftMean(-Math.min(this.oxygen.mean() * 0.25, toCo2 / vol));
    this.waterOxygen += -o2 * vol;
    this.ammonium.shiftMean(nTake / vol);
    this.phosphate.shiftMean(pTake / vol);
    return take;
  }

  signalMass() {
    return this.signalA.mean() + this.signalB.mean() + this.signalC.mean();
  }

  /** Signal carbon becomes DOC. Nothing is created. */
  relaxSignals(dt: number) {
    if (dt <= 0) return 0;
    let back = 0;
    for (const field of [this.signalA, this.signalB, this.signalC]) {
      const decay = field.mean() * (1 - Math.exp(-0.55 * dt));
      const applied = field.shiftMean(-decay);
      if (applied < 0) back -= applied;
    }
    if (back > 0) this.doc.shiftMean(back);
    return back;
  }

  /** EPS slowly becomes DOC. Carbon stays in the drop. */
  relaxEps(dt: number) {
    if (dt <= 0) return 0;
    const decay = this.eps.mean() * (1 - Math.exp(-0.04 * dt));
    const applied = this.eps.shiftMean(-decay);
    if (applied < 0) this.doc.shiftMean(-applied);
    return -applied;
  }

  /** NH₄ + O₂ → NO₃. Slow, aerobic, no new nitrogen. */
  nitrify(dt: number, temperatureC: number, volumeUl: number) {
    if (dt <= 0) return;
    const q = temperatureResponse(temperatureC, 1.8);
    const air = monod(this.oxygen.mean(), 0.12);
    const room = Math.max(0, this.ammonium.mean());
    const move = room * (1 - Math.exp(-0.006 * q * air * dt));
    if (move <= 0) return;
    const o2 = Math.min(this.oxygen.mean() * 0.2, move * 0.35);
    const paid = move * 0.35 > 0 ? o2 / (move * 0.35) : 0;
    const shifted = move * paid;
    const moved = this.ammonium.shiftMean(-shifted);
    this.nitrate.shiftMean(-moved);
    const o2Taken = this.oxygen.shiftMean(-Math.min(this.oxygen.mean() * 0.2, -moved * 0.35));
    this.waterOxygen += -o2Taken * Math.max(1e-6, volumeUl);
  }

  exchangeGases(dt: number, state: GasState, film?: Float64Array) {
    if (!state.open || dt <= 0) return;
    const k = this.gas.piston(state);
    if (k <= 0) return;
    const kLayer = k * (this.nz / 4);
    const relax = 1 - Math.exp(-kLayer * dt);
    const o2Before = this.oxygen.mean();
    const co2Before = this.carbonDioxide.mean();
    this.relaxSurface(this.oxygen, this.gas.oxygenTarget(state), relax, film);
    this.relaxSurface(this.carbonDioxide, this.gas.carbonDioxideTarget(state), relax, film);
    const vol = Math.max(1e-6, state.volumeUl);
    const dO = (this.oxygen.mean() - o2Before) * vol;
    const dC = (this.carbonDioxide.mean() - co2Before) * vol;
    if (dO >= 0) this.books.oxygenIn += dO;
    else this.books.oxygenOut -= dO;
    if (dC >= 0) this.books.carbonIn += dC;
    else this.books.carbonOut -= dC;
  }

  private relaxSurface(field: ScalarField, target: number, relax: number, film?: Float64Array) {
    const top = this.nz - 1;
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        const idx = i + this.nx * (j + this.ny * top);
        const cur = field.values[idx] ?? 0;
        field.values[idx] = Math.max(0, cur + (target - cur) * (film ? relax * film[i + this.nx * j]! : relax));
      }
    }
    field.touch();
  }

  /** Open-system nutrient drift toward a weather recipe. Records the mass that crosses the boundary. */
  externalNutrients(dt: number, recipe: ExternalNutrients, exposure: number, volumeUl: number, enabled: boolean) {
    if (!enabled || dt <= 0) return;
    const k = (1 - Math.exp(-dt * 0.02 * (0.35 + exposure)));
    const vol = Math.max(1e-6, volumeUl);
    const pull = (field: ScalarField, goal: number, book: "carbon" | "nitrogen" | "phosphorus" | "solids") => {
      const before = field.mean();
      const applied = field.shiftMean((goal - before) * k);
      const mass = applied * vol;
      if (book === "solids") return;
      if (book === "carbon") {
        if (mass >= 0) this.books.carbonIn += mass;
        else this.books.carbonOut -= mass;
      } else if (book === "nitrogen") {
        if (mass >= 0) this.books.nitrogenIn += mass;
        else this.books.nitrogenOut -= mass;
      } else if (mass >= 0) this.books.phosphorusIn += mass;
      else this.books.phosphorusOut -= mass;
    };
    pull(this.doc, recipe.doc, "carbon");
    pull(this.ammonium, recipe.ammonium, "nitrogen");
    pull(this.nitrate, recipe.nitrate, "nitrogen");
    pull(this.phosphate, recipe.phosphate, "phosphorus");
    pull(this.dissolvedSolids, recipe.solids, "solids");
  }

  /** The diffused field of a registry substance. */
  fieldById(id: BaseSubstanceId): ScalarField {
    return this[id];
  }

  /** Any registry substance. A lazy one is undefined until it has been dosed. */
  anyField(id: SubstanceId): ScalarField | undefined {
    return (LAZY_IDS as readonly string[]).includes(id) ? this.lazy?.fields[id as LazyId] : this[id as BaseSubstanceId];
  }

  ensureLazy(id: LazyId): ScalarField {
    if (!this.lazy) this.lazy = new LazySubstances(this.nx, this.ny, this.nz);
    return this.lazy.ensure(id);
  }

  /**
   * Pipette: add `amount` (pool units, mass = concentration × µL) of a dissolved substance around the point
   * (u, v, w in 0..1 of the grid). A truncated Gaussian kernel (σ = 1 cell, radius 2) spreads it over a few cells.
   * Deterministic, no random numbers. Only nutrient / organic / salt / gas; at most PIPETTE_MAX_MEAN × volume per call.
   * The change of the field mean times the volume is booked as external input of C, N, P or O₂.
   * Returns the booked amount (0 when refused).
   */
  addSubstance(id: SubstanceId, amount: number, u: number, v: number, w: number, volumeUl: number): number {
    const def = substanceOf(id);
    if (!def || !def.pipette || !Number.isFinite(amount) || amount <= 0) return 0;
    const vol = Math.max(1e-6, volumeUl);
    const dose = Math.min(amount, PIPETTE_MAX_MEAN * vol);
    const ci = Math.min(this.nx - 1, Math.max(0, Math.floor(u * this.nx)));
    const cj = Math.min(this.ny - 1, Math.max(0, Math.floor(v * this.ny)));
    const ck = Math.min(this.nz - 1, Math.max(0, Math.floor(w * this.nz)));
    const zScale = this.nz / 4;
    const rz = Math.ceil(2 * zScale);
    const cells: number[] = [];
    const weights: number[] = [];
    let total = 0;
    for (let k = Math.max(0, ck - rz); k <= Math.min(this.nz - 1, ck + rz); k++) {
      const dz = (k - ck) / zScale;
      const dz2 = dz * dz;
      if (dz2 > 4) continue;
      for (let j = Math.max(0, cj - 2); j <= Math.min(this.ny - 1, cj + 2); j++) {
        const dy2 = (j - cj) ** 2;
        if (dy2 + dz2 > 4) continue;
        for (let i = Math.max(0, ci - 2); i <= Math.min(this.nx - 1, ci + 2); i++) {
          const d2 = (i - ci) ** 2 + dy2 + dz2;
          if (d2 > 4) continue;
          const g = Math.exp(-d2 / 2);
          cells.push(i + this.nx * (j + this.ny * k));
          weights.push(g);
          total += g;
        }
      }
    }
    const field = (LAZY_IDS as readonly string[]).includes(id) ? this.ensureLazy(id as LazyId) : this.fieldById(id as BaseSubstanceId);
    const before = field.mean();
    const perCell = (dose / vol) * this.cells();
    for (let n = 0; n < cells.length; n++) {
      const idx = cells[n]!;
      field.values[idx] = (field.values[idx] ?? 0) + (perCell * weights[n]!) / total;
    }
    field.touch();
    const booked = (field.mean() - before) * vol;
    this.bookInput(id, booked, def.elements);
    return booked;
  }

  private bookInput(id: SubstanceId, booked: number, { C, N, P }: { C: number; N: number; P: number }) {
    if (id === "oxygen" || id === "peroxide") this.books.oxygenIn += booked;
    if (C > 0) this.books.carbonIn += booked * C;
    if (N > 0) this.books.nitrogenIn += booked * N;
    if (P > 0) this.books.phosphorusIn += booked * P;
    const lazy = this.lazy;
    if (!lazy) return;
    if (id === "antibiotic") lazy.books.antibioticIn += booked;
    else if (id === "copper") lazy.books.copperIn += booked;
    else if (id === "acid") lazy.reagentBooks.acidIn += booked;
    else if (id === "base") lazy.reagentBooks.baseIn += booked;
    else if (id === "bicarbonate") lazy.reagentBooks.bicarbonateIn += booked;
    else if (id === "peroxide") lazy.reagentBooks.peroxideIn += booked;
    else if (id === "chelator") lazy.reagentBooks.chelatorIn += booked;
    else if (id === "hardness") lazy.reagentBooks.hardnessIn += booked;
    if (id === "acid" || id === "base" || id === "bicarbonate") this.refreshPH(this.alkalinity);
  }

  /** Phase 17: the same dose spread over the top layer of the grid (a reagent falling on the free surface). */
  addSubstanceSurface(id: SubstanceId, amount: number, volumeUl: number): number {
    const def = substanceOf(id);
    if (!def || !def.pipette || !Number.isFinite(amount) || amount <= 0) return 0;
    const vol = Math.max(1e-6, volumeUl);
    const field = (LAZY_IDS as readonly string[]).includes(id) ? this.ensureLazy(id as LazyId) : this.fieldById(id as BaseSubstanceId);
    const before = field.mean();
    const first = this.nx * this.ny * (this.nz - 1);
    const perCell = (amount / vol) * this.nz;
    for (let i = first; i < field.values.length; i++) field.values[i] = (field.values[i] ?? 0) + perCell;
    field.touch();
    const booked = (field.mean() - before) * vol;
    this.bookInput(id, booked, def.elements);
    return booked;
  }

  /** Phase 13+: add a substance uniformly across all 16x16xGRID_NZ cells (well-mixed lab assay) with exact bookkeeping. */
  addSubstanceUniform(id: SubstanceId, amount: number, volumeUl: number): number {
    const def = substanceOf(id);
    if (!def || !def.pipette || !Number.isFinite(amount) || amount <= 0) return 0;
    const vol = Math.max(1e-6, volumeUl);
    const field = (LAZY_IDS as readonly string[]).includes(id) ? this.ensureLazy(id as LazyId) : this.fieldById(id as BaseSubstanceId);
    const before = field.mean();
    field.addUniform(amount / vol);
    const booked = (field.mean() - before) * vol;
    this.bookInput(id, booked, def.elements);
    return booked;
  }

  /** Phase 24: the enzyme of one cleaner destroys the drug around it. Returns the mass destroyed (pool units). */
  degradeDrug(u: number, v: number, w: number, dt: number, volumeUl: number): number {
    const field = this.lazy?.fields.antibiotic;
    if (!field || dt <= 0) return 0;
    const at = this.index(u, v, w);
    const ci = at % this.nx;
    const cj = Math.floor(at / this.nx) % this.ny;
    const ck = Math.floor(at / (this.nx * this.ny));
    // the same proportions as the drop of a pipette: a layer is thinner than a cell of the grid is wide
    const zScale = this.nz / 4;
    const rz = Math.ceil(ENZYME_REACH * zScale);
    let gone = 0;
    for (let k = Math.max(0, ck - rz); k <= Math.min(this.nz - 1, ck + rz); k++)
      for (let j = Math.max(0, cj - ENZYME_REACH); j <= Math.min(this.ny - 1, cj + ENZYME_REACH); j++)
        for (let i = Math.max(0, ci - ENZYME_REACH); i <= Math.min(this.nx - 1, ci + ENZYME_REACH); i++) {
          const idx = i + this.nx * (j + this.ny * k);
          const share = degradeShare(dt, (i - ci) ** 2 + (j - cj) ** 2 + ((k - ck) / zScale) ** 2);
          if (share > 0) gone += this.takeCell(field, idx, (field.values[idx] ?? 0) * share);
        }
    const mass = (gone / this.cells()) * Math.max(1e-6, volumeUl);
    this.lazy!.books.antibioticDegraded += mass;
    return mass;
  }

  /** Phase 11: a cell takes up some drug. The mass moves to the "bound" book. Returns pool units. */
  bindDrug(u: number, v: number, w: number, fraction: number, volumeUl: number): number {
    const field = this.lazy?.fields.antibiotic;
    if (!field || fraction <= 0) return 0;
    const idx = this.index(u, v, w);
    const got = this.takeCell(field, idx, (field.values[idx] ?? 0) * Math.min(0.5, layerShare(fraction, this.nz)));
    const mass = (got / this.cells()) * Math.max(1e-6, volumeUl);
    this.lazy!.books.antibioticBound += mass;
    return mass;
  }

  /** Phase 11: a cell takes up some free copper. Returns pool units (the caller adds it to the cell's `cu`). */
  uptakeCopper(u: number, v: number, w: number, fraction: number, volumeUl: number): number {
    const field = this.lazy?.fields.copper;
    if (!field || fraction <= 0) return 0;
    const idx = this.index(u, v, w);
    const got = this.takeCell(field, idx, (field.values[idx] ?? 0) * Math.min(0.5, layerShare(fraction, this.nz)));
    return (got / this.cells()) * Math.max(1e-6, volumeUl);
  }

  /** Phase 17: catalase of one cell, H₂O₂ → H₂O + ½ O₂ in its grid cell. Returns the peroxide destroyed (pool units). */
  catalase(u: number, v: number, w: number, antioxidant: number, active: boolean, dt: number, volumeUl: number): number {
    const field = this.lazy?.fields.peroxide;
    if (!field || dt <= 0) return 0;
    const idx = this.index(u, v, w);
    const got = this.takeCell(field, idx, (field.values[idx] ?? 0) * layerShare(1 - Math.exp(-catalaseRate(antioxidant, active) * dt), this.nz));
    if (got <= 0) return 0;
    this.giveCell(this.oxygen, idx, got * 0.5);
    const mass = (got / this.cells()) * Math.max(1e-6, volumeUl);
    this.waterOxygen += mass * 0.5;
    this.lazy!.reagentBooks.peroxideCatalase += mass;
    return mass;
  }

  /** Reactions of lazy substances that are not tied to a cell. No-op until a lazy substance exists. */
  stepLazy(dt: number, volumeUl: number, light = 0) {
    const lazy = this.lazy;
    if (!lazy || dt <= 0) return;
    lazy.decayDrug(dt, volumeUl);
    lazy.photolyseDrug(dt, light, volumeUl);
    lazy.sorbCopper(dt, this.eps, this.detritusC, volumeUl);
    if (!lazy.hasReagents()) return;
    if (!lazy.chelateHardness(dt)) lazy.chelate(dt);
    lazy.reactIons(dt, this.carbonDioxide, volumeUl);
    this.waterOxygen += lazy.decayPeroxide(dt, light, this.oxygen, volumeUl);
  }

  /** Transport only. Reactions belong in commit, decompose, nitrify and exchangeGases. */
  diffuse(dt: number, spacingUm: number, surfaceLift: number, resistance?: Float64Array, dzUm?: number) {
    if (surfaceLift > 0) this.dissolvedSolids.liftToSurface(surfaceLift);
    const mild = resistance ? softenResistance(resistance, 0.45) : undefined;
    this.oxygen.diffuse(dt, spacingUm, resistance, dzUm);
    this.carbonDioxide.diffuse(dt, spacingUm, resistance, dzUm);
    this.doc.diffuse(dt, spacingUm, resistance, dzUm);
    this.ammonium.diffuse(dt, spacingUm, resistance, dzUm);
    this.nitrate.diffuse(dt, spacingUm, resistance, dzUm);
    this.phosphate.diffuse(dt, spacingUm, resistance, dzUm);
    this.dissolvedSolids.diffuse(dt, spacingUm, mild, dzUm);
    this.eps.diffuse(dt, spacingUm, undefined, dzUm);
    this.signalA.diffuse(dt, spacingUm, mild, dzUm);
    this.signalB.diffuse(dt, spacingUm, mild, dzUm);
    this.signalC.diffuse(dt, spacingUm, mild, dzUm);
    this.lazy?.diffuse(dt, spacingUm, resistance, dzUm);
    this.refreshPH(this.alkalinity);
  }

  /** Column mean, for the flat debug overlay. */
  pack() {
    const values = (field: ScalarField) => Array.from(field.values);
    return {
      oxygen: values(this.oxygen),
      carbonDioxide: values(this.carbonDioxide),
      doc: values(this.doc),
      ammonium: values(this.ammonium),
      nitrate: values(this.nitrate),
      phosphate: values(this.phosphate),
      dissolvedSolids: values(this.dissolvedSolids),
      eps: values(this.eps),
      signalA: values(this.signalA),
      signalB: values(this.signalB),
      signalC: values(this.signalC),
      detritusC: this.detritusC,
      detritusN: this.detritusN,
      detritusP: this.detritusP,
      waterOxygen: this.waterOxygen,
      alkalinity: this.alkalinity,
      // Phase 11: appended last and only when a lazy substance exists, so a world without them saves as before
      ...(this.lazy ? { lazy: this.lazy.pack() } : {}),
    };
  }

  unpack(raw: Partial<ReturnType<ChemicalEnvironment["pack"]>> | undefined) {
    if (!raw) return;
    const take = (field: ScalarField, data: number[] | undefined) => {
      field.loadPacked(data);
    };
    take(this.oxygen, raw.oxygen);
    take(this.carbonDioxide, raw.carbonDioxide);
    take(this.doc, raw.doc);
    take(this.ammonium, raw.ammonium);
    take(this.nitrate, raw.nitrate);
    take(this.phosphate, raw.phosphate);
    take(this.dissolvedSolids, raw.dissolvedSolids);
    take(this.eps, raw.eps);
    take(this.signalA, raw.signalA);
    take(this.signalB, raw.signalB);
    take(this.signalC, raw.signalC);
    if (typeof raw.detritusC === "number") this.detritusC = Math.max(0, raw.detritusC);
    if (typeof raw.detritusN === "number") this.detritusN = Math.max(0, raw.detritusN);
    if (typeof raw.detritusP === "number") this.detritusP = Math.max(0, raw.detritusP);
    if (typeof raw.waterOxygen === "number") this.waterOxygen = Math.max(0, raw.waterOxygen);
    if (typeof raw.alkalinity === "number") this.alkalinity = raw.alkalinity;
    this.lazy = null;
    if (raw.lazy && typeof raw.lazy === "object") {
      this.lazy = new LazySubstances(this.nx, this.ny, this.nz);
      this.lazy.unpack(raw.lazy as Partial<LazyPack>);
    }
    this.refreshPH(this.alkalinity);
  }

  columnMean(name: "oxygen" | "carbonDioxide" | "doc" | "nitrogen" | "phosphorus" | "pH" | "solids"): Float64Array {
    const out = new Float64Array(this.nx * this.ny);
    const field =
      name === "oxygen"
        ? this.oxygen
        : name === "carbonDioxide"
          ? this.carbonDioxide
          : name === "doc"
            ? this.doc
            : name === "phosphorus"
              ? this.phosphate
              : name === "solids"
                ? this.dissolvedSolids
                : null;
    for (let j = 0; j < this.ny; j++) {
      for (let i = 0; i < this.nx; i++) {
        let s = 0;
        for (let k = 0; k < this.nz; k++) {
          const idx = i + this.nx * (j + this.ny * k);
          if (name === "pH") s += this.pH[idx] ?? 7;
          else if (name === "nitrogen") s += (this.ammonium.values[idx] ?? 0) + (this.nitrate.values[idx] ?? 0);
          else s += field?.values[idx] ?? 0;
        }
        out[i + this.nx * j] = s / this.nz;
      }
    }
    return out;
  }
}

function softenResistance(resistance: Float64Array, keep: number): Float64Array {
  const out = new Float64Array(resistance.length);
  const k = Math.max(0, Math.min(1, keep));
  for (let i = 0; i < resistance.length; i++) out[i] = (resistance[i] ?? 0) * k;
  return out;
}
