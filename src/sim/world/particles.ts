import * as climate from "./climate.ts";
import { simRandom } from "../physics/rng.ts";
import { densityOf, fluidDensityKgM3, SETTLE_CLOCK, settlingVelocityUmPerSec } from "../physics/sediment.ts";
import { surfaceHeightUm } from "../physics/droplet.ts";
import { UM_PER_WORLD } from "../physics/units.ts";
import { depositionChance, resuspensionRate, substrateOf } from "../physics/surface.ts";
import type { World } from "../world.ts";
import { CELL, CX, CY, MAX_DET, MAX_MOTES, MAX_PLANK, clamp } from "./shared.ts";
import type { Mote } from "./shared.ts";

/** @internal world module */
export function seepMinerals(w: World, n: number) {
  if (w.seepOrigin !== "open-input") return;
  for (let i = 0; i < n; i++) {
    if (w.motes.length >= MAX_MOTES) return;
    const p = w.rimInside();
    if (!p) continue;
    w.motes.push({
      x: p.x,
      y: p.y,
      vx: (CX - p.x) * 0.03,
      vy: (CY - p.y) * 0.03,
      e: 8,
      life: 999,
    });
  }
}

/** @internal world module */
export function seepDetritus(w: World, n: number) {
  for (let i = 0; i < n; i++) {
    if (w.detritus.length >= MAX_DET) return;
    const p = w.rimInside();
    if (!p) continue;
    w.detritus.push({
      x: p.x,
      y: p.y,
      vx: (CX - p.x) * 0.02,
      vy: (CY - p.y) * 0.02,
      e: 9 + simRandom() * 5,
      life: 16 + simRandom() * 14,
    });
  }
}

/** @internal world module */
export function seepHaze(w: World) {
  if (w.toxins.length >= 2) return;
  const p = w.rimInside();
  if (!p) return;
  w.toxins.push({ x: p.x, y: p.y, r: 52, power: 6.5, life: 6, max: 6 });
}

export function spawnMinerals(w: World, dt: number) {
  if (w.mineralMoteOrigin !== "closed-cycle") return;
  w.mineralAcc += dt;
  const cap = Math.floor(48 + 40 * w.volume);
  let interval = w.motes.length < cap ? 0.2 : 0.85;
  if (w.motes.length < 16) interval = 0.1;
  if (w.mineralAcc < interval || w.motes.length >= MAX_MOTES || w.mineralRich < 0.16) return;
  w.mineralAcc = 0;
  const burst = w.motes.length < 18 ? 2 : 1;
  w.mineralRich = clamp(w.mineralRich - 0.0011 * burst, 0, 1);
  for (let i = 0; i < burst; i++) {
    const a = simRandom() * Math.PI * 2;
    const r = w.membraneRadius(a) * (0.2 + simRandom() * 0.7);
    w.motes.push({
      x: CX + Math.cos(a) * r,
      y: CY + Math.sin(a) * r,
      vx: 0,
      vy: 0,
      e: 8,
      life: 999,
    });
  }
}

/** @internal world module */
export function seedPlankton(w: World, n: number) {
  for (let i = 0; i < n && w.plankton.length < MAX_PLANK; i++) {
    const a = simRandom() * Math.PI * 2;
    const r = w.membraneRadius(a) * (0.15 + simRandom() * 0.7);
    const x = CX + Math.cos(a) * r;
    const y = CY + Math.sin(a) * r;
    if (!w.contains(x, y, 8)) continue;
    w.plankton.push({
      x,
      y,
      vx: (simRandom() - 0.5) * 8,
      vy: (simRandom() - 0.5) * 8,
      e: 4 + simRandom() * 2.5,
      life: 18 + simRandom() * 12,
    });
  }
}

export function dropNectarNearLight(w: World) {
  const a = simRandom() * Math.PI * 2;
  const r = 30 + simRandom() * 80;
  w.nectar.push({
    x: w.light.x + Math.cos(a) * r,
    y: w.light.y + Math.sin(a) * r,
    vx: 0,
    vy: 0,
    e: 7,
    life: 12 + simRandom() * 8,
  });
}

export function tickPlankton(w: World, dt: number) {
  const cap = Math.min(MAX_PLANK, Math.floor(78 + 48 * w.volume * (0.55 + w.lightPower * 0.45)));
  const born: Mote[] = [];
  for (const p of w.plankton) {
    const light = climate.lightAt(w, p.x, p.y);
    if (light < 0.55) {
      const dx = w.light.x - p.x;
      const dy = w.light.y - p.y;
      const dist = Math.hypot(dx, dy) || 1;
      p.vx += (dx / dist) * dt * 22;
      p.vy += (dy / dist) * dt * 22;
    }
    if (light < 0.16) p.life -= dt * 0.2;
    else p.life = Math.min(36, p.life + dt * 0.15);
    const scarce = w.plankton.length < 40 ? 2.2 : 1;
    if (w.plankton.length + born.length < cap && light > 0.32 && simRandom() < dt * 0.7 * scarce * Math.max(light, 0.45) * (0.8 + w.temp * 0.2)) {
      born.push({
        x: p.x + (simRandom() - 0.5) * 18,
        y: p.y + (simRandom() - 0.5) * 18,
        vx: (simRandom() - 0.5) * 12,
        vy: (simRandom() - 0.5) * 12,
        e: 4 + simRandom() * 2,
        life: 16 + simRandom() * 10,
      });
    }
  }
  for (const b of born) {
    if (w.contains(b.x, b.y, 8)) w.plankton.push(b);
  }
  if (!w.bloomed && w.plankton.length > 100) {
    w.bloomed = true;
    w.pushEvent("Цветение планктона");
  }
  if (w.plankton.length < 40) w.bloomed = false;
  if (w.simulationAssist && w.plankton.length < 28) {
    const trickle = (28 - w.plankton.length) * dt * 0.22;
    if (simRandom() < trickle) {
      const a = simRandom() * Math.PI * 2;
      const r = 24 + simRandom() * 70;
      const x = w.light.x + Math.cos(a) * r;
      const y = w.light.y + Math.sin(a) * r;
      if (w.contains(x, y, 8) && w.plankton.length < MAX_PLANK) {
        w.plankton.push({
          x,
          y,
          vx: (simRandom() - 0.5) * 8,
          vy: (simRandom() - 0.5) * 8,
          e: 4.5,
          life: 20,
        });
      }
    }
  }
}

/** Radius of a spore, µm: the size its sinking is counted with, and the height of its middle when it lies on the glass. */
export const SPORE_RADIUS_UM = 5;

/** Height of a spore at (x, y) that would be at `zUm`: on the glass at the lowest, under the surface at the highest. */
export function sporeHeight(w: World, x: number, y: number, zUm: number): number {
  const r = Math.hypot(x - CX, y - CY) * UM_PER_WORLD;
  return Math.min(Math.max(SPORE_RADIUS_UM, zUm), surfaceHeightUm(w.geometry, r));
}

/**
 * The picture and the model look at the drop from above, so a spore sinks along `z` to the glass, as a cell does
 * (Phase 25). Before that it sank along the screen `y` and all spores gathered at the lower edge.
 */
export function tickSpores(w: World, dt: number) {
  for (const s of w.spores) {
    if (s.life <= 0) continue;
    s.age += dt;
    const sink =
      settlingVelocityUmPerSec(
        SPORE_RADIUS_UM,
        densityOf(s.genome.photo, Math.max(s.genome.spore, 0.7)),
        w.viscosityNow(),
        fluidDensityKgM3(w.salt, w.organic, w.chemicals.eps.mean()),
      ) * SETTLE_CLOCK;
    s.z = sporeHeight(w, s.x, s.y, s.z - sink * dt);
    s.vx *= 0.992;
    s.vy *= 0.992;
    // a spore that has reached the glass is in the bank of the sediment and keeps much longer
    if (s.z <= SPORE_RADIUS_UM) s.banked = true;
    s.life -= dt * (s.banked ? 0.28 : 1);
    if (s.life <= 0) {
      w.chemicals.bury(s.carbon || 0, s.n || 0, s.p || 0);
      s.carbon = 0;
      s.n = 0;
      s.p = 0;
      w.bury(0.00045);
      continue;
    }
    const ripe = s.age > s.hatch;
    const cold = w.weather === "snow" || w.weather === "frost" || w.temp < 0.78;
    const fertile = w.mineralRich > 0.08 || w.organic > 0.06;
    if (!ripe || cold || !fertile || w.living() >= w.birthCap - 4) continue;
    const o = w.makeOrg(s.genome, s.lineage, s.generation, s.genes, s.domain, s.form);
    o.x = s.x;
    o.y = s.y;
    // the new cell lies on its side where the spore lay, not with its middle inside the glass
    o.z = Math.max(s.z, o.radius * UM_PER_WORLD);
    o.structuralC = s.carbon || 0;
    o.structuralN = s.n || 0;
    o.structuralP = s.p || 0;
    o.reduced = 0;
    o.reducedN = 0;
    o.reducedP = 0;
    s.carbon = 0;
    s.n = 0;
    s.p = 0;
    o.energy = 26;
    o.minerals = Math.max(0.55, 0.35 + w.mineralRich * 0.45);
    w.contain(o);
    w.reline(o, s.origin, true);
    w.markBirth(o.lineage);
    w.pending.push(o);
    w.burst(s.x, s.y, s.genome.hue);
    if (w.producers < 8 && w.time - w.lastHatch > 24) {
      w.pushEvent("Из осадка проросли споры");
      w.lastHatch = w.time;
    }
    s.life = 0;
  }
}

export function moveMotes(w: World, list: Mote[], dt: number, decay: boolean, convert: boolean) {
  for (const m of list) {
    const flow = w.flowAt(m.x, m.y);
    m.vx += flow.x * dt * 0.8 + (simRandom() - 0.5) * 8 * dt;
    m.vy += flow.y * dt * 0.8 + (simRandom() - 0.5) * 8 * dt;
    m.vx *= 0.98;
    m.vy *= 0.98;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    const radial = Math.hypot(m.x - CX, m.y - CY) / Math.max(1, w.geometry.footprintRadiusWorld);
    const sit = depositionChance({
      radial,
      heightFrac: 0.08,
      speed: Math.hypot(m.vx, m.vy),
      adhesion: substrateOf(w.substrate).adhesion,
      eps: w.chemicals.eps.mean(),
      shear: w.stirPower,
    });
    if (sit > 0.55 && resuspensionRate(w.stirPower, substrateOf(w.substrate).adhesion) < 0.25) {
      m.vx *= 0.25;
      m.vy *= 0.25;
    }
    if (!w.contains(m.x, m.y, 6)) {
      const dx = m.x - CX;
      const dy = m.y - CY;
      const d = Math.hypot(dx, dy) || 1;
      const a = Math.atan2(dy, dx);
      const max = w.membraneRadius(a) - 8;
      m.x = CX + (dx / d) * max;
      m.y = CY + (dy / d) * max;
    }
    if (decay) {
      m.life -= dt * (w.temp > 1.05 ? 1.25 : 0.7);
      if (m.life <= 0 && convert) {
        const bite = m.e * 0.00022;
        w.organic = clamp(w.organic + bite, 0, 1);
        w.mineralRich = clamp(w.mineralRich + bite * 0.45, 0, 1);
        w.bury(bite * 0.18);
      }
    }
  }
}

export function fadeToxins(w: World, dt: number) {
  for (const t of w.toxins) t.life -= dt;
  w.toxins = w.toxins.filter((t) => t.life > 0);
}

export function fadePuffs(w: World, dt: number) {
  for (const t of w.puffs) t.life -= dt;
  w.puffs = w.puffs.filter((t) => t.life > 0);
}

export function fadeSparks(w: World, dt: number) {
  for (const s of w.sparks) s.life -= dt;
  if (w.sparks.length > 40) w.sparks.splice(0, w.sparks.length - 40);
  w.sparks = w.sparks.filter((s) => s.life > 0);
}

export function indexFood(w: World) {
  w.foodPoolN = 0;
  fillFood(w, w.motes, w.moteMap);
  fillFood(w, w.detritus, w.detMap);
  fillFood(w, w.plankton, w.planMap);
  fillFood(w, w.nectar, w.necMap);
}

export function fillFood(w: World, list: Mote[], map: Map<number, Mote[]>) {
  map.clear();
  for (const m of list) {
    if (m.life <= 0) continue;
    const k = Math.floor(m.x / CELL) + Math.floor(m.y / CELL) * 2048;
    let bucket = map.get(k);
    if (!bucket) {
      bucket = w.foodPool[w.foodPoolN];
      if (!bucket) {
        bucket = [];
        w.foodPool[w.foodPoolN] = bucket;
      } else bucket.length = 0;
      w.foodPoolN++;
      map.set(k, bucket);
    }
    bucket.push(m);
  }
}

export function nearestIn(w: World, map: Map<number, Mote[]>, x: number, y: number, rad: number): Mote | null  {
  let best: Mote | null = null;
  let bestD = rad;
  const x0 = Math.floor((x - rad) / CELL);
  const x1 = Math.floor((x + rad) / CELL);
  const y0 = Math.floor((y - rad) / CELL);
  const y1 = Math.floor((y + rad) / CELL);
  for (let iy = y0; iy <= y1; iy++) {
    for (let ix = x0; ix <= x1; ix++) {
      const cell = map.get(ix + iy * 2048);
      if (!cell) continue;
      for (const m of cell) {
        if (m.life <= 0) continue;
        const dx = m.x - x;
        const dy = m.y - y;
        // the exact distance is slow: skip it when the mote is farther than the best one by a safe margin
        if (dx * dx + dy * dy > bestD * bestD * 1.01) continue;
        const d = Math.hypot(dx, dy);
        if (d < bestD) {
          best = m;
          bestD = d;
        }
      }
    }
  }
  return best;
}
