/**
 * The salt lake (stage C): salt crystals that dissolve into the water (A086), spots of oil film on the surface (A087) and
 * the brine of the lake (A088, the field `World.brine`). A drop without these things never reaches this file.
 * Everything here is free of random numbers.
 */
import type { World } from "../world.ts";
import { CX, CY } from "./shared.ts";

export type Crystal = { x: number; y: number; r0: number; r: number; m0: number; m: number };
export type OilSpot = { x: number; y: number; r: number };

export const MAX_CRYSTALS = 4;
export const CRYSTAL_R0 = 44;
/** Salt that one crystal holds, in the units of the dissolved solids times µL. */
export const CRYSTAL_M0 = 0.04;
/** Water never takes more than this from a crystal. */
export const SATURATION = 1;
/** Share of the gap to saturation that is filled in a second. */
export const DISSOLVE_RATE = 2;
export const MAX_OIL = 3;
export const OIL_R = 110;
/** What is left of the gas exchange under the film, and of the evaporation under a full film. */
export const OIL_PASSES = 0.15;

const finite = (...v: unknown[]) => v.every((x) => typeof x === "number" && Number.isFinite(x));

/** Puts a crystal of salt on the floor of the drop; with the last place taken the oldest one gives way. */
export function putCrystal(w: World, x: number, y: number): "placed" | null {
  if (w.blood || !finite(x, y) || !w.contains(x, y, CRYSTAL_R0 * 0.5)) return null;
  const crystal = { x, y, r0: CRYSTAL_R0, r: CRYSTAL_R0, m0: CRYSTAL_M0, m: CRYSTAL_M0 };
  w.crystals = [...(w.crystals ?? []), crystal].slice(-MAX_CRYSTALS);
  return "placed";
}

/** Puts a spot of oil or takes away the one under the point. With the last place taken the oldest one gives way. */
export function toggleOil(w: World, x: number, y: number): "placed" | "removed" | null {
  if (w.blood || !finite(x, y)) return null;
  const list = w.oil ?? [];
  const under = list.findIndex((s) => Math.hypot(s.x - x, s.y - y) <= s.r);
  if (under >= 0) {
    const rest = list.filter((_, i) => i !== under);
    w.oil = rest.length > 0 ? rest : null;
    return "removed";
  }
  if (!w.contains(x, y, 0)) return null;
  w.oil = [...list, { x, y, r: OIL_R }].slice(-MAX_OIL);
  return "placed";
}

/** Dissolves the crystals, keeps the cells outside them and lets the salt lovers swim towards the salt. */
export function tickCrystals(w: World, dt: number) {
  const chem = w.chemicals;
  const salt = chem.dissolvedSolids;
  const volume = Math.max(1e-6, w.geometry.volumeUl);
  const voxels = chem.nx * chem.ny * chem.nz;
  const foot = w.geometry.footprintRadiusWorld;
  const h = (2 * foot) / chem.nx;
  const column = (v: number) => Math.min(chem.nx - 1, Math.max(0, Math.floor(v / h)));
  const share = 1 - Math.exp(-DISSOLVE_RATE * dt);
  for (const k of w.crystals!) {
    const cells: number[] = [];
    const add = (i: number, j: number) => cells.push(i + chem.nx * j, i + chem.nx * (j + chem.ny));
    for (let j = 0; j < chem.ny; j++) {
      for (let i = 0; i < chem.nx; i++) {
        if (Math.hypot(CX - foot + (i + 0.5) * h - k.x, CY - foot + (j + 0.5) * h - k.y) < k.r + h * 0.5) add(i, j);
      }
    }
    // the grid is coarse: a small crystal still salts the cell it stands in
    if (cells.length === 0) add(column(k.x - CX + foot), column(k.y - CY + foot));
    let wanted = 0;
    const gain = cells.map((q) => {
      const up = Math.max(0, SATURATION - salt.values[q]!) * share;
      wanted += (up * volume) / voxels;
      return up;
    });
    const scale = wanted > k.m ? k.m / wanted : 1;
    cells.forEach((q, n) => {
      salt.values[q]! += gain[n]! * scale;
    });
    salt.touch();
    k.m -= wanted * scale;
    k.r = k.r0 * Math.cbrt(Math.max(0, k.m / k.m0));
    for (const o of w.orgs) {
      if (o.dead) continue;
      const dx = o.x - k.x;
      const dy = o.y - k.y;
      const d = Math.hypot(dx, dy) || 1;
      const wall = k.r + o.radius;
      if (d >= wall) continue;
      o.x = k.x + (dx / d) * wall;
      o.y = k.y + (dy / d) * wall;
      w.contain(o);
    }
  }
  const saltAt = (x: number, y: number, z: number) => {
    const at = chem.coords(x, y, z, CX, CY, foot, w.geometry.heightUm);
    return salt.sample(at.u, at.v, at.w);
  };
  for (const o of w.orgs) {
    // only the salt lovers steer: a push away made no difference to the other cells in the trials
    if (o.dead || o.dormant || o.form !== "halo" || saltAt(o.x, o.y, o.z) > 0.7) continue;
    const gx = saltAt(o.x + 24, o.y, o.z) - saltAt(o.x - 24, o.y, o.z);
    const gy = saltAt(o.x, o.y + 24, o.z) - saltAt(o.x, o.y - 24, o.z);
    const g = Math.hypot(gx, gy);
    if (g < 0.02) continue;
    const push = ((20 + 40 * o.speed) * dt) / g;
    o.vx += gx * push;
    o.vy += gy * push;
  }
  w.salt = Math.min(1, salt.mean());
  const left = w.crystals!.filter((k) => k.m > k.m0 * 1e-3);
  w.crystals = left.length > 0 ? left : null;
}

/** For each column of the grid, the share of the gas exchange that the film lets through. */
export function oilMask(w: World): Float64Array {
  const { nx, ny } = w.chemicals;
  const foot = w.geometry.footprintRadiusWorld;
  const h = (2 * foot) / nx;
  const mask = new Float64Array(nx * ny).fill(1);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      for (const s of w.oil!) {
        if (Math.hypot(CX - foot + (i + 0.5) * h - s.x, CY - foot + (j + 0.5) * h - s.y) < s.r) mask[i + nx * j] = OIL_PASSES;
      }
    }
  }
  return mask;
}

/** Share of the surface of the drop that lies under the film, 0..1. */
export function oilCover(w: World): number {
  const n = w.chemicals.nx;
  const foot = w.geometry.footprintRadiusWorld;
  const h = (2 * foot) / n;
  const mask = oilMask(w);
  let all = 0;
  let covered = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (Math.hypot((i + 0.5) * h - foot, (j + 0.5) * h - foot) >= foot) continue;
      all++;
      if (mask[i + n * j]! < 1) covered++;
    }
  }
  return all > 0 ? covered / all : 0;
}

/** What a save holds, with anything foreign or broken thrown away. */
export function normalizeCrystals(raw: unknown): Crystal[] | null {
  if (!Array.isArray(raw)) return null;
  const list = (raw as Crystal[])
    .filter((k) => finite(k?.x, k?.y, k?.r0, k?.r, k?.m0, k?.m) && k.r0 > 0 && k.r0 <= 200 && k.r >= 0 && k.r <= k.r0 && k.m0 > 0 && k.m0 <= 1 && k.m > 0 && k.m <= k.m0)
    .slice(-MAX_CRYSTALS)
    .map((k) => ({ x: k.x, y: k.y, r0: k.r0, r: k.r, m0: k.m0, m: k.m }));
  return list.length > 0 ? list : null;
}

export function normalizeOil(raw: unknown): OilSpot[] | null {
  if (!Array.isArray(raw)) return null;
  const list = (raw as OilSpot[])
    .filter((s) => finite(s?.x, s?.y, s?.r) && s.r > 0 && s.r <= 2000)
    .slice(-MAX_OIL)
    .map((s) => ({ x: s.x, y: s.y, r: s.r }));
  return list.length > 0 ? list : null;
}

export const normalizeBrine = (raw: unknown): number | null => (typeof raw === "number" && raw >= 0 && raw <= 1 ? raw : null);
