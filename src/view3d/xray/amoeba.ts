import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, nucleus, reticulum, ribosomes, segments, skeleton, waterPump } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { chloroplast, COLOR, golgi, mitochondrion, peroxisome, vacuole, type Spot } from "./organelles.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";

const NUC = { x: -0.2, z: -0.08, r: 0.2 };
const FREE = [
  { a: -0.28, wide: 0.27, grow: 0.72, blunt: true },
  { a: 0.52, wide: 0.21, grow: 0.46, blunt: true },
  { a: 1.42, wide: 0.27, grow: 0.24, blunt: true },
  { a: 2.45, wide: 0.23, grow: 0.5, blunt: true },
  { a: -2.35, wide: 0.3, grow: 0.22, blunt: true },
  { a: -1.2, wide: 0.22, grow: 0.58, blunt: true },
];
/** A shelled hunter waits in its house and puts the feet out through the mouth of it. */
const HOUSED = [
  { a: -0.44, wide: 0.17, grow: 0.62 },
  { a: 0, wide: 0.15, grow: 0.8 },
  { a: 0.44, wide: 0.17, grow: 0.58 },
];
const DOOR = 0.82;

export function buildAmoeba(shop: Workshop, plan: CellPlan): Anatomy {
  const { small } = segments(plan);
  const seg = plan.detail < 0.5 ? 110 : 200;
  const s = plan.seed;
  const housed = plan.kind === "shelled";
  // at rest the feet are drawn in
  const arms = plan.cyst ? [] : (housed ? HOUSED : FREE).map((m, i) => ({ ...m, a: m.a + (hash01(s + i) - 0.5) * 0.16, grow: m.grow * (0.85 + hash01(s * 3 + i) * 0.3) }));
  const body: Body = { x: 0.72, y: 0.46, z: 0.66, rod: 0, uneven: 0.03, seed: s % 17, arms };
  envelope(shop, body, seg, plan.wall && !housed ? "film" : null);

  if (housed) {
    // the house: thick, glued of grains, open in front
    shop.part = "wall";
    const b: Body = { x: 0.84, y: 0.62, z: 0.8, rod: 0, uneven: 0.02, seed: 4 };
    const arc = [DOOR, Math.PI * 2 - DOOR] as const;
    shop.zone(outline(b, 0.04).filter((p) => p.x < Math.cos(DOOR) * b.x), 0.05, { outer: true });
    shop.mesh(shellGeometry(b, 0, 96, 0, arc), { color: COLOR.wall, rough: 0.85 });
    shop.mesh(shellGeometry(b, 0.08, 96, 0, arc), { color: 0x55633a, rough: 0.9 });
    shop.mesh(rimGeometry(b, 0, 0.08, 0.002, 96, arc), { color: COLOR.wall, glow: 0.18, rough: 0.8 });
    const grains: THREE.Matrix4[] = [];
    const n = Math.round(260 * plan.detail);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const y = -(i + 0.5) / n;
      const a = i * 2.39996;
      const w = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      if (w < DOOR) continue;
      const c = Math.sqrt(1 - y * y);
      bodyPoint(b, Math.cos(a) * c, y, Math.sin(a) * c, 0, v);
      const size = 0.7 + hash01(i * 7) * 0.8;
      grains.push(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(i, i * 2, i * 3)).scale(new THREE.Vector3(size, size * 0.6, size)).setPosition(v));
    }
    shop.many(new THREE.DodecahedronGeometry(0.045, 0), { color: 0xc4b184, flat: true, rough: 0.9 }, grains);
  }

  // clear plasm and bundles of threads push the feet forward
  for (const m of arms) {
    const at = (inset: number, turn = 0) => bodyPoint(body, Math.cos(m.a + turn), 0, Math.sin(m.a + turn), inset);
    const tip = at(0.04);
    shop.startPiece("pseudopods");
    shop.zone([at(0.34), at(0.13)], 0.1, { outer: true });
    const cap = shop.mesh(new THREE.SphereGeometry(1, 20, 14), { color: 0xd8f6f2, opacity: 0.3, rim: 0.6 });
    cap.position.copy(tip).multiplyScalar(0.9).setY(-0.02);
    cap.rotation.y = -Math.atan2(tip.z, tip.x);
    cap.scale.set(0.12, 0.04, 0.07);
    for (let k = -2; k <= 2; k++) {
      const end = at(0.09, k * 0.045);
      const root = tip.clone().multiplyScalar(0.5).add(new THREE.Vector3(-tip.z, 0, tip.x).multiplyScalar(k * 0.035));
      shop.tube([root, root.clone().lerp(end, 0.5), end].map((p) => p.setY(-0.015)), 0.0042, { color: 0xc8fff0, glow: 0.25, opacity: 0.8 }, undefined, false, 6);
    }
  }

  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan, 3, [-0.9, 1.0]);
  golgi(shop, { x: 0.1, z: 0.4, turn: 0.6, size: 0.75 }, s, plan.detail);
  const power: Spot[] = [
    { x: 0.42, z: -0.12, turn: 0.4, size: 0.75 },
    { x: -0.5, z: 0.16, turn: 1.2, size: 0.75 },
    { x: 0.1, z: -0.42, turn: -0.2, size: 0.75 },
    { x: -0.18, z: 0.42, turn: 0.2, size: 0.75 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  if (plan.green) chloroplast(shop, { x: -0.42, y: 0.02, z: -0.32, turn: 0.8, size: 0.7 }, s, small);
  // prey in its bubbles, at different stages
  for (const [x, z, size] of [
    [0.44, 0.17, 1.05],
    [0.24, -0.27, 0.75],
    [-0.36, 0.33, 0.6],
  ] as const) vacuole(shop, { x, y: 0.01, z, size }, s + Math.round(x * 50));
  peroxisome(shop, { x: -0.56, y: 0.01, z: -0.08, size: 0.8 });
  peroxisome(shop, { x: 0.28, y: 0.01, z: 0.33, size: 0.8 });
  const pump = waterPump(shop, { x: -0.18, z: -0.42, r: 0.085 }, 0);
  const all = ribosomes(shop, body, plan, [NUC], onSheet);
  skeleton(shop, body, plan, new THREE.Vector3(0.08, -0.05, 0.04));
  shop.part = undefined;
  return { ...core, ribosomes: all, power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)), rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out), pump };
}
