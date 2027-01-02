import { oilMask } from "./lake.ts";
import { PLASMA } from "../blood/profile.ts";
import { matrixResistance } from "../microbial/biofilm.ts";
import { decompMultiplier } from "../ecology/disturbance.ts";
import { effectiveColumnHeightUm } from "../physics/droplet.ts";
import type { World } from "../world.ts";
import { clamp } from "./shared.ts";

export function rememberSolutes(w: World) {
  const v = Math.max(1e-6, w.geometry.volumeUl);
  w.saltMass = w.salt * v;
  w.mineralMass = w.mineralRich * v;
  w.organicMass = w.organic * v;
  w.siltMass = w.silt * v;
}

export function projectSolutes(w: World) {
  const v = Math.max(1e-6, w.geometry.volumeUl);
  w.salt = clamp(w.saltMass / v, 0, 1);
  w.mineralRich = clamp(w.mineralMass / v, 0, 1);
  w.organic = clamp(w.organicMass / v, 0, 1);
  w.silt = clamp(w.siltMass / v, 0, 1);
}

export function tickChemistry(w: World, dt: number) {
  const spacing = (w.geometry.footprintRadiusUm * 2) / w.chemicals.nx;
  const dz = Math.max(1, effectiveColumnHeightUm(w.geometry) / w.chemicals.nz);
  const vol = Math.max(1e-6, w.geometry.volumeUl);
  w.chemicals.alkalinity = w.blood ? PLASMA.alkalinity : Math.max(0.2, 1 - w.chemistry * 0.15 + w.alkalinityBias);
  w.alkalinityBias *= Math.exp(-dt * 0.12);
  let decompPg = 0;
  for (const o of w.orgs) if (!o.dead && o.scavenge > 0.35) decompPg += o.biomass || 0;
  const biotic = decompMultiplier(decompPg);
  const boundN = w.chemicals.detritusN;
  w.decompSum += w.chemicals.decompose(dt, w.temperatureC, vol, biotic);
  // only the part that the decomposers add to the bare decay is theirs
  w.activity?.mineralized(w, (boundN - w.chemicals.detritusN) * (1 - 1 / biotic), decompPg, dt);
  w.chemicals.relaxEps(dt);
  w.chemicals.relaxSignals(dt);
  // Plasma has no nitrifying bacteria: its ammonium stays for the cells (Phase 22D).
  if (!w.blood) w.chemicals.nitrify(dt, w.temperatureC, vol);
  const open = w.exchange === "open" && w.flux.gasExchange;
  w.chemicals.exchangeGases(dt, {
    temperatureC: w.temperatureC,
    dissolvedSolids: w.chemicals.dissolvedSolids.mean(),
    mixing: 0.3 + Math.min(1.2, w.stirPower / 36) + (w.weather === "rain" ? 0.4 : 0),
    surfaceAreaUm2: w.geometry.surfaceAreaUm2,
    volumeUl: vol,
    open,
  }, w.oil ? oilMask(w) : undefined);
  if (w.exchange === "open" && w.flux.nutrientInput > 0) {
    const recipe = w.mediumRecipe();
    w.chemicals.externalNutrients(
      dt,
      {
        doc: Math.min(1, Math.max(0, recipe.organic + w.chemistry * 0.2)),
        ammonium: recipe.mineral * 0.45,
        nitrate: recipe.mineral * 0.28,
        phosphate: recipe.mineral * 0.55,
        solids: w.chemicals.dissolvedSolids.mean(),
      },
      w.exposure,
      vol,
      true,
    );
  }
  w.chemicals.stepLazy(dt, vol, w.lightPower);
  const loss = w.lastLossRate * vol;
  const lift = Math.min(0.06, (loss * dt) / Math.max(0.05, vol));
  const gel = w.chemicals.eps.mean();
  const docD = w.chemicals.doc.diffusion;
  w.chemicals.doc.diffusion = docD / (1 + gel * 2);
  const resist = matrixResistance(w.chemicals.eps);
  w.chemicals.diffuse(dt, spacing, lift, resist, dz);
  w.chemicals.doc.diffusion = docD;
  w.organic = clamp(w.chemicals.doc.mean(), 0, 1);
  w.salt = clamp(w.chemicals.dissolvedSolids.mean(), 0, 1);
  w.oxygenMean = clamp(w.chemicals.oxygen.mean(), 0, 1.8);
  w.rateClock += dt;
  if (w.rateClock >= 1) {
    const span = w.rateClock;
    w.rates = {
      birth: w.birthSum / span,
      death: w.deathSum / span,
      photo: w.photoSum / span,
      resp: w.respSum / span,
    };
    w.predationRate = w.predationSum / span;
    w.decompositionRate = w.decompSum / span;
    w.birthSum = 0;
    w.deathSum = 0;
    w.photoSum = 0;
    w.respSum = 0;
    w.predationSum = 0;
    w.decompSum = 0;
    w.rateClock = 0;
  }
}
