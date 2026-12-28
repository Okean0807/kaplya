import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { COLOR, tangle } from "./organelles.ts";
import { place, sectors, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, foldedPath, outline, rimGeometry, sheetGeometry, shellGeometry, type Body } from "./shape.ts";

/** Parts that every complex cell of the X-ray shares. */

export type Round = { x: number; z: number; r: number };
export const segments = (plan: CellPlan) => ({ seg: plan.detail < 0.5 ? 64 : 120, small: plan.detail < 0.5 ? 28 : 48 });
export const spotOf = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);

/** What the armour gene looks like: a wall of an alga, or the thin dense film of a cell that must bend. */
export type Cover = "wall" | "film" | null;

/** Slime, as much as the model gives; the cover; the two leaflets of the membrane; the plasm. */
export function envelope(shop: Workshop, body: Body, seg: number, cover: Cover) {
  const middle = [new THREE.Vector3(-0.2, 0, 0), new THREE.Vector3(0.2, 0, 0)];
  shop.part = "slime";
  shop.mesh(shellGeometry(body, -0.13, seg), { color: COLOR.slime, opacity: 0.34, rim: 0.5, channel: "slime" });
  shop.mesh(rimGeometry(body, -0.13, 0, -0.01, seg), { color: COLOR.slime, opacity: 0.45, rim: 0, channel: "slime" });
  shop.zone(outline(body, -0.075), 0.055, { closed: true, outer: true });
  if (cover === "wall") {
    shop.part = "wall";
    shop.zone(outline(body, -0.018), 0.018, { closed: true, outer: true });
    shop.mesh(shellGeometry(body, -0.035, seg), { color: COLOR.wall, rough: 0.8 });
    shop.mesh(rimGeometry(body, -0.035, 0, 0, seg), { color: COLOR.wall, glow: 0.15 });
  }
  if (cover === "film") {
    shop.part = "pellicle";
    shop.zone(outline(body, -0.007), 0.012, { closed: true, outer: true });
    shop.mesh(shellGeometry(body, -0.012, seg), { color: COLOR.film, rough: 0.5, rim: 0.5 });
    shop.mesh(rimGeometry(body, -0.012, 0, 0.005, seg), { color: COLOR.film, glow: 0.25 });
  }
  shop.part = "membrane";
  shop.zone(outline(body, 0.017), 0.022, { closed: true });
  shop.zone(middle, 0.95, { outer: true });
  shop.mesh(shellGeometry(body, 0, seg), { color: COLOR.membrane, rim: 0.6 });
  shop.mesh(shellGeometry(body, 0.034, seg), { color: COLOR.membraneDark, rim: 0.15 });
  shop.mesh(rimGeometry(body, 0, 0.013, 0.004, seg), { color: COLOR.membraneLight, glow: 0.3 });
  shop.mesh(rimGeometry(body, 0.013, 0.021, 0.002, seg), { color: COLOR.membraneDark });
  shop.mesh(rimGeometry(body, 0.021, 0.034, 0.004, seg), { color: COLOR.membraneLight, glow: 0.3 });
  shop.part = "plasm";
  shop.zone(middle, 0.78, { flat: true });
  shop.mesh(discGeometry(body, 0.034, -0.06, seg), { color: COLOR.plasm, opacity: 0.42, rim: 0, glow: 0.1 });
}

/** Nucleus, opened a little above the section plane. */
export function nucleus(shop: Workshop, at: Round, s: number, small: number): { dna: THREE.Vector3[]; gates: THREE.Vector3[] } {
  shop.part = "nucleus";
  shop.zone([new THREE.Vector3(at.x, 0, at.z)], at.r);
  const seat = new THREE.Group();
  seat.position.set(at.x, 0.03, at.z);
  shop.group.add(seat);
  const nb: Body = { x: at.r, y: at.r * 0.92, z: at.r * 0.94, rod: 0, uneven: 0.02, seed: 3 };
  shop.zone(outline(nb, 0.012).map((p) => p.add(seat.position)), 0.02, { closed: true });
  shop.mesh(shellGeometry(nb, 0, small * 2), { color: COLOR.nucleus, rim: 0.5 }, seat);
  shop.mesh(rimGeometry(nb, 0, 0.01, 0.004, small * 2), { color: COLOR.nucleusLight, glow: 0.3 }, seat);
  shop.mesh(rimGeometry(nb, 0.01, 0.02, 0.001, small * 2), { color: 0x3a2f86 }, seat);
  shop.mesh(rimGeometry(nb, 0.02, 0.03, 0.004, small * 2), { color: COLOR.nucleusLight, glow: 0.3 }, seat);
  shop.mesh(discGeometry(nb, 0.03, -0.07, small * 2), { color: 0x44399c, glow: 0.12, rough: 0.8 }, seat);
  const pores: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 0, 1);
  const v = new THREE.Vector3();
  for (let i = 0; i < 26; i++) {
    const a = (i / 13) * Math.PI * 2 + (i >= 13 ? 0.24 : 0);
    const dy = i >= 13 ? -0.55 : -0.2;
    v.set(Math.cos(a) * Math.sqrt(1 - dy * dy), dy, Math.sin(a) * Math.sqrt(1 - dy * dy));
    const q = new THREE.Quaternion().setFromUnitVectors(up, v);
    pores.push(new THREE.Matrix4().compose(bodyPoint(nb, v.x, v.y, v.z, -0.002), q, new THREE.Vector3(1, 1, 1)));
  }
  shop.many(new THREE.TorusGeometry(0.017, 0.007, 8, 14), { color: COLOR.nucleusLight, glow: 0.15 }, pores, seat);
  const dna: THREE.Vector3[] = [];
  const k = at.r / 0.3;
  for (let c = 0; c < 5; c++) {
    shop.startPiece("chromatin", c);
    const pts = tangle(s + c * 11, 17, 0.12 * k, 0.03, 0.115 * k);
    const a = (c / 5) * Math.PI * 2;
    pts.forEach((p) => p.add(v.set(Math.cos(a) * 0.12 * k, -0.025, Math.sin(a) * 0.11 * k)));
    shop.tube(pts, 0.0085, { color: [COLOR.chromatin, 0x8fb4ff, 0xd79cff, 0x9f8cf5, 0xa9c9ff][c]!, glow: 0.18 }, seat, false, 9);
    dna.push(...pts.map((p) => p.clone().add(seat.position)));
    shop.zone(dna.slice(-pts.length), 0.022);
  }
  shop.part = "nucleolus";
  shop.zone([new THREE.Vector3(at.x + 0.05 * k, 0.02, at.z - 0.04 * k)], 0.075 * k, { rank: 0.01 });
  shop.mesh(new THREE.SphereGeometry(0.075 * k, 24, 18), { color: COLOR.nucleolus, rim: 0.4, rough: 0.7 }, seat).position.set(0.05 * k, -0.02, -0.04 * k);
  return { dna, gates: pores.slice(0, 13).map((m) => spotOf(m).add(seat.position)) };
}

/** Rough endoplasmic reticulum: one folded sheet around the nucleus. Returns the places of the ribosomes on it; `ribosomes` draws them. */
export function reticulum(shop: Workshop, at: Round, plan: CellPlan, folds = 5, arc: readonly [number, number] = [-1.15, 1.25]): THREE.Matrix4[] {
  const s = plan.seed;
  const [from, to] = arc;
  const path = foldedPath(folds, 20, (f, u) => {
    const a = from + (to - from) * u;
    const r = at.r + 0.062 + f * 0.05 + 0.011 * Math.sin(a * 9 + f * 1.3 + s);
    return { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r * 0.97 };
  });
  shop.part = "reticulum";
  shop.zone(path.filter((_, i) => i % 6 === 0).map((p) => new THREE.Vector3(p.x, 0, p.z)), 0.03);
  const er = sheetGeometry(path, 0.02, -0.2, 0.015);
  shop.mesh(er.sides, { color: COLOR.er, rim: 0.25 });
  shop.mesh(er.edge, { color: COLOR.erLight, glow: 0.22 });
  const step = plan.detail < 0.5 ? 5 : 2;
  const onSheet: THREE.Matrix4[] = [];
  for (let i = 2; i < path.length - 2; i += step) {
    const p = path[i]!;
    const n = path[i + 1]!;
    const len = Math.hypot(n.x - p.x, n.z - p.z) || 1;
    const side = i % (step * 2) === 0 ? 0.015 : -0.015;
    onSheet.push(place(p.x - ((n.z - p.z) / len) * side, 0.012 - hash01(i) * 0.05, p.z + ((n.x - p.x) / len) * side));
  }
  return onSheet;
}

/** The ribosomes are too small and too many to be taken out singly: they go by groups, equal sectors of the cell. */
export const RIBOSOME_GROUPS = 6;
/** Draws ribosomes by groups. `flat` is the width of the cell as a share of its length, so that the groups of a long cell are alike. */
export function ribosomeGroups(shop: Workshop, sets: readonly { places: readonly THREE.Matrix4[]; size: number; glow: number }[], flat: number): THREE.Vector3[] {
  const group = (m: THREE.Matrix4) => Math.min(RIBOSOME_GROUPS - 1, Math.floor((Math.atan2(m.elements[14]! / flat, m.elements[12]!) / (Math.PI * 2) + 0.5) * RIBOSOME_GROUPS));
  for (let k = 0; k < RIBOSOME_GROUPS; k++) {
    shop.startPiece("ribosomes", k);
    for (const { places, size, glow } of sets) {
      const own = places.filter((m) => group(m) === k);
      for (const m of own) {
        shop.zone([spotOf(m)], 0.013, { exact: true });
        if (!shop.absent) shop.makers.push(spotOf(m));
      }
      shop.many(new THREE.SphereGeometry(size, 8, 6), { color: COLOR.ribosome, glow, channel: "ribosome" }, own);
    }
  }
  shop.part = undefined;
  return sets.flatMap((s) => s.places.map(spotOf));
}

/** Free ribosomes everywhere except `away`, and those on the sheet. */
export function ribosomes(shop: Workshop, body: Body, plan: CellPlan, away: readonly Round[], onSheet: readonly THREE.Matrix4[]): THREE.Vector3[] {
  const s = plan.seed;
  const v = new THREE.Vector3();
  const free: THREE.Matrix4[] = [];
  for (let i = 0; free.length < 260 * plan.detail && i < 1200; i++) {
    const a = hash01(s * 3 + i) * Math.PI * 2;
    const r = Math.sqrt(hash01(s * 23 + i * 7)) * 0.93;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.05, v).multiplyScalar(r);
    if (away.some((p) => Math.hypot(v.x - p.x, v.z - p.z) < p.r + 0.04)) continue;
    free.push(place(v.x, -0.05 + hash01(i * 11) * 0.05, v.z, 0.8 + hash01(i) * 0.4));
  }
  return ribosomeGroups(shop, [{ places: onSheet, size: 0.0085, glow: 0.15 }, { places: free, size: 0.0075, glow: 0.12 }], body.z / body.x);
}

export function skeleton(shop: Workshop, body: Body, plan: CellPlan, centre: THREE.Vector3) {
  const s = plan.seed;
  const threads = Array.from({ length: Math.round(16 * plan.detail) }, (_, i) => {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const end = bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.06).setY(-0.1);
    const mid = centre.clone().lerp(end, 0.5).add(new THREE.Vector3((hash01(i + s) - 0.5) * 0.12, -0.05, (hash01(i * 3 + s) - 0.5) * 0.12));
    return [centre, mid, end];
  });
  sectors(threads, (t) => t[2]!).forEach((group, k) => {
    shop.startPiece("skeleton", k);
    for (const t of group) {
      shop.zone(t, 0.01, { exact: true });
      shop.tube(t, 0.0035, { color: COLOR.fibre, opacity: 0.55, rim: 0.2 }, undefined, false, 8);
    }
  });
  shop.part = undefined;
}

/** Contractile vacuole with its canals. It fills slowly and is emptied at once; the canals swell in between. */
export function waterPump(shop: Workshop, at: Round, turn: number): (phase: number) => void {
  shop.startPiece("contractile");
  const c = new THREE.Vector3(at.x, 0, at.z);
  shop.zone([c], at.r * 1.25);
  const paint = { color: 0xbdeaff, opacity: 0.5, rim: 0.9, rough: 0.12, glow: 0.1 };
  const bag = shop.mesh(new THREE.SphereGeometry(at.r, 28, 20), paint);
  bag.position.copy(c);
  const drop = new THREE.SphereGeometry(1, 14, 10);
  const rays = 7;
  const canals = shop.many(drop, paint, Array.from({ length: rays }, () => new THREE.Matrix4()))!;
  canals.frustumCulled = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  return (phase) => {
    const u = (((phase + turn) % 1) + 1) % 1;
    const full = u < 0.85 ? u / 0.85 : 1 - (u - 0.85) / 0.15;
    bag.scale.setScalar(0.35 + 0.65 * full);
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + turn * 5;
      const wide = at.r * (0.24 - 0.12 * full);
      const d = at.r * 1.25;
      canals.setMatrixAt(i, m.compose(new THREE.Vector3(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d), q.setFromAxisAngle(up, -a), new THREE.Vector3(at.r * 0.55, wide, wide)));
    }
    canals.instanceMatrix.needsUpdate = true;
  };
}
