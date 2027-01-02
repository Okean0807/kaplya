import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { ribosomeGroups } from "./euk-parts.ts";
import { COLOR, tangle } from "./organelles.ts";
import type { Anatomy } from "./live.ts";
import { place, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";

/**
 * The square salt lover: a flat tile, thinner than it is wide, with a membrane of ether lipids, patches of the purple
 * membrane that catch light, bubbles of gas, a loose ring of DNA and a store of potassium. No nucleus and no whips.
 * A drawing from a textbook: the model keeps none of these places.
 */
const C = { skin: 0xe8608f, skinDark: 0x7a2f50, edge: 0xffd3e2, plasm: 0xb8406f, pigment: 0xd01f6e, gas: 0xf2fbff, gasRim: 0x9fd0e8, ion: 0xb58cff };
/** Half side of the square and depth of the tile under the section. */
const HALF = 0.76;
const DEEP = 0.2;

/** A point of the square outline with its corners just rounded off; `k` moves it inwards or outwards. */
export function squarePoint(a: number, inset: number, y = 0, out = new THREE.Vector3()): THREE.Vector3 {
  const flat = (v: number) => Math.sign(v) * Math.abs(v) ** 0.2;
  const half = HALF - inset;
  return out.set(flat(Math.cos(a)) * half, y, flat(Math.sin(a)) * half);
}

function geometry(pos: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A band between two outlines of the square: a flat rim when the heights agree, a wall when the insets agree. */
function band(seg: number, from: readonly [inset: number, y: number], to: readonly [inset: number, y: number]) {
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    for (const [inset, y] of [from, to]) pos.push(...squarePoint(a, inset, y, v).toArray());
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return geometry(pos, idx);
}

function floor(seg: number, inset: number, y: number) {
  const pos: number[] = [0, y, 0];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    pos.push(...squarePoint((i / seg) * Math.PI * 2, inset, y, v).toArray());
    if (i < seg) idx.push(0, i + 2, i + 1);
  }
  return geometry(pos, idx);
}

export function buildHalo(shop: Workshop, plan: CellPlan): Anatomy {
  const seg = plan.detail < 0.5 ? 72 : 128;
  const s = plan.seed;
  const ring = (inset: number, y: number) => Array.from({ length: 64 }, (_, i) => squarePoint((i / 64) * Math.PI * 2, inset, y));

  shop.part = "etherMembrane";
  shop.zone(ring(0.01, 0), 0.03, { closed: true, outer: true });
  shop.mesh(band(seg, [0, 0], [0.01, -DEEP]), { color: C.skin, rim: 0.6, opacity: 0.55 });
  shop.mesh(floor(seg, 0.01, -DEEP), { color: C.skinDark, opacity: 0.6, rim: 0.2 });
  shop.mesh(band(seg, [0, 0.004], [0.014, 0.004]), { color: C.edge, glow: 0.3 });
  shop.mesh(band(seg, [0.014, 0], [0.036, 0]), { color: C.skinDark });
  shop.mesh(band(seg, [0.036, 0.004], [0.048, 0.004]), { color: C.edge, glow: 0.3 });

  shop.part = "plasm";
  shop.zone([new THREE.Vector3(-0.25, -0.1, 0), new THREE.Vector3(0.25, -0.1, 0)], 0.5, { flat: true });
  shop.mesh(floor(seg, 0.05, -0.1), { color: C.plasm, opacity: 0.35, rim: 0, glow: 0.1 });

  // patches of the purple membrane, set into the skin all round and on the floor of the tile
  shop.part = "rhodopsin";
  const patches: THREE.Matrix4[] = [];
  const around = Math.round(28 * (0.5 + plan.detail * 0.5));
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < around; i++) {
    const at = squarePoint((i / around) * Math.PI * 2 + 0.11, 0.06, -0.012);
    patches.push(new THREE.Matrix4().compose(at, turn.setFromAxisAngle(up, hash01(s + i) * 6), new THREE.Vector3(1, 1, 1)));
    if (i % 4 === 0) shop.zone([at], 0.04);
  }
  for (let i = 0; i < Math.round(12 * plan.detail); i++) {
    const at = squarePoint(i * 2.39996, 0.12 + hash01(s * 7 + i) * 0.45, -DEEP + 0.012);
    patches.push(new THREE.Matrix4().compose(at, turn.setFromAxisAngle(up, i), new THREE.Vector3(1.6, 1, 1.6)));
  }
  shop.many(new THREE.CylinderGeometry(0.035, 0.035, 0.016, 6), { color: C.pigment, glow: 0.3, rim: 0.4 }, patches);

  // gas vesicles: pointed bubbles in little rafts near the four sides
  shop.part = "gasVesicles";
  const bubbles: THREE.Matrix4[] = [];
  const per = Math.max(3, Math.round(8 * plan.detail));
  for (let side = 0; side < 4; side++) {
    const a = side * (Math.PI / 2) + Math.PI / 5;
    const centre = squarePoint(a, 0.2, -0.02);
    shop.zone([centre], 0.09);
    for (let k = 0; k < per; k++) {
      const x = centre.x + (hash01(s + side * 31 + k) - 0.5) * 0.2;
      const z = centre.z + (hash01(s + side * 47 + k * 3) - 0.5) * 0.2;
      bubbles.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -0.02 - hash01(k * 5 + side) * 0.06, z), turn.setFromAxisAngle(up, a + hash01(k + side) * 0.8), new THREE.Vector3(2.1, 1, 1)));
    }
  }
  shop.many(new THREE.SphereGeometry(0.024, 10, 8), { color: C.gas, opacity: 0.72, rim: 0.9, glow: 0.15 }, bubbles);

  shop.part = "nucleoid";
  const loop = tangle(s, 72, 0.3, 0.05, 0.28);
  shop.tube(loop, 0.0095, { color: COLOR.dna, glow: 0.22, rim: 0.5 }, undefined, true, 8).position.set(0, -0.03, 0);
  shop.zone(loop, 0.022, { closed: true });

  const inside = (i: number, salt: number, count: number, size: number) => {
    const list: THREE.Matrix4[] = [];
    for (let k = 0; k < count; k++) {
      const x = (hash01(s * salt + k * i) - 0.5) * 1.3;
      const z = (hash01(s * salt + 97 + k * 7) - 0.5) * 1.3;
      if (Math.hypot(x / 0.34, z / 0.31) < 0.85 && hash01(k * 13 + salt) > 0.1) continue;
      list.push(place(x, -0.09 + hash01(k * 11 + salt) * 0.075, z, size + hash01(k + salt) * 0.4));
    }
    return list;
  };
  shop.part = "potassium";
  const ions = inside(5, 53, Math.round(110 * plan.detail), 0.8);
  for (const m of ions) shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.016, { exact: true });
  shop.many(new THREE.SphereGeometry(0.014, 10, 8), { color: C.ion, glow: 0.35 }, ions);

  const makers = ribosomeGroups(shop, [{ places: inside(3, 29, Math.round(300 * plan.detail), 0.8), size: 0.0115, glow: 0.12 }], 1);

  shop.part = undefined;
  return {
    dna: loop.map((p) => p.clone().setY(Math.max(p.y, 0))),
    gates: [],
    ribosomes: makers,
    // the respiratory chain sits in the membrane, all round the tile
    power: Array.from({ length: 24 }, (_, i) => squarePoint((i / 24) * Math.PI * 2, 0.06, -0.02)),
    rim: (a, out) => out.copy(squarePoint(a, 0.02)),
  };
}
