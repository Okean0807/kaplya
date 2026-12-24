import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { COLOR, tangle } from "./organelles.ts";
import type { Anatomy } from "./live.ts";
import { place, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, sheetGeometry, shellGeometry, type Body, type P2 } from "./shape.ts";

/** A bacterium: no nucleus and no membrane-bound organelles; the respiratory chain sits in the cell membrane. */
export function buildProkaryote(shop: Workshop, plan: CellPlan): Anatomy {
  const seg = plan.detail < 0.5 ? 72 : 140;
  const s = plan.seed;
  const body: Body = { x: 1, y: 0.44, z: 0.46, rod: 0.52, uneven: 0.012, seed: s % 13 };
  const v = new THREE.Vector3();

  const middle = [new THREE.Vector3(-0.52, 0, 0), new THREE.Vector3(0.52, 0, 0)];
  shop.part = "slime";
  shop.zone(outline(body, -0.09), 0.055, { closed: true, outer: true });
  const slime = { ...body, x: body.x + 0.14, y: body.y + 0.14, z: body.z + 0.14, uneven: 0.04 };
  shop.mesh(shellGeometry(slime, 0, seg), { color: COLOR.slime, opacity: 0.34, rim: 0.5, channel: "slime" });
  shop.mesh(rimGeometry(slime, 0, 0.13, -0.01, seg), { color: COLOR.slime, opacity: 0.45, rim: 0, channel: "slime" });
  // outer layer, wall, membrane
  const wall = plan.wall ? 0.045 : 0.028;
  shop.part = "wall";
  shop.zone(outline(body, 0.006 + wall / 2), 0.006 + wall / 2, { closed: true });
  shop.zone(middle, 0.55, { outer: true });
  shop.mesh(shellGeometry(body, 0, seg), { color: COLOR.wall, rim: 0.5, rough: 0.6 });
  shop.mesh(rimGeometry(body, 0, 0.012, 0.004, seg), { color: 0xe3efb4, glow: 0.3 });
  shop.mesh(rimGeometry(body, 0.012, 0.012 + wall, 0.001, seg), { color: COLOR.wall, glow: 0.12 });
  const inner = 0.012 + wall;
  shop.part = "membrane";
  shop.zone(outline(body, inner + 0.014), 0.016, { closed: true });
  shop.mesh(rimGeometry(body, inner, inner + 0.01, -0.004, seg), { color: 0x243a2f });
  shop.mesh(rimGeometry(body, inner + 0.01, inner + 0.028, 0.004, seg), { color: COLOR.membraneLight, glow: 0.3 });
  const inside = inner + 0.028;
  shop.mesh(shellGeometry(body, inside, seg), { color: COLOR.membraneDark, rim: 0.15 });
  shop.part = "plasm";
  shop.zone(middle, 0.4, { flat: true });
  shop.mesh(discGeometry(body, inside, -0.09, seg), { color: COLOR.plasm, opacity: 0.45, rim: 0, glow: 0.1 });

  // respiratory chain and pumps in the membrane
  const knobs: THREE.Matrix4[] = [];
  const n = Math.round(74 * plan.detail);
  for (let i = 0; i < n; i++) {
    const a = ((i + hash01(s + i) * 0.5) / n) * Math.PI * 2;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), inner + 0.019, v);
    knobs.push(place(v.x, 0.002, v.z, 0.8 + hash01(i * 3) * 0.5));
  }
  shop.part = "pumps";
  for (const m of knobs) shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.015, { exact: true });
  shop.many(new THREE.SphereGeometry(0.015, 10, 8), { color: COLOR.power, glow: 0.18, channel: "power" }, knobs);

  // nucleoid: one closed coiled ring of DNA
  shop.part = "nucleoid";
  const loop = tangle(s, 90, 0.5, 0.055, 0.19);
  shop.tube(loop, 0.0085, { color: COLOR.dna, glow: 0.22, rim: 0.5 }, undefined, true, 9).position.set(0, -0.015, 0);
  const second = tangle(s + 40, 42, 0.4, 0.05, 0.13);
  shop.tube(second, 0.0075, { color: 0xa894ff, glow: 0.2, rim: 0.5 }, undefined, true, 9).position.set(0.04, -0.005, 0);

  shop.zone(loop, 0.02, { closed: true });
  shop.zone(second, 0.02, { closed: true });

  // plasmids: small twisted rings
  for (let k = 0; k < plan.plasmids; k++) {
    const pts = Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * Math.PI * 2;
      const r = 0.05 + 0.012 * Math.cos(a * 7);
      return new THREE.Vector3(Math.cos(a) * r, 0.01 * Math.sin(a * 7), Math.sin(a) * r);
    });
    const at = new THREE.Vector3([0.68, -0.68, 0.58][k]!, 0, [0.14, -0.13, -0.18][k]!);
    shop.part = "plasmid";
    shop.zone([at], 0.065);
    shop.tube(pts, 0.005, { color: COLOR.plasmid, glow: 0.3 }, undefined, true, 3).position.copy(at);
  }

  // photosynthetic membranes follow the outline of the cell
  if (plan.green) {
    shop.part = "thylakoids";
    shop.zone(outline(body, inside + 0.062), 0.05, { closed: true });
    for (let k = 0; k < 3; k++) {
      const path: P2[] = [];
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        bodyPoint(body, Math.cos(a), 0, Math.sin(a), inside + 0.03 + k * 0.032 + 0.004 * Math.sin(a * 14 + k * 2), v);
        path.push({ x: v.x, z: v.z });
      }
      const sheet = sheetGeometry(path, 0.012, -0.16, 0.0, true);
      shop.mesh(sheet.sides, { color: COLOR.leaf, rim: 0.2, channel: "leaf" });
      shop.mesh(sheet.edge, { color: COLOR.leafLight, glow: 0.2, channel: "leaf" });
    }
  }

  // ribosomes fill the space around the DNA
  const free: THREE.Matrix4[] = [];
  const edge = plan.green ? inside + 0.13 : inside + 0.02;
  for (let i = 0; free.length < 520 * plan.detail && i < 2600; i++) {
    const a = hash01(s * 3 + i) * Math.PI * 2;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), edge, v).multiplyScalar(Math.sqrt(hash01(s * 29 + i * 7)));
    const inDna = Math.hypot(v.x / 0.5, v.z / 0.17) < 0.85;
    if (inDna && hash01(i * 13) > 0.12) continue;
    free.push(place(v.x, -0.08 + hash01(i * 11) * 0.075, v.z, 0.8 + hash01(i) * 0.4));
  }
  shop.part = "ribosomes";
  for (const m of free) shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.013, { exact: true });
  shop.many(new THREE.SphereGeometry(0.0115, 8, 6), { color: COLOR.ribosome, glow: 0.12, channel: "ribosome" }, free);
  const stores = [
    [-0.62, 0.17],
    [0.42, -0.24],
    [-0.3, -0.25],
  ].map(([x, z], i) => place(x!, -0.03, z! * (plan.green ? 0.8 : 1), 0.8 + hash01(s + i) * 0.4));
  shop.part = "granules";
  for (const m of stores) shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.045);
  shop.many(new THREE.SphereGeometry(0.036, 18, 14), { color: COLOR.granule, rim: 0.5, rough: 0.3 }, stores);

  // short pili and, for a swimmer, flagella
  const hairs: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3();
  for (let i = 0; i < Math.round(110 * plan.detail); i++) {
    const a = hash01(s * 7 + i) * Math.PI * 2;
    const y = -hash01(s * 11 + i) * 0.85;
    const c = Math.sqrt(1 - y * y);
    d.set(Math.cos(a) * c, y, Math.sin(a) * c);
    bodyPoint(body, d.x, d.y, d.z, -0.05, v);
    d.x *= 0.45;
    hairs.push(new THREE.Matrix4().compose(v, new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 0.7 + hash01(i) * 0.7, 1)));
  }
  shop.part = "pili";
  for (const m of hairs) {
    const root = new THREE.Vector3().setFromMatrixPosition(m);
    shop.zone([root, new THREE.Vector3(0, 0.06, 0).applyMatrix4(m)], 0.012, { exact: true, outer: true });
  }
  shop.many(new THREE.CylinderGeometry(0.0022, 0.0035, 0.12, 5), { color: 0xd4e4b0, rim: 0.3 }, hairs);
  if (plan.tail) {
    for (let k = 0; k < 3; k++) {
      const z = (k - 1) * 0.13;
      const pts = Array.from({ length: 40 }, (_, i) => {
        const u = i / 39;
        const grow = Math.min(1, u * 5) * 0.045;
        return new THREE.Vector3(-0.94 - u * 1.15, -0.06 + Math.sin(u * 26 + k) * grow, z * (1 + u * 1.2) + Math.cos(u * 26 + k) * grow);
      });
      shop.part = "flagellum";
      shop.zone(pts, 0.06, { outer: true });
      shop.tube(pts, 0.0085, { color: 0xe6d9a8, wave: 0.05, rim: 0.4 }, undefined, false, 4);
    }
  }
  shop.part = undefined;
  const spot = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);
  return {
    dna: loop.map((p) => p.clone().setY(Math.max(p.y, 0))),
    gates: [],
    ribosomes: free.map(spot),
    power: knobs.map(spot),
    rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), inner + 0.01, out),
  };
}
