import * as THREE from "three";
import { cellMaterial, createCellUniforms } from "./cell-material.ts";
import { cellShape, shadowShape } from "./cell-shapes.ts";
import {
  DEAD_BUCKET,
  FLAG_ATTACHED,
  FLAG_DEAD,
  FLAG_DORMANT,
  FLAG_FAVORED,
  FLAG_LINEAGE,
  FLAG_MATE,
  FLAG_SELECTED,
  FLAG_STUCK,
  isBloodBucket,
  ORG_CAPACITY,
  ORG_BUCKETS,
  type OrgFrame,
} from "./data.ts";
import { FLAGELLA_MAX } from "./effects.ts";
import { LASHED } from "./edge.ts";
import { Motion } from "./motion.ts";

const HALO_CAPACITY = 256;
/** Cells closer than this to the camera (scene units) use the detailed geometry. */
export const NEAR_DISTANCE = 5.5;
/** Most cells drawn with the detailed geometry at once; the closest ones get it. */
export const NEAR_MAX = 48;
/** The same for solid bodies, that is for the Low level. */
const NEAR_MAX_SOLID = 6;

const RED_CELL = ORG_BUCKETS.indexOf("erythrocyte");
const GRAZER = ORG_BUCKETS.indexOf("graze");
const ALGA = ORG_BUCKETS.indexOf("photo");

/** A clumped red cell; the shader takes away the scarlet ring and the wet shine as well, on every level of quality. */
export const CLUMP_TONE = { h: 0.965, s: 0.7, l: 0.125 } as const;

const FLAG_SEGMENTS = 14;

/** A pair of crossed ribbons trailing behind the cell (local -x), waving in the vertex shader. */
function flagellumGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uu: number[] = [];
  const idx: number[] = [];
  for (let pass = 0; pass < 2; pass++) {
    const base = pos.length / 3;
    for (let k = 0; k <= FLAG_SEGMENTS; k++) {
      const u = k / FLAG_SEGMENTS;
      const x = -0.9 - u * 2.3;
      const w = 0.05 * (1 - u * 0.75);
      if (pass === 0) pos.push(x, w, 0, x, -w, 0);
      else pos.push(x, 0, w, x, 0, -w);
      uu.push(u, u);
    }
    for (let k = 0; k < FLAG_SEGMENTS; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aU", new THREE.Float32BufferAttribute(uu, 1));
  g.setIndex(idx);
  return g;
}

/** Far cells are never all of one kind, so a group starts small and doubles when it must. */
const START = 64;

/** Buffers of one group of bodies. */
type Group = { mesh: THREE.InstancedMesh; fx: THREE.InstancedBufferAttribute; anim: THREE.InstancedBufferAttribute; size: number };

const dynamic = (n: number, of: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * of), of).setUsage(THREE.DynamicDrawUsage);

export class OrganismLayer {
  readonly group = new THREE.Group();
  readonly uniforms = createCellUniforms();
  readonly motion: Motion;
  /** groups[bucket * 2 + lod]; lod 0 = far (coarse), 1 = near (detailed). */
  private groups: Group[] = [];
  private halo: THREE.InstancedMesh;
  private shadow: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Order of drawing: far to near for a clear body, near to far for a solid one. */
  private order: number[] = [];
  private far: Float32Array;
  private clear = true;
  private readonly capacity: number;
  private flag: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private flagAttrs: { color: THREE.InstancedBufferAttribute; beat: THREE.InstancedBufferAttribute };
  private counts: number[] = [];
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private pos = new THREE.Vector3();
  private scl = new THREE.Vector3();
  private color = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  /** Cells drawn with the detailed geometry in the last update (for the report and tests). */
  nearCount = 0;
  flagellaCount = 0;
  flagellaOn = false;

  constructor(capacity = ORG_CAPACITY, _segments = 48, shadows = true) {
    void _segments;
    this.capacity = capacity;
    this.motion = new Motion(capacity);
    this.far = new Float32Array(capacity);
    for (const bucket of ORG_BUCKETS) {
      const mat = cellMaterial(bucket, this.uniforms);
      const single = isBloodBucket(ORG_BUCKETS.indexOf(bucket));
      for (let lod = 0; lod < 2; lod++) {
        if (single && lod === 1) {
          // one body for both distances: the slot of the near one holds the same group and is never filled
          this.groups.push(this.groups[this.groups.length - 1]!);
          continue;
        }
        const size = Math.min(capacity, START);
        const mesh = new THREE.InstancedMesh(cellShape(bucket, lod === 1 ? "near" : "far"), mat, size);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false;
        // over the ground of the lens (1), under the hairs (2), the particles and the surface
        mesh.renderOrder = 1.5;
        this.groups.push(this.fit({ mesh, fx: dynamic(0, 4), anim: dynamic(0, 4), size: 0 }, size));
        this.group.add(mesh);
      }
    }
    this.shadow = new THREE.InstancedMesh(
      shadowShape(),
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec2 vAt; varying float vDark;
          void main() {
            vAt = position.xz;
            // the second row of the matrix is free in a flat spot: it carries the darkness
            vDark = instanceMatrix[1].y;
            vec4 at = instanceMatrix * vec4(position.x, 0.0, position.z, 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * at;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vAt; varying float vDark;
          void main() {
            float d = 1.0 - min(1.0, dot(vAt, vAt));
            gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * vDark);
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      capacity,
    );
    this.shadow.count = 0;
    this.shadow.frustumCulled = false;
    this.shadow.renderOrder = 1.3;
    this.shadow.visible = shadows;
    this.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.shadow);
    // Thin selection ring: the tube is 2.5% of its radius, so it stays a line at every zoom.
    const ringGeom = new THREE.TorusGeometry(1, 0.02, 6, 72);
    ringGeom.rotateX(Math.PI / 2);
    this.halo = new THREE.InstancedMesh(
      ringGeom,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }),
      HALO_CAPACITY,
    );
    this.halo.count = 0;
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 9;
    this.halo.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(HALO_CAPACITY * 3), 3);
    this.group.add(this.halo);

    const fg = flagellumGeometry();
    this.flagAttrs = { color: dynamic(FLAGELLA_MAX, 3), beat: dynamic(FLAGELLA_MAX, 2) };
    fg.setAttribute("aColor", this.flagAttrs.color);
    fg.setAttribute("aBeat", this.flagAttrs.beat);
    this.flag = new THREE.InstancedMesh(
      fg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
          attribute float aU; attribute vec3 aColor; attribute vec2 aBeat;
          varying vec3 vCol; varying float vA;
          void main() {
            // the wave runs from the body to the tip and grows on the way; a quick cell beats wider and faster
            float amp = 0.5 * aU * (0.45 + 0.55 * aBeat.y);
            float w = aBeat.x * 1.6 - aU * 8.5;
            vec3 p = position;
            p.z += sin(w) * amp;
            p.y += cos(w * 0.93) * amp * 0.45;
            vCol = mix(aColor, vec3(1.0), 0.25 + 0.3 * aU);
            vA = 1.0 - aU * 0.72;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vCol; varying float vA;
          void main() {
            gl_FragColor = vec4(vCol, vA);
            #include <colorspace_fragment>
          }`,
      }),
      FLAGELLA_MAX,
    );
    this.flag.count = 0;
    this.flag.frustumCulled = false;
    this.flag.visible = false;
    this.flag.renderOrder = 2;
    this.flag.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.flag);
  }

  /** Gives a group room for `size` cells. */
  private fit(g: Group, size: number): Group {
    const m = g.mesh;
    const grow = (from: ArrayLike<number>, of: number) => {
      const a = dynamic(size, of);
      a.array.set(from as Float32Array);
      return a;
    };
    const matrices = g.size > 0 ? m.instanceMatrix.array : [];
    const colors = g.size > 0 && m.instanceColor ? m.instanceColor.array : [];
    // tells the renderer to forget the old buffers
    if (g.size > 0) m.dispose();
    m.instanceMatrix = grow(matrices, 16);
    m.instanceColor = grow(colors, 3);
    g.fx = grow(g.fx.array, 4);
    g.anim = grow(g.anim.array, 4);
    m.geometry.setAttribute("aFx", g.fx);
    m.geometry.setAttribute("aAnim", g.anim);
    g.size = size;
    return g;
  }

  setShadows(on: boolean) {
    this.shadow.visible = on;
  }

  /** Clear bodies cost blending; the Low level draws the same look solid. */
  setClear(on: boolean) {
    this.uniforms.uFine.value = on ? 1 : 0;
    if (this.clear === on) return;
    this.clear = on;
    for (const g of new Set(this.groups)) {
      const i = this.groups.indexOf(g);
      if (i % 2 === 0) {
        g.mesh.geometry.dispose();
        g.mesh.geometry = cellShape(ORG_BUCKETS[i / 2]!, on ? "far" : "plain");
        g.mesh.geometry.setAttribute("aFx", g.fx);
        g.mesh.geometry.setAttribute("aAnim", g.anim);
      }
      // still in the list of clear things, so that the water is drawn before them
      (g.mesh.material as THREE.Material).blending = on ? THREE.NormalBlending : THREE.NoBlending;
    }
  }

  setGlow(gain: number) {
    this.uniforms.uGain.value = gain;
  }

  setFlagella(on: boolean) {
    this.flagellaOn = on;
    this.flag.visible = on;
  }

  update(frame: OrgFrame, timeSec: number, cam: THREE.Vector3) {
    this.uniforms.uTime.value = timeSec;
    const { order, far, counts, groups, motion } = this;
    counts.length = groups.length;
    counts.fill(0);
    let halos = 0;
    let near = 0;
    let flags = 0;
    let shadows = 0;
    const lamp = this.uniforms.uLamp.value;
    const nearSq = NEAR_DISTANCE * NEAR_DISTANCE;
    order.length = 0;
    for (let i = 0; i < frame.count; i++) {
      if (frame.radius[i] === 0) continue; // shown as a section instead
      far[i] = (frame.x[i]! - cam.x) ** 2 + (frame.y[i]! - cam.y) ** 2 + (frame.z[i]! - cam.z) ** 2;
      order.push(i);
    }
    order.sort((a, b) => far[a]! - far[b]!);
    const nearMax = this.clear ? NEAR_MAX : NEAR_MAX_SOLID;
    const nearEnd = order.length > nearMax ? Math.min(nearSq, far[order[nearMax]!]!) : nearSq;
    if (this.clear) order.reverse();
    for (const i of order) {
      const b = frame.bucket[i]!;
      const f = frame.flags[i]!;
      const dormant = (f & FLAG_DORMANT) !== 0;
      const dead = b === DEAD_BUCKET || (f & FLAG_DEAD) !== 0;
      const isNear = !isBloodBucket(b) && far[i]! < nearEnd;
      const mi = b * 2 + (isNear ? 1 : 0);
      let g = groups[mi]!;
      const slot = counts[mi]!++;
      if (slot >= g.size) g = this.fit(g, Math.min(this.capacity, g.size * 2));
      if (isNear) near++;
      // a newborn swells to its size
      const r = frame.radius[i]! * (1 - 0.28 * frame.born[i]! ** 2) * (dead ? 0.8 : dormant ? 0.85 : 1);
      this.pos.set(frame.x[i]!, frame.y[i]!, frame.z[i]!);
      this.quat.setFromAxisAngle(this.up, frame.yaw[i]!);
      this.scl.set(r, r, r);
      this.matrix.compose(this.pos, this.quat, this.scl);
      g.mesh.setMatrixAt(slot, this.matrix);
      if (this.shadow.visible && !dead) {
        // the spot lies on the glass away from the lamp, wide and faint under a cell that floats high
        const y = this.pos.y;
        // and never far away: over the edge of the drop it would lie there without an owner
        const away = Math.hypot(this.pos.x - lamp.x, this.pos.z - lamp.z);
        const lean = Math.min(y / Math.max(0.5, lamp.y - y), (r * 0.9) / Math.max(0.01, away));
        const wide = r * (1.25 + 0.35 * y);
        const m = this.shadow.instanceMatrix.array;
        const k = shadows++ * 16;
        m.fill(0, k, k + 16);
        m[k] = m[k + 10] = wide;
        m[k + 5] = 0.62 / (1 + 0.9 * y);
        m[k + 12] = this.pos.x + (this.pos.x - lamp.x) * lean;
        m[k + 13] = 0.02;
        m[k + 14] = this.pos.z + (this.pos.z - lamp.z) * lean;
        m[k + 15] = 1;
      }
      const vigor = frame.vigor[i]!;
      const clumped = b === RED_CELL && !dead && !dormant && (f & FLAG_STUCK) !== 0;
      const hue = frame.hue[i]! / 360;
      if (dead) this.color.setHSL(0, 0, 0.36);
      else if (dormant) this.color.setHSL(hue, 0.28, 0.36);
      // a clump is dark plum against the scarlet of the working cells
      else if (clumped) this.color.setHSL(CLUMP_TONE.h, CLUMP_TONE.s, CLUMP_TONE.l);
      // red cells stand against ruby water, so their red is pure
      else if (b === RED_CELL) this.color.setHSL(0.99, 0.97, 0.44 + vigor * 0.1);
      // algae lean to emerald; every other colour is the one of the flat view
      else this.color.setHSL(b === ALGA ? hue + (0.4 - hue) * 0.3 : hue, 0.9, 0.5 + vigor * 0.09 + ((f & FLAG_ATTACHED) !== 0 ? 0.04 : 0));
      g.mesh.setColorAt(slot, this.color);
      const a = i * 4;
      const { anim } = motion;
      // plasma cells give no light of their own, so a glow below zero is free to tell the shader of a dull cell
      g.fx.setXYZW(slot, clumped ? -1 : frame.glow[i]!, frame.infect[i]!, b === GRAZER ? frame.school[i]! : 0, motion.way[i]!);
      g.anim.setXYZW(slot, anim[a]!, anim[a + 1]!, anim[a + 2]!, anim[a + 3]!);

      if (this.flagellaOn && isNear && flags < FLAGELLA_MAX && LASHED[b] && frame.motile[i]! > 0.05 && !dead) {
        this.flag.setMatrixAt(flags, this.matrix);
        this.flagAttrs.color.setXYZ(flags, this.color.r, this.color.g, this.color.b);
        this.flagAttrs.beat.setXY(flags, anim[a]!, anim[a + 1]!);
        flags++;
      }

      const flagged = f & (FLAG_SELECTED | FLAG_FAVORED | FLAG_MATE | FLAG_LINEAGE);
      if (flagged && halos < HALO_CAPACITY) {
        const hr = frame.radius[i]! * ((f & FLAG_SELECTED) !== 0 ? 1.4 : 1.25) + 0.01;
        this.scl.set(hr, hr, hr);
        this.quat.identity();
        this.matrix.compose(this.pos, this.quat, this.scl);
        this.halo.setMatrixAt(halos, this.matrix);
        if (f & FLAG_SELECTED) this.color.set(0xffffff);
        else if (f & FLAG_MATE) this.color.set(0xff7ab8);
        else if (f & FLAG_FAVORED) this.color.set(0xffd25a);
        else this.color.set(0x7affd9);
        this.halo.setColorAt(halos, this.color);
        halos++;
      }
    }
    // only the filled part of a buffer is sent to the graphics chip
    const send = (a: THREE.InstancedBufferAttribute, n: number) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    };
    groups.forEach((g, i) => {
      if (i > 0 && g === groups[i - 1]) return; // the shared slot of a plasma cell
      const n = counts[i]!;
      g.mesh.count = n;
      g.mesh.visible = n > 0;
      if (n === 0) return;
      send(g.mesh.instanceMatrix, n);
      send(g.mesh.instanceColor!, n);
      send(g.fx, n);
      send(g.anim, n);
    });
    this.shadow.count = shadows;
    if (shadows > 0) send(this.shadow.instanceMatrix, shadows);
    this.halo.count = halos;
    if (halos > 0) {
      send(this.halo.instanceMatrix, halos);
      send(this.halo.instanceColor!, halos);
    }
    this.flag.count = flags;
    if (flags > 0) {
      send(this.flag.instanceMatrix, flags);
      send(this.flagAttrs.color, flags);
      send(this.flagAttrs.beat, flags);
    }
    this.nearCount = near;
    this.flagellaCount = flags;
  }

  /** Number of draw calls this layer adds at most. */
  get drawCalls() {
    return new Set(this.groups.filter((g) => g.mesh.count > 0)).size + (this.halo.count > 0 ? 1 : 0) + (this.flag.count > 0 ? 1 : 0) + (this.shadow.visible && this.shadow.count > 0 ? 1 : 0);
  }

  dispose() {
    for (const g of new Set(this.groups)) {
      g.mesh.geometry.dispose();
      (g.mesh.material as THREE.Material).dispose();
      g.mesh.dispose();
    }
    for (const m of [this.shadow, this.halo, this.flag]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}
