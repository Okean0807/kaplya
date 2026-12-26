import * as THREE from "three";
import { cellShape, INNER, INNER_MAX, shadowShape } from "./cell-shapes.ts";
import {
  DEAD_BUCKET,
  FLAG_ATTACHED,
  FLAG_DEAD,
  FLAG_DORMANT,
  FLAG_FAVORED,
  FLAG_LINEAGE,
  FLAG_MATE,
  FLAG_SELECTED,
  isBloodBucket,
  ORG_BUCKETS,
  type OrgBucket,
  type OrgFrame,
} from "./data.ts";
import { FLAGELLA_MAX } from "./effects.ts";
import { shimmer } from "./noise.ts";

const HALO_CAPACITY = 256;
/** Cells closer than this to the camera (scene units) use the detailed geometry. */
export const NEAR_DISTANCE = 5.5;
/** Most cells drawn with the detailed geometry at once; the closest ones get it. */
export const NEAR_MAX = 48;
/** The same for solid bodies, that is for the Low level. */
const NEAR_MAX_SOLID = 12;

/** Shared uniforms of the cell materials: animation time for flicker and flagella. */
export type CellUniforms = { uTime: { value: number }; uGain: { value: number } };

/** Soft body with a bright edge; what lies inside is found along the view ray, so it needs no geometry and no second pass. */
function patchCellMaterial(mat: THREE.MeshStandardMaterial, u: CellUniforms, bucket: OrgBucket) {
  const inner = Array.from({ length: INNER_MAX }, (_, i) => INNER[bucket][i]);
  const at = { value: inner.map((x) => new THREE.Vector4(...(x?.at ?? [0, 0, 0, 0]))) };
  const tint = { value: inner.map((x) => new THREE.Vector4(...(x?.tint ?? [0, 0, 0, 0]))) };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u.uTime;
    sh.uniforms.uGain = u.uGain;
    sh.uniforms.uInner = at;
    sh.uniforms.uTint = tint;
    sh.uniforms.uRibs = { value: bucket === "filter" ? 1 : 0 };
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uTime;\nattribute vec3 aFx;\nattribute float aSway;\nattribute vec3 aDart;\nattribute vec3 aDartNormal;\nvarying vec3 vFx;\nvarying vec3 vAt;\nvarying vec3 vEye;\nvarying float vSway;",
      )
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = mix(objectNormal, aDartNormal, aFx.z);")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        transformed = mix(transformed, aDart, aFx.z);
        vFx = aFx;
        vSway = aSway;
        float beat = uTime * 5.0 + position.x * 3.0 + position.z * 4.0 + instanceMatrix[3].x * 9.0;
        transformed += aSway * (1.0 - aFx.z) * 0.2 * vec3(0.4 * sin(beat), 0.6 * cos(beat * 0.9), sin(beat + 0.6));
        vAt = transformed;
        vec3 off = cameraPosition - instanceMatrix[3].xyz;
        vEye = vec3(dot(instanceMatrix[0].xyz, off), dot(instanceMatrix[1].xyz, off), dot(instanceMatrix[2].xyz, off)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform float uTime;\nuniform float uGain;\nuniform float uRibs;\nuniform vec4 uInner[${INNER_MAX}];\nuniform vec4 uTint[${INNER_MAX}];\nvarying vec3 vFx;\nvarying vec3 vAt;\nvarying vec3 vEye;\nvarying float vSway;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        vec3 own = diffuseColor.rgb;
        float edge = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float rim = pow(edge, 2.2);
        float hair = step(0.005, vSway);
        float solid = 0.0;
        diffuseColor.rgb *= mix(0.82, 1.15, rim);
        vec3 ray = normalize(vAt - vEye);
        for (int i = 0; i < ${INNER_MAX}; i++) {
          if (hair > 0.5 || uInner[i].w == 0.0) continue;
          vec3 to = uInner[i].xyz - vAt;
          float along = dot(to, ray);
          float d = length(to - ray * along) / max(uInner[i].w, 0.001);
          float a = (1.0 - smoothstep(0.8, 1.0, d)) * step(0.0, along);
          // a dart is too thin for anything but the nucleus
          if (i < 2) a *= 1.0 - vFx.z;
          vec3 c = mix(uTint[i].rgb, own * uTint[i].rgb, uTint[i].w) * (1.15 - 0.45 * d * d);
          diffuseColor.rgb = mix(diffuseColor.rgb, c, a * 0.88);
          solid = max(solid, a);
        }
        float rib = vAt.z / max(vAt.x + 0.35, 0.05) / 0.24;
        float line = uRibs * step(-0.2, vAt.x) * step(abs(rib), 2.5) * (1.0 - smoothstep(0.07, 0.13, abs(fract(rib + 0.5) - 0.5)));
        diffuseColor.rgb *= 1.0 - 0.5 * line;
        diffuseColor.a *= max(max(mix(0.82, 1.0, rim), solid * 0.92), hair * 0.8);
        totalEmissiveRadiance += own * vFx.x * uGain * (1.0 - 0.5 * solid);
        totalEmissiveRadiance += own * (0.1 + rim * 0.7);
        float flick = 0.55 + 0.45 * sin(uTime * 15.0);
        totalEmissiveRadiance += vec3(1.0, 0.18, 0.1) * (vFx.y * 0.7 * flick + pow(vFx.y, 8.0) * 3.0);`,
      );
  };
  mat.customProgramCacheKey = () => "kaplya-cell";
}

const RED_CELL = ORG_BUCKETS.indexOf("erythrocyte");
const bucketIsGraze = (b: number) => ORG_BUCKETS[b] === "graze";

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
  private shadow: THREE.InstancedMesh;
  /** Order of drawing: far to near for a clear body, near to far for a solid one. */
  private order: number[] = [];
  private far: Float32Array;
  private clear = true;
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
    this.far = new Float32Array(capacity);
    for (const bucket of ORG_BUCKETS) {
      const dead = bucket === "dead";
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: dead ? 0.9 : 0.42,
        metalness: 0.0,
        transparent: true,
        opacity: dead ? 0.55 : 1,
      });
      patchCellMaterial(mat, this.uniforms, bucket);
      const single = isBloodBucket(ORG_BUCKETS.indexOf(bucket));
      for (let lod = 0; lod < 2; lod++) {
        if (single && lod === 1) {
          // one body for both distances: the slot of the near one holds the same mesh and is never filled
          this.meshes.push(this.meshes[this.meshes.length - 1]!);
          this.fx.push(this.fx[this.fx.length - 1]!);
          continue;
        }
        const geom = cellShape(bucket, lod === 1 ? "near" : "far");
        const mesh = new THREE.InstancedMesh(geom, mat, capacity);
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false;
        // over the ground of the lens (1), under the hairs (2), the particles and the surface
        mesh.renderOrder = 1.5;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        const fx = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        fx.setUsage(THREE.DynamicDrawUsage);
        geom.setAttribute("aFx", fx);
        this.meshes.push(mesh);
        this.fx.push(fx);
        this.geoms.push(geom);
        this.group.add(mesh);
      }
    }
    this.shadow = new THREE.InstancedMesh(shadowShape(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), capacity);
    this.shadow.count = 0;
    this.shadow.frustumCulled = false;
    this.shadow.castShadow = true;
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
    this.shadow.visible = on;
  }

  /** Clear bodies cost blending; the Low level draws the same look solid. */
  setClear(on: boolean) {
    if (this.clear === on) return;
    this.clear = on;
    for (const m of this.meshes) {
      const mat = m.material as THREE.Material;
      mat.transparent = on;
      mat.needsUpdate = true;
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
    const counts = new Array<number>(this.meshes.length).fill(0);
    let halos = 0;
    let near = 0;
    let flags = 0;
    let shadows = 0;
    const nearSq = NEAR_DISTANCE * NEAR_DISTANCE;
    const { order, far } = this;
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
      const blood = isBloodBucket(b);
      const dead = b === DEAD_BUCKET || (f & FLAG_DEAD) !== 0;
      const isNear = !blood && far[i]! < nearEnd;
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
      if (this.shadow.visible && !dead) this.shadow.setMatrixAt(shadows++, this.matrix);
      const vigor = frame.vigor[i]!;
      if (dead) this.color.setHSL(0, 0, 0.32);
      else if (dormant) this.color.setHSL(frame.hue[i]! / 360, 0.22, 0.3);
      // red cells stand against ruby water, so their red is pure
      else if (b === RED_CELL) this.color.setHSL(0.995, 0.96, 0.48 + vigor * 0.1);
      else this.color.setHSL(frame.hue[i]! / 360, 0.72, 0.42 + vigor * 0.16 + ((f & FLAG_ATTACHED) !== 0 ? 0.06 : 0));
      mesh.setColorAt(slot, this.color);
      const fx = this.fx[mi]!;
      fx.setXYZ(slot, frame.glow[i]!, frame.infect[i]!, frame.school[i]! * (bucketIsGraze(b) ? 1 : 0));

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
      if (i > 0 && m === this.meshes[i - 1]) return; // the shared slot of a plasma cell
      m.count = counts[i]!;
      // an empty group is not even looked at: its buffers are not sent to the graphics chip
      m.visible = m.count > 0;
      if (!m.visible) return;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.fx[i]!.needsUpdate = true;
    });
    this.shadow.count = shadows;
    this.shadow.instanceMatrix.needsUpdate = true;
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
    return new Set(this.meshes.filter((m) => m.count > 0)).size + (this.halo.count > 0 ? 1 : 0) + (this.flag.count > 0 ? 1 : 0) + (this.shadow.visible && this.shadow.count > 0 ? 1 : 0);
  }

  dispose() {
    const mats = new Set<THREE.Material>();
    for (const m of this.meshes) mats.add(m.material as THREE.Material);
    mats.forEach((m) => m.dispose());
    for (const g of this.geoms) g.dispose();
    this.shadow.geometry.dispose();
    (this.shadow.material as THREE.Material).dispose();
    this.shadow.dispose();
    this.halo.geometry.dispose();
    (this.halo.material as THREE.Material).dispose();
    this.flag.geometry.dispose();
    (this.flag.material as THREE.Material).dispose();
    new Set(this.meshes).forEach((m) => m.dispose());
    this.halo.dispose();
    this.flag.dispose();
  }
}
