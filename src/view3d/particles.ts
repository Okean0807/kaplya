import * as THREE from "three";
import { PARTICLE_CAPACITY, PARTICLE_KINDS, type ParticleFrame, type ParticleKind } from "./data.ts";

/** `twinkle`: how much a grain breathes; `drift`: how far it floats about its place, in its own sizes. */
const STYLE: Record<ParticleKind, { color: number; size: number; opacity: number; twinkle: number; drift: number }> = {
  mineral: { color: 0xffe2a0, size: 0.09, opacity: 0.8, twinkle: 0.25, drift: 0.2 },
  detritus: { color: 0xe0964a, size: 0.11, opacity: 0.8, twinkle: 0.15, drift: 0.5 },
  plankton: { color: 0x7dffc0, size: 0.11, opacity: 0.95, twinkle: 0.45, drift: 1 },
  nectar: { color: 0xffc14a, size: 0.14, opacity: 1, twinkle: 0.35, drift: 0.7 },
  spore: { color: 0xecff8a, size: 0.14, opacity: 1, twinkle: 0.6, drift: 0.1 },
  dna: { color: 0x66d0ff, size: 0.11, opacity: 1, twinkle: 0.4, drift: 0.9 },
  phage: { color: 0xff5f9c, size: 0.1, opacity: 1, twinkle: 0.3, drift: 0.8 },
  vesicle: { color: 0xc48bff, size: 0.12, opacity: 0.95, twinkle: 0.3, drift: 0.8 },
};

const TOXIN_CAPACITY = 64;
const CAPACITY = PARTICLE_CAPACITY * PARTICLE_KINDS.length;

/** Everything that floats between the cells: one cloud of points for all kinds, and soft balls of poison. */
export class ParticleLayer {
  readonly group = new THREE.Group();
  /** `uScale`: height of the picture in pixels over twice the tangent of half the view angle. */
  readonly uniforms = { uTime: { value: 0 }, uScale: { value: 800 }, uNight: { value: 0 } };
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly kind = new THREE.BufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
  /** Counts of the kinds for which the `kind` numbers were written. */
  private layout = "";
  private toxins: THREE.InstancedMesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private at = new THREE.Vector3();
  private scl = new THREE.Vector3();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.pos);
    g.setAttribute("aKind", this.kind);
    g.setDrawRange(0, 0);
    const n = PARTICLE_KINDS.length;
    const looks = PARTICLE_KINDS.map((k) => STYLE[k]);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms,
          uTone: { value: looks.map((l) => new THREE.Color(l.color)) },
          uLook: { value: looks.map((l) => new THREE.Vector4(l.size, l.opacity, l.twinkle, l.drift)) },
        },
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uScale; uniform float uNight;
          uniform vec3 uTone[${n}]; uniform vec4 uLook[${n}];
          attribute float aKind;
          varying vec4 vTone;
          void main() {
            int k = int(aKind + 0.5);
            vec4 look = uLook[k];
            // the place itself is the seed: a grain keeps its rhythm
            float seed = fract(position.x * 3.17 + position.z * 5.31) * 6.2832;
            float t = uTime * (0.6 + 0.35 * fract(seed * 1.7));
            vec3 p = position + look.w * look.x * 0.8 * vec3(sin(t + seed), 0.6 * sin(t * 0.8 + seed * 2.0), cos(t * 0.9 + seed));
            float glint = 1.0 + look.z * sin(uTime * 2.4 + seed * 3.0);
            vTone = vec4(uTone[k] * (0.85 + 0.35 * uNight), look.y * (0.75 + 0.25 * glint));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(uScale * look.x * 1.7 * (0.85 + 0.15 * glint) / -mv.z, 2.0, 64.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec4 vTone;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float heart = 1.0 - smoothstep(0.3, 0.46, d);
            float veil = pow(max(0.0, 1.0 - d), 2.0);
            float a = max(heart, veil * 0.75) * vTone.a;
            if (a < 0.01) discard;
            gl_FragColor = vec4(mix(vTone.rgb, vec3(1.0), heart * 0.35 * (1.0 - d)), a);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
    this.group.add(this.points);
    this.toxins = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main() {
            vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
            vV = mv.xyz;
            vP = position + instanceMatrix[3].xyz;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main() {
            // thick in the middle, nothing at the edge, with slow swirls: a cloud, not a ball
            float thick = max(dot(normalize(vN), normalize(-vV)), 0.0);
            float swirl = sin(vP.x * 5.0 + uTime * 0.9 + 1.6 * sin(vP.z * 4.0 - uTime * 0.6)) * sin(vP.z * 5.5 - uTime * 0.7 + 1.3 * sin(vP.y * 6.0));
            float a = thick * thick * (0.36 + 0.16 * swirl);
            gl_FragColor = vec4(mix(vec3(0.95, 0.05, 0.16), vec3(1.0, 0.42, 0.2), 0.5 + 0.5 * swirl), a);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
      TOXIN_CAPACITY,
    );
    this.toxins.count = 0;
    this.toxins.visible = false;
    this.toxins.frustumCulled = false;
    this.toxins.renderOrder = 4;
    this.group.add(this.toxins);
  }

  update(frame: ParticleFrame) {
    let n = 0;
    let layout = "";
    const to = this.pos.array as Float32Array;
    for (const kind of PARTICLE_KINDS) {
      const count = frame.count[kind];
      to.set(count * 3 === frame.pos[kind].length ? frame.pos[kind] : frame.pos[kind].subarray(0, count * 3), n * 3);
      layout += `${count},`;
      n += count;
    }
    if (n > 0) {
      this.pos.clearUpdateRanges();
      this.pos.addUpdateRange(0, n * 3);
      this.pos.needsUpdate = true;
    }
    if (layout !== this.layout) {
      this.layout = layout;
      let i = 0;
      PARTICLE_KINDS.forEach((kind, k) => {
        for (let c = frame.count[kind]; c > 0; c--) this.kind.setX(i++, k);
      });
      this.kind.needsUpdate = true;
    }
    this.points.geometry.setDrawRange(0, n);
    this.points.visible = n > 0;
    for (let i = 0; i < frame.toxinCount; i++) {
      this.at.set(frame.toxin[i * 4]!, frame.toxin[i * 4 + 1]!, frame.toxin[i * 4 + 2]!);
      const r = frame.toxin[i * 4 + 3]!;
      this.scl.set(r, r * 0.7, r);
      this.matrix.compose(this.at, this.quat, this.scl);
      this.toxins.setMatrixAt(i, this.matrix);
    }
    this.toxins.count = frame.toxinCount;
    this.toxins.visible = frame.toxinCount > 0;
    if (this.toxins.visible) this.toxins.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.toxins.geometry.dispose();
    this.toxins.material.dispose();
    this.toxins.dispose();
  }
}
