import * as particles from "./particles.ts";
import { simRandom } from "../physics/rng.ts";
import { temperatureCFromLegacy } from "../physics/units.ts";
import type { World } from "../world.ts";
import { settleHeat } from "./water.ts";
import { BASE_R, CELL, CX, CY, DROP_RADIUS_MAX, FLOOD_RADIUS_MAX, SEASON_LABEL, VOL_MIN, WEATHER_LABEL, clamp, seasonOf } from "./shared.ts";
import type { SeasonId, WeatherId } from "./shared.ts";

const SEASON_BASE: Record<SeasonId, { light: number; temp: number; chem: number; vol: number }> = {
  spring: { light: 0.98, temp: 0.94, chem: 0.04, vol: 1.02 },
  summer: { light: 1.16, temp: 1.1, chem: -0.1, vol: 0.98 },
  autumn: { light: 0.8, temp: 0.96, chem: 0.16, vol: 1 },
  winter: { light: 0.56, temp: 0.8, chem: 0, vol: 0.92 },
};

const WEATHER_SHIFT: Record<WeatherId, { light: number; temp: number; chem: number; vol: number }> = {
  clear: { light: 0.08, temp: 0.02, chem: 0, vol: 0 },
  rain: { light: -0.2, temp: -0.08, chem: -0.08, vol: 0 },
  drought: { light: 0.1, temp: 0.16, chem: -0.12, vol: -0.08 },
  frost: { light: -0.08, temp: -0.14, chem: 0.02, vol: -0.02 },
  bloom: { light: 0.04, temp: 0.03, chem: 0.22, vol: 0.02 },
  haze: { light: -0.2, temp: -0.02, chem: 0.04, vol: -0.02 },
  snow: { light: -0.22, temp: -0.24, chem: -0.06, vol: 0 },
  dust: { light: -0.16, temp: 0.08, chem: 0.1, vol: -0.06 },
};

const WEATHER_WEIGHTS: Record<SeasonId, [WeatherId, number][]> = {
  spring: [
    ["clear", 3],
    ["rain", 4],
    ["bloom", 3],
    ["dust", 1],
    ["frost", 1],
  ],
  summer: [
    ["clear", 2],
    ["drought", 3],
    ["dust", 3],
    ["bloom", 2],
    ["rain", 2],
  ],
  autumn: [
    ["rain", 4],
    ["dust", 2],
    ["clear", 2],
    ["haze", 2],
    ["frost", 1],
  ],
  winter: [
    ["snow", 5],
    ["frost", 2],
    ["clear", 2],
    ["haze", 1],
    ["rain", 1],
  ],
};

export function tickLight(w: World) {
  if (!w.orbit) return;
  const a = w.time * ((Math.PI * 2) / 48);
  const rr = BASE_R * w.volume * 0.58;
  w.light.x = CX + Math.cos(a) * rr;
  w.light.y = CY + Math.sin(a) * rr * 0.86;
}

export function lightAt(w: World, x: number, y: number) {
  const d = Math.hypot(x - w.light.x, y - w.light.y);
  const reach = (210 + w.lightPower * 120) * (0.72 + 0.2 * Math.min(w.volume, 2.4));
  const beam = Math.max(0, 1 - d / reach);
  const murk = 1 - w.silt * 0.62;
  const day = 0.14 + w.lightPower * 0.36;
  const open = day + beam * beam * w.lightPower * 0.82;
  const depth = (y - CY) / (w.membraneRadius(Math.PI / 2) + 1);
  const bent = depth > 0.42 ? clamp(1 - (depth - 0.42) * 0.85, 0.32, 1) : 1;
  const dim = Math.exp(-0.32 * shadeAt(w, x, y));
  const lit = open * murk * bent * dim;
  return Number.isFinite(lit) ? lit : day * murk;
}

export function shadeAt(w: World, x: number, y: number) {
  const ix = Math.floor(x / CELL);
  const iy = Math.floor(y / CELL);
  let s = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) s += w.shade.get(ix + dx + (iy + dy) * 2048) ?? 0;
  }
  return s;
}

export function tickClimate(w: World, dt: number) {
  if (w.protocolLock) {
    if (w.dryLock || w.labEvaporate) w.integrateWater(dt);
    return;
  }
  const season = seasonOf(w.time);
  const seasonChanged = season !== w.season;
  w.season = season;
  w.weatherLeft -= dt;
  const rolled = w.weatherLeft <= 0;
  if (rolled) rollWeather(w);
  if ((seasonChanged || rolled) && w.time > 1.5) announceSky(w);

  const rising = w.weather === "rain";
  const dry = w.weather === "drought" || w.weather === "dust" || w.temp > 1.12;
  const floodRate = rising ? 0.055 * (0.4 + w.exposure) : dry ? 0.08 : 0.03;
  w.flood = clamp(w.flood + (floodGoal(w) - w.flood) * (1 - Math.exp(-dt * floodRate)), 0, 1);

  const goal = climateGoal(w);
  const k = 1 - Math.exp(-dt * 0.05 * w.exposure);
  w.skyHold.light -= dt;
  w.skyHold.temp -= dt;
  w.skyHold.chem -= dt;
  w.skyHold.vol -= dt;
  if (w.skyHold.light <= 0) w.lightPower = clamp(w.lightPower + (goal.light - w.lightPower) * k, 0.2, 1.35);
  if (w.skyHold.temp <= 0) w.temp = clamp(w.temp + (goal.temp - w.temp) * k, 0.5, 1.55);
  // A080: while the hand holds the temperature, the air over the drop has it too, or the surface would cool within a second
  w.temperature.airC = w.skyHold.temp > 0 ? w.temperature.celsius : temperatureCFromLegacy(goal.temp);
  if (w.airflowLeft > 0) {
    w.airflowLeft -= dt;
    if (w.airflowLeft <= 0 && !w.dryLock) {
      w.airflow = 0;
      w.windX = 0;
      w.windY = 0;
    }
  }
  if (w.skyHold.chem <= 0) w.chemistry = clamp(w.chemistry + (goal.chem - w.chemistry) * k, -1, 1);
  if (w.skyHold.vol <= 0) w.integrateWater(dt);
  // a held size keeps the water, not the heat
  else settleHeat(w, dt);
  w.lastVolume = w.volume;
  w.mixMedium(dt);
  if (w.weather === "snow") w.snowBank = Math.min(48, w.snowBank + dt * (0.4 + w.exposure));
  narrateFlood(w);
  seepFromSky(w, dt);
  w.settleBiology(dt);
}

export function floodGoal(w: World) {
  if (w.weather !== "rain") return 0;
  if (w.exposure < 0.18) return 0.05;
  return clamp((w.exposure - 0.15) / 0.58, 0, 1);
}

export function volumeGoal(w: World) {
  const base = SEASON_BASE[w.season];
  const shift = WEATHER_SHIFT[w.weather];
  const seasonal = clamp(base.vol + shift.vol, 0.84, 1.08);
  return clamp(seasonal + w.flood * (FLOOD_RADIUS_MAX - seasonal), VOL_MIN, DROP_RADIUS_MAX);
}

export function announceSky(w: World) {
  if (w.weather === "snow") w.pushEvent("Снег лёг на каплю. Холод запирает обмен.");
  else if (w.weather === "dust") w.pushEvent("Пыль села на воду. Мутнее, соль и минералы растут.");
  else if (w.weather === "rain") w.pushEvent("Дождь. Снаружи пришла вода, капля может разлиться.");
  else w.pushEvent(`Снаружи: ${SEASON_LABEL[w.season]}, ${WEATHER_LABEL[w.weather]}`);
}

export function narrateFlood(w: World) {
  const area = w.volume * w.volume;
  if (w.weather === "rain" && w.flood > 0.16 && w.floodMark === "none") {
    w.pushEvent("Вода прибывает. Соли и муть расходятся по капле.");
    w.floodMark = "rise";
  }
  if (area > 8.4 && w.floodMark !== "full") {
    w.pushEvent("Капля выросла почти в десять раз. Жизнь разошлась по большой воде.");
    w.floodMark = "full";
  }
  if (w.weather !== "rain" && area < 2.1 && (w.floodMark === "rise" || w.floodMark === "full")) {
    w.pushEvent("Вода ушла. Капля сжимается, соли снова густеют.");
    w.floodMark = "ebb";
  }
  if (w.flood < 0.06 && w.weather !== "rain") w.floodMark = "none";
}

export function climateGoal(w: World) {
  const base = SEASON_BASE[w.season];
  const shift = WEATHER_SHIFT[w.weather];
  let chem = base.chem + shift.chem + (w.organic - w.mineralRich) * 0.45 + w.salt * 0.08;
  if (w.weather === "rain") chem *= 0.55;
  return {
    light: clamp(base.light + shift.light, 0.2, 1.35),
    temp: clamp(base.temp + shift.temp, 0.5, 1.55),
    chem: clamp(chem, -1, 1),
    vol: volumeGoal(w),
  };
}

export function rollWeather(w: World) {
  const prev = w.weather;
  const table = WEATHER_WEIGHTS[w.season];
  let total = 0;
  for (const [, w] of table) total += w;
  let pick = simRandom() * total;
  let next: WeatherId = table[0]![0];
  for (const [id, w] of table) {
    pick -= w;
    if (pick <= 0) {
      next = id;
      break;
    }
  }
  if (next === prev) next = table[(table.findIndex((row) => row[0] === next) + 1) % table.length]![0];
  if (w.exchange === "open" && prev === "snow" && next !== "snow" && w.snowBank > 4) {
    w.flood = Math.min(1, w.flood + Math.min(0.32, w.snowBank / 80));
    w.influx = Math.min(1, w.influx + 0.42);
    w.mineralRich = Math.min(1, w.mineralRich + 0.14);
    const docIn = Math.min(1, w.organic + 0.08) - w.organic;
    w.organic = Math.min(1, w.organic + docIn);
    w.chemicals.doc.addUniform(docIn);
    w.chemicals.books.carbonIn += docIn * Math.max(1e-6, w.geometry.volumeUl);
    w.salt *= 0.7;
    w.chemicals.syncSolids(w.salt);
    w.pushEvent("Снег стаял. Талая вода принесла минералы и чужие споры.");
    w.snowBank = 0;
  }
  w.weather = next;
  w.weatherLeft = 70 + simRandom() * 80;
}

export function seepFromSky(w: World, dt: number) {
  if (w.exchange !== "open") return;
  w.outsideAcc += dt * (0.2 + w.exposure);
  if (w.outsideAcc < 7 || w.exposure < 0.12) return;
  w.outsideAcc = 0;
  const arrive = w.flux.organismInput > 0;
  if (w.weather === "rain") {
    particles.seepMinerals(w, 4);
    if (arrive) particles.seedPlankton(w, 3);
    particles.seepDetritus(w, 1);
  } else if (w.weather === "dust") {
    particles.seepMinerals(w, 3);
    particles.seepDetritus(w, 2);
  } else if (w.weather === "snow") {
    if (arrive && simRandom() < 0.4) particles.seedPlankton(w, 1);
  } else if (w.weather === "bloom") {
    particles.seepMinerals(w, 2);
    if (arrive) particles.seedPlankton(w, 3);
  } else if (w.weather === "haze") particles.seepHaze(w);
  else if (w.weather === "drought" && w.nectar.length > 2) w.nectar.pop();
}
