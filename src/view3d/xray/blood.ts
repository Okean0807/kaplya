import * as THREE from "three";
import { BROOD } from "../../sim/blood/disease.ts";
import type { BloodLook } from "../../ui/blood-look.ts";
import type { BloodKind } from "../../ui/xray-kind.ts";
import { hash01 } from "../noise.ts";
import { nucleus, reticulum, ribosomes, segments } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { COLOR, golgi, mitochondrion, tangle, type Spot } from "./organelles.ts";
import { place, sectors, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";

/**
 * Sections of the plasma cells (PR 22E). Every picture is a textbook drawing («форма условная»); only the things that
 * carry a number of the model move or appear with it (parasite stage, marker, acid, antibodies, strand breaks).
 */

const RED = { wall: 0xc33a3a, edge: 0xff8f86, fill: 0x8f2230 };

type Paint = { membrane: number; edge: number; plasm: number };

/** Two leaflets and the plasm, without the slime of the water cells: a plasma cell has none. */
function skin(shop: Workshop, body: Body, seg: number, c: Paint) {
  const middle = [new THREE.Vector3(-0.2, 0, 0), new THREE.Vector3(0.2, 0, 0)];
  shop.part = "membrane";
  shop.zone(outline(body, 0.015), 0.03, { closed: true, outer: true });
  shop.zone(middle, 0.95, { outer: true });
  shop.mesh(shellGeometry(body, 0, seg), { color: c.membrane, rim: 0.6 });
  shop.mesh(rimGeometry(body, 0, 0.013, 0.004, seg), { color: c.edge, glow: 0.3 });
  shop.mesh(rimGeometry(body, 0.013, 0.03, 0.002, seg), { color: c.membrane });
  shop.part = "plasm";
  shop.zone(middle, 0.78, { flat: true });
  shop.mesh(discGeometry(body, 0.03, -0.06, seg), { color: c.plasm, opacity: 0.42, rim: 0, glow: 0.1 });
}

const rim = (b: Body) => (a: number, out: THREE.Vector3) => bodyPoint(b, Math.cos(a), 0, Math.sin(a), 0.017, out);
const blank = (b: Body): Anatomy => ({ dna: [], gates: [], ribosomes: [], power: [], rim: rim(b) });

/** Antibodies are Y shapes; they ride around the cell that makes them. */
function ygeometry(): THREE.BufferGeometry[] {
  const stem = new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6);
  stem.translate(0, -0.02, 0);
  const arm = (side: number) => {
    const g = new THREE.CylinderGeometry(0.006, 0.006, 0.045, 6);
    g.rotateZ(side * -0.7);
    g.translate(side * 0.015, 0.02, 0);
    return g;
  };
  return [stem, arm(1), arm(-1)];
}

/** Places of marks round the cell, each turned outwards. */
function marks(body: Body, count: number, lift: number): THREE.Matrix4[] {
  const up = new THREE.Vector3(0, 1, 0);
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + 0.17;
    const p = bodyPoint(body, Math.cos(a), 0, Math.sin(a), -lift);
    return new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(up, p.clone().setY(0).normalize()), new THREE.Vector3(1, 1, 1));
  });
}

/** A red cell: no nucleus, a disc with a thin middle, full of haemoglobin; the parasite lives inside when the model says so. */
function erythrocyte(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg } = segments(plan);
  const body: Body = { x: 0.92, y: 0.3, z: 0.92, rod: 0, uneven: 0.008, seed: plan.seed % 9 };
  shop.part = "membrane";
  shop.zone(outline(body, 0.015), 0.03, { closed: true, outer: true });
  shop.zone([new THREE.Vector3()], 0.9, { outer: true });
  // lower half of the biconcave disc: deep at the rim, shallow in the middle
  const half = (r: number) => (0.16 + 0.5 * r ** 2 - 0.42 * r ** 6) * (0.62 + 0.38 * r) * 0.62;
  const profile = Array.from({ length: 16 }, (_, i) => {
    const r = i / 15;
    return new THREE.Vector2(Math.max(0.001, r * 0.92), -half(r) * Math.min(1, (1 - r) * 6 + 0.25));
  });
  shop.mesh(new THREE.LatheGeometry(profile, seg), { color: RED.wall, rim: 0.6, rough: 0.4 });
  shop.mesh(rimGeometry(body, 0, 0.022, 0.004, seg), { color: RED.edge, glow: 0.3 });
  shop.part = "plasm";
  shop.zone([new THREE.Vector3()], 0.8, { flat: true });
  shop.mesh(discGeometry(body, 0.022, -0.035, seg), { color: RED.fill, opacity: 0.5, rim: 0, glow: 0.1 });

  const n = Math.round(220 * plan.detail);
  const grains = Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996;
    const r = 0.22 + 0.62 * Math.sqrt((i + 0.5) / n);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    return { at: place(x, -0.02, z, 0.8 + hash01(plan.seed + i) * 0.5), tap: i % 6 === 0 ? new THREE.Vector3(x, 0, z) : null, mid: new THREE.Vector3(x, 0, z) };
  });
  const hb = sectors(grains, (g) => g.mid).map((group, k) => {
    shop.startPiece("hemoglobin", k);
    for (const g of group) if (g.tap) shop.zone([g.tap], 0.02, { exact: true });
    return shop.many(new THREE.SphereGeometry(0.022, 8, 6), { color: 0xff6f61, glow: 0.2 }, group.map((g) => g.at))!;
  });

  let update: Anatomy["blood"];
  if (plan.blood?.parasite) {
    shop.part = "parasite";
    const at = new THREE.Vector3(0.28, 0.02, 0.1);
    const brood = plan.blood.brood === true;
    if (!brood) shop.zone([at], 0.24, { rank: 0.02 });
    const ring = new THREE.Group();
    ring.position.copy(at);
    shop.group.add(ring);
    shop.mesh(new THREE.TorusGeometry(0.09, 0.025, 10, 24).rotateX(Math.PI / 2), { color: 0x6b4bd6, glow: 0.3 }, ring);
    shop.mesh(new THREE.SphereGeometry(0.028, 10, 8), { color: 0x2a1855 }, ring).position.set(0.09, 0, 0);
    const grow = new THREE.Group();
    grow.position.copy(at);
    shop.group.add(grow);
    shop.mesh(new THREE.SphereGeometry(0.17, 20, 14).scale(1, 0.55, 0.85), { color: 0x7a54c9, rim: 0.5, glow: 0.2 }, grow);
    shop.mesh(new THREE.SphereGeometry(0.045, 10, 8), { color: 0x3b2a10 }, grow).position.set(0.04, 0.06, 0.02);
    const split = new THREE.Group();
    split.position.copy(at);
    shop.group.add(split);
    // as many young ones as the burst sets free: one in the middle and a ring
    for (let i = 0; i < BROOD; i++) {
      const a = (i / (BROOD - 1)) * Math.PI * 2;
      const r = i === 0 ? 0 : 0.14;
      const bit = new THREE.Vector3(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      if (brood) shop.startPiece("parasite", i);
      shop.zone([bit.clone().add(at)], 0.075, { rank: 0.02 });
      shop.many(new THREE.SphereGeometry(0.058, 14, 10), { color: 0xa983ff, glow: 0.3 }, [place(bit.x, bit.y, bit.z)], split);
    }
    update = (look: BloodLook) => {
      const stage = look.stage ?? 0;
      ring.visible = stage === 0;
      grow.visible = stage === 1;
      split.visible = stage === 2;
      grow.scale.setScalar(0.55 + 0.55 * look.stageShare);
      split.scale.setScalar(0.7 + 0.4 * look.stageShare);
    };
  }
  shop.part = undefined;
  return {
    ...blank(body),
    blood: (look) => {
      // a cell that carries less oxygen is drawn paler
      for (const part of hb) (part.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.1 + 0.35 * look.oxygen;
      update?.(look);
    },
  };
}

function neutrophilNucleus(shop: Workshop, plan: CellPlan): THREE.Vector3[] {
  shop.part = "nucleus";
  const lobes = [new THREE.Vector3(-0.28, 0.02, -0.12), new THREE.Vector3(0.05, 0.02, 0.16), new THREE.Vector3(0.3, 0.02, -0.13)];
  const dna: THREE.Vector3[] = [];
  lobes.forEach((c, i) => {
    shop.part = "nucleus";
    shop.zone([c], 0.17);
    const ball = shop.mesh(new THREE.SphereGeometry(0.17, 24, 16).scale(1, 0.55, 1), { color: COLOR.nucleus, opacity: 0.75, rim: 0.5 });
    ball.position.copy(c);
    shop.startPiece("chromatin", i);
    const pts = tangle(plan.seed + i * 7, 14, 0.1, 0.02, 0.1).map((p) => p.add(c).setY(c.y + 0.07));
    shop.zone(pts, 0.022);
    shop.tube(pts, 0.008, { color: COLOR.chromatin, glow: 0.2 }, undefined, false, 6);
    dna.push(...pts);
  });
  shop.part = "nucleus";
  shop.tube([lobes[0]!, new THREE.Vector3(-0.1, 0.02, 0.05), lobes[1]!, new THREE.Vector3(0.2, 0.02, 0.05), lobes[2]!], 0.025, { color: COLOR.nucleusLight, rim: 0.4 });
  return dna;
}

function weapons(shop: Workshop, plan: CellPlan, count: number, color: number, size: number, away: { x: number; z: number; r: number }[]) {
  const places: THREE.Matrix4[] = [];
  const want = Math.round(count * Math.max(0.5, plan.detail));
  for (let i = 0; places.length < want && i < count * 6; i++) {
    const a = hash01(plan.seed * 3 + i) * Math.PI * 2;
    const r = 0.25 + Math.sqrt(hash01(plan.seed + i * 17)) * 0.55;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (away.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 0.05)) continue;
    places.push(place(x, -0.01, z, 0.8 + hash01(i) * 0.5));
  }
  sectors(places, middle).forEach((group, k) => {
    shop.startPiece("weapons", k);
    for (const m of group) shop.zone([middle(m).setY(0)], 0.035, { exact: true });
    shop.many(new THREE.SphereGeometry(size, 10, 8), { color, glow: 0.25, rim: 0.4 }, group);
  });
  shop.part = undefined;
}
const middle = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);

const spots = (shop: Workshop, list: Spot[], s: number, small: number): THREE.Vector3[] => {
  list.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  return list.map((p) => new THREE.Vector3(p.x, 0.02, p.z));
};

/** A neutrophil: a nucleus in lobes, many granules, short outgrowths. */
function neutrophil(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg } = segments(plan);
  const body: Body = { x: 0.82, y: 0.45, z: 0.82, rod: 0, uneven: 0.035, seed: plan.seed % 13, arms: [{ a: 0.3, wide: 0.5, grow: 0.16 }, { a: 2.2, wide: 0.4, grow: 0.1 }, { a: 4.4, wide: 0.45, grow: 0.12 }] };
  skin(shop, body, seg, { membrane: 0x6db7e8, edge: 0xd4efff, plasm: 0x2f6f9f });
  const dna = neutrophilNucleus(shop, plan);
  weapons(shop, plan, 70, 0xf1d98a, 0.022, [{ x: 0, z: 0, r: 0.42 }]);
  return { ...blank(body), dna };
}

/** A platelet: a shard of a cell without a nucleus, with granules and feelers. */
function platelet(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg } = segments(plan);
  const arms = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * Math.PI * 2 + 0.2, wide: 0.17, grow: 0.42 }));
  const body: Body = { x: 0.6, y: 0.26, z: 0.6, rod: 0, uneven: 0.03, seed: plan.seed % 13, arms };
  skin(shop, body, seg, { membrane: 0xe58ac0, edge: 0xffd6ee, plasm: 0x8a3f72 });
  weapons(shop, plan, 26, 0xf6c0ff, 0.03, []);
  return blank(body);
}

/** A macrophage: a bean nucleus, food vacuoles with what it ate, long outgrowths. */
function macrophage(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg, small } = segments(plan);
  const body: Body = { x: 0.88, y: 0.46, z: 0.8, rod: 0, uneven: 0.04, seed: plan.seed % 17, arms: [{ a: 0.1, wide: 0.32, grow: 0.32, blunt: false }, { a: 1.7, wide: 0.3, grow: 0.22 }, { a: 3.4, wide: 0.35, grow: 0.28 }, { a: 4.9, wide: 0.3, grow: 0.2 }] };
  skin(shop, body, seg, { membrane: 0xd9a65f, edge: 0xffe1b0, plasm: 0x8a5a2b });
  const core = nucleus(shop, { x: -0.18, z: -0.14, r: 0.28 }, plan.seed, small);
  const power = spots(shop, [{ x: 0.42, z: -0.34, turn: 0.4, size: 0.7 }, { x: -0.5, z: 0.3, turn: 1.1, size: 0.7 }, { x: 0.1, z: 0.45, turn: 0.1, size: 0.7 }], plan.seed, small);
  golgi(shop, { x: 0.22, z: -0.04, turn: 0.7, size: 0.6 }, plan.seed, plan.detail);
  const bags: [number, number, number][] = [
    [0.45, 0.14, 0.17],
    [0.2, 0.28, 0.12],
    [-0.3, 0.34, 0.14],
  ];
  const meals: THREE.Object3D[] = [];
  for (const [x, z, r] of bags) {
    shop.startPiece("foodVacuole");
    shop.zone([new THREE.Vector3(x, 0, z)], r);
    shop.mesh(new THREE.SphereGeometry(r, 20, 14).scale(1, 0.5, 1), { color: COLOR.vacuole, opacity: 0.45, rim: 0.8 }).position.set(x, 0, z);
    const meal = shop.mesh(new THREE.CapsuleGeometry(r * 0.25, r * 0.55, 4, 8).rotateZ(Math.PI / 2), { color: 0x9fe36b, glow: 0.2 });
    meal.position.set(x, 0.02, z);
    meals.push(meal);
  }
  weapons(shop, plan, 24, 0xe98bb8, 0.02, [{ x: -0.18, z: -0.14, r: 0.3 }, ...bags.map(([x, z, r]) => ({ x, z, r }))]);
  const all = ribosomes(shop, body, plan, [{ x: -0.18, z: -0.14, r: 0.3 }, ...bags.map(([x, z, r]) => ({ x, z, r }))], []);
  shop.part = undefined;
  return {
    ...core,
    ribosomes: all,
    power,
    rim: rim(body),
    // only as many meals as the model says are being digested
    blood: (look) => meals.forEach((m, i) => (m.visible = i < Math.ceil(look.load))),
  };
}

/** The three lymphocytes: a large nucleus that fills most of the cell. */
function lymphocyte(shop: Workshop, plan: CellPlan, kind: "helper" | "killer" | "bcell"): Anatomy {
  const { seg, small } = segments(plan);
  const body: Body = { x: 0.74, y: 0.5, z: 0.74, rod: 0, uneven: 0.015, seed: plan.seed % 11 };
  const tone = kind === "helper" ? { membrane: 0x9b8cf0, edge: 0xe0d9ff, plasm: 0x4d3f9e } : kind === "killer" ? { membrane: 0xd87bd0, edge: 0xffd6fa, plasm: 0x7d3a78 } : { membrane: 0x5fc78b, edge: 0xc8ffdd, plasm: 0x2b7050 };
  skin(shop, body, seg, tone);
  const nuc = { x: -0.08, z: 0, r: 0.4 };
  const core = nucleus(shop, nuc, plan.seed, small);
  const power = spots(shop, [{ x: 0.5, z: -0.22, turn: 0.7, size: 0.55 }, { x: 0.44, z: 0.34, turn: -0.5, size: 0.55 }], plan.seed, small);
  let sheet: THREE.Matrix4[] = [];
  if (kind === "bcell") sheet = reticulum(shop, nuc, plan, 3, [0.3, 2.6]);
  if (kind === "killer") weapons(shop, plan, 30, 0xff6b6b, 0.028, [{ x: nuc.x, z: nuc.z, r: nuc.r + 0.04 }]);
  if (kind === "helper") golgi(shop, { x: 0.46, z: 0.05, turn: 1.4, size: 0.5 }, plan.seed, plan.detail);
  const all = ribosomes(shop, body, plan, [nuc], sheet);
  sectors(marks(body, Math.round(26 * Math.max(0.5, plan.detail)), 0.015), middle).forEach((group, k) => {
    shop.startPiece("receptors", k);
    for (const m of group) shop.zone([middle(m)], 0.05, { outer: true });
    for (const g of [new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6).translate(0, 0.02, 0), new THREE.SphereGeometry(0.02, 8, 6).translate(0, 0.065, 0)]) shop.many(g, { color: tone.edge, glow: 0.35, rim: 0.4 }, group);
  });
  const free: THREE.Object3D[] = [];
  if (kind === "bcell" && plan.blood?.antibodies) {
    const around = new THREE.Group();
    shop.group.add(around);
    free.push(around);
    const places = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + 0.4;
      const r = 0.9 + 0.08 * hash01(i + plan.seed);
      return new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * r, 0.02, Math.sin(a) * r), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)), new THREE.Vector3(1.3, 1.3, 1.3));
    });
    places.forEach((m, i) => {
      shop.startPiece("antibodies", i);
      shop.zone([middle(m)], 0.06, { outer: true });
      for (const g of ygeometry()) shop.many(g, { color: 0xffe27a, glow: 0.4 }, [m], around);
    });
  }
  shop.part = undefined;
  return { ...core, ribosomes: all, power, rim: rim(body), blood: (look) => free.forEach((o) => (o.visible = look.antibodyTotal > 0)) };
}

/** A blast: a huge nucleus, crowded ribosomes, surface marks, and the sour water around it. */
function blast(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg, small } = segments(plan);
  const body: Body = { x: 0.86, y: 0.55, z: 0.86, rod: 0, uneven: 0.03, seed: plan.seed % 19 };
  skin(shop, body, seg, { membrane: 0xa5cf5a, edge: 0xe9ffb8, plasm: 0x3f6b4f });
  const nuc = { x: -0.04, z: -0.02, r: 0.5 };
  const core = nucleus(shop, nuc, plan.seed, small);
  const power = spots(shop, [{ x: 0.6, z: 0.3, turn: 0.4, size: 0.55 }, { x: -0.55, z: 0.4, turn: -0.6, size: 0.55 }], plan.seed, small);
  // twice as many free ribosomes as in a resting cell: a textbook sign of a cell that divides fast
  const many = { ...plan, detail: Math.min(1, plan.detail) * 2.2 };
  const all = ribosomes(shop, body, many, [{ ...nuc, r: nuc.r - 0.02 }], []);
  let tags: THREE.Object3D | null = null;
  if (plan.blood?.marker) {
    const group = new THREE.Group();
    shop.group.add(group);
    tags = group;
    const count = Math.round(18 * Math.max(0.6, plan.detail));
    const spots = Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + 0.3;
      return bodyPoint(body, Math.cos(a), 0, Math.sin(a), -0.03);
    });
    sectors(spots, (p) => p).forEach((some, k) => {
      shop.startPiece("markerTags", k);
      for (const p of some) {
        shop.zone([p], 0.05, { outer: true });
        shop.mesh(new THREE.OctahedronGeometry(0.038, 0), { color: 0xffe14d, glow: 0.4 }, group).position.copy(p);
      }
    });
  }
  shop.part = "shieldCoat";
  shop.zone(outline(body, -0.07), 0.035, { closed: true, outer: true });
  shop.mesh(rimGeometry(body, -0.09, -0.075, -0.01, seg), { color: 0xaee8ff, opacity: 0.55, rim: 0.8 });
  let cloud: THREE.Mesh | null = null;
  if (plan.blood?.acid) {
    shop.part = "acidCloud";
    shop.zone(outline(body, -0.22), 0.09, { closed: true, outer: true });
    cloud = shop.mesh(rimGeometry(body, -0.32, -0.1, -0.02, seg), { color: 0xff7a3a, opacity: 0.3, rim: 0.2 });
  }
  shop.part = undefined;
  return {
    ...core,
    ribosomes: all,
    power,
    rim: rim(body),
    blood: (look) => {
      if (tags) tags.visible = look.marker !== false;
      if (cloud) (cloud.material as THREE.Material).opacity = 0.12 + 0.35 * look.acid;
    },
  };
}

export function buildBlood(shop: Workshop, plan: CellPlan, kind: BloodKind): Anatomy {
  if (kind === "erythrocyte") return erythrocyte(shop, plan);
  if (kind === "macrophage") return macrophage(shop, plan);
  if (kind === "neutrophil") return neutrophil(shop, plan);
  if (kind === "platelet") return platelet(shop, plan);
  if (kind === "blast") return blast(shop, plan);
  return lymphocyte(shop, plan, kind);
}
