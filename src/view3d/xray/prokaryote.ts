import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { hooks, enzymes, carboxysomes } from "./bacterial-parts.ts";
import { ribosomeGroups } from "./euk-parts.ts";
import { COLOR, tangle } from "./organelles.ts";
import type { Anatomy } from "./live.ts";
import { place, sectors, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import type { CellKind } from "../../ui/xray-kind.ts";
import { bendAt, bodyPoint, discGeometry, outline, rimGeometry, sheetGeometry, shellGeometry, type Body, type P2 } from "./shape.ts";

type Build = {
  body: Omit<Body, "seed">;
  /** Added to the thickness of the wall. */
  wall: number;
  /** Half-size of the DNA along and across the cell. */
  dna: readonly [x: number, z: number];
  /** Layers of green membranes. */
  green: number;
  /** Share of the short hairs. */
  hairs: number;
  /** Where the flagella are: one bundle behind, or a tuft at each end. */
  tails: "rear" | "both";
};

const ROD: Build = { body: { x: 1, y: 0.44, z: 0.46, rod: 0.52, uneven: 0.012 }, wall: 0, dna: [0.5, 0.19], green: 3, hairs: 1, tails: "rear" };
const BUILD: Partial<Record<CellKind, Build>> = {
  coccus: { body: { x: 0.8, y: 0.74, z: 0.78, rod: 0, uneven: 0.012 }, wall: 0.012, dna: [0.4, 0.36], green: 3, hairs: 0.7, tails: "rear" },
  // smooth and quick
  spirillum: { body: { x: 1.02, y: 0.26, z: 0.27, rod: 0.78, uneven: 0, bend: 0.17 }, wall: -0.006, dna: [0.66, 0.1], green: 1, hairs: 0, tails: "both" },
  cyano: { body: { x: 0.98, y: 0.6, z: 0.66, rod: 0.3, uneven: 0.01 }, wall: 0.006, dna: [0.42, 0.17], green: 5, hairs: 0.35, tails: "rear" },
  scavenger: { body: { x: 0.94, y: 0.52, z: 0.56, rod: 0.36, uneven: 0.018 }, wall: 0.045, dna: [0.42, 0.22], green: 1, hairs: 0.6, tails: "rear" },
  parasite: { body: { x: 0.9, y: 0.42, z: 0.45, rod: 0.4, uneven: 0.02 }, wall: 0, dna: [0.42, 0.18], green: 1, hairs: 0.5, tails: "rear" },
};

/** A bacterium: no nucleus and no membrane-bound organelles; the respiratory chain sits in the cell membrane. */
export function buildProkaryote(shop: Workshop, plan: CellPlan): Anatomy {
  const b = BUILD[plan.kind] ?? ROD;
  const seg = plan.detail < 0.5 ? 72 : 140;
  const s = plan.seed;
  const body: Body = { ...b.body, seed: s % 13 };
  const v = new THREE.Vector3();
  const bent = (p: THREE.Vector3) => p.setZ(p.z + bendAt(body, p.x));
  const middle = Array.from({ length: body.bend ? 9 : 2 }, (_, i, all = body.bend ? 8 : 1) => bent(new THREE.Vector3((i / all - 0.5) * 2 * Math.max(0.15, body.rod), 0, 0)));

  shop.part = "slime";
  shop.zone(outline(body, -0.09), 0.055, { closed: true, outer: true });
  shop.mesh(shellGeometry(body, -0.14, seg), { color: COLOR.slime, opacity: 0.34, rim: 0.5, channel: "slime" });
  shop.mesh(rimGeometry(body, -0.14, -0.01, -0.01, seg), { color: COLOR.slime, opacity: 0.45, rim: 0, channel: "slime" });
  // outer layer, wall, membrane
  const wall = (plan.wall ? 0.045 : 0.028) + b.wall;
  shop.part = "wall";
  shop.zone(outline(body, 0.006 + wall / 2), 0.006 + wall / 2, { closed: true });
  shop.zone(middle, body.z * 1.2, { outer: true });
  shop.mesh(shellGeometry(body, 0, seg), { color: COLOR.wall, rim: 0.5, rough: 0.6 });
  shop.mesh(rimGeometry(body, 0, 0.012, 0.004, seg), { color: 0xe3efb4, glow: 0.3 });
  shop.mesh(rimGeometry(body, 0.012, 0.012 + wall, 0.001, seg), { color: COLOR.wall, glow: 0.12 });
  // a thick wall is laid in leaves
  for (let y = 0.036; y < wall - 0.01; y += 0.022) shop.mesh(rimGeometry(body, y, y + 0.005, 0.003, seg), { color: 0x6f8445 });
  const inner = 0.012 + wall;
  shop.part = "membrane";
  shop.zone(outline(body, inner + 0.014), 0.016, { closed: true });
  shop.mesh(rimGeometry(body, inner, inner + 0.01, -0.004, seg), { color: 0x243a2f });
  shop.mesh(rimGeometry(body, inner + 0.01, inner + 0.028, 0.004, seg), { color: COLOR.membraneLight, glow: 0.3 });
  const inside = inner + 0.028;
  shop.mesh(shellGeometry(body, inside, seg), { color: COLOR.membraneDark, rim: 0.15 });
  shop.part = "plasm";
  shop.zone(middle, body.z * 0.87, { flat: true });
  shop.mesh(discGeometry(body, inside, -0.09, seg), { color: COLOR.plasm, opacity: 0.45, rim: 0, glow: 0.1 });

  // respiratory chain and pumps in the membrane
  const knobs: THREE.Matrix4[] = [];
  const n = Math.round(74 * plan.detail);
  for (let i = 0; i < n; i++) {
    const a = ((i + hash01(s + i) * 0.5) / n) * Math.PI * 2;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), inner + 0.019, v);
    knobs.push(place(v.x, 0.002, v.z, 0.8 + hash01(i * 3) * 0.5));
  }
  sectors(knobs, (m) => new THREE.Vector3().setFromMatrixPosition(m), body.z / body.x).forEach((group, k) => {
    shop.startPiece("pumps", k);
    for (const m of group) shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.015, { exact: true });
    shop.many(new THREE.SphereGeometry(0.015, 10, 8), { color: COLOR.power, glow: 0.18, channel: "power" }, group);
  });

  // nucleoid: one closed coiled ring of DNA
  shop.part = "nucleoid";
  // the thread is bent after it is smoothed: a straight run between two far points would leave a wavy cell
  const thread = (pts: THREE.Vector3[]) => (body.bend ? new THREE.CatmullRomCurve3(pts, true, "centripetal").getPoints(pts.length * 5).slice(0, -1).map(bent) : pts);
  const fine = body.bend ? 2 : 9;
  const loop = thread(tangle(s, 90, b.dna[0], 0.055, b.dna[1]));
  shop.tube(loop, 0.0085, { color: COLOR.dna, glow: 0.22, rim: 0.5 }, undefined, true, fine).position.set(0, -0.015, 0);
  const second = thread(tangle(s + 40, 42, b.dna[0] * 0.8, 0.05, b.dna[1] * 0.68));
  shop.tube(second, 0.0075, { color: 0xa894ff, glow: 0.2, rim: 0.5 }, undefined, true, fine).position.set(0, -0.005, 0);
  const every = body.bend ? 3 : 1;
  for (const line of [loop, second]) shop.zone(line.filter((_, i) => i % every === 0), 0.02, { closed: true });

  // photosynthetic membranes follow the outline of the cell
  const layer = b.green > 3 ? 0.036 : 0.032;
  if (plan.green) {
    for (let k = 0; k < b.green; k++) {
      shop.startPiece("thylakoids", k);
      shop.zone(outline(body, inside + 0.03 + k * layer), layer / 2, { closed: true });
      const path: P2[] = [];
      for (let i = 0; i < 120; i++) {
        const a = (i / 120) * Math.PI * 2;
        bodyPoint(body, Math.cos(a), 0, Math.sin(a), inside + 0.03 + k * layer + 0.004 * Math.sin(a * 14 + k * 2), v);
        path.push({ x: v.x, z: v.z });
      }
      const sheet = sheetGeometry(path, 0.012, -0.16, 0.0, true);
      shop.mesh(sheet.sides, { color: COLOR.leaf, rim: 0.2, channel: "leaf" });
      shop.mesh(sheet.edge, { color: COLOR.leafLight, glow: 0.2, channel: "leaf" });
    }
  }
  const edge = plan.green ? inside + 0.04 + b.green * layer : inside + 0.02;
  /** Place in the free space: angle and share of the way from the middle to the edge. */
  const at = (a: number, share: number, inset = edge) => {
    bodyPoint({ ...body, bend: 0 }, Math.cos(a), 0, Math.sin(a), inset, v).multiplyScalar(share);
    return bent(v.clone());
  };

  // plasmids: small twisted rings
  for (let k = 0; k < plan.plasmids; k++) {
    const pts = Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * Math.PI * 2;
      const r = 0.05 + 0.012 * Math.cos(a * 7);
      return new THREE.Vector3(Math.cos(a) * r, 0.01 * Math.sin(a * 7), Math.sin(a) * r);
    });
    const spot = at([0.22, Math.PI + 0.2, -0.35][k]!, 0.86, edge + 0.04);
    shop.startPiece("plasmid", k);
    shop.zone([spot], 0.065);
    shop.tube(pts, 0.005, { color: COLOR.plasmid, glow: 0.3 }, undefined, true, 3).position.copy(spot);
  }

  // ribosomes fill the space around the DNA
  const free: THREE.Matrix4[] = [];
  for (let i = 0; free.length < 520 * plan.detail && i < 2600; i++) {
    const p = at(hash01(s * 3 + i) * Math.PI * 2, Math.sqrt(hash01(s * 29 + i * 7)));
    const inDna = Math.hypot(p.x / b.dna[0], (p.z - bendAt(body, p.x)) / b.dna[1]) < 0.85;
    if (inDna && hash01(i * 13) > 0.12) continue;
    free.push(place(p.x, -0.08 + hash01(i * 11) * 0.075, p.z, 0.8 + hash01(i) * 0.4));
  }
  const makers = ribosomeGroups(shop, [{ places: free, size: 0.0115, glow: 0.12 }], body.z / body.x);
  const stores = [2.4, -1.0, -2.3].map((a, i) => {
    const p = at(a, 0.88, edge + 0.03);
    return place(p.x, -0.03, p.z, (0.8 + hash01(s + i) * 0.4) * (body.bend ? 0.7 : 1));
  });
  stores.forEach((m, k) => {
    shop.startPiece("granules", k);
    shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.045, { rank: 0.02 });
    shop.many(new THREE.SphereGeometry(0.036, 18, 14), { color: COLOR.granule, rim: 0.5, rough: 0.3 }, [m]);
  });

  // short pili and, for a swimmer, flagella
  const hairs: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3();
  for (let i = 0; i < Math.round(110 * plan.detail * b.hairs); i++) {
    const a = hash01(s * 7 + i) * Math.PI * 2;
    const y = -hash01(s * 11 + i) * 0.85;
    const c = Math.sqrt(1 - y * y);
    d.set(Math.cos(a) * c, y, Math.sin(a) * c);
    bodyPoint(body, d.x, d.y, d.z, -0.05, v);
    if (body.rod > 0) d.x *= 0.45;
    hairs.push(new THREE.Matrix4().compose(v, new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 0.7 + hash01(i) * 0.7, 1)));
  }
  sectors(hairs, (m) => new THREE.Vector3().setFromMatrixPosition(m), body.z / body.x).forEach((group, k) => {
    shop.startPiece("pili", k);
    for (const m of group) {
      const root = new THREE.Vector3().setFromMatrixPosition(m);
      shop.zone([root, new THREE.Vector3(0, 0.06, 0).applyMatrix4(m)], 0.012, { exact: true, outer: true });
    }
    shop.many(new THREE.CylinderGeometry(0.0022, 0.0035, 0.12, 5), { color: 0xd4e4b0, rim: 0.3 }, group);
  });
  if (plan.tail) {
    const both = b.tails === "both";
    for (const end of both ? [-1, 1] : [-1]) {
      for (let k = 0; k < 3; k++) {
        const z = (k - 1) * (both ? 0.05 : 0.13);
        const from = body.x - 0.06;
        const long = both ? 0.72 : 1.15;
        const pts = Array.from({ length: 40 }, (_, i) => {
          const u = i / 39;
          const grow = Math.min(1, u * 5) * 0.045;
          return new THREE.Vector3(end * (from + u * long), -0.06 + Math.sin(u * 26 + k) * grow, z * (1 + u * (both ? 4 : 1.2)) + Math.cos(u * 26 + k) * grow + bendAt(body, end * from));
        });
        shop.startPiece("flagellum");
        shop.zone(pts, 0.06, { outer: true });
        shop.tube(pts, 0.0085, { color: 0xe6d9a8, wave: 0.05, rim: 0.4 }, undefined, false, 4);
      }
    }
  }
  if (plan.kind === "parasite") hooks(shop, body, plan);
  if (plan.kind === "scavenger") enzymes(shop, body, plan);
  if (plan.kind === "cyano") carboxysomes(shop, s, b.dna);
  shop.part = undefined;
  const spot = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);
  return {
    dna: loop.map((p) => p.clone().setY(Math.max(p.y, 0))),
    gates: [],
    ribosomes: makers,
    power: knobs.map(spot),
    rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), inner + 0.01, out),
  };
}
