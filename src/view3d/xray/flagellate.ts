import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, nucleus, reticulum, ribosomes, segments, skeleton, waterPump } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { chloroplast, COLOR, golgi, mitochondrion, peroxisome, vacuole, type Spot } from "./organelles.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, type Body } from "./shape.ts";

const NUC = { x: 0.2, z: -0.06, r: 0.25 };

/** A grazer: a drop-shaped swimmer with two flagella, full of food bubbles. A green one has chloroplasts as well. */
export function buildFlagellate(shop: Workshop, plan: CellPlan): Anatomy {
  const { small } = segments(plan);
  const seg = plan.detail < 0.5 ? 72 : 130;
  const s = plan.seed;
  const body: Body = { x: 0.92, y: 0.52, z: 0.62, rod: 0, uneven: 0.02, seed: s % 17, arms: [{ a: 0, wide: 0.45, grow: 0.1 }, { a: 0.62, wide: 0.22, grow: -0.12 }, { a: Math.PI, wide: 0.6, grow: -0.06 }] };
  envelope(shop, body, seg, plan.wall ? "film" : null);

  // at rest the flagella are drawn in
  if (!plan.cyst) {
    const front = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(0.97 + i * 0.055, -0.03, i * i * 0.0035));
    const rear = Array.from({ length: 18 }, (_, i) => new THREE.Vector3(-0.82 - i * 0.07, -0.05, 0.02));
    const roots = [new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.88, -0.02, 0), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(-0.78, -0.03, 0.02)];
    for (const [i, pts] of [front, rear].entries()) {
      shop.startPiece("flagellum", i);
      shop.zone(pts, 0.07, { outer: true });
      shop.tube(pts, 0.02, { color: COLOR.membrane, wave: 0.13, rim: 0.5 }, undefined, false, 6);
      shop.many(new THREE.CylinderGeometry(0.034, 0.034, 0.09, 14), { color: COLOR.golgiLight, glow: 0.12 }, [roots[i]!]);
    }
  }

  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan, 3, [1.9, 4.2]);
  golgi(shop, { x: 0.52, z: 0.22, turn: 0.9, size: 0.75 }, s, plan.detail);
  const jitter = (i: number) => (hash01(s * 5 + i) - 0.5) * 0.25;
  const power: Spot[] = [
    { x: 0.6, z: -0.2, turn: 0.75, size: 0.8 },
    { x: 0.14, z: 0.42, turn: 0.05, size: 0.8 },
    { x: -0.28, z: -0.42, turn: -0.1, size: 0.8 },
    { x: 0.18, z: -0.44, turn: 0.1, size: 0.8 },
    { x: -0.7, z: 0.1, turn: 1.4, size: 0.75 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02, turn: (p.turn ?? 0) + jitter(i) }, s + i, small));
  if (plan.green) for (const [i, p] of [{ x: -0.46, z: 0.36, turn: 0.3, size: 0.8 }, { x: -0.62, z: -0.24, turn: 0.75, size: 0.75 }].entries()) chloroplast(shop, { ...p, y: 0.02 }, s + i, small);
  // food from fresh to digested
  for (const [x, z, size] of (plan.green
    ? [
        [-0.42, 0.04, 1.05],
        [-0.14, 0.42, 0.65],
      ]
    : [
        [-0.42, 0.06, 1.15],
        [-0.5, 0.35, 0.85],
        [-0.55, -0.27, 0.8],
        [-0.14, 0.43, 0.6],
      ]) as [number, number, number][])
    vacuole(shop, { x, y: 0.01, z, size }, s + Math.round(x * 50));
  for (const p of [{ x: 0.4, z: -0.36 }, { x: -0.32, z: 0.26 }]) peroxisome(shop, { ...p, y: 0.01, size: 0.8 });
  const pump = waterPump(shop, { x: 0.72, z: 0.03, r: 0.06 }, 0);
  const all = ribosomes(shop, body, plan, [NUC], onSheet);
  skeleton(shop, body, plan, new THREE.Vector3(0.6, -0.05, 0.02));
  shop.part = undefined;
  return { ...core, ribosomes: all, power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)), rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out), pump };
}
