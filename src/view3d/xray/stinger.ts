import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, nucleus, reticulum, ribosomes, segments, skeleton } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { chloroplast, golgi, mitochondrion, peroxisome, vacuole, type Spot } from "./organelles.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, type Body } from "./shape.ts";

const NUC = { x: 0, z: -0.05, r: 0.22 };

/** A cell armed with poison: a ring of capsules under the surface, each with a coiled thread; some have fired. */
export function buildStinger(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg, small } = segments(plan);
  const s = plan.seed;
  const body: Body = { x: 0.86, y: 0.56, z: 0.8, rod: 0, uneven: 0.025, seed: s % 17 };
  envelope(shop, body, seg, plan.wall ? "film" : null);

  const n = 22;
  const up = new THREE.Vector3(0, 1, 0);
  // one draw for each capsule's shell, so that it can be lit alone; threads and lids of those that are left go together
  const coils: THREE.Matrix4[] = [];
  const lids: THREE.Matrix4[] = [];
  for (let i = 0; i < n; i++) {
    shop.startPiece("stingers", i);
    const a = ((i + (hash01(s + i) - 0.5) * 0.3) / n) * Math.PI * 2;
    const rim = bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.05);
    const out = bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0).sub(rim).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(up, out);
    const mid = rim.clone().addScaledVector(out, -0.075).setY(0.005);
    const shell = new THREE.Matrix4().compose(mid, turn, new THREE.Vector3(1, 1.75, 1));
    const lid = new THREE.Matrix4().compose(rim.clone().setY(0.005), turn, new THREE.Vector3(1, 1, 1));
    shop.zone([mid.clone().addScaledVector(out, -0.04), rim], 0.045);
    const fired = !plan.cyst && i % 5 === 1;
    if (fired) {
      const side = new THREE.Vector3(-out.z, 0, out.x);
      const far = Array.from({ length: 9 }, (_, k) => rim.clone().addScaledVector(out, k * 0.05).addScaledVector(side, Math.sin(k * 1.3 + i) * 0.025 * Math.min(1, k / 3)));
      shop.zone(far, 0.03, { outer: true });
      shop.tube(far, 0.0065, { color: 0xffb0e6, glow: 0.3 }, undefined, false, 4);
    } else if (!shop.absent) for (let k = 0; k < 5; k++) coils.push(new THREE.Matrix4().compose(mid.clone().addScaledVector(out, -0.04 + k * 0.02), turn, new THREE.Vector3(1, 1, 1)));
    if (!shop.absent) lids.push(lid);
    shop.many(new THREE.SphereGeometry(0.043, 16, 12), { color: 0xc77be0, opacity: 0.42, rim: 0.9, rough: 0.15 }, [shell]);
  }
  shop.part = "stingers";
  shop.many(new THREE.TorusGeometry(0.024, 0.0055, 5, 14).rotateX(Math.PI / 2), { color: 0xffb0e6, glow: 0.3 }, coils);
  shop.many(new THREE.ConeGeometry(0.018, 0.035, 10), { color: 0xffe08a, glow: 0.2 }, lids);

  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan, 3, [-0.7, 1.3]);
  golgi(shop, { x: -0.34, z: 0.22, turn: -0.9, size: 0.8 }, s, plan.detail);
  const power: Spot[] = [
    { x: 0.5, z: -0.12, turn: 1.4, size: 0.7 },
    { x: 0.2, z: -0.45, turn: 0.2, size: 0.7 },
    { x: -0.44, z: -0.16, turn: 1.5, size: 0.7 },
    { x: -0.02, z: 0.5, turn: 0, size: 0.7 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  if (plan.green) chloroplast(shop, { x: 0.36, y: 0.02, z: 0.36, turn: 0.8, size: 0.7 }, s, small);
  else vacuole(shop, { x: 0.38, y: 0.01, z: 0.38, size: 0.8 }, s);
  vacuole(shop, { x: -0.24, y: 0.01, z: -0.43, size: 0.9 }, s + 3);
  for (const p of [{ x: -0.5, z: 0.12 }, { x: 0.02, z: 0.32 }]) peroxisome(shop, { ...p, y: 0.01, size: 0.75 });
  const all = ribosomes(shop, { ...body, x: body.x - 0.14, y: body.y, z: body.z - 0.14 }, plan, [NUC], onSheet);
  skeleton(shop, body, plan, new THREE.Vector3(0.05, -0.06, 0.2));
  shop.part = undefined;
  return { ...core, ribosomes: all, power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)), rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out) };
}
