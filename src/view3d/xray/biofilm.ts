import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { COLOR, tangle } from "./organelles.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";

/** Most neighbours that the film can show. */
export const MATES = 6;

/**
 * The common slime of cells that sit on the glass: a jelly around the opened cell, threads in it and simple outlines of
 * the neighbours. Returns the way to show as many neighbours as the model has, up to `MATES`.
 */
export function buildBiofilm(shop: Workshop, plan: CellPlan): (mates: number) => void {
  const s = plan.seed;
  const zone = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * 1.5, -0.25, Math.sin(a) * 1.3);
  });
  shop.part = "biofilm";
  shop.zone(zone, 0.2, { closed: true, outer: true });
  const bed = new THREE.SphereGeometry(1, plan.detail < 0.5 ? 36 : 56, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const p = bed.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.07 * Math.sin(a * 3 + s) + 0.05 * Math.sin(a * 7 + s * 2);
    // flat below: the film lies on the glass
    p.setXYZ(i, p.getX(i) * 1.78 * k, Math.max(-0.55, p.getY(i) * 0.95) - 0.12, p.getZ(i) * 1.55 * k);
  }
  bed.computeVertexNormals();
  shop.mesh(bed, { color: 0xc7d9a0, opacity: 0.17, rim: 0.55, rough: 0.2 });
  for (let i = 0; i < Math.round(14 * plan.detail) + 4; i++) {
    const a = (i / 18) * Math.PI * 2 + hash01(s + i);
    const mid = new THREE.Vector3(Math.cos(a) * 1.38, -0.3, Math.sin(a) * 1.18);
    const pts = tangle(s + i * 5, 6, 0.26, 0.1, 0.26).map((q) => q.add(mid));
    shop.tube(pts, 0.006, { color: i % 3 ? 0xe6f2c4 : COLOR.dna, opacity: 0.65, glow: 0.15 }, undefined, false, 5);
  }
  shop.part = "mates";
  const spots = Array.from({ length: MATES }, (_, i) => {
    const a = (i / MATES) * Math.PI * 2 + 0.5 + (hash01(s + i) - 0.5) * 0.3;
    return { at: new THREE.Vector3(Math.cos(a) * 1.5, -0.32, Math.sin(a) * 1.28), turn: a + 1.4 + hash01(i + s) * 0.6 };
  });
  for (const q of spots) shop.zone([q.at], 0.17, { outer: true });
  const mates = shop.many(
    new THREE.CapsuleGeometry(0.1, 0.2, 6, 16).rotateZ(Math.PI / 2),
    { color: COLOR.wall, rim: 0.7, opacity: 0.8 },
    spots.map((q) => new THREE.Matrix4().makeRotationY(q.turn).setPosition(q.at)),
  )!;
  shop.part = undefined;
  return (n) => {
    mates.count = Math.min(MATES, n);
  };
}
