import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { sectors, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, type Body } from "./shape.ts";

const up = new THREE.Vector3(0, 1, 0);
const outOf = (b: Body, x: number, y: number, z: number) => bodyPoint(b, x, y, z, -0.05).sub(bodyPoint(b, x, y, z, 0)).normalize();

/** Hooks of a parasite: thick stalks with a bent claw, most of them in front. */
export function hooks(shop: Workshop, b: Body, plan: CellPlan) {
  const claw = new THREE.CatmullRomCurve3([
    [0, 0, 0],
    [0, 0.09, 0],
    [0.012, 0.15, 0],
    [0.055, 0.175, 0],
    [0.085, 0.14, 0],
    [0.075, 0.105, 0],
  ].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const places: { at: THREE.Matrix4; tap: THREE.Vector3[] }[] = [];
  const put = (x: number, y: number, z: number, size: number, i: number) => {
    const root = bodyPoint(b, x, y, z, 0.01);
    const out = outOf(b, x, y, z);
    const turn = new THREE.Quaternion().setFromUnitVectors(up, out).multiply(new THREE.Quaternion().setFromAxisAngle(up, i * 2.4));
    places.push({ at: new THREE.Matrix4().compose(root, turn, new THREE.Vector3(size, size, size)), tap: [root.clone().addScaledVector(out, 0.03), root.clone().addScaledVector(out, 0.16 * size)] });
  };
  for (let i = 0; i < 11; i++) {
    const a = (i / 10 - 0.5) * 2.5;
    put(Math.cos(a), 0, Math.sin(a), 1.25, i);
  }
  for (let i = 0; i < Math.round(26 * plan.detail); i++) {
    const y = -0.15 - hash01(plan.seed + i) * 0.75;
    const a = (hash01(plan.seed * 3 + i) - 0.5) * 4.6;
    const c = Math.sqrt(1 - y * y);
    put(Math.cos(a) * c, y, Math.sin(a) * c, 0.9, i);
  }
  sectors(places, (p) => p.tap[0]!, b.z / b.x).forEach((group, k) => {
    shop.startPiece("hooks", k);
    for (const p of group) shop.zone(p.tap, 0.045, { outer: true, rank: 0.03 });
    shop.many(new THREE.TubeGeometry(claw, 14, 0.0115, 7), { color: 0xff9a4d, glow: 0.18, rim: 0.5 }, group.map((p) => p.at));
  });
  shop.part = undefined;
}

/** Enzymes that a scavenger lets out: dead matter is dissolved outside the cell. */
export function enzymes(shop: Workshop, b: Body, plan: CellPlan) {
  const drops: { at: THREE.Matrix4; tap: THREE.Vector3 }[] = [];
  for (let i = 0; i < Math.round(80 * plan.detail) + 20; i++) {
    const a = i * 2.39996;
    const p = bodyPoint(b, Math.cos(a), 0, Math.sin(a), -0.17 - hash01(plan.seed + i) * 0.16);
    const size = 0.7 + hash01(i * 3) * 0.8;
    drops.push({ at: new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(i, i * 2, 0)).scale(new THREE.Vector3(size, size, size)).setPosition(p.x, (hash01(i * 5) - 0.6) * 0.16, p.z), tap: p });
  }
  sectors(drops, (d) => d.tap, b.z / b.x).forEach((group, k) => {
    shop.startPiece("enzymes", k);
    for (const d of group) shop.zone([d.tap], 0.035, { outer: true });
    shop.many(new THREE.IcosahedronGeometry(0.0155, 0), { color: 0xc99bff, glow: 0.25, flat: true }, group.map((d) => d.at));
  });
  shop.part = undefined;
}

/** Protein boxes where a cyanobacterium keeps carbon dioxide for photosynthesis. */
export function carboxysomes(shop: Workshop, seed: number, dna: readonly [number, number]) {
  const at = [
    [-0.85, 0.5],
    [0.1, 1.15],
    [0.95, -0.4],
    [-0.2, -1.2],
  ].map(([x, z], i) => new THREE.Vector3(x! * dna[0], 0.02, z! * dna[1] + (hash01(seed + i) - 0.5) * 0.03));
  at.forEach((p, i) => {
    shop.startPiece("carboxysome", i);
    shop.zone([p], 0.05, { rank: 0.017 });
    shop.many(new THREE.IcosahedronGeometry(0.052, 0), { color: 0x8fd6ff, flat: true, rim: 0.5, glow: 0.12 }, [new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(i, i * 1.7, 0.4)).setPosition(p)]);
  });
  shop.part = undefined;
}
