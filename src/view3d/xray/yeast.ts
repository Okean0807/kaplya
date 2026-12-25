import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, nucleus, reticulum, ribosomes, segments, skeleton } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { COLOR, golgi, mitochondrion, peroxisome, type Spot } from "./organelles.ts";
import { place, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";

const C = { wall: 0xd8b56a, wallLight: 0xfff0c4, wallDark: 0x94733a, scar: 0xffe2a0, vacuole: 0xa7d8f0 };
const NUC = { x: 0.12, z: -0.2, r: 0.19 };
const SAP = { x: -0.24, z: 0.12, r: 0.25 };
/** Where the bud sits and where the scars of the earlier ones are, angles around the cell. */
const BUD = -0.55;
const SCARS = [2.75, 0.75, -2.35, 1.55, -1.5, 2.15] as const;

/** A coat in two layers: a loose outer one and the firm one with chitin under it. */
function coat(shop: Workshop, b: Body, seg: number, k: number, parent?: THREE.Object3D) {
  shop.mesh(shellGeometry(b, -0.06 * k, seg), { color: C.wall, rough: 0.8, rim: 0.4 }, parent);
  shop.mesh(rimGeometry(b, -0.06 * k, -0.044 * k, 0.005, seg), { color: C.wallLight, glow: 0.25 }, parent);
  shop.mesh(rimGeometry(b, -0.044 * k, 0, 0.001, seg), { color: C.wall, glow: 0.12 }, parent);
  for (const y of [-0.033, -0.018]) shop.mesh(rimGeometry(b, y * k, y * k + 0.004, 0.004, seg), { color: C.wallDark }, parent);
}

/** Baker's yeast: a round cell in a chitin coat, a large bubble of stores, a bud on one side and scars of the earlier buds. */
export function buildYeast(shop: Workshop, plan: CellPlan): Anatomy {
  const { small } = segments(plan);
  const seg = plan.detail < 0.5 ? 64 : 110;
  const s = plan.seed;
  const body: Body = { x: 0.76, y: 0.64, z: 0.7, rod: 0, uneven: 0.012, seed: s % 11 };
  envelope(shop, body, seg, null);
  shop.part = "chitinWall";
  shop.zone(outline(body, -0.03), 0.032, { closed: true, outer: true });
  coat(shop, body, seg, 1);

  // collars left where the daughters broke away
  shop.part = "budScars";
  const up = new THREE.Vector3(0, 0, 1);
  const rings: THREE.Matrix4[] = [];
  for (const a of SCARS.slice(0, plan.scars ?? 1)) {
    const at = bodyPoint(body, Math.cos(a), -0.1, Math.sin(a), -0.066);
    const out = at.clone().sub(bodyPoint(body, Math.cos(a), -0.1, Math.sin(a), 0)).normalize();
    rings.push(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromUnitVectors(up, out), new THREE.Vector3(1, 1, 1)));
    shop.zone([at], 0.075, { outer: true, rank: 0.02 });
  }
  shop.many(new THREE.TorusGeometry(0.062, 0.018, 10, 26), { color: C.scar, rim: 0.5, glow: 0.15 }, rings);

  // at rest a yeast cell does not bud
  if (!plan.cyst) {
    shop.part = "bud";
    const b: Body = { x: 0.27, y: 0.24, z: 0.25, rod: 0, uneven: 0.01, seed: 3 };
    const seat = new THREE.Group();
    const out = bodyPoint(body, Math.cos(BUD), 0, Math.sin(BUD), 0);
    seat.position.copy(out).addScaledVector(out.clone().normalize(), 0.25).setY(0.004);
    shop.group.add(seat);
    shop.zone([seat.position.clone()], 0.29, { outer: true });
    coat(shop, b, small * 2, 0.6, seat);
    shop.mesh(rimGeometry(b, 0, 0.022, 0.003, small * 2), { color: COLOR.membraneLight, glow: 0.3 }, seat);
    shop.mesh(shellGeometry(b, 0.022, small * 2), { color: COLOR.membraneDark, rim: 0.15 }, seat);
    shop.mesh(discGeometry(b, 0.022, -0.05, small * 2), { color: COLOR.plasm, opacity: 0.5, rim: 0, glow: 0.1 }, seat);
    const bits = Array.from({ length: Math.round(46 * plan.detail) }, (_, i) => {
      const a = i * 2.39996;
      const r = Math.sqrt((i + 0.5) / 46 / Math.max(plan.detail, 0.1)) * 0.19;
      return place(Math.cos(a) * r, -0.03, Math.sin(a) * r, 0.9);
    });
    shop.many(new THREE.SphereGeometry(0.009, 8, 6), { color: COLOR.ribosome, glow: 0.12 }, bits, seat);
    // the open neck with its ring
    const neck = out.clone().addScaledVector(out.clone().normalize(), 0.028);
    const ring = shop.mesh(new THREE.TorusGeometry(0.1, 0.016, 8, 24, Math.PI), { color: C.scar, glow: 0.2 });
    ring.position.copy(neck);
    ring.quaternion.setFromUnitVectors(up, out.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI));
  }

  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan, 2, [-0.6, 1.9]);

  shop.part = "sapVacuole";
  shop.zone([new THREE.Vector3(SAP.x, 0, SAP.z)], SAP.r);
  shop.mesh(new THREE.SphereGeometry(SAP.r, 36, 26), { color: C.vacuole, opacity: 0.34, rim: 0.9, rough: 0.12, glow: 0.08 }).position.set(SAP.x, -0.02, SAP.z);
  const grains = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.39996;
    const r = 0.04 + 0.14 * Math.sqrt(i / 9);
    return place(SAP.x + Math.cos(a) * r, -0.03 + hash01(s + i) * 0.05, SAP.z + Math.sin(a) * r, 0.7 + hash01(i * 3) * 0.6);
  });
  shop.many(new THREE.SphereGeometry(0.02, 12, 9), { color: COLOR.granule, rim: 0.4 }, grains);

  golgi(shop, { x: 0.42, z: 0.2, turn: 0.7, size: 0.68 }, s, plan.detail);
  const power: Spot[] = [
    { x: -0.24, z: -0.4, turn: 0.35, size: 0.8 },
    { x: 0.08, z: 0.47, turn: -0.1, size: 0.8 },
    { x: 0.5, z: -0.22, turn: 1.2, size: 0.72 },
    { x: -0.52, z: -0.14, turn: 1.1, size: 0.7 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  peroxisome(shop, { x: 0.2, y: 0.01, z: 0.24, size: 0.8 });
  const all = ribosomes(shop, body, plan, [NUC, SAP], onSheet);
  skeleton(shop, body, plan, new THREE.Vector3(0.25, -0.05, 0.05));
  shop.part = undefined;
  return { ...core, ribosomes: all, power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)), rim: (a, o) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, o) };
}
