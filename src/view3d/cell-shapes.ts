import * as THREE from "three";
import type { OrgBucket } from "./data.ts";

/**
 * Bodies of the cells in the drop: the outlines of the flat view (`drawBeing` in sim/render.ts) made round.
 * Local +x is ahead, y is up, sizes are in cell radii. The outlines are signs of a role, not real anatomy.
 */
/** `plain`: the far body with half of the triangles, for the Low level. */
export type Detail = "plain" | "far" | "near";

type Point = readonly [x: number, y: number, z: number];

/** `aSway` is 0 on the body and grows to 1 at the tip of a hair or an arm; the vertex shader waves it. */
class Mold {
  /** Share of the rows and sides that is kept. */
  readonly keep: number;

  constructor(keep: number) {
    this.keep = keep;
  }

  private pos: number[] = [];
  private sway: number[] = [];
  private index: number[] = [];

  private add(p: Point, sway: number) {
    this.sway.push(sway);
    return this.pos.push(p[0], p[1], p[2]) / 3 - 1;
  }

  /** Closed skin between two poles; `at(t, a)` with t from 0 (front) to 1 (back) and a around the axis. */
  skin(rows: number, sides: number, at: (t: number, a: number) => Point, sway: (t: number) => number = () => 0) {
    if (this.keep < 1) {
      rows = Math.min(rows, Math.max(3, Math.round(rows * this.keep)));
      sides = Math.min(sides, Math.max(5, Math.round(sides * this.keep)));
    }
    const front = this.add(at(0, 0), sway(0));
    const first = front + 1;
    for (let r = 1; r <= rows; r++) {
      const t = r / (rows + 1);
      for (let s = 0; s < sides; s++) this.add(at(t, (s / sides) * Math.PI * 2), sway(t));
    }
    const back = this.add(at(1, 0), sway(1));
    const v = (r: number, s: number) => first + r * sides + (s % sides);
    for (let s = 0; s < sides; s++) {
      this.index.push(front, v(0, s), v(0, s + 1));
      for (let r = 0; r < rows - 1; r++) this.index.push(v(r, s), v(r + 1, s), v(r, s + 1), v(r, s + 1), v(r + 1, s), v(r + 1, s + 1));
      this.index.push(back, v(rows - 1, s + 1), v(rows - 1, s));
    }
  }

  /** Round string along a path; `wave` makes it a hair that moves. */
  string(rows: number, sides: number, path: (t: number) => Point, radius: (t: number) => number, wave = false) {
    const p = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const n = new THREE.Vector3();
    const b = new THREE.Vector3();
    this.skin(
      rows,
      sides,
      (t, a) => {
        p.set(...path(t));
        tangent.set(...path(Math.min(1, t + 0.01))).sub(b.set(...path(Math.max(0, t - 0.01)))).normalize();
        n.set(0, 1, 0);
        if (Math.abs(tangent.y) > 0.8) n.set(0, 0, 1);
        n.addScaledVector(tangent, -n.dot(tangent)).normalize();
        b.crossVectors(tangent, n);
        const r = radius(t);
        return [p.x + (n.x * Math.cos(a) - b.x * Math.sin(a)) * r, p.y + (n.y * Math.cos(a) - b.y * Math.sin(a)) * r, p.z + (n.z * Math.cos(a) - b.z * Math.sin(a)) * r];
      },
      wave ? (t) => Math.max(0.01, t * t) : undefined,
    );
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("aSway", new THREE.Float32BufferAttribute(this.sway, 1));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

/** Ellipsoid with its poles on the x axis. */
const egg =
  (cx: number, rx: number, ry: number, rz: number) =>
  (t: number, a: number): Point => {
    const s = Math.sin(t * Math.PI);
    return [cx + Math.cos(t * Math.PI) * rx, s * Math.cos(a) * ry, s * Math.sin(a) * rz];
  };

/** Outline of the flat view between two points on the axis with one control point, turned around the axis. */
const spindle =
  (front: number, midX: number, midZ: number, back: number, backZ: number, height: number) =>
  (t: number, a: number): Point => {
    const x = (1 - t) * (1 - t) * front + 2 * t * (1 - t) * midX + t * t * back;
    // the flat back of the outline is closed with a round cap
    const cap = Math.min(1, (1 - t) / 0.12);
    const r = 2 * t * (1 - t) * midZ + t * t * backZ * Math.sqrt(1 - (1 - cap) ** 2);
    return [x, Math.cos(a) * r * height, Math.sin(a) * r];
  };

function blob(t: number, a: number): Point {
  const [x, y, z] = egg(0, 1, 1, 1)(t, a);
  const flat = 1 - y * y;
  const lobes = 0.78 + 0.3 * flat * Math.sin(Math.atan2(z, x) * 3 + 0.7);
  return [x * lobes * 1.25, y * 0.6, z * lobes];
}

/** Arrow with swept wings and a notch between them: grazers of a school. */
function dart(t: number, a: number): Point {
  const side = Math.abs(Math.sin(a));
  const k = Math.min(1, t / 0.8);
  const back = Math.max(0, (t - 0.8) / 0.2);
  const r = 0.62 * k ** 0.9 * (1 - back);
  const tail = -0.35 - 0.6 * side * (1 - back);
  return [1.5 + (tail - 1.5) * k, Math.cos(a) * r * 0.55, Math.sin(a) * r];
}

function crumpled(t: number, a: number): Point {
  const [x, y, z] = egg(0, 1, 1, 1)(t, a);
  const r = 0.86 + 0.07 * Math.sin(x * 5 + 1) + 0.07 * Math.sin(y * 6 + z * 4);
  return [x * r, y * r * 0.8, z * r];
}

/** Second outline of the same skin; hairs that it lacks are folded into a point. */
function withSecond(g: THREE.BufferGeometry, other: THREE.BufferGeometry) {
  for (const [from, to] of [["position", "aDart"], ["normal", "aDartNormal"]] as const) {
    const a = new Float32Array(g.getAttribute("position").array.length);
    a.set(other.getAttribute(from).array);
    g.setAttribute(to, new THREE.BufferAttribute(a, 3));
  }
  other.dispose();
  return g;
}

/** A red cell: a disc that is thin in the middle, seen from above (the poles lie on the up axis). */
function biconcave(t: number, a: number): Point {
  const phi = t * Math.PI;
  const r = Math.sin(phi);
  const up = Math.cos(phi);
  const half = (0.16 + 0.5 * r ** 2 - 0.42 * r ** 6) * (0.62 + 0.38 * r);
  return [Math.cos(a) * r * 1.12, up >= 0 ? Math.abs(up) ** 0.45 * half : -(Math.abs(up) ** 0.45) * half, -Math.sin(a) * r * 1.12];
}

/** A phagocyte with short outgrowths (pseudopods). */
function ruffled(bumps: number, grow: number) {
  return (t: number, a: number): Point => {
    const [x, y, z] = egg(0, 1, 1, 1)(t, a);
    const k = 1 + grow * (1 - y * y) * Math.max(0, Math.sin(Math.atan2(z, x) * bumps)) ** 2;
    return [x * k, y * 0.68 * k, z * k];
  };
}

/** A thin shard with sharp feelers. */
function thorny(t: number, a: number): Point {
  const [x, y, z] = egg(0, 1, 1, 1)(t, a);
  const flat = 1 - y * y;
  const k = 0.78 + 0.95 * flat ** 3 * Math.max(0, Math.cos(Math.atan2(z, x) * 7)) ** 5;
  return [x * k, y * 0.42, z * k];
}

/** A big round cell with a slightly uneven edge. */
function swollen(t: number, a: number): Point {
  const [x, y, z] = egg(0, 1, 1, 1)(t, a);
  const k = 1.1 + 0.05 * Math.sin(x * 6 + 2) * Math.sin(z * 5);
  return [x * k, y * 0.9 * k, z * k];
}

/** Five arms in the plane of the glass, low and wide. */
function crawling(t: number, a: number): Point {
  const [x, y, z] = egg(0, 1, 1, 1)(t, a);
  const arm = Math.max(0, Math.cos(Math.atan2(z, x) * 5)) ** 1.5 * (1 - y * y) ** 1.5;
  const k = 0.88 + 0.42 * arm;
  return [x * k, y * 0.5, z * k];
}

/** A boat with six corners, cut like glass. */
function carved(t: number, a: number): Point {
  const x = Math.cos(t * Math.PI) * 1.45;
  const wide = Math.max(0.001, Math.min(1, (1.45 - Math.abs(x)) / 0.62)) * 0.74;
  // a rounded box across the axis, with ribs along it
  const c = Math.cos(a);
  const s = Math.sin(a);
  const box = 1 / Math.max(Math.abs(c) ** 4 + Math.abs(s) ** 4, 1e-6) ** 0.25;
  const rib = 1 + 0.06 * Math.cos(x * 13);
  return [x, c * box * wide * 0.62 * rib, s * box * wide * rib];
}

/** Wide open in front, drawn in behind. */
function gaping(t: number, a: number): Point {
  const [x, y, z] = egg(-0.05, 1.12, 0.8, 1)(t, a);
  const mouth = Math.max(0, (x - 0.35) / 0.72);
  return [x - 0.55 * mouth * Math.max(0, 1 - (y / 0.6) ** 2 - (z / 0.75) ** 2), y * (1 + 0.25 * mouth), z * (1 + 0.45 * mouth)];
}

/** A flat square tile that lies in the water: straight sides, corners just rounded off. */
function tile(t: number, a: number): Point {
  const phi = t * Math.PI;
  const flat = (v: number, k: number) => Math.sign(v) * Math.abs(v) ** k;
  const r = Math.max(0, Math.sin(phi)) ** 0.25;
  return [flat(Math.cos(a), 0.22) * r, flat(Math.cos(phi), 0.6) * 0.26, -flat(Math.sin(a), 0.22) * r];
}

/** Rings of armour on a barrel. */
function plated(t: number, a: number): Point {
  const [x, y, z] = egg(0, 1.3, 0.92, 0.95)(t, a);
  const ring = 1 + 0.09 * Math.cos(x * 15) * (1 - (x / 1.3) ** 2);
  return [x, y * ring, z * ring];
}

export function cellShape(bucket: OrgBucket, detail: Detail): THREE.BufferGeometry {
  const near = detail === "near";
  const rows = near ? 21 : 9;
  const sides = near ? 28 : 16;
  const m = new Mold(detail === "plain" ? 0.7 : 1);
  switch (bucket) {
    // plasma cells have one body for near and far, smooth enough for a close look
    case "erythrocyte":
      m.skin(9, 22, biconcave);
      break;
    case "macrophage":
      m.skin(10, 35, ruffled(5, 0.32));
      break;
    case "neutrophil":
      m.skin(9, 30, ruffled(5, 0.17));
      break;
    case "lymphocyte":
      m.skin(9, 26, egg(0, 0.95, 0.95, 0.95));
      break;
    case "blast":
      m.skin(9, 26, swollen);
      break;
    case "platelet":
      m.skin(8, 42, thorny);
      break;
    case "germ":
      m.skin(7, 14, egg(0, 1.35, 0.55, 0.55));
      break;
    case "graze": {
      m.skin(rows, sides, egg(0, 1.2, 0.74, 0.74));
      const school = new Mold(m.keep);
      school.skin(rows, sides, dart);
      const n = near ? 40 : 12;
      for (let i = 0; i < n; i++) {
        // even points on a sphere, pressed into the shape of the body
        const x = 1 - ((i + 0.5) / n) * 2;
        const a = i * 2.39996;
        const c = Math.sqrt(1 - x * x);
        const d: Point = [x, c * Math.cos(a), c * Math.sin(a)];
        m.string(near ? 2 : 1, 3, (t) => [d[0] * (1.15 + t * 0.36), d[1] * (0.7 + t * 0.36), d[2] * (0.7 + t * 0.36)], (t) => 0.045 * (1 - t), true);
      }
      return withSecond(m.done(), school.done());
    }
    case "hunt":
      m.skin(rows, sides, spindle(1.55, 0.1, 0.86, -0.95, 0, 0.95));
      break;
    case "scavenge":
      m.skin(near ? 22 : 9, near ? 36 : 22, blob);
      break;
    case "filter":
      m.skin(rows, sides, spindle(1.25, 0, 1.1, -0.85, 0.24, 0.75));
      break;
    case "sip":
      m.skin(near ? 17 : 7, near ? 24 : 12, egg(-0.2, 0.78, 0.4, 0.4));
      m.string(near ? 5 : 2, near ? 8 : 5, (t) => [0.45 + t * 1.45, 0, 0], (t) => 0.1 * (1 - t * 0.75) * Math.min(1, (1 - t) * 8));
      break;
    case "latch":
      m.string(
        near ? 34 : 17,
        near ? 14 : 8,
        (t) => {
          const a = 0.5 + t * (Math.PI * 1.75 - 0.5);
          return [Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72];
        },
        (t) => 0.23 * Math.sqrt(Math.min(1, Math.min(t, 1 - t) * 12)),
      );
      m.skin(near ? 11 : 4, near ? 16 : 7, (t, a) => {
        const [x, y, z] = egg(0.15, 0.3, 0.3, 0.3)(t, a);
        return [x, y, z - 0.05];
      });
      break;
    case "venom":
      m.skin(near ? 17 : 8, near ? 24 : 14, egg(0.15, 0.95, 0.7, 0.7));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const y = Math.cos(a) * 0.36;
        const z = Math.sin(a) * 0.36;
        m.string(near ? 9 : 3, near ? 5 : 3, (t) => [-0.4 - t * 1.45, y * (1 + t * 0.4), z * (1 + t * 0.4)], (t) => 0.07 * (1 - t * 0.8), true);
      }
      break;
    case "amoeba":
      m.skin(near ? 18 : 9, near ? 50 : 30, crawling);
      break;
    case "ciliate": {
      m.skin(near ? 17 : 8, near ? 24 : 14, egg(0, 1.28, 0.68, 0.76));
      const n = near ? 44 : 14;
      for (let i = 0; i < n; i++) {
        const x = 1 - ((i + 0.5) / n) * 2;
        const a = i * 2.39996;
        const c = Math.sqrt(1 - x * x);
        const [dx, dy, dz] = [x, c * Math.cos(a), c * Math.sin(a)];
        m.string(near ? 2 : 1, 3, (t) => [dx * (1.24 + t * 0.34), dy * (0.65 + t * 0.34), dz * (0.73 + t * 0.34)], (t) => 0.05 * (1 - t), true);
      }
      break;
    }
    case "whale":
      m.skin(rows, near ? 26 : 16, gaping);
      for (const side of [-1, 1]) m.string(near ? 7 : 2, near ? 8 : 4, (t) => [-0.95 - t * 0.65, 0, side * (0.08 + 0.62 * t * t)], (t) => 0.2 * (1 - t * 0.7), true);
      break;
    case "spirillum":
      m.string(near ? 60 : 44, near ? 12 : 5, (t) => {
        const a = t * Math.PI * 5;
        const k = 0.34 * Math.min(1, t * 8, (1 - t) * 8);
        return [1.6 - t * 3.2, Math.sin(a) * k, Math.cos(a) * k];
      }, (t) => 0.2 * Math.sqrt(Math.min(1, Math.min(t, 1 - t) * 12)));
      break;
    case "diatom":
      m.skin(near ? 27 : 9, near ? 24 : 12, carved);
      break;
    case "chain":
      for (const x of [1.2, 0.4, -0.4, -1.2]) m.skin(near ? 9 : 4, near ? 14 : 9, egg(x, 0.47, 0.47, 0.47));
      break;
    case "harpoon":
      m.skin(near ? 17 : 8, near ? 20 : 14, spindle(1.15, 0.1, 0.78, -0.9, 0.1, 0.8));
      m.string(near ? 5 : 1, near ? 8 : 4, (t) => [0.85 + t * 1.1, 0, 0], (t) => 0.13 * (1 - t * 0.94));
      for (const side of [-1, 1]) m.string(near ? 5 : 1, near ? 7 : 3, (t) => [-0.6 - t * 0.7, 0, side * (0.1 + t * 0.5)], (t) => 0.15 * (1 - t * 0.7), true);
      break;
    case "square":
      // the sides of the ring fall on the corners, so that they stay sharp at both details
      m.skin(near ? 13 : 8, near ? 32 : 16, tile);
      break;
    case "budding":
      m.skin(near ? 17 : 8, near ? 22 : 15, egg(-0.15, 1.02, 0.88, 0.92));
      m.skin(near ? 9 : 5, near ? 14 : 10, egg(1.02, 0.42, 0.4, 0.42));
      break;
    case "armadillo":
      m.skin(near ? 31 : 12, near ? 24 : 15, plated);
      break;
    case "cleaner":
      // a brush: bristles stand all around a capsule
      m.skin(near ? 19 : 8, near ? 22 : 14, egg(0, 1.18, 0.62, 0.66));
      for (let i = 0; i < (near ? 26 : 10); i++) {
        const n = near ? 26 : 10;
        const x = 1 - ((i + 0.5) / n) * 2;
        const a = i * 2.399;
        const side = Math.sqrt(1 - x * x);
        const [y, z] = [Math.cos(a) * side, Math.sin(a) * side];
        m.string(1, 3, (t) => [x * (1.08 + 0.34 * t), y * (0.55 + 0.36 * t), z * (0.58 + 0.38 * t)], (t) => (near ? 0.05 : 0.08) * (1 - t * 0.5), true);
      }
      break;
    case "dead":
      m.skin(near ? 13 : 6, near ? 18 : 8, crumpled);
      break;
    default:
      m.skin(rows, sides, egg(0, 1, 1, 1));
  }
  return m.done();
}

/** A ball inside the body: place and size in cell radii, colour, and how much of the colour of the cell it takes. */
export type Inner = { at: readonly [x: number, y: number, z: number, r: number]; tint: readonly [r: number, g: number, b: number, own: number] };
export const INNER_MAX = 3;

const NUCLEUS = [0.34, 0.24, 0.72, 0.25] as const;
const PALE = [1.25, 1.25, 1.25, 0.75] as const;
const DARK = [0.4, 0.42, 0.45, 0.8] as const;

/** Painted in this order: the last one lies on top. */
export const INNER: Record<OrgBucket, readonly Inner[]> = {
  photo: [
    { at: [0.05, 0, -0.45, 0.27], tint: NUCLEUS },
    { at: [-0.28, 0.1, 0.12, 0.42], tint: [0.12, 0.42, 0.12, 0.45] },
    { at: [0.42, 0.05, 0.22, 0.3], tint: [0.12, 0.42, 0.12, 0.45] },
  ],
  graze: [
    { at: [0.55, 0, 0.15, 0.2], tint: PALE },
    { at: [-0.6, 0, -0.15, 0.22], tint: PALE },
    { at: [-0.05, 0, 0, 0.33], tint: NUCLEUS },
  ],
  hunt: [
    { at: [-0.12, 0, 0, 0.24], tint: NUCLEUS },
    { at: [0.62, 0.1, 0, 0.19], tint: [0.95, 0.97, 1, 0] },
    { at: [0.68, 0.16, 0, 0.095], tint: [0.02, 0.05, 0.04, 0] },
  ],
  scavenge: [
    { at: [0.4, 0, 0.3, 0.2], tint: DARK },
    { at: [0.3, 0, -0.35, 0.15], tint: PALE },
    { at: [-0.2, 0, 0.1, 0.27], tint: NUCLEUS },
  ],
  filter: [{ at: [-0.45, 0, 0, 0.22], tint: NUCLEUS }],
  sip: [
    { at: [0.2, 0, 0, 0.2], tint: DARK },
    { at: [-0.45, 0, 0, 0.23], tint: NUCLEUS },
  ],
  latch: [{ at: [0.15, 0, -0.05, 0.17], tint: NUCLEUS }],
  venom: [
    { at: [0.2, 0, 0, 0.4], tint: DARK },
    { at: [0.5, 0.05, 0, 0.22], tint: NUCLEUS },
  ],
  amoeba: [
    { at: [0.42, 0.1, 0.3, 0.2], tint: PALE },
    { at: [0.2, 0.1, -0.4, 0.17], tint: [0.45, 0.85, 0.2, 0.1] },
    { at: [-0.18, 0, 0.05, 0.34], tint: NUCLEUS },
  ],
  ciliate: [
    { at: [-0.85, 0, 0.1, 0.17], tint: PALE },
    { at: [0.6, 0.2, 0.15, 0.24], tint: DARK },
    { at: [-0.3, 0, -0.1, 0.33], tint: NUCLEUS },
  ],
  whale: [
    { at: [0.35, 0.45, -0.42, 0.13], tint: [0.95, 0.97, 1, 0] },
    { at: [0.35, 0.45, 0.42, 0.13], tint: [0.95, 0.97, 1, 0] },
    { at: [-0.35, 0, 0, 0.34], tint: NUCLEUS },
  ],
  spirillum: [{ at: [0, 0, 0, 0.3], tint: DARK }],
  diatom: [
    { at: [0, 0.05, 0.36, 0.33], tint: [0.55, 0.5, 0.05, 0.3] },
    { at: [0, 0.05, -0.36, 0.33], tint: [0.55, 0.5, 0.05, 0.3] },
    { at: [0, 0, 0, 0.2], tint: NUCLEUS },
  ],
  chain: [
    { at: [1.2, 0, 0, 0.22], tint: DARK },
    { at: [0, 0, 0, 0.2], tint: DARK },
    { at: [-1.2, 0, 0, 0.22], tint: DARK },
  ],
  harpoon: [
    { at: [-0.1, 0, 0, 0.24], tint: NUCLEUS },
    { at: [0.45, 0.2, 0, 0.18], tint: [0.95, 0.97, 1, 0] },
    { at: [0.5, 0.28, 0, 0.09], tint: [0.05, 0.02, 0.02, 0] },
  ],
  square: [
    { at: [-0.42, 0.12, -0.35, 0.2], tint: [0.75, 0.18, 0.42, 0.3] },
    { at: [0.4, 0.12, 0.3, 0.22], tint: [0.75, 0.18, 0.42, 0.3] },
    { at: [0.35, 0.16, -0.4, 0.16], tint: [1, 0.97, 1, 0] },
  ],
  budding: [
    { at: [-0.45, 0, 0.12, 0.36], tint: PALE },
    { at: [0.25, 0, 0, 0.24], tint: NUCLEUS },
  ],
  armadillo: [{ at: [-0.55, 0, 0, 0.32], tint: [1, 0.86, 0.45, 0.15] }],
  cleaner: [
    { at: [0.35, 0, 0, 0.26], tint: [0.9, 1, 0.98, 0] },
    { at: [-0.45, 0, 0, 0.24], tint: DARK },
  ],
  dead: [{ at: [0.1, 0, 0.1, 0.35], tint: DARK }],
  erythrocyte: [],
  macrophage: [
    { at: [0.3, 0, 0.3, 0.2], tint: DARK },
    { at: [-0.35, 0, 0.2, 0.17], tint: PALE },
    { at: [-0.05, 0, -0.2, 0.38], tint: NUCLEUS },
  ],
  neutrophil: [
    { at: [-0.35, 0, 0, 0.27], tint: NUCLEUS },
    { at: [0, 0, 0.32, 0.27], tint: NUCLEUS },
    { at: [0.35, 0, -0.05, 0.25], tint: NUCLEUS },
  ],
  lymphocyte: [{ at: [0.05, 0, 0, 0.72], tint: NUCLEUS }],
  blast: [
    { at: [0, 0, 0, 0.72], tint: NUCLEUS },
    { at: [0.15, 0, 0.1, 0.2], tint: PALE },
  ],
  platelet: [
    { at: [-0.2, 0, 0.15, 0.24], tint: DARK },
    { at: [0.25, 0, -0.15, 0.18], tint: DARK },
  ],
  germ: [{ at: [0, 0, 0, 0.3], tint: DARK }],
};

/** One soft spot on the glass under every cell instead of shadow maps, for which the lamp drew the drop six more times. */
export const shadowShape = () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

export const trianglesOf = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;
