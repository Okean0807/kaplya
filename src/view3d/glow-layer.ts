/**
 * Light that lives between the cells: halos of shining cells and what the cells do to each other (births, bites, a
 * meal going down, bursts, beams of an exchange). All of it is one instanced mesh with one shader, so one draw call.
 * It reads the prepared frame and the events of `cellActs`; it writes nothing and uses no random numbers.
 */
import * as THREE from "three";
import { ACT_MS, MAX_ACTS, type Act, type Bond, type BondKind } from "../ui/cell-acts.ts";
import { SWALLOWED } from "../ui/live-scenes.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { ORG_CAPACITY, type OrgFrame } from "./data.ts";
import { SCENE_PER_UM, worldToScene } from "./units.ts";

/** Numbers are read by the shader. */
export const GLOW = { halo: 0, ring: 1, sparks: 2, bite: 3, bubble: 4, beam: 5 } as const;
type GlowKind = (typeof GLOW)[keyof typeof GLOW];

const CAPACITY = ORG_CAPACITY + MAX_ACTS * 3;
const WORLD_TO_SCENE = UM_PER_WORLD * SCENE_PER_UM;
/** Colour and strength of a bond; null takes the colour of the cell. */
const BEAM: Record<BondKind, { tone: readonly [number, number, number] | null; alpha: number; speed: number }> = {
  attack: { tone: [1, 0.24, 0.2], alpha: 0.95, speed: 1.9 },
  drain: { tone: [1, 0.55, 0.12], alpha: 0.9, speed: 1.1 },
  share: { tone: [0.3, 1, 0.75], alpha: 0.85, speed: 0.8 },
  reach: { tone: null, alpha: 0.42, speed: 1.3 },
  eat: { tone: null, alpha: 0.8, speed: 1.7 },
};

const VERT = /* glsl */ `
attribute vec4 aAt;    // place, size
attribute vec4 aTo;    // end of a beam, or how near to the eye; kind
attribute vec4 aTone;
attribute vec2 aLife;  // 0..1, seed
varying vec2 vUv; varying vec4 vTone; varying vec2 vLife; varying float vKind; varying float vLong;
void main() {
  vec2 q = position.xy * 2.0;
  vKind = aTo.w;
  vUv = q; vTone = aTone; vLife = aLife; vLong = 1.0;
  vec4 mv;
  if (vKind > 4.5) {
    vec4 a = modelViewMatrix * vec4(aAt.xyz, 1.0);
    vec4 b = modelViewMatrix * vec4(aTo.xyz, 1.0);
    vec2 d = b.xy - a.xy;
    float len = max(length(d), 1e-4);
    d /= len;
    vLong = len / aAt.w;
    mv = mix(a, b, q.x * 0.5 + 0.5);
    mv.xy += vec2(-d.y, d.x) * q.y * aAt.w;
  } else if (vKind > 0.5 && vKind < 1.5) {
    mv = modelViewMatrix * vec4(aAt.xyz + vec3(q.x, 0.0, q.y) * aAt.w, 1.0);
  } else {
    mv = modelViewMatrix * vec4(aAt.xyz, 1.0);
    mv.xy += q * aAt.w;
    mv.z += aTo.x;
  }
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform float uTime;
varying vec2 vUv; varying vec4 vTone; varying vec2 vLife; varying float vKind; varying float vLong;
float dice(float n) { return fract(sin(n * 91.7) * 4375.85); }
float sparks(float n, float seed, float t) {
  float turn = atan(vUv.y, vUv.x) / 6.2832 + 0.5;
  float i = floor(turn * n);
  float a = (i + 0.25 + 0.5 * dice(i + seed)) / n;
  float far = (1.0 - pow(1.0 - t, 3.0)) * (0.35 + 0.58 * dice(i * 3.1 + seed));
  vec2 at = -vec2(cos(a * 6.2832), sin(a * 6.2832)) * far;
  vec2 d = vUv - at;
  vec2 dir = normalize(at + 1e-4);
  float along = dot(d, dir);
  float across = length(d - dir * along);
  float size = 0.05 * (1.0 - 0.6 * t);
  return exp(-pow(across / size, 2.0) - pow(along / (size * (1.2 + 2.6 * (1.0 - t))), 2.0));
}
void main() {
  float d = length(vUv);
  float t = vLife.x;
  float a = 0.0;
  float white = 0.0;
  if (vKind < 0.5) {
    a = pow(max(0.0, 1.0 - d), 2.2);
  } else if (vKind < 1.5) {
    float r = 0.2 + 0.72 * (1.0 - pow(1.0 - t, 2.5));
    float w = 0.05 * (1.0 - 0.5 * t);
    a = exp(-pow((d - r) / w, 2.0)) + 0.4 * exp(-pow((d - r * 0.68) / (w * 1.6), 2.0)) + 0.35 * exp(-d * d * 9.0) * (1.0 - t);
    white = exp(-pow((d - r) / (w * 0.4), 2.0));
    a *= 1.0 - t;
  } else if (vKind < 2.5) {
    a = sparks(13.0, vLife.y, t) + 0.8 * sparks(9.0, vLife.y + 5.0, min(1.0, t * 1.25)) + 0.5 * sparks(17.0, vLife.y + 9.0, t * 0.7);
    a += exp(-d * d * 22.0) * pow(1.0 - t, 5.0) * 0.8 + 0.22 * exp(-pow((d - t) / 0.12, 2.0));
    white = min(a, 1.0) * (1.0 - t) * 0.5;
    a *= 1.0 - t * t;
  } else if (vKind < 3.5) {
    // two bright jaws that close on the prey
    float r = 0.82 - 0.42 * smoothstep(0.0, 0.45, t);
    float gate = smoothstep(0.25, 0.9, abs(vUv.x) / max(d, 1e-3));
    a = exp(-pow((d - r) / 0.09, 2.0)) * gate + exp(-d * d * 8.0) * exp(-pow((t - 0.45) / 0.16, 2.0)) * 1.3;
    white = a * 0.6;
    a *= sin(min(1.0, t * 1.1) * 3.1416);
  } else if (vKind < 4.5) {
    // food bubble: a glowing ball with a wall, a glint, and crumbs that melt inside
    float ball = 1.0 - smoothstep(0.86, 0.92, d);
    float wall = exp(-pow((d - 0.8) / 0.09, 2.0));
    float c = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = float(i) * 2.1 + uTime * 1.4;
      c += exp(-dot(vUv - 0.36 * vec2(cos(k), sin(k * 1.3)), vUv - 0.36 * vec2(cos(k), sin(k * 1.3))) * 26.0 / (1.05 - t));
    }
    a = ball * 0.4 + wall * 0.95 + c * (1.0 - t);
    white = wall * 0.45 + exp(-dot(vUv - vec2(-0.36, 0.4), vUv - vec2(-0.36, 0.4)) * 40.0);
    a = (a + white * 0.6) * smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.72, t);
  } else {
    float core = exp(-vUv.y * vUv.y * 26.0);
    float veil = exp(-vUv.y * vUv.y * 4.5);
    float u = vUv.x * 0.5 + 0.5;
    float beads = pow(0.5 + 0.5 * cos((u * vLong * 0.55 - uTime * vLife.y) * 6.2832), 8.0);
    float ends = smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.92, u);
    a = (core * 0.55 + veil * 0.16 + beads * veil * 0.95) * ends * (0.8 + 0.2 * sin(uTime * 6.0));
    white = beads * core;
  }
  gl_FragColor = vec4((vTone.rgb + vec3(white) * 0.55) * a * vTone.a, 1.0);
  if (a * vTone.a < 0.004) discard;
  #include <colorspace_fragment>
}`;

export type Vec = { x: number; y: number; z: number };

export class GlowLayer {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly at = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly to = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly tone = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly life = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2);
  private readonly slots = new Map<number, number>();
  private readonly color = new THREE.Color();
  private readonly a: Vec = { x: 0, y: 0, z: 0 };
  private readonly b: Vec = { x: 0, y: 0, z: 0 };
  count = 0;

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute("position", quad.getAttribute("position"));
    for (const x of [this.at, this.to, this.tone, this.life]) x.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAt", this.at);
    g.setAttribute("aTo", this.to);
    g.setAttribute("aTone", this.tone);
    g.setAttribute("aLife", this.life);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    this.mesh.frustumCulled = false;
    // over the bodies, under the particles and the surface
    this.mesh.renderOrder = 2.5;
    this.mesh.visible = false;
  }

  private put(kind: GlowKind, at: Vec, size: number, alpha: number, t: number, seed: number, near = 0, to?: Vec) {
    if (this.count >= CAPACITY || alpha <= 0.004) return;
    const i = this.count++;
    this.at.setXYZW(i, at.x, at.y, at.z, size);
    if (to) this.to.setXYZW(i, to.x, to.y, to.z, kind);
    else this.to.setXYZW(i, near, 0, 0, kind);
    this.tone.setXYZW(i, this.color.r, this.color.g, this.color.b, alpha);
    this.life.setXY(i, t, seed);
  }

  private place(f: OrgFrame, id: number, out: Vec): number {
    const i = this.slots.get(id);
    if (i === undefined) return -1;
    out.x = f.x[i]!;
    out.y = f.y[i]!;
    out.z = f.z[i]!;
    return i;
  }

  /**
   * `night` 0..1 makes every living cell shine; `gain` is the light of the cells that make food from light.
   * `halos` false leaves only the events (the Low level). `scale`: how much larger than life the cells are drawn.
   */
  update(f: OrgFrame, acts: readonly Act[], bonds: readonly Bond[], opts: { now: number; time: number; night: number; gain: number; halos: boolean; scale: number }) {
    const { now, night, gain } = opts;
    this.count = 0;
    this.mesh.material.uniforms.uTime!.value = opts.time;
    const busy = acts.length > 0 || bonds.length > 0;
    this.slots.clear();
    for (let i = 0; i < f.count; i++) {
      if (busy) this.slots.set(f.id[i]!, i);
      if (!opts.halos || f.rest[i] || f.radius[i] === 0) continue;
      const alpha = night * 0.2 + f.glow[i]! * gain * 0.12 + f.infect[i]! * 0.25;
      if (alpha < 0.03) continue;
      if (f.infect[i]! > 0.3) this.color.setRGB(1, 0.2, 0.1);
      else this.color.setHSL(f.hue[i]! / 360, 0.95, 0.56);
      this.a.x = f.x[i]!;
      this.a.y = f.y[i]!;
      this.a.z = f.z[i]!;
      this.put(GLOW.halo, this.a, f.radius[i]! * (2 + 0.7 * night), alpha, 0, 0);
    }
    const grown = opts.scale * WORLD_TO_SCENE;
    for (const b of bonds) {
      const look = BEAM[b.kind];
      const at = this.a;
      const to = this.b;
      let width: number;
      if (b.ends) {
        worldToScene(b.ends[0].x, b.ends[0].y, 40, at);
        worldToScene(b.ends[1].x, b.ends[1].y, 40, to);
        width = 0.07;
      } else {
        const i = this.place(f, b.a, at);
        const j = this.place(f, b.b, to);
        if (i < 0 || j < 0) continue;
        width = Math.min(f.radius[i]!, f.radius[j]!) * 0.42;
        // the model bonds cells by their place on the glass; a beam to a cell that floats far above would be a rope
        const far = Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z);
        if (far > (f.radius[i]! + f.radius[j]!) * 3) continue;
      }
      if (look.tone) this.color.setRGB(...look.tone);
      else this.color.setHSL(b.hue / 360, 0.95, 0.62);
      this.put(GLOW.beam, at, width, look.alpha, 0, look.speed, 0, to);
    }
    for (const e of acts) {
      const t = (now - e.at) / ACT_MS[e.kind];
      if (t < 0 || t >= 1) continue;
      const seed = (e.a * 7 + e.b * 3) % 97;
      const r = e.r * grown;
      const i = this.place(f, e.a, this.a);
      const j = this.place(f, e.b, this.b);
      this.color.setHSL(e.hue / 360, 0.95, 0.62);
      if (e.kind === "birth") {
        // the ring stands between the two
        if (i < 0) continue;
        const o = j < 0 ? this.a : this.b;
        this.a.x = (this.a.x + o.x) / 2;
        this.a.y = (this.a.y + o.y) / 2;
        this.a.z = (this.a.z + o.z) / 2;
        this.put(GLOW.ring, this.a, r * 4.2, 1.25, t, seed);
      } else if (e.kind === "burst") {
        worldToScene(e.x, e.y, e.r * opts.scale * UM_PER_WORLD, this.b);
        this.put(GLOW.sparks, this.b, r * 4.4, 1, t, seed, r * 1.2);
        this.color.setRGB(1, 0.72, 0.4);
        this.put(GLOW.ring, this.b, r * 3, 0.45, t, seed);
      } else if (e.kind === "bite" || e.kind === "hit") {
        if (j < 0) continue;
        if (e.kind === "hit") this.color.setRGB(1, 0.3, 0.2);
        this.put(GLOW.bite, this.b, r * 2.1, 0.95, t, seed, r * 1.2);
      } else if (i >= 0) {
        const eater = f.radius[i]!;
        if (t < SWALLOWED) this.put(GLOW.bite, this.a, eater * 2, 0.8, t / SWALLOWED, seed, eater * 1.3);
        const k = (t - SWALLOWED * 0.55) / (1 - SWALLOWED * 0.55);
        if (k > 0) this.put(GLOW.bubble, this.a, Math.min(r * 0.95, eater * 0.62) * (1.15 - 0.4 * k), 1.1, k, seed, eater * 1.3);
      }
    }
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.instanceCount = this.count;
    if (this.count === 0) return;
    for (const x of [this.at, this.to, this.tone, this.life]) {
      x.clearUpdateRanges();
      x.addUpdateRange(0, this.count * x.itemSize);
      x.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
