import * as THREE from "three";

/**
 * Body outline and shared builders for the cell section. The cell is about 1 in half-length, y points up and the
 * section plane is y = 0. Everything here is a drawing: the model stores no organelle shapes.
 */
export type Body = {
  /** Half-axes; a rod is a capsule of radius `y` with a straight part. */
  x: number;
  y: number;
  z: number;
  /** Half-length of the straight part of a rod, 0 for a rounded cell. */
  rod: number;
  /** Unevenness of the outline, share of the radius. */
  uneven: number;
  seed: number;
  /** Wave of the whole body along x: a spirillum. */
  bend?: number;
  /** Bulges of the outline at an angle of the section: false feet, or a groove when `grow` is negative. */
  arms?: readonly { a: number; wide: number; grow: number; /** Steep sides and a broad tip. */ blunt?: boolean }[];
};

const bump = (dx: number, dy: number, dz: number, seed: number) =>
  Math.sin(dx * 2.3 + seed) * 0.5 + Math.sin(dz * 3.1 + seed * 1.7 + dx) * 0.32 + Math.sin(dy * 2.7 + dz * 1.9 + seed * 0.6) * 0.3;

const swell = (b: Body, a: number) => {
  let k = 1;
  for (const m of b.arms!) {
    const d = Math.atan2(Math.sin(a - m.a), Math.cos(a - m.a)) / m.wide;
    k += m.grow * Math.exp(-(m.blunt ? d * d * d * d : d * d));
  }
  return k;
};

/** Outline with bulges. The inset goes along the normal, so that a membrane keeps its thickness on the side of a foot. */
function armedPoint(b: Body, dx: number, dy: number, dz: number, inset: number, out: THREE.Vector3): THREE.Vector3 {
  const a = Math.atan2(dz, dx);
  const flat = Math.hypot(dx, dz);
  // feet are flat: they fade towards the bottom of the cell
  const at = (t: number) => {
    const k = 1 + (swell(b, t) - 1) * flat * flat + b.uneven * bump(Math.cos(t) * flat, dy, Math.sin(t) * flat, b.seed);
    return [Math.cos(t) * b.x * k * flat, Math.sin(t) * b.z * k * flat] as const;
  };
  const [x, z] = at(a);
  const [x2, z2] = at(a + 1e-3);
  const tx = x2 - x;
  const tz = z2 - z;
  const len = Math.hypot(tx, tz) || 1;
  return out.set(x - (tz / len) * inset * flat, dy * (b.y - inset), z + (tx / len) * inset * flat);
}

/** Point of the surface in direction `d` (unit), moved inwards by `inset`. */
export function bodyPoint(b: Body, dx: number, dy: number, dz: number, inset: number, out = new THREE.Vector3()): THREE.Vector3 {
  straightPoint(b, dx, dy, dz, inset, out);
  out.z += bendAt(b, out.x);
  return out;
}

/** Sideways shift of the body at `x`; things inside are shifted by it as well. */
export const bendAt = (b: Pick<Body, "bend">, x: number) => (b.bend ? b.bend * Math.sin(x * 5) : 0);

function straightPoint(b: Body, dx: number, dy: number, dz: number, inset: number, out: THREE.Vector3): THREE.Vector3 {
  if (b.arms) return armedPoint(b, dx, dy, dz, inset, out);
  const k = 1 + b.uneven * bump(dx, dy, dz, b.seed);
  if (b.rod > 0) {
    // capsule: directions near the middle run along the straight part, the rest covers the round ends
    const share = 0.55;
    const s = Math.sign(dx);
    const ax = Math.abs(dx);
    const end = Math.max(0, (ax - share) / (1 - share));
    const side = Math.hypot(dy, dz) || 1;
    const across = Math.sqrt(1 - end * end);
    return out.set(
      s * (b.rod * Math.min(1, ax / share) + end * ((b.x - b.rod) * k - inset)),
      (dy / side) * across * (b.y * k - inset),
      (dz / side) * across * (b.z * k - inset),
    );
  }
  return out.set(dx * b.x * k - dx * inset, dy * (b.y * k - inset), dz * (b.z * k - inset));
}

/** Part of the way around the section, as angles from the front end. */
export type Arc = readonly [from: number, to: number];
const ROUND: Arc = [0, Math.PI * 2];

/** Lower half of the surface, moved inwards by `inset`. `top` lifts the edge above the section plane (radians). */
export function shellGeometry(b: Body, inset: number, seg: number, top = 0, arc = ROUND): THREE.BufferGeometry {
  const n = Math.max(6, Math.round((seg * (arc[1] - arc[0])) / (Math.PI * 2)));
  const g = new THREE.SphereGeometry(1, n, Math.min(28, Math.max(10, Math.round(seg / 2))), Math.PI - arc[1], arc[1] - arc[0], Math.PI / 2 - top, Math.PI / 2 + top);
  const p = g.attributes.position!;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    bodyPoint(b, v.x, v.y, v.z, inset, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Flat ring of the section between two insets: the cut edge of a wall or membrane. */
export function rimGeometry(b: Body, outer: number, inner: number, y: number, seg: number, arc = ROUND): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const a = arc[0] + (i / seg) * (arc[1] - arc[0]);
    for (const inset of [outer, inner]) {
      bodyPoint(b, Math.cos(a), 0, Math.sin(a), inset, v);
      pos.push(v.x, y, v.z);
    }
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return flat(pos, idx);
}

/** Filled section at height `y`. */
export function discGeometry(b: Body, inset: number, y: number, seg: number): THREE.BufferGeometry {
  if (b.bend) return bentDisc(b, inset, y, seg);
  const pos: number[] = [0, y, 0];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    bodyPoint(b, Math.cos(a), 0, Math.sin(a), inset, v);
    pos.push(v.x, y, v.z);
    if (i < seg) idx.push(0, i + 2, i + 1);
  }
  return flat(pos, idx);
}

/** A bent section is filled across, from side to side: a fan from the middle would leave the outline. */
function bentDisc(b: Body, inset: number, y: number, seg: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  const n = Math.round(seg / 2);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    for (const side of [1, -1]) {
      bodyPoint(b, Math.cos(a), 0, Math.sin(a) * side, inset, v);
      pos.push(v.x, y, v.z);
    }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return flat(pos, idx);
}

function flat(pos: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute("normal", new THREE.BufferAttribute(n, 3));
  return g;
}

export type P2 = { x: number; z: number };

/** A standing sheet along a path: two sides and a cut top edge. Folded membranes are made of it. */
export function sheetGeometry(path: readonly P2[], thickness: number, y0: number, y1: number, closed = false): { sides: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const n = path.length;
  const sides: number[] = [];
  const normals: number[] = [];
  const edge: number[] = [];
  const si: number[] = [];
  const ei: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!;
    const b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    const p = path[i]!;
    for (const s of [1, -1]) {
      const x = p.x + nx * s * thickness * 0.5;
      const z = p.z + nz * s * thickness * 0.5;
      sides.push(x, y1, z, x, y0, z);
      normals.push(nx * s, 0, nz * s, nx * s, 0, nz * s);
      edge.push(x, y1, z);
    }
  }
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = i * 4;
    const b = ((i + 1) % n) * 4;
    si.push(a, a + 1, b, a + 1, b + 1, b, a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);
    const c = i * 2;
    const d = ((i + 1) % n) * 2;
    ei.push(c, d, c + 1, c + 1, d, d + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(sides, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(si);
  return { sides: g, edge: flat(edge, ei) };
}

/** Path that runs to and fro between two sides: cristae and the endoplasmic reticulum. */
export function foldedPath(folds: number, steps: number, at: (fold: number, u: number) => P2): P2[] {
  const out: P2[] = [];
  for (let f = 0; f < folds; f++) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      out.push(at(f, f % 2 === 0 ? u : 1 - u));
    }
  }
  const curve = new THREE.CatmullRomCurve3(out.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, "centripetal");
  return curve.getPoints(out.length * 2).map((p) => ({ x: p.x, z: p.z }));
}

/** Outline of the section as points, for tap areas. */
export function outline(b: Body, inset: number, count = 48): THREE.Vector3[] {
  return Array.from({ length: count }, (_, i) => bodyPoint(b, Math.cos((i / count) * Math.PI * 2), 0, Math.sin((i / count) * Math.PI * 2), inset));
}
