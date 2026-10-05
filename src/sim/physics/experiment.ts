import { geometryFromRadiusScale, geometryFromVolumeUl } from "./droplet.ts";
import { EvaporationModel } from "./evaporation.ts";
import { densityOf, fluidDensityKgM3, settlingVelocityUmPerSec } from "./sediment.ts";
import {
  advectOutward,
  coffeeSpeed,
  depositionChance,
  dropletPhase,
  evaporativeCooling,
  marangoniVelocity,
  relaxTemperature,
  surfaceTension,
  waterGap,
  type WaterLedger,
} from "./surface.ts";
import { waterViscosity } from "./viscosity.ts";

const evap = new EvaporationModel();

/** A pure drop in dry or wet air. Same geometry the pond uses. */
export function pureWater(steps: number, dt: number, humidity: number, airC: number) {
  let volume = geometryFromRadiusScale(1).volumeUl;
  let surface = airC;
  let bulk = airC;
  const book: WaterLedger = { initial: volume, input: 0, evaporated: 0, overflow: 0 };
  for (let i = 0; i < steps; i++) {
    const g = geometryFromVolumeUl(Math.max(1e-4, volume));
    const loss = evap.lossUlPerSec({
      temperatureC: surface,
      humidity,
      surfaceAreaUm2: g.surfaceAreaUm2,
      volumeUl: volume,
    });
    const take = Math.min(volume * 0.25, loss * dt);
    volume = Math.max(1e-4, volume - take);
    book.evaporated += take;
    const drop = Math.min(0.35, evaporativeCooling(take, volume + take));
    surface = relaxTemperature(surface - drop * 1.7, airC, 1.25, dt);
    bulk = relaxTemperature(bulk - drop * 0.4, (surface + airC) / 2, 0.65, dt);
  }
  return { volume, surface, bulk, gap: waterGap(book, volume) };
}

/** Salt mass stays. Concentration rises. Salt also slows the vapour. */
export function saltSolution(steps: number, dt: number) {
  let volume = geometryFromRadiusScale(1).volumeUl;
  const mass = volume * 0.2;
  let humidLoss = 0;
  let saltyLoss = 0;
  const model = new EvaporationModel();
  const g0 = geometryFromVolumeUl(volume);
  humidLoss = model.lossUlPerSec({
    temperatureC: 24,
    humidity: 0.35,
    surfaceAreaUm2: g0.surfaceAreaUm2,
    volumeUl: volume,
    solute: 0,
  });
  saltyLoss = model.lossUlPerSec({
    temperatureC: 24,
    humidity: 0.35,
    surfaceAreaUm2: g0.surfaceAreaUm2,
    volumeUl: volume,
    solute: 0.7,
  });
  for (let i = 0; i < steps; i++) {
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
  return { concentration: mass / volume, start: 0.2, humidLoss, saltyLoss, volume };
}

export function particleSort() {
  const eta = waterViscosity(20, 0);
  const brine = fluidDensityKgM3(0.7, 0.1, 0);
  const fresh = fluidDensityKgM3(0, 0, 0);
  const dense = densityOf(0.1, 0.8);
  const light = densityOf(0.95, 0);
  return {
    sinks: settlingVelocityUmPerSec(6, dense, eta, fresh),
    floats: settlingVelocityUmPerSec(6, light, eta, brine),
    small: settlingVelocityUmPerSec(1, dense, eta, fresh),
  };
}

/** Outward flux piles the outer bin. Nothing is teleported to the rim. */
export function coffeeRing(steps: number, dt: number) {
  const cx = 500;
  const cy = 500;
  const radius = 200;
  const bins = [0, 0, 0, 0];
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < 80; i++) {
    const ang = (i / 80) * Math.PI * 2;
    const r = 40 + (i % 8) * 16;
    points.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r });
  }
  let mean0 = 0;
  for (const p of points) mean0 += Math.hypot(p.x - cx, p.y - cy);
  mean0 /= points.length;
  let maxStep = 0;
  for (let s = 0; s < steps; s++) {
    for (const p of points) {
      const radial = Math.hypot(p.x - cx, p.y - cy) / radius;
      const speed = coffeeSpeed(0.02, Math.min(0.98, radial), 1);
      const before = Math.hypot(p.x - cx, p.y - cy);
      const next = advectOutward(p.x, p.y, cx, cy, speed, dt);
      maxStep = Math.max(maxStep, Math.hypot(next.x - p.x, next.y - p.y));
      p.x = next.x;
      p.y = next.y;
      const after = Math.hypot(p.x - cx, p.y - cy);
      if (after + 1e-9 < before) throw new Error("coffee flow reversed");
    }
  }
  let mean1 = 0;
  for (const p of points) {
    const radial = Math.min(0.999, Math.hypot(p.x - cx, p.y - cy) / radius);
    mean1 += radial * radius;
    bins[Math.min(3, Math.floor(radial * 4))]!++;
  }
  const stuck = depositionChance({ radial: 0.9, heightFrac: 0.05, speed: 1, adhesion: 0.6, eps: 0.02, shear: 0 });
  const mid = depositionChance({ radial: 0.2, heightFrac: 0.05, speed: 1, adhesion: 0.6, eps: 0.02, shear: 0 });
  return { bins, maxStep, stuck, mid, dt, mean0, mean1: mean1 / points.length };
}

export function temperatureGradient() {
  const hot = surfaceTension(32, 0.1, 0);
  const cold = surfaceTension(12, 0.1, 0);
  const towardCold = marangoniVelocity(hot, cold, 0.001);
  const flat = marangoniVelocity(70, 70.01, 0.001);
  return { hot, cold, towardCold, flat };
}

export function dryThenWet() {
  let scale = 1;
  let volume = geometryFromRadiusScale(1).volumeUl;
  const mass = volume * 0.15;
  const phases: string[] = [];
  for (let i = 0; i < 80; i++) {
    volume *= 0.94;
    scale = Math.cbrt(volume / geometryFromRadiusScale(1).volumeUl);
    phases.push(dropletPhase(scale, -0.04));
  }
  const dryConc = mass / volume;
  const dryPhase = dropletPhase(scale, 0);
  volume *= 6;
  scale = Math.cbrt(volume / geometryFromRadiusScale(1).volumeUl);
  const wetConc = mass / volume;
  const wetPhase = dropletPhase(Math.min(1, scale), 0.02);
  return { dryConc, wetConc, dryPhase, wetPhase, sawFilm: phases.includes("thin_film"), sawDry: phases.includes("dry") };
}
