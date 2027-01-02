import { OIL_PASSES, oilCover } from "./lake.ts";
import { geometryFromRadiusScale, geometryFromVolumeUl, volumeUlBounds } from "../physics/droplet.ts";
import { humidityOf } from "../physics/evaporation.ts";
import { simRandom } from "../physics/rng.ts";
import { locusIndex } from "../genetics/genome.ts";
import {
  evaporativeCooling,
  livingAngle,
  relaxTemperature,
  substrateOf,
} from "../physics/surface.ts";
import type { World } from "../world.ts";
import { CX, CY, DROP_RADIUS_MAX, PRESETS, VOL_MIN, clamp } from "./shared.ts";

/** @internal world module */
export function integrateWater(w: World, dt: number) {
  const slices = Math.min(6, Math.max(1, Math.ceil(dt / 0.05)));
  const h = dt / slices;
  for (let i = 0; i < slices; i++) integrateWaterSlice(w, h);
}

export function integrateWaterSlice(w: World, dt: number) {
  const refill = w.exchange === "open" && w.flux.rainInput > 0 && !w.dryLock;
  const canEvap = refill || w.dryLock || w.labEvaporate;
  if (!refill && !canEvap) {
    // no water comes or goes, but the drop still gives its heat to the air and takes it back
    settleHeat(w, dt);
    return;
  }
  const bounds = volumeUlBounds(VOL_MIN, DROP_RADIUS_MAX);
  const before = w.geometry.volumeUl;
  let ul = before;
  let runoff = 0;
  let quiet = 0;
  if (refill) {
    const goalUl = geometryFromRadiusScale(w.volumeGoal(), w.contactAngle).volumeUl;
    // A087: a film also slows the shrinking towards the size that the sky asks for; rain goes through it
    const relax = (1 - Math.exp(-dt * 0.28)) * (w.oil && goalUl < ul ? 1 - (1 - OIL_PASSES) * oilCover(w) : 1);
    runoff = Math.max(0, (ul - goalUl) * relax);
    // Phase 24 (A059): rain and snow bring the gases of the air; the slow refill of a calm sky is left to the exchange through the surface
    if (w.weather !== "rain" && w.weather !== "snow") quiet = Math.max(0, (goalUl - ul) * relax);
    ul += (goalUl - ul) * relax;
  }
  const humidity =
    w.labHumidity != null
      ? w.labHumidity
      : w.dryLock
        ? Math.min(humidityOf(w.weather), 0.22)
        : humidityOf(w.weather);
  const lossPerSec = canEvap
    ? w.evaporation.lossUlPerSec({
        temperatureC: w.temperature.surfaceC,
        humidity,
        surfaceAreaUm2: w.geometry.surfaceAreaUm2,
        volumeUl: ul,
        airflow: w.airflow,
        solute: w.salt,
        pressureKPa: 101.3,
      }) * (w.dryLock || w.labEvaporate ? w.evapBoost : 1) * (w.oil ? 1 - (1 - OIL_PASSES) * oilCover(w) : 1)
    : 0;
  const lostWanted = Math.min(ul * 0.2, Math.max(0, lossPerSec) * dt);
  const afterIn = ul;
  const wanted = afterIn - lostWanted;
  const stored = Math.min(bounds.max, Math.max(bounds.min, wanted));
  const left = Math.max(0, afterIn - stored);
  const evaporated = Math.min(lostWanted, left);
  const overflow = Math.max(0, left - evaporated);
  const theta = livingAngle(substrateOf(w.substrate).contactAngle, w.chemicals.eps.mean());
  const shaped = geometryFromVolumeUl(stored, theta);
  w.commitGeometry(shaped, true, evaporated, overflow, runoff, quiet);
  const drop = Math.min(0.35, evaporativeCooling(evaporated, Math.max(1e-6, before)));
  settleHeat(w, dt, drop);
  w.lastLossRate = before > 1e-8 ? evaporated / dt / before : 0;
  w.netWaterRate = before > 1e-8 ? (w.geometry.volumeUl - before) / dt / before : 0;
}

/** @internal world module: the drop and the air share their heat; `chill` is what the evaporated water took. */
export function settleHeat(w: World, dt: number, chill = 0) {
  w.temperature.surfaceC = relaxTemperature(w.temperature.surfaceC - chill * 1.7, w.temperature.airC, 1.3, dt);
  w.temperature.celsius = relaxTemperature(
    w.temperature.celsius - chill * 0.4,
    (w.temperature.surfaceC + w.temperature.substrateC) / 2,
    0.7,
    dt,
  );
  w.temperature.substrateC = relaxTemperature(w.temperature.substrateC, w.temperature.airC, 0.2, dt);
}

/** @internal world module */
export function mixMedium(w: World, dt: number) {
  if (w.exchange !== "open") return;
  const recipe = mediumRecipe(w);
  const k = 1 - Math.exp(-dt * 0.014 * (0.35 + w.exposure));
  const pull = (cur: number, goal: number) => clamp(cur + (goal - cur) * k, 0, 1);
  w.mineralRich = pull(w.mineralRich, recipe.mineral);
  // A088: a lake keeps its brine; rain and snow thin it while they last
  const falling = w.weather === "rain" || w.weather === "snow";
  w.salt = pull(w.salt, w.brine !== null && !falling ? w.brine : recipe.salt);
  w.silt = pull(w.silt, recipe.silt);
  w.influx = pull(w.influx, recipe.influx);
  w.chemicals.syncSolids(w.salt);
}

export function mediumRecipe(w: World) {
  switch (w.weather) {
    case "rain":
      return { mineral: 0.4, organic: 0.32, salt: 0.05, silt: 0.08, influx: 0.38 };
    case "snow":
      return { mineral: 0.18, organic: 0.12, salt: 0.08, silt: 0.04, influx: 0.2 };
    case "dust":
      return { mineral: 0.84, organic: 0.38, salt: 0.72, silt: 0.9, influx: 0.78 };
    case "drought":
      return { mineral: 0.28, organic: 0.16, salt: 0.8, silt: 0.22, influx: 0.06 };
    case "frost":
      return { mineral: 0.26, organic: 0.14, salt: 0.28, silt: 0.07, influx: 0.05 };
    case "bloom":
      return { mineral: 0.58, organic: 0.76, salt: 0.14, silt: 0.1, influx: 0.3 };
    case "haze":
      return { mineral: 0.36, organic: 0.22, salt: 0.32, silt: 0.58, influx: 0.1 };
    default:
      return { mineral: 0.4, organic: 0.26, salt: 0.18, silt: 0.06, influx: 0.04 };
  }
}

/** @internal world module */
export function settleBiology(w: World, dt: number) {
  if (w.exchange !== "open" || w.flux.organismInput <= 0) return;
  if (w.influx < 0.12 || w.living() >= w.birthCap - 12) return;
  const pace = w.weather === "dust" ? 0.42 : w.weather === "rain" ? 0.14 : 0.18;
  w.bioAcc += dt * w.influx * pace * (0.35 + w.exposure);
  if (w.bioAcc < 4.2) return;
  w.bioAcc = 0;
  w.influx = Math.max(0, w.influx - 0.08);
  const dust = w.weather === "dust";
  const cold = w.weather === "snow" || w.temp < 0.7;
  const roll = simRandom();
  const base = dust
    ? roll < 0.4
      ? PRESETS.scavenger
      : roll < 0.7
        ? PRESETS.algae
        : roll < 0.86
          ? PRESETS.grazer
          : PRESETS.filter
    : cold
      ? PRESETS.spore
      : roll < 0.46
        ? PRESETS.algae
        : roll < 0.68
          ? PRESETS.filter
          : roll < 0.84
            ? PRESETS.grazer
            : roll < 0.94
              ? PRESETS.hunter
              : PRESETS.parasite;
  const born = w.inoculate(base, 0.18);
  const g = born.traits;
  const genes = born.genes;
  const pigment = locusIndex("pigment");
  genes.a[pigment] = (((genes.a[pigment] ?? 0) * 360 + 36 + simRandom() * 90) % 360) / 360;
  g.hue = (genes.a[pigment] ?? 0) * 360;
  if (dust) {
    g.armor = clamp(g.armor + 0.22, 0, 1);
    const i = locusIndex("armor");
    genes.a[i] = clamp((genes.a[i] ?? 0) + 0.22, 0, 1);
  }
  if (cold) {
    g.spore = clamp(g.spore + 0.24, 0, 1);
    g.life = clamp(g.life + 0.12, 0, 1);
    const spore = locusIndex("spore");
    const life = locusIndex("life");
    genes.a[spore] = clamp((genes.a[spore] ?? 0) + 0.24, 0, 1);
    genes.a[life] = clamp((genes.a[life] ?? 0) + 0.12, 0, 1);
  }
  const id = w.foundLineage(g, 1, false, null, genes);
  const o = w.makeOrg(g, id, 1, genes, born.domain);
  const p = w.rimInside();
  if (!p) return;
  o.x = p.x;
  o.y = p.y;
  o.energy = cold ? 14 : 30;
  o.minerals = dust ? 0.9 : 0.55;
  o.dormant = cold;
  o.vx = (CX - p.x) * 0.05;
  o.vy = (CY - p.y) * 0.05;
  w.orgs.push(o);
  w.chemicals.books.carbonIn += o.structuralC + o.reduced;
  w.chemicals.books.nitrogenIn += o.structuralN + o.reducedN;
  w.chemicals.books.phosphorusIn += o.structuralP + o.reducedP;
  w.burst(o.x, o.y, o.hue);
  if (w.time - w.arriveClock > 16) {
    const name = w.lineages.get(id)?.name ?? "чужая клетка";
    const how = dust ? "в пыли" : cold ? "со снегом" : "с водой";
    w.pushEvent(`Снаружи ${how} пришла ${name}`);
    w.arriveClock = w.time;
  }
}
