import * as THREE from "three";
import type { CellPlan } from "./plan.ts";
import type { Workshop } from "./paint.ts";
import { outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";

/** A resting cell is smaller: it gave its water away. */
const SHRUNK = 0.7;
/** The lid of the armour, radians around the end of the cell. */
const LID = 0.55;
const C = { wall: 0xb8925a, light: 0xf0d8a4, dark: 0x6b4f2c, inner: 0xd8cfae };

/**
 * Puts the finished cell into the armour of a cyst. Returns the way to open it: at 0 the armour is closed,
 * at 1 the lid is off.
 */
export function wrapCyst(shop: Workshop, plan: CellPlan): (open: number) => void {
  const cell = new THREE.Group();
  cell.add(...shop.group.children);
  cell.scale.setScalar(SHRUNK);
  shop.group.add(cell);
  for (let i = 0; i < shop.zones.length; i++) {
    const z = shop.zones[i]!;
    shop.zones[i] = { ...z, points: z.points.map((p) => p.clone().multiplyScalar(SHRUNK)), r: z.r * SHRUNK, ...(z.rank != null ? { rank: z.rank * SHRUNK } : {}) };
  }

  const seg = plan.detail < 0.5 ? 56 : 96;
  const b: Body = plan.domain === "prokaryote" ? { x: 0.98, y: 0.6, z: 0.6, rod: 0, uneven: 0.02, seed: plan.seed % 7 } : { x: 0.98, y: 0.74, z: 0.86, rod: 0, uneven: 0.025, seed: plan.seed % 7 };
  shop.part = "cystWall";
  shop.zone(outline(b, 0.07), 0.075, { closed: true, outer: true });
  shop.zone([new THREE.Vector3(-0.15, 0, 0), new THREE.Vector3(0.15, 0, 0)], 1, { outer: true });
  const armour = (parent: THREE.Object3D, arc: readonly [number, number]) => {
    shop.mesh(shellGeometry(b, 0, seg, 0, arc), { color: C.wall, rough: 0.75, rim: 0.3 }, parent);
    shop.mesh(shellGeometry(b, 0.13, seg, 0, arc), { color: C.dark, rough: 0.8, rim: 0.1 }, parent);
    for (const [from, to, color, glow] of [
      [0, 0.02, C.light, 0.2],
      [0.02, 0.06, C.wall, 0.08],
      [0.06, 0.07, C.dark, 0.02],
      [0.07, 0.12, C.inner, 0.1],
      [0.12, 0.13, C.dark, 0.02],
    ] as const) shop.mesh(rimGeometry(b, from, to, 0.002, seg, arc), { color, glow, rough: 0.7 }, parent);
  };
  armour(shop.group, [LID, Math.PI * 2 - LID]);
  const lid = new THREE.Group();
  shop.group.add(lid);
  armour(lid, [-LID, LID]);
  shop.part = undefined;
  // the lid turns away about its corner
  const hinge = new THREE.Vector3(Math.cos(LID) * b.x, 0, -Math.sin(LID) * b.z);
  return (open) => {
    const a = open * 1.1;
    lid.rotation.y = a;
    lid.position.copy(hinge).sub(hinge.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a));
  };
}
