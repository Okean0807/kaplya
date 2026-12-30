/**
 * Tears of the vessel wall (A068) in 3D: a ragged gap in the edge of the drop with pale lips, and strands of fibrin drawn
 * across it while it closes. It lies on the wall itself, so it never reaches past the edge, and it is painted by the
 * shader from three numbers of the model. The platelets of the plug are the cells of the drop: they stand between the
 * dark of the gap (drawn before the cells) and the strands (drawn after them).
 *
 * Reads the model only. Nothing moves by itself, the ragged shape comes from a hash of the place of the tear, and
 * without a tear both meshes are hidden and cost no draw call.
 */
import * as THREE from "three";
import { PLUG, TEAR, type Wound } from "../sim/blood/vessel.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { SCENE_PER_UM, type Cap } from "./units.ts";

/** Half of the gap, rad, and its depth in world units: the same as in the flat view. */
const WIDE = 0.17;
const DEPTH = 52;
/** The patch of the wall that carries the drawing. */
const SPAN = WIDE * 1.5;
const REACH = 76;
const ACROSS = 24;
const INWARD = 8;
export const TEAR_TRIANGLES = ACROSS * INWARD * 2;

/** A number 0..1 that stays with the tear: it has no name of its own, but it never moves. */
export function tearSeed(a: number): number {
  const v = Math.sin(a * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
}

const VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
uniform vec4 uCap;     // sphere: radius, height of the middle; edge of the drop; opening angle
uniform float uUnit;   // world units in a scene unit
attribute vec4 aTear;  // angle, seal, fade, seed
// flat: the hash below would turn a rounding error of a smooth value into noise
varying vec2 vAt; flat varying vec4 vTear;
void main() {
  float turn = aTear.x + position.x * ${SPAN.toFixed(4)};
  // it begins at the outer side of the thin line that marks the edge, so that the line is broken as well
  float in_ = (position.y * ${REACH.toFixed(1)} - 1.6) / uUnit;
  // measured along the glass, or along the wall when the drop hangs over its own edge
  float phi = uCap.w < 1.5707 ? asin(clamp((uCap.z - in_) / uCap.x, 0.0, 1.0)) : uCap.w - in_ / uCap.x;
  float r = uCap.x * sin(phi);
  vec3 p = vec3(cos(turn) * r, max(uCap.y + uCap.x * cos(phi), 0.0) + 0.004, sin(turn) * r);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
  vAt = vec2(position.x * ${SPAN.toFixed(4)} * uCap.z * uUnit, in_ * uUnit);
  vTear = aTear;
}`;

const FRAG = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform vec4 uCap; uniform float uUnit; uniform float uOver;
// flat: the hash below would turn a rounding error of a smooth value into noise
varying vec2 vAt; flat varying vec4 vTear;
float dice(float i, float k) { return fract(sin(i * 12.9898 + k * 78.233 + vTear.w * 37.7) * 43758.5453); }
/** Lays a colour over what is painted already; the sum is kept multiplied by its alpha. */
void over(inout vec4 to, vec3 c, float a) { to = to * (1.0 - a) + vec4(c * a, a); }
void main() {
  #include <clipping_planes_fragment>
  float seal = vTear.y;
  float wide = ${WIDE.toFixed(4)} * uCap.z * uUnit;
  float half_ = wide * (1.0 - 0.6 * seal);
  float deep = ${DEPTH.toFixed(1)} * (1.0 - 0.7 * seal);
  // the ragged bottom of the gap: a bow with teeth of uneven length
  float k = clamp(vAt.x / half_ * 0.5 + 0.5, 0.0, 1.0);
  float t = k * 9.0;
  float i = floor(t);
  float jag = mix(dice(i, 1.0), dice(i + 1.0, 1.0), smoothstep(0.0, 1.0, t - i));
  float bow = deep * pow(sin(3.14159 * k), 0.8) * (0.62 + 0.62 * jag);
  // the way to the lip, inside above zero
  float e = min(bow - vAt.y, (half_ - abs(vAt.x)) * 1.2);
  float px = max(fwidth(vAt.y), fwidth(vAt.x));
  float gap = smoothstep(-px, px, e);
  vec4 c = vec4(0.0);
  if (uOver < 0.5) {
    // torn wall goes down into the dark
    vec3 floor_ = mix(vec3(0.30, 0.035, 0.05), vec3(0.008, 0.0008, 0.002), smoothstep(0.0, 13.0, e));
    over(c, floor_, 0.96 * gap);
  } else {
    // the shining edge of the drop is broken where the wall is torn
    over(c, vec3(0.009, 0.001, 0.003), 0.96 * gap * (1.0 - smoothstep(3.0, 20.0, vAt.y)));
    float lip = 1.0 - smoothstep(1.2, 2.6 + px, abs(e + 1.4));
    float soft = exp(-pow((e + 3.0) / 8.0, 2.0));
    float ends = 1.0 - smoothstep(half_ + 2.0, half_ + 12.0, abs(vAt.x));
    over(c, vec3(1.0, 0.27, 0.23), 0.34 * soft * ends);
    over(c, vec3(1.0, 0.5, 0.43), 0.86 * lip * ends);
    // fibrin spans the gap strand after strand
    float grown = seal * 9.0;
    for (int n = 0; n < 9; n++) {
      float f = float(n);
      float on = clamp(grown - f, 0.0, 1.0);
      if (on <= 0.0) break;
      float x1 = -wide * (0.42 + 0.5 * dice(f, 2.0));
      float x2 = wide * (0.42 + 0.5 * dice(f, 3.0));
      float u = (vAt.x - x1) / (x2 - x1);
      if (u < 0.0 || u > on) continue;
      float y1 = 5.0 + 30.0 * dice(f, 4.0);
      float y2 = 5.0 + 30.0 * dice(f, 5.0);
      float sag = 34.0 * (dice(f, 6.0) - 0.4);
      float y = mix(y1, y2, u) + sag * 4.0 * u * (1.0 - u);
      float slope = (y2 - y1 + sag * 4.0 * (1.0 - 2.0 * u)) / (x2 - x1);
      float d = abs(vAt.y - y) / sqrt(1.0 + slope * slope);
      // a thread is thin where it holds on to the lip
      float thick = (0.55 + 0.6 * dice(f, 7.0)) * smoothstep(0.0, 0.18, min(u, on - u));
      over(c, vec3(1.0, 0.8, 0.55), 0.85 * smoothstep(0.0, 0.05, min(u, on - u)) * (1.0 - smoothstep(thick, thick + 0.7 + px, d)));
    }
  }
  if (c.a < 0.004) discard;
  // a closed tear fades out
  gl_FragColor = vec4(c.rgb / c.a, c.a * (1.0 - vTear.z));
  #include <colorspace_fragment>
}`;

export class TearLayer {
  readonly group = new THREE.Group();
  /** The dark of the gap, and what lies over the cells. */
  readonly under: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly over: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private geometry = new THREE.InstancedBufferGeometry();
  private tears = new THREE.InstancedBufferAttribute(new Float32Array(TEAR.max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private cap = { value: new THREE.Vector4(1, 0, 1, 1) };

  constructor() {
    const at: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= INWARD; j++) for (let i = 0; i <= ACROSS; i++) at.push((i / ACROSS) * 2 - 1, j / INWARD, 0);
    for (let j = 0; j < INWARD; j++)
      for (let i = 0; i < ACROSS; i++) {
        const a = j * (ACROSS + 1) + i;
        index.push(a, a + 1, a + ACROSS + 1, a + 1, a + ACROSS + 2, a + ACROSS + 1);
      }
    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    this.geometry.setAttribute("aTear", this.tears);
    this.geometry.setIndex(index);
    this.geometry.instanceCount = 0;
    const mesh = (over: number, order: number) => {
      const material = new THREE.ShaderMaterial({
        uniforms: { uCap: this.cap, uUnit: { value: 1 / (UM_PER_WORLD * SCENE_PER_UM) }, uOver: { value: over } },
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        clipping: true,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(this.geometry, material);
      m.frustumCulled = false;
      m.renderOrder = order;
      return m;
    };
    // over the water and the shadows, under the cells (1.5); then over the shell of the drop (5), under the signs (9)
    this.under = mesh(0, 1.4);
    this.over = mesh(1, 5.5);
    this.group.add(this.under, this.over);
    this.group.visible = false;
  }

  update(wounds: readonly Wound[] | undefined, cap: Cap) {
    const n = Math.min(TEAR.max, wounds?.length ?? 0);
    this.geometry.instanceCount = n;
    this.group.visible = n > 0;
    if (!wounds || n === 0) return;
    for (let i = 0; i < n; i++) {
      const t = wounds[i]!;
      this.tears.setXYZW(i, t.a, t.seal, Math.min(1, t.healed / PLUG.fade), tearSeed(t.a));
    }
    this.tears.needsUpdate = true;
    this.cap.value.set(cap.R * SCENE_PER_UM, cap.c * SCENE_PER_UM, cap.a * SCENE_PER_UM, cap.alpha);
  }

  dispose() {
    this.geometry.dispose();
    this.under.material.dispose();
    this.over.material.dispose();
  }
}
