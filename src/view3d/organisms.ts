import * as THREE from "three";
import {
  DEAD_BUCKET,
  FLAG_ATTACHED,
  FLAG_DORMANT,
  FLAG_FAVORED,
  FLAG_LINEAGE,
  FLAG_MATE,
  FLAG_SELECTED,
  ORG_BUCKETS,
  type OrgFrame,
} from "./data.ts";
import { FLAGELLA_MAX } from "./effects.ts";
import { shimmer } from "./noise.ts";

/** One simple silhouette per leading role. All point along local +x, scaled by the cell radius. */
function shapeFor(bucket: string, segments: number): THREE.BufferGeometry {
  const seg = Math.max(8, Math.round(segments / 6));
  switch (bucket) {
    case "photo":
      return new THREE.SphereGeometry(1, seg, Math.max(6, seg - 2));
    case "graze": {
      const g = new THREE.CapsuleGeometry(0.62, 1.1, 4, seg);
      g.rotateZ(Math.PI / 2);
      return g;
    }
    case "hunt": {
      const g = new THREE.ConeGeometry(0.8, 2.4, Math.max(6, seg - 2));
      g.rotateZ(-Math.PI / 2);
      return g;
    }
    case "scavenge":
      return new THREE.DodecahedronGeometry(1.05, 0);
    case "filter": {
      const g = new THREE.CylinderGeometry(1.35, 1.35, 0.45, seg);
      return g;
    }
    case "sip": {
      const g = new THREE.TorusGeometry(0.85, 0.34, 8, seg);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case "latch":
      return new THREE.BoxGeometry(1.7, 1.1, 1.1);
    case "venom": {
      const g = new THREE.TetrahedronGeometry(1.4, 0);
      g.rotateZ(Math.PI / 4);
      return g;
    }
    default:
      return new THREE.SphereGeometry(0.8, seg, Math.max(6, seg - 2));
  }
}

const HALO_CAPACITY = 256;
/** Cells closer than this to the camera (scene units) use the detailed geometry. */
export const NEAR_DISTANCE = 5.5;
const SEG_FAR = 8;
const SEG_NEAR = 36;

/** Shared uniforms of the cell materials: animation time for flicker and flagella. */
export type CellUniforms = { uTime: { value: number }; uGain: { value: number } };

function patchCellMaterial(mat: THREE.MeshStandardMaterial, u: CellUniforms) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u.uTime;
    sh.uniforms.uGain = u.uGain;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFx;\nvarying vec2 vFx;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFx = aFx;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uGain;\nvarying vec2 vFx;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vFx.x * uGain;
        float rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
        totalEmissiveRadiance += diffuseColor.rgb * rim * 0.5;
        float flick = 0.55 + 0.45 * sin(uTime * 15.0);
        totalEmissiveRadiance += vec3(1.0, 0.18, 0.1) * (vFx.y * 0.7 * flick + pow(vFx.y, 8.0) * 3.0);`,
      );
  };
  mat.customProgramCacheKey = () => "kaplya-cell";
}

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
      const x = -0.95 - u * 2.2;
      const w = 0.028 * (1 - u * 0.6);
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

export class OrganismLayer {
  readonly group = new THREE.Group();
  readonly uniforms: CellUniforms = { uTime: { value: 0 }, uGain: { value: 0 } };
  /** meshes[bucket * 2 + lod]; lod 0 = far (coarse), 1 = near (detailed). */
  private meshes: THREE.InstancedMesh[] = [];
  private fx: THREE.InstancedBufferAttribute[] = [];
  private halo: THREE.InstancedMesh;
  private flag: THREE.InstancedMesh;
  private flagAttrs: { color: THREE.InstancedBufferAttribute; motile: THREE.InstancedBufferAttribute; phase: THREE.InstancedBufferAttribute };
  private flagUniforms = { uTime: this.uniforms.uTime };
  private geoms: THREE.BufferGeometry[] = [];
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

  constructor(capacity: number, _segments: number, shadows: boolean) {
    void _segments;
    for (const bucket of ORG_BUCKETS) {
      const dead = bucket === "dead";
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: dead ? 0.9 : 0.42,
        metalness: 0.0,
        transparent: dead,
        opacity: dead ? 0.55 : 1,
      });
      patchCellMaterial(mat, this.uniforms);
      for (let lod = 0; lod < 2; lod++) {
        const geom = shapeFor(bucket, lod === 1 ? SEG_NEAR * 6 : SEG_FAR * 6);
        const mesh = new THREE.InstancedMesh(geom, mat, capacity);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = shadows && !dead;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        const fx = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
        fx.setUsage(THREE.DynamicDrawUsage);
        geom.setAttribute("aFx", fx);
        this.meshes.push(mesh);
        this.fx.push(fx);
        this.geoms.push(geom);
        this.group.add(mesh);
      }
    }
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
    const fc = new THREE.InstancedBufferAttribute(new Float32Array(FLAGELLA_MAX * 3), 3);
    const fm = new THREE.InstancedBufferAttribute(new Float32Array(FLAGELLA_MAX), 1);
    const fp = new THREE.InstancedBufferAttribute(new Float32Array(FLAGELLA_MAX), 1);
    for (const a of [fc, fm, fp]) a.setUsage(THREE.DynamicDrawUsage);
    fg.setAttribute("aColor", fc);
    fg.setAttribute("aMotile", fm);
    fg.setAttribute("aPhase", fp);
    this.flagAttrs = { color: fc, motile: fm, phase: fp };
    this.flag = new THREE.InstancedMesh(
      fg,
      new THREE.ShaderMaterial({
        uniforms: this.flagUniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: `
          uniform float uTime;
          attribute float aU; attribute vec3 aColor; attribute float aMotile; attribute float aPhase;
          varying vec3 vCol; varying float vA;
          void main() {
            float amp = 0.55 * aU * (0.35 + 0.65 * aMotile);
            float w = uTime * (5.0 + 14.0 * aMotile) - aU * 9.0 + aPhase;
            vec3 p = position;
            p.y += sin(w) * amp;
            p.z += cos(w * 0.93) * amp;
            vCol = aColor; vA = (1.0 - aU * 0.75) * 0.9;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `varying vec3 vCol; varying float vA; void main() { gl_FragColor = vec4(vCol * 1.15, vA); }`,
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

  setShadows(on: boolean) {
    this.meshes.forEach((m, i) => (m.castShadow = on && Math.floor(i / 2) !== DEAD_BUCKET));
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
    const counts = new Array<number>(this.meshes.length).fill(0);
    let halos = 0;
    let near = 0;
    let flags = 0;
    const nearSq = NEAR_DISTANCE * NEAR_DISTANCE;
    for (let i = 0; i < frame.count; i++) {
      if (frame.radius[i] === 0) continue; // shown as a section instead
      const b = frame.bucket[i]!;
      const f = frame.flags[i]!;
      const dormant = (f & FLAG_DORMANT) !== 0;
      const dead = b === DEAD_BUCKET;
      const dx = frame.x[i]! - cam.x;
      const dy = frame.y[i]! - cam.y;
      const dz = frame.z[i]! - cam.z;
      const isNear = dx * dx + dy * dy + dz * dz < nearSq;
      const mi = b * 2 + (isNear ? 1 : 0);
      const mesh = this.meshes[mi]!;
      const slot = counts[mi]!++;
      if (isNear) near++;
      const born = frame.born[i]!;
      const pulse =
        1 + shimmer(frame.id[i]!, timeSec, 2) * (dormant ? 0.01 : dead ? 0 : 0.035) + born * 0.3 * Math.abs(Math.sin(timeSec * 9 + frame.id[i]!));
      const r = frame.radius[i]! * pulse * (dead ? 0.8 : dormant ? 0.85 : 1);
      this.pos.set(frame.x[i]!, frame.y[i]!, frame.z[i]!);
      this.quat.setFromAxisAngle(this.up, frame.yaw[i]!);
      this.scl.set(r, r, r);
      this.matrix.compose(this.pos, this.quat, this.scl);
      mesh.setMatrixAt(slot, this.matrix);
      const vigor = frame.vigor[i]!;
      if (dead) this.color.setHSL(0, 0, 0.32);
      else if (dormant) this.color.setHSL(frame.hue[i]! / 360, 0.22, 0.3);
      else this.color.setHSL(frame.hue[i]! / 360, 0.72, 0.42 + vigor * 0.16 + ((f & FLAG_ATTACHED) !== 0 ? 0.06 : 0));
      mesh.setColorAt(slot, this.color);
      const fx = this.fx[mi]!;
      fx.setXY(slot, frame.glow[i]!, frame.infect[i]!);

      if (this.flagellaOn && isNear && flags < FLAGELLA_MAX && frame.motile[i]! > 0.05 && !dead) {
        this.flag.setMatrixAt(flags, this.matrix);
        this.flagAttrs.color.setXYZ(flags, this.color.r, this.color.g, this.color.b);
        this.flagAttrs.motile.setX(flags, frame.motile[i]!);
        this.flagAttrs.phase.setX(flags, (frame.id[i]! * 2.399) % 6.283);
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
    this.meshes.forEach((m, i) => {
      m.count = counts[i]!;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.fx[i]!.needsUpdate = true;
    });
    this.halo.count = halos;
    this.halo.instanceMatrix.needsUpdate = true;
    if (this.halo.instanceColor) this.halo.instanceColor.needsUpdate = true;
    this.flag.count = flags;
    if (flags > 0) {
      this.flag.instanceMatrix.needsUpdate = true;
      this.flagAttrs.color.needsUpdate = true;
      this.flagAttrs.motile.needsUpdate = true;
      this.flagAttrs.phase.needsUpdate = true;
    }
    this.nearCount = near;
    this.flagellaCount = flags;
  }

  /** Number of draw calls this layer adds at most. */
  get drawCalls() {
    return this.meshes.filter((m) => m.count > 0).length + (this.halo.count > 0 ? 1 : 0) + (this.flag.count > 0 ? 1 : 0);
  }

  dispose() {
    const mats = new Set<THREE.Material>();
    for (const m of this.meshes) mats.add(m.material as THREE.Material);
    mats.forEach((m) => m.dispose());
    for (const g of this.geoms) g.dispose();
    this.halo.geometry.dispose();
    (this.halo.material as THREE.Material).dispose();
    this.flag.geometry.dispose();
    (this.flag.material as THREE.Material).dispose();
    this.meshes.forEach((m) => m.dispose());
    this.halo.dispose();
    this.flag.dispose();
  }
}
