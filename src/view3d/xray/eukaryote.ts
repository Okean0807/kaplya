import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { chloroplast, COLOR, golgi, mitochondrion, peroxisome, tangle, vacuole, type Spot } from "./organelles.ts";
import type { Anatomy } from "./live.ts";
import { place, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, foldedPath, outline, rimGeometry, sheetGeometry, shellGeometry, type Body } from "./shape.ts";

const NUC = { x: -0.22, z: -0.06, r: 0.3 };

export function buildEukaryote(shop: Workshop, plan: CellPlan): Anatomy {
  const seg = plan.detail < 0.5 ? 64 : 120;
  const small = plan.detail < 0.5 ? 28 : 48;
  const s = plan.seed;
  const body: Body = { x: 1, y: 0.66, z: 0.82, rod: 0, uneven: 0.035, seed: s % 17 };

  // slime, as much as the model gives; a wall if the cell has one; the two leaflets of the membrane
  const middle = [new THREE.Vector3(-0.2, 0, 0), new THREE.Vector3(0.2, 0, 0)];
  shop.part = "slime";
  const slime = { ...body, x: body.x + 0.13, y: body.y + 0.13, z: body.z + 0.13 };
  shop.mesh(shellGeometry(slime, 0, seg), { color: COLOR.slime, opacity: 0.34, rim: 0.5, channel: "slime" });
  shop.mesh(rimGeometry(slime, 0, 0.13, -0.01, seg), { color: COLOR.slime, opacity: 0.45, rim: 0, channel: "slime" });
  shop.zone(outline(body, -0.075), 0.055, { closed: true, outer: true });
  if (plan.wall) {
    shop.part = "wall";
    shop.zone(outline(body, -0.018), 0.018, { closed: true, outer: true });
    const wall = { ...body, x: body.x + 0.035, y: body.y + 0.035, z: body.z + 0.035 };
    shop.mesh(shellGeometry(wall, 0, seg), { color: COLOR.wall, rough: 0.8 });
    shop.mesh(rimGeometry(wall, 0, 0.035, 0, seg), { color: COLOR.wall, glow: 0.15 });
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
  if (plan.tail) {
    const pts = Array.from({ length: 16 }, (_, i) => new THREE.Vector3(-0.96 - i * 0.075, -0.05, 0));
    shop.part = "flagellum";
    shop.zone(pts, 0.07, { outer: true });
    shop.tube(pts, 0.022, { color: COLOR.membrane, wave: 0.13, rim: 0.5 }, undefined, false, 6);
  }

  // nucleus, opened a little above the section plane
  shop.part = "nucleus";
  shop.zone([new THREE.Vector3(NUC.x, 0, NUC.z)], NUC.r);
  const nucleus = new THREE.Group();
  nucleus.position.set(NUC.x, 0.03, NUC.z);
  shop.group.add(nucleus);
  const nb: Body = { x: NUC.r, y: NUC.r * 0.92, z: NUC.r * 0.94, rod: 0, uneven: 0.02, seed: 3 };
  shop.zone(outline(nb, 0.012).map((p) => p.add(nucleus.position)), 0.02, { closed: true });
  shop.mesh(shellGeometry(nb, 0, small * 2), { color: COLOR.nucleus, rim: 0.5 }, nucleus);
  shop.mesh(rimGeometry(nb, 0, 0.01, 0.004, small * 2), { color: COLOR.nucleusLight, glow: 0.3 }, nucleus);
  shop.mesh(rimGeometry(nb, 0.01, 0.02, 0.001, small * 2), { color: 0x3a2f86 }, nucleus);
  shop.mesh(rimGeometry(nb, 0.02, 0.03, 0.004, small * 2), { color: COLOR.nucleusLight, glow: 0.3 }, nucleus);
  shop.mesh(discGeometry(nb, 0.03, -0.07, small * 2), { color: 0x44399c, glow: 0.12, rough: 0.8 }, nucleus);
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
  shop.many(new THREE.TorusGeometry(0.017, 0.007, 8, 14), { color: COLOR.nucleusLight, glow: 0.15 }, pores, nucleus);
  const dna: THREE.Vector3[] = [];
  shop.part = "chromatin";
  for (let c = 0; c < 5; c++) {
    const pts = tangle(s + c * 11, 17, 0.12, 0.03, 0.115);
    const a = (c / 5) * Math.PI * 2;
    pts.forEach((p) => p.add(v.set(Math.cos(a) * 0.12, -0.025, Math.sin(a) * 0.11)));
    shop.tube(pts, 0.0085, { color: [COLOR.chromatin, 0x8fb4ff, 0xd79cff, 0x9f8cf5, 0xa9c9ff][c]!, glow: 0.18 }, nucleus, false, 9);
    dna.push(...pts.map((p) => p.clone().add(nucleus.position)));
    shop.zone(dna.slice(-pts.length), 0.022);
  }
  shop.part = "nucleolus";
  shop.zone([new THREE.Vector3(NUC.x + 0.05, 0.02, NUC.z - 0.04)], 0.075, { rank: 0.01 });
  shop.mesh(new THREE.SphereGeometry(0.075, 24, 18), { color: COLOR.nucleolus, rim: 0.4, rough: 0.7 }, nucleus).position.set(0.05, -0.02, -0.04);

  // rough endoplasmic reticulum: one folded sheet around the nucleus, ribosomes on it
  const folds = 5;
  const from = -1.15;
  const to = 1.25;
  const path = foldedPath(folds, 20, (f, u) => {
    const a = from + (to - from) * u;
    const r = NUC.r + 0.062 + f * 0.05 + 0.011 * Math.sin(a * 9 + f * 1.3 + s);
    return { x: NUC.x + Math.cos(a) * r, z: NUC.z + Math.sin(a) * r * 0.97 };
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
  shop.part = "ribosomes";
  shop.many(new THREE.SphereGeometry(0.0085, 8, 6), { color: COLOR.ribosome, glow: 0.15, channel: "ribosome" }, onSheet);

  golgi(shop, { x: 0.42, z: 0.42, turn: 0.75, size: 1.05 }, s, plan.detail);

  // organelles keep to free places; the seed only turns them a little
  const jitter = (i: number) => (hash01(s * 5 + i) - 0.5) * 0.35;
  const power: Spot[] = [
    { x: 0.63, z: -0.3, turn: 0.75 },
    { x: 0.7, z: 0.1, turn: 1.45 },
    { x: 0.2, z: -0.58, turn: 0.08 },
    { x: -0.05, z: 0.55, turn: -0.15 },
    { x: -0.7, z: 0.22, turn: 1.1 },
  ];
  const leaves: Spot[] = [
    { x: -0.42, z: 0.49, turn: -0.45 },
    { x: -0.42, z: -0.54, turn: 0.4 },
    { x: 0.46, z: -0.02, turn: 1.5, size: 0.9 },
  ];
  // a green cell gives some places to chloroplasts
  const kept = plan.green ? [power[0]!, power[1]!, power[2]!, { x: 0.05, z: 0.6, turn: -0.05, size: 0.9 }] : [...power, { x: -0.52, z: -0.5, turn: 0.55 }];
  kept.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02, turn: (p.turn ?? 0) + jitter(i) * 0.6 }, s + i, small));
  if (plan.green) leaves.slice(0, 2).forEach((p, i) => chloroplast(shop, { ...p, y: 0.025, turn: (p.turn ?? 0) + jitter(i + 9) * 0.4 }, s + i, small));
  else vacuole(shop, { x: -0.36, y: 0.01, z: 0.5 }, s);
  vacuole(shop, { x: -0.78, y: -0.02, z: -0.14, size: 0.8 }, s + 4);
  for (const p of [{ x: 0.83, z: -0.12 }, { x: 0.45, z: -0.52 }, { x: 0.16, z: 0.36 }, { x: -0.62, z: 0.43 }]) peroxisome(shop, { ...p, y: 0.01 });

  // free ribosomes and the cytoskeleton
  const free: THREE.Matrix4[] = [];
  for (let i = 0; free.length < 260 * plan.detail && i < 1200; i++) {
    const a = hash01(s * 3 + i) * Math.PI * 2;
    const r = Math.sqrt(hash01(s * 23 + i * 7)) * 0.93;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.05, v).multiplyScalar(r);
    const d = Math.hypot(v.x - NUC.x, v.z - NUC.z);
    if (d < NUC.r + 0.04) continue;
    free.push(place(v.x, -0.05 + hash01(i * 11) * 0.05, v.z, 0.8 + hash01(i) * 0.4));
  }
  shop.part = "ribosomes";
  for (const m of [...onSheet, ...free]) shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.013, { exact: true });
  shop.many(new THREE.SphereGeometry(0.0075, 8, 6), { color: COLOR.ribosome, glow: 0.12, channel: "ribosome" }, free);
  shop.part = "skeleton";
  const centre = new THREE.Vector3(0.2, -0.04, 0.26);
  for (let i = 0; i < Math.round(16 * plan.detail); i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const end = bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.06).setY(-0.1);
    const mid = centre.clone().lerp(end, 0.5).add(new THREE.Vector3((hash01(i + s) - 0.5) * 0.12, -0.05, (hash01(i * 3 + s) - 0.5) * 0.12));
    shop.zone([centre, mid, end], 0.01, { exact: true });
    shop.tube([centre, mid, end], 0.0035, { color: COLOR.fibre, opacity: 0.55, rim: 0.2 }, undefined, false, 8);
  }
  shop.part = undefined;
  const spot = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);
  return {
    dna,
    gates: pores.slice(0, 13).map((m) => spot(m).add(nucleus.position)),
    ribosomes: [...onSheet, ...free].map(spot),
    power: kept.map((p) => new THREE.Vector3(p.x, 0.02, p.z)),
    rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out),
  };
}
