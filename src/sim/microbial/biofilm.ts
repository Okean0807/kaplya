import type { ScalarField } from "../physics/diffusion.ts";
import type { BiofilmPatch } from "./types.ts";

export type StickBody = {
  latch: number;
  school: number;
  armor: number;
  quorumOn: boolean;
  attached: boolean;
};

/** Surface, glue, density and a quorum reply. A label never makes a film by itself. */
export function adhesionChance(o: StickBody, wall: boolean, eps: number, flow: number, neighbors: number): number {
  if (!wall) return 0;
  const glue = eps / (eps + 0.008);
  const self = o.latch * 0.55 + o.school * 0.22 + o.armor * 0.12 + (o.quorumOn ? 0.28 : 0);
  const crowd = neighbors >= 3 ? 1.35 : neighbors >= 1 ? 1 : 0.72;
  const shear = 1 / (1 + Math.max(0, flow) * 0.09);
  return Math.min(0.92, self * (0.28 + glue) * crowd * shear);
}

export function detachChance(o: StickBody, flow: number, eps: number, neighbors: number, stir: number): number {
  if (!o.attached) return 0;
  const hold = Math.min(1, o.latch * 0.8 + eps * 10 + (o.quorumOn ? 0.35 : 0) + o.armor * 0.15);
  const weak = 1 - hold;
  const shear = stir > 24 ? 0.85 : Math.max(0, flow) / (Math.max(0, flow) + 14);
  const pressure = neighbors > 9 ? 0.22 : 0;
  const bare = eps < 0.0015 ? 0.18 : 0;
  return Math.min(0.9, weak * 0.12 + shear * 0.55 + pressure + bare);
}

/** 0 at the film's outer face, 1 against the wall. */
export function filmDepth(z: number, heightUm: number, thickness: number): number {
  if (thickness < 0.08 || heightUm <= 0) return 0;
  const up = Math.min(1, Math.max(0, z / heightUm));
  return Math.min(1, (1 - up) * Math.min(1, thickness));
}

export type PatchCell = { ix: number; iy: number; lineage: number; biomass: number; attached: boolean; z: number };

/** Grid clusters. Age is remembered by the caller so a patch can persist. */
export function clusterPatches(
  cells: PatchCell[],
  epsAt: (ix: number, iy: number) => number,
  ages: Map<number, number>,
  dt: number,
  heightUm: number,
): BiofilmPatch[] {
  const bins = new Map<number, PatchCell[]>();
  for (const c of cells) {
    if (!c.attached) continue;
    const key = c.ix + c.iy * 4096;
    const list = bins.get(key);
    if (list) list.push(c);
    else bins.set(key, [c]);
  }
  const patches: BiofilmPatch[] = [];
  const live = new Set<number>();
  for (const [key, list] of bins) {
    if (list.length < 3) continue;
    live.add(key);
    const lines = new Set<number>();
    let biomass = 0;
    let z = 0;
    for (const c of list) {
      lines.add(c.lineage);
      biomass += c.biomass;
      z += c.z;
    }
    const ix = key % 4096;
    const iy = Math.floor(key / 4096);
    const eps = epsAt(ix, iy);
    const thickness = Math.min(1, list.length / 10 + eps * 4);
    const age = (ages.get(key) ?? 0) + dt;
    ages.set(key, age);
    patches.push({
      ix,
      iy,
      cells: list.length,
      lineages: lines.size,
      biomass,
      eps,
      thickness,
      depth: filmDepth(z / list.length, heightUm, thickness),
      age,
    });
  }
  for (const key of ages.keys()) if (!live.has(key)) ages.delete(key);
  return patches;
}

/**
 * Gel slows diffusion. A local thin spot in a thick neighborhood is a channel:
 * the architecture is here, the water is not painted in by hand.
 */
export function matrixResistance(eps: ScalarField): Float64Array {
  const { nx, ny, nz, values } = eps;
  const out = new Float64Array(values.length);
  const at = (i: number, j: number, k: number) => values[i + nx * (j + ny * k)] ?? 0;
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const e = at(i, j, k);
        let n = 0;
        let s = 0;
        if (i > 0) {
          s += at(i - 1, j, k);
          n++;
        }
        if (i + 1 < nx) {
          s += at(i + 1, j, k);
          n++;
        }
        if (j > 0) {
          s += at(i, j - 1, k);
          n++;
        }
        if (j + 1 < ny) {
          s += at(i, j + 1, k);
          n++;
        }
        const around = n > 0 ? s / n : e;
        const gel = e / (e + 0.004);
        const channel = around > 0.008 && e < around * 0.45 ? 0.62 : 0;
        out[i + nx * (j + ny * k)] = Math.max(0, gel * 0.78 * (1 - channel));
      }
    }
  }
  return out;
}

/** Matrix carbon moves into DOC. It is not deleted. */
export function erodeMatrix(eps: ScalarField, doc: ScalarField, keep: number) {
  const before = eps.mean();
  const k = Math.max(0, Math.min(1, keep));
  eps.scale(k);
  const lost = before - eps.mean();
  if (lost > 0) doc.shiftMean(lost);
  return lost;
}

/** A sheltered cheater sticks better in existing glue and still pays no signal. */
export function matrixShelter(cheater: boolean, eps: number, producersNearby: number): number {
  if (eps <= 0 || producersNearby <= 0) return 0;
  const glue = Math.min(1, eps * 12);
  return cheater ? glue * 0.8 : glue * 0.35;
}
