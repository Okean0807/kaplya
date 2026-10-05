import { brownianSigmaWorld } from "../physics/brownian.ts";
import { geometryFromRadiusScale, geometryFromVolumeUl } from "../physics/droplet.ts";
import { EvaporationModel } from "../physics/evaporation.ts";
import { Rng } from "../physics/rng.ts";
import { densityOf, fluidDensityKgM3, settlingVelocityUmPerSec } from "../physics/sediment.ts";
import { advectOutward, coffeeSpeed, marangoniVelocity, surfaceTension } from "../physics/surface.ts";
import { waterViscosity } from "../physics/viscosity.ts";
import type { ExperimentDefinition, TimeSeries } from "./model.ts";

const model = new EvaporationModel();

function series(id: string, unit: string, points: { experimentTime: number; value: number }[]): TimeSeries {
  return { measurementId: id, unit, points };
}

/** Humidity sweep of the same evaporation law the droplet uses. No organisms. */
export function evaporationSeries(def: ExperimentDefinition): TimeSeries[] {
  const humidity = def.parameters["atmosphere.relativeHumidity"] ?? 0.6;
  const air = def.parameters["atmosphere.temperatureC"] ?? 20;
  const dt = def.timestep;
  const steps = Math.max(1, Math.ceil(def.duration / dt));
  const every = Math.max(1, Math.round(def.sampleInterval / dt));
  let volume = def.parameters["droplet.volumeUl"] ?? geometryFromRadiusScale(1).volumeUl;
  const pointsV: { experimentTime: number; value: number }[] = [];
  const pointsL: { experimentTime: number; value: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const g = geometryFromVolumeUl(Math.max(1e-4, volume));
    const loss = model.lossUlPerSec({
      temperatureC: air,
      humidity,
      surfaceAreaUm2: g.surfaceAreaUm2,
      volumeUl: volume,
      airflow: def.parameters["atmosphere.airflow"] ?? 0,
      solute: def.parameters["initial.salt"] ?? 0,
    });
    if (i % every === 0) {
      pointsV.push({ experimentTime: i * dt, value: volume });
      pointsL.push({ experimentTime: i * dt, value: loss });
    }
    volume = Math.max(1e-4, volume - Math.min(volume * 0.2, loss * dt));
  }
  return [series("volume", "µL", pointsV), series("evaporation", "µL/s", pointsL)];
}

export function saltSeries(def: ExperimentDefinition): TimeSeries[] {
  const dt = def.timestep;
  const steps = Math.max(1, Math.ceil(def.duration / dt));
  const every = Math.max(1, Math.round(def.sampleInterval / dt));
  let volume = geometryFromRadiusScale(1).volumeUl;
  const mass = volume * (def.parameters["initial.salt"] ?? 0.2);
  const conc: { experimentTime: number; value: number }[] = [];
  const vol: { experimentTime: number; value: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    if (i % every === 0) {
      conc.push({ experimentTime: i * dt, value: mass / volume });
      vol.push({ experimentTime: i * dt, value: volume });
    }
    const g = geometryFromVolumeUl(volume);
    const loss = model.lossUlPerSec({
      temperatureC: 24,
      humidity: 0.3,
      surfaceAreaUm2: g.surfaceAreaUm2,
      volumeUl: volume,
      solute: Math.min(1, mass / volume),
    });
    volume = Math.max(1e-4, volume - loss * dt);
  }
  return [series("osmolarity", "1", conc), series("volume", "µL", vol)];
}

/** Seeded walk. Mean squared displacement should rise with temperature. */
export function brownianSeries(def: ExperimentDefinition): TimeSeries[] {
  const rng = new Rng(def.seed);
  const temp = def.parameters["atmosphere.temperatureC"] ?? 20;
  const dt = def.timestep;
  const steps = Math.max(1, Math.ceil(def.duration / dt));
  const every = Math.max(1, Math.round(def.sampleInterval / dt));
  const sigma = brownianSigmaWorld(temp, waterViscosity(temp, 0), 2, dt);
  let x = 0;
  let y = 0;
  const msd: { experimentTime: number; value: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    if (i % every === 0) msd.push({ experimentTime: i * dt, value: x * x + y * y });
    const a = rng.next() * Math.PI * 2;
    const step = sigma * Math.sqrt(-2 * Math.log(Math.max(1e-12, rng.next())));
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
  }
  return [series("flow", "мир²", msd)];
}

export function sedimentSeries(def: ExperimentDefinition): TimeSeries[] {
  const dt = def.timestep;
  const steps = Math.max(1, Math.ceil(def.duration / dt));
  const every = Math.max(1, Math.round(def.sampleInterval / dt));
  const eta = waterViscosity(20, 0);
  const fluid = fluidDensityKgM3(def.parameters["initial.salt"] ?? 0, 0, 0);
  const dense = settlingVelocityUmPerSec(6, densityOf(0.1, 0.8), eta, fluid);
  const light = settlingVelocityUmPerSec(6, densityOf(0.95, 0), eta, fluidDensityKgM3(0.7, 0, 0));
  let yDense = 0;
  let yLight = 0;
  const a: { experimentTime: number; value: number }[] = [];
  const b: { experimentTime: number; value: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    if (i % every === 0) {
      a.push({ experimentTime: i * dt, value: yDense });
      b.push({ experimentTime: i * dt, value: yLight });
    }
    yDense += dense * dt;
    yLight += light * dt;
  }
  return [series("height", "µm", a), series("flow", "µm", b)];
}

export function coffeeSeries(def: ExperimentDefinition): TimeSeries[] {
  const dt = def.timestep;
  const steps = Math.min(80, Math.max(1, Math.ceil(def.duration / dt)));
  const cx = 500;
  const cy = 500;
  const points = Array.from({ length: 40 }, (_, i) => {
    const ang = (i / 40) * Math.PI * 2;
    const r = 40 + (i % 8) * 16;
    return { x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r };
  });
  const mean: { experimentTime: number; value: number }[] = [];
  for (let s = 0; s <= steps; s++) {
    let m = 0;
    for (const p of points) m += Math.hypot(p.x - cx, p.y - cy);
    mean.push({ experimentTime: s * dt, value: m / points.length });
    for (const p of points) {
      const radial = Math.hypot(p.x - cx, p.y - cy) / 200;
      const speed = coffeeSpeed(0.02, Math.min(0.98, radial), 1);
      const next = advectOutward(p.x, p.y, cx, cy, speed, dt);
      p.x = next.x;
      p.y = next.y;
    }
  }
  return [series("radius", "мир", mean)];
}

export function marangoniSeries(def: ExperimentDefinition): TimeSeries[] {
  const hot = def.parameters["atmosphere.temperatureC"] ?? 32;
  const cold = Math.max(0, hot - 12);
  const points: { experimentTime: number; value: number }[] = [];
  for (let i = 0; i <= 8; i++) {
    const tHere = cold + ((hot - cold) * i) / 8;
    const ahead = tHere - 4;
    const v = marangoniVelocity(surfaceTension(tHere, 0.1, 0), surfaceTension(ahead, 0.1, 0), 0.001);
    points.push({ experimentTime: i, value: v });
  }
  return [series("flow", "мир/с", points)];
}

export function runPhysics(def: ExperimentDefinition): TimeSeries[] {
  switch (def.physics) {
    case "salt":
      return saltSeries(def);
    case "brownian":
      return brownianSeries(def);
    case "sediment":
      return sedimentSeries(def);
    case "coffee":
      return coffeeSeries(def);
    case "marangoni":
      return marangoniSeries(def);
    case "lifecycle":
    case "evaporation":
    default:
      return evaporationSeries(def);
  }
}
