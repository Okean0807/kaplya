import { biomassPg, maintenanceFactor } from "../physics/biomass.ts";
import { zoneAt } from "../physics/boundary.ts";
import { brownianSigmaWorld } from "../physics/brownian.ts";
import { simGauss, simRandom } from "../physics/rng.ts";
import { densityOf, fluidDensityKgM3, SETTLE_CLOCK, settlingVelocityUmPerSec } from "../physics/sediment.ts";
import { UM_PER_WORLD } from "../physics/units.ts";
import { mobilityFactor } from "../physics/viscosity.ts";
import { poolCarbon } from "../chemistry/environment.ts";
import { assimilate } from "../chemistry/metabolism.ts";
import { toleranceOf } from "../chemistry/phase21.ts";
import { PERSISTER_AGE_RATE, domainSensitivity } from "../chemistry/phase12.ts";
import { metabolismScale } from "../microbial/dormancy.ts";
import {
  ABX_BIND_RATE,
  ABX_COST,
  ABX_IC50,
  ABX_PERSIST_RATE,
  CU_CELL_UPTAKE,
  antibioticGrowth,
  drugSensitivity,
} from "../chemistry/phase11.ts";
import { stepMolecular } from "./molecular.ts";
import { ammoniaDamage, copperAvailability } from "../chemistry/phase17.ts";
import { copperSiteShare } from "../chemistry/hardness.ts";
import { CATALASE_STANDING_SD, catalaseShield, catalaseUpkeep } from "../chemistry/phase18.ts";
import { phFromCo2, temperatureResponse } from "../chemistry/rates.ts";
import { locusIndex, allele, type Locus } from "../genetics/genome.ts";
import { transferAllele } from "../genetics/transfer.ts";
import {
  partitionMeal,
  toxinHarm,
} from "../ecology/foodweb.ts";
import { lightAvoid } from "../ecology/taxis.ts";
import { uptakeCapacity, uptakeFactor } from "../ecology/trophic.ts";
import {
  antioxidantCapacity,
  defaultPhys,
  planPhysiology,
} from "../physiology/model.ts";
import { CLEANER_INCOME, CLEANER_SENSITIVITY, LOW_OXYGEN, lowOxygenBoost } from "../chemistry/phase24.ts";
import type { World } from "../world.ts";
import { STALLED_SYNTHESIS, dull, shareLeft } from "./surgery.ts";
import { CX, CY, GENE_KEYS, MAX_NECTAR, MAX_PARCELS, clamp, edibility, radiusOf, traitLabel } from "./shared.ts";
import type { GeneParcel, Mote, Organism, Spore, Toxin } from "./shared.ts";

/** A078: how hard a parasite pulls on its host in water. At 1 an outbreak left almost no algae. In blood nothing changes. */
export const PARASITE_DRAIN = 0.6;

/** A083: a hungry grazer in water lies down as a cyst when fewer algae than this are left, and wakes when there are `CYST_WAKE`. */
export const CYST_SLEEP = 20;
export const CYST_WAKE = 26;
/** A083: the energy between which a grazer can still make a cyst: hungry, but not at its end. */
const CYST_ENERGY = [4, 14] as const;
/** A083: a grazer that leaves its cyst has built itself anew and is this old at most, s. */
const CYST_AGE = 6;
const isGrazer = (w: World, o: Organism) => !w.blood && o.graze > 0.45 && o.photo < 0.45;
/** A083: this grazer sleeps because there is too little to eat, and stays asleep until algae come back. */
export const sleepsHungry = (w: World, o: Organism) => isGrazer(w, o) && o.dormant && o.physio !== "reviving" && w.producers < CYST_WAKE;

export function think(w: World, o: Organism, dt: number) {
  if (o.host >= 0) {
    const h = w.find(o.host);
    const dist = h ? Math.hypot(h.x - o.x, h.y - o.y) : Infinity;
    const shake = h
      ? simRandom() < dt * (0.008 + h.speed * 0.08) * (h.favored ? 1.45 : 1) * (h.energy < 16 ? 1.8 : 1)
      : false;
    let rival = false;
    if (h && !shake) {
      for (const n of w.orgs) {
        if (n.id < o.id && n.host === h.id) {
          rival = true;
          break;
        }
      }
    }
    if (!h || h.dead || dist > h.radius + o.radius + 16 || shake || rival) {
      if (h && !rival) w.occupied.delete(h.id);
      if (h && shake) {
        o.vx = (o.x - h.x) * 3 + (simRandom() - 0.5) * 30;
        o.vy = (o.y - h.y) * 3 + (simRandom() - 0.5) * 30;
      }
      o.host = -1;
    } else {
      const ang = Math.atan2(o.y - h.y, o.x - h.x);
      const stick = h.radius + o.radius * 0.32;
      o.x = h.x + Math.cos(ang) * stick;
      o.y = h.y + Math.sin(ang) * stick;
      o.vx = h.vx;
      o.vy = h.vy;
      o.hostX = h.x;
      o.hostY = h.y;
      o.angle = ang;
      const drain = (w.blood ? 1 : PARASITE_DRAIN) * o.latch * (0.62 + (1 - h.armor) * 0.95) * dt * (h.favored ? 0.72 : 1);
      h.energy -= drain;
      o.energy = Math.min(90, o.energy + drain * 1.05);
      w.activity?.sipped(o, h.id, w.time);
      // Phase 15 (A020): material C/N/P transfer from host reserves to attached parasite (closed via bury).
      const availC = Math.max(0, h.reduced);
      const wantC = drain * 0.000045;
      const takeC = Math.min(availC, wantC);
      if (takeC > 1e-12 && availC > 0) {
        const share = takeC / availC;
        const takeN = Math.max(0, h.reducedN) * share;
        const takeP = Math.max(0, h.reducedP) * share;
        h.reduced -= takeC;
        h.reducedN -= takeN;
        h.reducedP -= takeP;
        const meal = partitionMeal(takeC, 0.55 + o.latch * 0.15);
        const keptFrac = meal.kept / takeC;
        o.reduced += meal.kept;
        o.reducedN += takeN * keptFrac;
        o.reducedP += takeP * keptFrac;
        w.chemicals.bury(meal.waste, takeN * (1 - keptFrac), takeP * (1 - keptFrac));
      }
      if (simRandom() < dt * 0.012 * (0.35 + o.mutate) * w.mutation) stealGene(w, o, h);
      return;
    }
  }

  const sense = 52 + o.sense * 180;
  const fleeR = 36 + o.radius * 2.2;
  // `edibility` is a pure score: it is asked, and a distance is measured, only where the answer can change the outcome.
  // Fear acts only inside `fleeR` (the pull and the lure below both ask for that), so nobody farther has to be judged;
  // a prey counts only when even the best bite of this mouth would beat the best one so far. The margins keep rounding out.
  const hungry = (o.venom > 0.65 && o.filter > 0.22 ? o.energy < 26 : o.energy < 55) && o.latch < 0.55;
  const farSight = hungry || o.latch > 0.42 || (o.school > 0.4 && o.latch < 0.4) || (o.sip > 0.42 && o.photo < 0.5 && o.energy < 64);
  // danger and lure end nearer than the senses: a smaller circle gives the same cells in the same order
  w.collect(o.x, o.y, farSight ? sense : Math.min(sense, Math.max(fleeR, sense * 0.62) * 1.001), w.near);
  let fx = 0;
  let fy = 0;
  let threatD = Infinity;
  let tx = 0;
  let ty = 0;
  let bestScore = 0;
  let prey: Organism | null = null;
  let preyDist = Infinity;
  let px = 0;
  let py = 0;
  const fleeR2 = fleeR * fleeR * 1.0001;
  const mouth = Math.max(o.graze * 0.95, o.hunt, o.venom * (0.35 + o.hunt) * 0.72) * 90.01;
  const near = w.near;
  for (let i = 0; i < near.length; i++) {
    const n = near[i]!;
    if (n.id === o.id || n.dead) continue;
    const dx = n.x - o.x;
    const dy = n.y - o.y;
    const d2 = dx * dx + dy * dy;
    const better = hungry && (n.id === o.focus || mouth > (bestScore + (o.focus === -1 ? 0 : 0.4)) * (Math.sqrt(d2) * 0.9999 + 8));
    const eat = better ? edibility(o, n) : 0;
    let fear = d2 < fleeR2 ? edibility(n, o) : 0;
    if (n.venom > 0.6 && n.speed < 0.42) fear *= 0.28;
    const lure = n.venom > 0.62 && n.speed < 0.42 && o.radius < n.radius * 1.05 && o.hunt < 0.55;
    if (!(eat > 0.3 || fear > 0.32 || lure)) continue;
    const d = Math.hypot(dx, dy) || 1;
    if (eat > 0.3) {
      const score = (eat * 90) / (d + 8);
      if (n.id === o.focus || (score > bestScore && (o.focus === -1 || score > bestScore + 0.4))) {
        bestScore = n.id === o.focus ? score + 1.4 : score;
        prey = n;
        preyDist = d;
        px = dx / d;
        py = dy / d;
      }
    }
    if (fear > 0.32 && d < threatD) {
      threatD = d;
      tx = -dx / d;
      ty = -dy / d;
    }
    if (lure && d < sense * 0.62 && threatD > fleeR * 0.85) {
      const pull = n.venom * 0.48 * (1 - d / sense);
      fx += (dx / d) * pull;
      fy += (dy / d) * pull;
    }
  }
  o.focus = prey ? prey.id : -1;

  if (o.latch > 0.42) {
    let host: Organism | null = null;
    let hostScore = 0;
    let hx = 0;
    let hy = 0;
    for (const n of w.near) {
      if (n.id === o.id || n.dead || n.latch > 0.6 || n.venom > 0.55) continue;
      if (n.radius < o.radius * 1.12) continue;
      const dx = n.x - o.x;
      const dy = n.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      let score = (n.radius * (0.35 + n.energy / 120)) / (d + 8);
      if (n.photo > 0.45) score *= 1.8;
      else if (n.photo < 0.25) score *= 0.35;
      if (score > hostScore) {
        hostScore = score;
        host = n;
        hx = dx / d;
        hy = dy / d;
      }
    }
    if (host && !w.occupied.has(host.id)) {
      fx += hx * (1.15 + o.latch);
      fy += hy * (1.15 + o.latch);
      if (Math.hypot(host.x - o.x, host.y - o.y) < host.radius + o.radius + 3.5) {
        o.host = host.id;
        w.occupied.add(host.id);
      }
    }
  }

  if (threatD < fleeR) {
    const w = 1.65 * (1 - threatD / fleeR);
    fx += tx * w;
    fy += ty * w;
  }
  if (prey && bestScore > 0) {
    const pull = 0.85 + Math.min(1.2, bestScore);
    fx += px * pull;
    fy += py * pull;
  }

  if (o.school > 0.4 && o.latch < 0.4) {
    let ax = 0;
    let ay = 0;
    let cx = 0;
    let cy = 0;
    let n = 0;
    for (const nb of w.near) {
      if (nb.dead || nb.lineage !== o.lineage || nb.school < 0.25) continue;
      ax += nb.vx;
      ay += nb.vy;
      cx += nb.x;
      cy += nb.y;
      n++;
      if (n >= 6) break;
    }
    if (n > 0) {
      const am = Math.hypot(ax, ay) || 1;
      fx += (ax / am) * o.school * 0.95;
      fy += (ay / am) * o.school * 0.95;
      const dx = cx / n - o.x;
      const dy = cy / n - o.y;
      const dm = Math.hypot(dx, dy) || 1;
      if (dm > 18) {
        fx += (dx / dm) * o.school * 0.42;
        fy += (dy / dm) * o.school * 0.42;
      }
    }
  }

  const seek = (m: Mote | null, w: number) => {
    if (!m) return;
    const dx = m.x - o.x;
    const dy = m.y - o.y;
    const d = Math.hypot(dx, dy) || 1;
    fx += (dx / d) * w;
    fy += (dy / d) * w;
  };
  if (o.photo > 0.28 && o.minerals < 0.72) seek(w.nearestIn(w.moteMap, o.x, o.y, sense), 0.95);
  if (o.filter > 0.28) {
    const pull = o.venom > 0.6 ? 0.9 : 0.5 + o.filter * 0.65;
    seek(w.nearestIn(w.planMap, o.x, o.y, sense), pull);
  } else if (o.graze > 0.45 && !prey) seek(w.nearestIn(w.planMap, o.x, o.y, sense * 0.75), 0.32);
  if (o.sip > 0.32) seek(w.nearestIn(w.necMap, o.x, o.y, sense), 0.55 + o.sip * 0.75);
  if (o.scavenge > 0.32) seek(w.nearestIn(w.detMap, o.x, o.y, sense), 0.45 + o.scavenge * 0.7);
  if ((o.energy < 32 || o.scavenge > 0.4) && w.parcels.length > 0) {
    let best: GeneParcel | null = null;
    let bestD = sense * 0.45;
    for (const parcel of w.parcels) {
      if (parcel.life <= 0 || parcel.kind === "phage") continue;
      const d = Math.hypot(parcel.x - o.x, parcel.y - o.y);
      if (d < bestD) {
        best = parcel;
        bestD = d;
      }
    }
    if (best) {
      const dx = best.x - o.x;
      const dy = best.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const w = o.energy < 28 ? 0.7 : 0.42;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }
  if ((o.scavenge > 0.45 || o.filter > 0.62) && w.spores.length > 0) {
    let best: Spore | null = null;
    let bestD = sense * 0.8;
    for (const s of w.spores) {
      if (s.life <= 0 || s.age < 36) continue;
      if (s.banked && o.scavenge < 0.94) continue;
      const d = Math.hypot(s.x - o.x, s.y - o.y);
      if (d < bestD) {
        best = s;
        bestD = d;
      }
    }
    if (best) seek(best, 0.7);
  }

  if (o.sip > 0.42 && o.photo < 0.5 && o.energy < 64) {
    let bestD = sense;
    let sx = 0;
    let sy = 0;
    let found = false;
    for (const n of w.near) {
      if (n.dead || n.photo < 0.45) continue;
      const dx = n.x - o.x;
      const dy = n.y - o.y;
      if (dx * dx + dy * dy > bestD * bestD * 1.01) continue;
      const d = Math.hypot(dx, dy) || 1;
      if (d < bestD) {
        bestD = d;
        sx = dx / d;
        sy = dy / d;
        found = true;
      }
    }
    if (found) {
      fx += sx * (0.65 + o.sip);
      fy += sy * (0.65 + o.sip);
    }
  }

  if (o.photo > 0.3 && o.minerals > 0.22 && o.filter < 0.45) {
    const dx = w.light.x - o.x;
    const dy = w.light.y - o.y;
    const d = Math.hypot(dx, dy) || 1;
    const lit = w.lightAt(o.x, o.y);
    const away = lightAvoid(lit);
    if (d > 18) {
      const pull = (away ? -1.15 : 0.85) * o.photo;
      fx += (dx / d) * pull;
      fy += (dy / d) * pull;
    }
  }

  if (!o.dormant) {
    const tax = w.chemotaxis(o, dt);
    fx += tax.x;
    fy += tax.y;
  }

  const ambush = o.hunt > 0.5 && o.speed < 0.45 && o.armor > 0.35 && o.venom < 0.5;
  if (ambush && o.dash <= 0 && prey && preyDist < 34 + o.sense * 40) o.dash = 0.62;
  if (o.dash > 0) o.dash -= dt;

  if (o.physio === "reviving") o.dormant = true;

  o.wander += (simRandom() - 0.5) * dt * (o.dormant ? 0.15 : 5.5);
  const wanderW = o.dormant ? 0.05 : ambush && o.dash <= 0 ? 0.08 : 0.38;
  fx += Math.cos(o.wander) * wanderW;
  fy += Math.sin(o.wander) * wanderW;

  const mag = Math.hypot(fx, fy) || 1;
  let spd = ((18 + o.speed * 74) * mobilityFactor(w.temperatureC, w.salt * 0.55 + w.silt * 0.2)) / (0.78 + o.size * 0.5);
  if (o.dormant) spd *= 0.08;
  else if (ambush && o.dash <= 0) spd *= 0.16;
  else if (o.dash > 0) spd *= 2.7;
  // without a flagellum the cell only drifts with the water
  if (o.lost || o.cuts) spd *= shareLeft(o, "motor");
  const flow = w.flowAt(o.x, o.y);
  const dvx = (fx / mag) * spd + flow.x * (o.dormant ? 0.15 : 0.72);
  const dvy = (fy / mag) * spd + flow.y * (o.dormant ? 0.15 : 0.72);
  const accel = Math.min(1, dt * (o.dash > 0 ? 8 : 3.1));
  o.vx += (dvx - o.vx) * accel;
  o.vy += (dvy - o.vy) * accel;
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  const visc = w.viscosityNow();
  const sigma = brownianSigmaWorld(w.temperature.at(o.z, w.geometry.heightUm), visc, o.radius * UM_PER_WORLD, dt);
  o.x += simGauss() * sigma;
  o.y += simGauss() * sigma;
  o.z += simGauss() * sigma * UM_PER_WORLD;
  const fluid = fluidDensityKgM3(w.salt, w.organic, w.chemicals.eps.mean());
  const sink = settlingVelocityUmPerSec(o.radius * UM_PER_WORLD, o.density, visc, fluid);
  o.z -= sink * dt * SETTLE_CLOCK;
  const zone = zoneAt(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
  if (zone === "surface" && o.photo > 0.45 && !o.dormant) o.z = Math.min(w.geometry.heightUm, o.z + dt * 12);
  w.stick(o, zone, dt);

  if (Math.hypot(o.vx, o.vy) > 8) {
    const target = Math.atan2(o.vy, o.vx);
    let diff = target - o.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    o.angle += diff * Math.min(1, dt * 7);
  }
}

export function stealGene(w: World, o: Organism, host: Organism) {
  const k = GENE_KEYS[Math.floor(simRandom() * GENE_KEYS.length)]!;
  w.ensureGenes(o);
  w.ensureGenes(host);
  const at = locusIndex(k as Locus);
  const hostAllele = at >= 0 ? (host.genes.a[at] ?? host[k]) : host[k];
  const moved = transferAllele(o.genes, k as Locus, hostAllele, "transform");
  if (!moved.ok) return;
  o.genes = moved.genome;
  w.paintPhenotype(o, w.expressionAt(o));
  w.hgtCounts.parasite++;
  if (w.time - w.hgtClock.parasite > 14) {
    const pn = w.lineages.get(o.lineage)?.name ?? "паразит";
    const hn = w.lineages.get(host.lineage)?.name ?? "хозяин";
    w.pushEvent(`С хозяина: ${pn} списал «${traitLabel(k)}» у ${hn}`);
    if (w.protocolLock) w.note("hgt", k);
    w.hgtClock.parasite = w.time;
    w.lastHgt = w.time;
  }
}

/** Antioxidant capacity (A007) of a cell: its ancestral catalase level. */
export function antioxidantOf(o: Organism): number {
  const genes = o.genes?.a ? o.genes : null;
  return antioxidantCapacity(genes ? allele(genes, "oxygen") : 0.5, o.armor, genes ? allele(genes, "heat") : 0.34);
}

export function metabolize(w: World, o: Organism, dt: number) {
  const light = w.lightAt(o.x, o.y);
  const dissolved = 0.28 + 0.72 * Math.sqrt(Math.max(0, w.mineralRich));
  const mineralFactor = (0.15 + 0.85 * o.minerals) * dissolved;
  const foot = w.geometry.footprintRadiusWorld;
  const height = w.geometry.heightUm;
  const uv = w.chemicals.coords(o.x, o.y, o.z, CX, CY, foot, height);
  const sample = w.chemicals.sampleAt(uv.u, uv.v, uv.w);
  const localT = w.temperature.at(o.z, height);
  // Phase 11: lazy substances around the cell. Zero lookups unless one of them has been dosed.
  const lazy = w.chemicals.lazy;
  const glucoseHere = lazy?.fields.glucose?.sample(uv.u, uv.v, uv.w) ?? 0;
  const drugHere = lazy?.fields.antibiotic?.sample(uv.u, uv.v, uv.w) ?? 0;
  const copperHere = lazy?.fields.copper?.sample(uv.u, uv.v, uv.w) ?? 0;
  // Phase 17: with acid, base or bicarbonate in the drop, pH also sets the free share of copper and ammonia (A023)
  const ions = lazy?.hasIons() ?? false;
  const peroxideHere = lazy?.fields.peroxide?.sample(uv.u, uv.v, uv.w) ?? 0;
  // Phase 18 (A028): Ca²⁺ and Mg²⁺ hold part of the copper binding sites of the cell
  const site = copperHere > 0 && lazy?.fields.hardness ? copperSiteShare(lazy.fields.hardness.sample(uv.u, uv.v, uv.w)) : 1;
  const copperFree = ions && copperHere > 0 ? copperHere * copperAvailability(sample.pH, phFromCo2(sample.co2, w.chemicals.alkalinity)) : copperHere;
  const copperToxic = copperFree * site;
  // clouds and cell stay where they are until the end of this function
  const toxinHere = w.toxinConcentration(o);
  w.paintPhenotype(o, {
    oxygen: sample.oxygen,
    salt: sample.solids,
    light,
    temperatureC: localT,
    toxin: Math.min(1, toxinHere),
    nutrient: Math.min(sample.nitrogen, sample.phosphorus, sample.doc + 0.15),
    density: Math.min(1, w.headcount / 200),
    pH: sample.pH,
  });
  if (o.lost) dull(o);
  const builders = o.lost || o.cuts ? shareLeft(o, "builder") : 1;
  const stalled = builders === 0;
  const localSalt = sample.solids;
  const wasDormant = o.dormant;
  if (w.weather === "snow" && (o.spore > 0.32 || (o.photo > 0.5 && o.life > 0.5))) o.dormant = true;
  const harsh =
    w.weather === "snow" ||
    w.weather === "frost" ||
    (w.weather === "drought" && localSalt > 0.45) ||
    localSalt > 0.72;
  const canRest = o.spore > 0.38 || (o.photo > 0.55 && o.life > 0.55);
  if (!o.dormant && canRest && harsh && o.host < 0 && !o.favored) o.dormant = true;
  const grazer = isGrazer(w, o);
  if (grazer && o.host < 0 && !o.dormant && w.producers < CYST_SLEEP && o.energy < CYST_ENERGY[1] && o.energy > CYST_ENERGY[0] && o.physio !== "persister") {
    o.dormant = true;
    o.physio = "dormant";
  }
  if (!wasDormant && o.dormant) w.note("dormancy", "клетка залегла");
  o.biomass = biomassPg(o.radius);
  o.density = densityOf(o.photo, o.spore);
  const mass = maintenanceFactor(o.radius, radiusOf(0.4));
  const tolerance = toleranceOf(o.domain, o.form);
  const meta = assimilate(
    {
      photo: o.photo,
      scavenge: o.scavenge,
      filter: o.filter,
      hunt: o.hunt,
      speed: o.speed,
      size: o.size,
      armor: o.armor,
      life: o.life,
      mutate: o.mutate,
      school: o.school,
      venom: o.venom,
      latch: o.latch,
      graze: o.graze,
      sip: o.sip,
      light,
      zUm: o.z,
      heightUm: height,
      turbidity: w.silt * 1.15 + sample.doc * 0.45 + Math.max(0, w.chemistry) * 0.2,
      mineralFactor,
      temperatureC: localT,
      medium: {
        oxygen: sample.oxygen,
        co2: sample.co2,
        doc: sample.doc,
        nitrogen: sample.nitrogen,
        phosphorus: sample.phosphorus,
        solids: sample.solids,
        pH: sample.pH,
        ...(glucoseHere > 0 ? { glucose: glucoseHere } : {}),
      },
      favored: o.favored,
      dormant: o.dormant,
      weatherSnow: w.weather === "snow",
      lightPower: w.lightPower,
      headcount: w.headcount,
      latchers: w.latchers,
      venoms: w.venoms,
      toxinCost: toxinLoad(w, o),
      limitation: "multiplicative",
      ...(tolerance ? { tolerance } : {}),
    },
    mass,
    o.energy,
  );
  let photo = meta.photosynthesis;
  let hetero = meta.heterotrophy;
  let maintenance = meta.maintenance;
  const maxD = Math.max(o.photo, o.graze, o.hunt, o.scavenge, o.filter, o.sip, o.latch, o.venom);
  const sumD = o.photo + o.graze + o.hunt + o.scavenge + o.filter + o.sip + o.latch + o.venom;
  if (maxD > 0.72 && sumD - maxD < 1.05) {
    photo *= 1.06;
    hetero *= 1.06;
  }
  if (o.host >= 0) maintenance *= 0.55;
  if (o.latch > 0.5 && o.host < 0) maintenance *= 1.02;
  if (o.infection && !o.lysogenic) maintenance *= 1.18;
  maintenance *= o.upkeep || 1;
  // Phase 12 (A016): a persister's low metabolism lowers its upkeep as well as its intake
  if (o.physio === "persister") maintenance *= metabolismScale(o.physio);
  const crowd = w.countNear(o, 22);
  if (crowd > 5) maintenance *= 1 + (crowd - 5) * 0.035;
  const nutrient = Math.min(sample.nitrogen, sample.phosphorus);
  photo *= uptakeFactor(o, nutrient, 0.3);
  if (o.photo < 0.5) hetero *= uptakeCapacity(o);
  let glucose = meta.heteroGlucose ?? 0;
  if (glucose > 0) {
    if (maxD > 0.72 && sumD - maxD < 1.05) glucose *= 1.06;
    if (o.photo < 0.5) glucose *= uptakeCapacity(o);
  }
  // Phase 24 (A061): the enzyme of a cleaner is made all the time and costs a part of the income
  const cleans = o.form === "cleaner";
  if (cleans) {
    hetero *= CLEANER_INCOME;
    glucose *= CLEANER_INCOME;
  }
  if (o.lost || o.cuts) {
    const power = shareLeft(o, "power");
    const food = shareLeft(o, "feeder") * power;
    photo *= shareLeft(o, "leaf") * power;
    hetero *= food;
    glucose *= food;
  }
  // Phase 18 (A027): the catalase allele starts to matter, and to be tracked, at the first contact with H₂O₂
  const ancestral = peroxideHere > 0 || o.genes?.catalase !== undefined ? antioxidantOf(o) : 0;
  if (peroxideHere > 0 && o.genes?.a && o.genes.catalase === undefined) {
    o.genes = { ...o.genes, catalase: clamp(ancestral + w.geneRng().gauss() * CATALASE_STANDING_SD, 0, 1) };
  }
  const genes = o.genes;
  const catalase = genes?.catalase ?? ancestral;
  const plan = planPhysiology({
    photo: o.photo,
    scavenge: o.scavenge,
    filter: o.filter,
    graze: o.graze,
    hunt: o.hunt,
    sip: o.sip,
    spore: o.spore,
    speed: o.speed,
    sense: o.sense,
    armor: o.armor,
    venom: o.venom,
    latch: o.latch,
    school: o.school,
    oxygenAllele: genes?.a ? allele(genes, "oxygen") : 0.5,
    heatAllele: genes?.a ? allele(genes, "heat") : 0.34,
    resistant: Boolean(genes?.mobile?.some((m) => m.id === "resist")),
    persister: o.physio === "persister",
    energy: o.energy,
    carbonReserve: o.reduced,
    nitrogenReserve: o.reducedN,
    phosphorusReserve: o.reducedP,
    structuralCarbon: Math.max(1e-12, o.structuralC || poolCarbon(o.biomass || 0)),
    local: {
      oxygen: sample.oxygen,
      co2: sample.co2,
      doc: glucoseHere > 0 ? sample.doc + glucoseHere : sample.doc,
      nitrogen: sample.nitrogen,
      phosphorus: sample.phosphorus,
      light,
      pH: sample.pH,
      temperature: localT,
      osmolarity: sample.solids,
      ...(copperToxic > 0 ? { copper: copperToxic } : {}),
      ...(peroxideHere > 0 ? { peroxide: peroxideHere * catalaseShield(catalase, ancestral) } : {}),
    },
    velocity: Math.hypot(o.vx, o.vy),
    seeking: !o.dormant && o.sense > 0.15,
    producingToxin: o.venom > 0.62,
    quorum: o.quorumOn,
    photoRate: photo,
    heteroRate: glucose > 0 ? hetero + glucose : hetero,
    phys: o.phys ?? defaultPhys(),
    dt,
  });
  photo *= plan.photoScale;
  hetero *= plan.heteroScale;
  if (glucose > 0) glucose *= plan.heteroScale;
  maintenance += plan.maintenanceAdd;
  if (genes?.catalase !== undefined) maintenance += catalaseUpkeep(catalase, ancestral, peroxideHere) * metabolismScale(o.physio);
  let destroyed = 0;
  if (drugHere > 1e-9) {
    const works = cleans && !o.dormant && (o.physio === "active" || o.physio === "stressed");
    if (works) destroyed = w.chemicals.degradeDrug(uv.u, uv.v, uv.w, dt, w.geometry.volumeUl);
    const feltHere = cleans ? drugHere * CLEANER_SENSITIVITY : drugHere;
    // Bacteriostatic drug (A012): slows biomass synthesis, costs a futile cycle, binds to the cell; resting cells hardly feel it
    const sens = drugSensitivity(o.physio, o.dormant) * domainSensitivity(o.domain);
    const effective = feltHere * domainSensitivity(o.domain);
    const growth = antibioticGrowth(feltHere, sens);
    o.growthMult = growth;
    o.drugHold = effective >= ABX_IC50 * 0.5;
    maintenance += ABX_COST * (1 - growth);
    w.chemicals.bindDrug(uv.u, uv.v, uv.w, ABX_BIND_RATE * dt * sens, w.geometry.volumeUl);
    const ratio = effective / ABX_IC50;
    if (!o.dormant && (o.physio === "active" || o.physio === "stressed") && ratio >= 1 && simRandom() < dt * ABX_PERSIST_RATE * Math.min(3, ratio)) {
      o.physio = "persister";
    }
  } else if (o.growthMult !== undefined || o.drugHold !== undefined) {
    delete o.growthMult;
    delete o.drugHold;
  }
  // A083: the hold that a drug has on a resting cell also keeps a hungry cyst closed until there is food again
  if (grazer && o.dormant && w.producers < CYST_WAKE) o.drugHold = true;
  if (grazer && o.physio === "reviving") o.age = Math.min(o.age, CYST_AGE);
  let copperTaken = 0;
  if (copperHere > 0) {
    const taken = w.chemicals.uptakeCopper(uv.u, uv.v, uv.w, CU_CELL_UPTAKE * dt * (0.5 + o.size) * site, w.geometry.volumeUl);
    if (taken > 0) o.cu = (o.cu ?? 0) + taken;
    copperTaken = taken;
  }
  if (peroxideHere > 0) {
    w.chemicals.catalase(uv.u, uv.v, uv.w, catalase, !o.dormant, dt, w.geometry.volumeUl);
  }
  if (stalled) {
    // nobody builds the proteins of repair: the harm only grows
    plan.phys.damage = Math.max(plan.phys.damage, o.phys?.damage ?? 0);
    plan.repair = { ...plan.repair, carbon: 0, nitrogen: 0, phosphorus: 0 };
  } else if (builders < 1) {
    const mended = Math.max(0, (o.phys?.damage ?? 0) - plan.phys.damage);
    plan.phys.damage += mended * (1 - builders);
    plan.repair = { ...plan.repair, carbon: plan.repair.carbon * builders, nitrogen: plan.repair.nitrogen * builders, phosphorus: plan.repair.phosphorus * builders };
  }
  o.phys = plan.phys;
  plan.energyDelta -= stepMolecular(o, plan.damageAdded, dt);
  const harm = toxinHarm(toxinHere, o.armor);
  const damageLossFrac = Math.min(0.05, Math.max(0, plan.damageAdded) * 0.05);
  const damageC = Math.min(Math.max(0, o.structuralC), Math.max(0, o.structuralC) * damageLossFrac);
  const damageN = Math.min(Math.max(0, o.structuralN), Math.max(0, o.structuralN) * damageLossFrac);
  const damageP = Math.min(Math.max(0, o.structuralP), Math.max(0, o.structuralP) * damageLossFrac);
  if (damageC + damageN + damageP > 0) {
    o.structuralC -= damageC;
    o.structuralN -= damageN;
    o.structuralP -= damageP;
    w.chemicals.bury(damageC, damageN, damageP);
  }
  const o2Before = w.activity ? w.chemicals.massAt("oxygen", uv.u, uv.v, uv.w, w.geometry.volumeUl) : 0;
  const co2Before = w.activity ? w.chemicals.massAt("carbonDioxide", uv.u, uv.v, uv.w, w.geometry.volumeUl) : 0;
  const paid = w.chemicals.commit({
    u: uv.u,
    v: uv.v,
    w: uv.w,
    photo,
    // Phase 24 (A060); in blood nobody lives on light
    ...(!w.blood && sample.oxygen < LOW_OXYGEN ? { photoBoost: lowOxygenBoost(sample.oxygen) } : {}),
    hetero,
    maintenance,
    dt,
    volumeUl: w.geometry.volumeUl,
    reduced: o.reduced,
    reducedN: o.reducedN,
    reducedP: o.reducedP,
    dormant: false,
    ferment: plan.ferment,
    // A085: light lets the salt lover build more body out of the same food, from 42 % to 80 %
    ...(o.form === "halo" ? { keep: 0.42 + 0.38 * Math.min(1, Math.max(0, light)) } : {}),
    ...(glucose > 0 ? { heteroGlucose: glucose } : {}),
    ...(o.growthMult !== undefined && o.growthMult < 1 ? { synthesisScale: o.growthMult } : {}),
    ...(builders < 1 ? { synthesisScale: stalled ? STALLED_SYNTHESIS : Math.min(1, o.growthMult ?? 1) * builders } : {}),
  });
  if (w.activity) {
    const f = w.activity.of(o.id);
    f.oxygen = (w.chemicals.massAt("oxygen", uv.u, uv.v, uv.w, w.geometry.volumeUl) - o2Before) / dt;
    f.carbon = (w.chemicals.massAt("carbonDioxide", uv.u, uv.v, uv.w, w.geometry.volumeUl) - co2Before) / dt;
  }
  const repairC = Math.min(Math.max(0, paid.reduced), Math.max(0, plan.repair.carbon));
  const repairN = Math.min(Math.max(0, paid.reducedN), Math.max(0, plan.repair.nitrogen));
  const repairP = Math.min(Math.max(0, paid.reducedP), Math.max(0, plan.repair.phosphorus));
  o.reduced = Math.max(0, paid.reduced - repairC);
  o.reducedN = Math.max(0, paid.reducedN - repairN);
  o.reducedP = Math.max(0, paid.reducedP - repairP);
  o.structuralC += repairC;
  o.structuralN += repairN;
  o.structuralP += repairP;
  // Phase 13 (A018): immature daughter cells and germinated spores mature structuralC/N/P up to adult poolCarbon(biomass)
  // from already-synthesized C/N/P reserves in strict 1 : 0.16 : 0.03 stoichiometry (only when undamaged so Phase 10 repair is untouched).
  const targetC = poolCarbon(o.biomass || 0);
  if (!stalled && !(o.phys && o.phys.damage > 1e-6) && o.structuralC < targetC && o.reduced > 0 && o.reducedN > 0 && o.reducedP > 0) {
    const matureC = Math.min(targetC - o.structuralC, o.reduced, o.reducedN / 0.16, o.reducedP / 0.03) * builders;
    if (matureC > 0) {
      const matureN = matureC * 0.16;
      const matureP = matureC * 0.03;
      o.reduced = Math.max(0, o.reduced - matureC);
      o.reducedN = Math.max(0, o.reducedN - matureN);
      o.reducedP = Math.max(0, o.reducedP - matureP);
      o.structuralC += matureC;
      o.structuralN += matureN;
      o.structuralP += matureP;
    }
  }
  const pScale = photo > 1e-8 ? paid.photo / photo : 0;
  const hScale = hetero > 1e-8 ? paid.hetero / hetero : 0;
  let gain = photo * pScale + hetero * hScale;
  const gScale = glucose > 1e-8 ? (paid.glucose ?? 0) / glucose : 0;
  if (glucose > 0) gain += glucose * gScale;
  o.energy = Math.min(90, Math.max(0, o.energy + (gain - maintenance) * dt + plan.energyDelta));
  o.hypoxia = clamp(o.hypoxia + meta.damage.hypoxia * dt, 0, 1.4);
  o.osmoticHurt = clamp(o.osmoticHurt + meta.damage.osmotic * dt, 0, 1.4);
  o.heatHurt = clamp(o.heatHurt + meta.damage.heat * dt, 0, 1.4);
  o.phHurt = clamp(o.phHurt + meta.damage.ph * dt, 0, 1.4);
  if (ions) o.phHurt = clamp(o.phHurt + ammoniaDamage(sample.ammonium, sample.pH) * dt, 0, 1.4);
  o.nutrientStress = meta.state.nutrientStress;
  o.toxinStress = meta.state.toxinStress;
  if (harm > 0) {
    o.toxinStress = clamp(o.toxinStress + harm * dt * 0.25, 0, 1.4);
    o.energy = Math.max(0, o.energy - harm * dt * 0.8);
  }
  o.phase = o.dormant ? "dormant" : meta.state.phase;
  o.wound = Math.max(0, o.wound - dt);
  w.photoSum += photo * pScale * dt;
  w.respSum += (hetero * hScale + paid.respired + (glucose > 0 ? glucose * gScale : 0)) * dt;
  const ageRate = temperatureResponse(w.temperatureC) * 1.05 * (o.favored ? 0.62 : 1) * (o.dormant ? 0.32 : 1) * (o.physio === "persister" ? PERSISTER_AGE_RATE : 1);
  o.age += dt * ageRate;
  if (!o.dormant && o.photo > 0.2 && o.minerals < 0.86 && Number.isFinite(dissolved)) {
    const uptake = dt * o.photo * dissolved * (0.86 - o.minerals) * 0.42;
    o.minerals = Math.min(1, o.minerals + uptake);
    w.mineralUse += uptake * 0.0018;
  }
  const photoDraw = o.photo * light * dissolved * dt * 0.00003 * (o.dormant ? 0.05 : 1);
  w.mineralUse += Number.isFinite(photoDraw) ? photoDraw : 0;
  o.minerals = Math.max(0, o.minerals - dt * (0.016 * o.photo * (0.35 + light) + 0.002));
  const slime = w.shedEps(o, uv.u, uv.v, uv.w, dt);
  if (w.activity) {
    const f = w.activity.of(o.id);
    f.photo = photo * pScale;
    f.food = hetero * hScale + glucose * gScale;
    f.breath = paid.respired;
    f.drug = destroyed / dt;
    f.slime = slime / dt;
    f.copper = copperTaken / dt;
    f.shield = (lazy?.copperEps?.sample(uv.u, uv.v, uv.w) ?? 0) > 1e-6;
    f.at = w.time;
  }

  if (o.photo > 0.45 && o.energy > 22 && w.nectar.length < MAX_NECTAR && simRandom() < dt * 0.35 * o.photo) {
    o.energy -= 1.1;
    const a = simRandom() * Math.PI * 2;
    w.nectar.push({
      x: o.x + Math.cos(a) * (o.radius + 4),
      y: o.y + Math.sin(a) * (o.radius + 4),
      vx: Math.cos(a) * 10,
      vy: Math.sin(a) * 10,
      e: 6 + o.photo * 5,
      life: 11 + simRandom() * 8,
    });
  }

  if (!o.dormant && o.host < 0 && o.energy > 14 && w.parcels.length < MAX_PARCELS) {
    const bud = dt * 0.0032 * (0.35 + o.mutate) * w.mutation;
    if (simRandom() < bud) {
      o.energy -= 1.3;
      w.spawnParcel(o, "vesicle", 12 + simRandom() * 4, 0.75);
    }
  }
}

/** Venom from which a cell leaves a stinging cloud where it stings or is bitten. */
export const PUFF_VENOM = 0.45;
/** A079: a cell that makes such clouds does not suffer from them. Poison from outside still hurts it. */
export const makesVenom = (o: Organism) => o.venom >= PUFF_VENOM;

export function toxinLoad(w: World, o: Organism) {
  let cost = 0;
  for (const tox of w.toxins) cost += cloudCost(w, o, tox);
  if (!makesVenom(o)) for (const tox of w.puffs) cost += cloudCost(w, o, tox);
  return cost;
}

export function cloudCost(w: World, o: Organism, tox: Toxin) {
  const dx = o.x - tox.x;
  const dy = o.y - tox.y;
  // outside by a safe margin: the exact distance is slow
  if (dx * dx + dy * dy > tox.r * tox.r * 1.01) return 0;
  const d = Math.hypot(dx, dy);
  if (d >= tox.r) return 0;
  return (1 - d / tox.r) * tox.power * (1 - o.armor * 0.72);
}
