/**
 * Skin of a living cell in 3D: one small unlit-by-three shader for every body, so all groups share one program.
 *
 * Vertex part: the way of moving (tail wave, cilia, arms of an amoeba, the screw of a spirillum), the lunge of a hunter
 * and the waist of a division run on the graphics chip; the processor sends eight numbers per cell.
 * Fragment part: clear jelly with a glowing rim, a light inside, organelles found along the view ray, and a wet glint.
 */
import * as THREE from "three";
import { INNER, INNER_MAX } from "./cell-shapes.ts";
import type { OrgBucket } from "./data.ts";

/** Shared by all cell materials. */
export type CellUniforms = {
  uTime: { value: number };
  /** Strength of the light that cells give out by themselves. */
  uGain: { value: number };
  /** 0 by day, 1 at night: the lamp fades and the cells shine. */
  uNight: { value: number };
  /** Lamp, scene units. */
  uLamp: { value: THREE.Vector3 };
  uExposure: { value: number };
  /** 1 draws the fine grains of the plasm; off on the Low level. */
  uFine: { value: number };
};

export const createCellUniforms = (): CellUniforms => ({
  uTime: { value: 0 },
  uGain: { value: 0.45 },
  uNight: { value: 0 },
  uLamp: { value: new THREE.Vector3(0, 8, 0) },
  uExposure: { value: 1 },
  uFine: { value: 1 },
});

/** How a body moves; the numbers are read by the vertex shader. */
export const MOVE = { still: 0, tail: 1, cilia: 2, arms: 3, screw: 4, sway: 5, bell: 6 } as const;
export type Move = (typeof MOVE)[keyof typeof MOVE];

export const MOVE_OF: Record<OrgBucket, Move> = {
  photo: MOVE.still,
  graze: MOVE.cilia,
  hunt: MOVE.tail,
  scavenge: MOVE.arms,
  filter: MOVE.tail,
  sip: MOVE.tail,
  latch: MOVE.sway,
  venom: MOVE.bell,
  dead: MOVE.still,
  erythrocyte: MOVE.still,
  macrophage: MOVE.arms,
  neutrophil: MOVE.arms,
  lymphocyte: MOVE.still,
  blast: MOVE.still,
  germ: MOVE.tail,
  platelet: MOVE.still,
  amoeba: MOVE.arms,
  ciliate: MOVE.cilia,
  whale: MOVE.tail,
  spirillum: MOVE.screw,
  diatom: MOVE.still,
  chain: MOVE.sway,
  harpoon: MOVE.tail,
  armadillo: MOVE.still,
  budding: MOVE.still,
  cleaner: MOVE.cilia,
  square: MOVE.still,
};

/** Special skins: 1 sieve of a filterer, 2 cut glass, 3 red cell, 4 armour, 0 plain jelly. */
const SKIN: Partial<Record<OrgBucket, number>> = { filter: 1, whale: 1, diatom: 2, erythrocyte: 3, armadillo: 4 };
/** How far the arms of a soft body reach; a phagocyte keeps its ruffles smaller than an amoeba. */
const SOFT: Partial<Record<OrgBucket, number>> = { amoeba: 1, scavenge: 0.55, macrophage: 0.75, neutrophil: 0.5 };

const VERT = /* glsl */ `
#include <common>
#include <clipping_planes_pars_vertex>
uniform float uTime; uniform float uMove; uniform float uSoft; uniform vec3 uLamp;
attribute vec4 aFx;    // glow (below zero: a dull, clumped red cell), infection, school, direction of the way against the head
attribute vec4 aAnim;  // beat, speed 0..1, lunge (below zero: a full belly), waist of a division
attribute float aSway;
attribute vec3 aDart;
attribute vec3 aDartNormal;
varying vec3 vN; varying vec3 vV; varying vec3 vAt; varying vec3 vEye; varying vec3 vCol; varying vec3 vL;
varying vec4 vFx; varying vec2 vKeep;
void main() {
  vec3 p = mix(position, aDart, aFx.z);
  vec3 n = mix(normal, aDartNormal, aFx.z);
  float beat = aAnim.x;
  float swim = aAnim.y;
  float hair = aSway * (1.0 - aFx.z);
  float body = 1.0 - step(0.005, hair);
  float back = smoothstep(0.5, -1.4, p.x);
  float shine = 0.0;
  if (uMove < 0.5) {
    // no organs of motion: only the slow breath of the jelly below
  } else if (uMove < 1.5) {
    // a wave runs from the head to the tail
    float w = sin(beat + p.x * 2.4);
    p.z += w * back * (0.07 + 0.2 * swim);
    p.yz += hair * (0.16 + 0.22 * swim) * vec2(0.6 * cos(beat * 0.9 + p.x * 2.6), sin(beat + p.x * 2.6));
  } else if (uMove < 2.5) {
    // hairs beat one after another
    shine = sin(beat * 1.5 + p.x * 5.0 + atan(p.z, p.y) * 2.0);
    p.x -= hair * 0.2 * shine;
    p += n * hair * 0.05 * shine;
    p.z += body * sin(beat * 0.6 + p.x * 1.6) * 0.04;
  } else if (uMove < 3.5) {
    // the plasm flows: the arms grow and shrink, the longest one points where the cell goes
    float a = atan(p.z, p.x);
    float r = length(p.xz);
    float way = a - aFx.w;
    float flow = 0.16 * sin(a * 3.0 + beat * 0.42) + 0.12 * sin(a * 5.0 - beat * 0.55 + 1.7) + 0.08 * sin(a * 2.0 + beat * 0.27);
    float ahead = pow(max(0.0, cos(way)), 3.0);
    float k = 1.0 + min(r, 1.0) * uSoft * (flow + ahead * (0.5 * swim + 0.4 * max(0.0, aAnim.z)) - 0.16 * swim * max(0.0, -cos(way)));
    p.xz *= k;
    p.y *= 1.0 + uSoft * 0.1 * sin(beat * 0.5 + p.x * 2.0);
  } else if (uMove < 4.5) {
    // a rigid screw: turning it is the whole motion
    float c = cos(beat * 0.9);
    float s = sin(beat * 0.9);
    p.yz = mat2(c, s, -s, c) * p.yz;
    n.yz = mat2(c, s, -s, c) * n.yz;
    p.z += sin(beat * 0.35 + p.x) * 0.06;
  } else if (uMove < 5.5) {
    p.z += sin(beat * 0.5 + p.x * 1.7) * 0.13;
    p.y += cos(beat * 0.4 + p.x * 1.3) * 0.05;
  } else {
    // a bell that shuts and opens, with long threads behind it
    float squeeze = 0.5 + 0.5 * sin(beat * 0.7);
    p.yz *= 1.0 - body * 0.13 * squeeze * smoothstep(1.0, -0.6, p.x);
    p.x += body * 0.07 * squeeze;
    p.yz += hair * 0.42 * vec2(cos(beat * 0.7 + p.x * 3.2), sin(beat * 0.7 + p.x * 2.8));
  }
  // jelly never stands quite still
  p *= 1.0 + body * 0.022 * sin(beat * 0.6 + p.x * 2.3 + p.z * 3.1);
  // the lunge pulls the body long and thin, a meal makes it round
  float lunge = max(0.0, aAnim.z);
  float meal = max(0.0, -aAnim.z);
  p.x *= 1.0 + 0.26 * lunge + 0.05 * swim;
  p.yz *= (1.0 - 0.1 * lunge) * (1.0 + 0.24 * meal * exp(-p.x * p.x * 1.6));
  // division: the body grows long and is laced in the middle
  float waist = aAnim.w;
  p.x *= 1.0 + 0.5 * waist;
  float lace = 0.72 * waist * exp(-p.x * p.x * 5.0);
  n.x += waist * clamp(p.x * 7.0 * exp(-p.x * p.x * 5.0), -1.4, 1.4) * -0.55;
  p.yz *= 1.0 - lace;

  vec4 at = instanceMatrix * vec4(p, 1.0);
  vec4 mvPosition = modelViewMatrix * at;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
  vN = normalize(normalMatrix * (mat3(instanceMatrix) * n));
  vV = mvPosition.xyz;
  vL = (viewMatrix * vec4(uLamp - at.xyz, 0.0)).xyz;
  vAt = p;
  vec3 off = cameraPosition - instanceMatrix[3].xyz;
  vEye = vec3(dot(instanceMatrix[0].xyz, off), dot(instanceMatrix[1].xyz, off), dot(instanceMatrix[2].xyz, off)) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
  vCol = instanceColor;
  vFx = vec4(aFx.x, aFx.y, shine, hair);
  vKeep = vec2(waist, aFx.z);
}`;

const FRAG = /* glsl */ `
#include <common>
#include <clipping_planes_pars_fragment>
uniform float uTime; uniform float uGain; uniform float uNight; uniform float uExposure; uniform float uFine; uniform float uSkin; uniform float uDead;
uniform vec4 uInner[${INNER_MAX}];
uniform vec4 uTint[${INNER_MAX}];
varying vec3 vN; varying vec3 vV; varying vec3 vAt; varying vec3 vEye; varying vec3 vCol; varying vec3 vL;
varying vec4 vFx; varying vec2 vKeep;
void main() {
  #include <clipping_planes_fragment>
  vec3 N = normalize(vN);
  bool glassy = uSkin > 1.5 && uSkin < 2.5;
  if (glassy) N = normalize(mix(N, normalize(cross(dFdx(vV), dFdy(vV))), 0.72));
  bool red = uSkin > 2.5 && uSkin < 3.5;
  vec3 V = normalize(-vV);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float edge = 1.0 - ndv;
  float rim = edge * edge * (0.4 + 0.6 * edge);
  float hair = step(0.005, vFx.w);
  // seen from above the lamp stands behind the eye and flattens everything, so half of the light comes from the side
  float wrap = 0.5 + 0.5 * dot(N, normalize(normalize(vL) * 0.45 + vec3(-0.52, 0.66, 0.3)));
  vec3 own = vCol;

  // light goes through the jelly: dark and full in the shade, clear toward the lamp, warm where the two meet
  vec3 col = own * mix(0.16, 0.92, wrap * wrap);
  float dusk = 4.0 * wrap * (1.0 - wrap);
  col += own * own * dusk * 0.5;

  // a lamp of its own in the depth of the body
  vec3 ray = normalize(vAt - vEye);
  vec3 mid = vAt - ray * dot(vAt, ray);
  float heart = exp(-dot(mid, mid) * 2.4) * (1.0 - hair);
  col += own * heart * (red ? 0.0 : 0.3);

  float solid = 0.0;
  if (hair < 0.5) {
    float half_ = vAt.x < 0.0 ? -1.0 : 1.0;
    for (int i = 0; i < ${INNER_MAX}; i++) {
      if (uInner[i].w == 0.0) continue;
      // in a dividing cell every half takes its share along
      vec3 to = uInner[i].xyz + vec3(half_ * vKeep.x * 0.62, 0.0, 0.0) - vAt;
      float along = dot(to, ray);
      float d = length(to - ray * along) / max(uInner[i].w, 0.001);
      float a = (1.0 - smoothstep(0.72, 1.02, d)) * step(0.0, along);
      // a dart is too thin for anything but the nucleus
      if (i < ${INNER_MAX} - 1) a *= 1.0 - vKeep.y;
      vec3 c = mix(uTint[i].rgb, own * uTint[i].rgb, uTint[i].w);
      c *= 0.8 + 0.75 * (1.0 - d * d) * (0.55 + 0.45 * wrap);
      // a thin bright wall around the ball
      c += own * smoothstep(0.62, 0.9, d) * 0.55;
      col = mix(col, c, a * 0.86);
      solid = max(solid, a);
    }
    if (uFine > 0.5 && !red) {
      vec3 g = vAt * 9.0 + vec3(sin(uTime * 0.6 + vAt.z * 4.0), 0.0, cos(uTime * 0.5 + vAt.x * 4.0)) * 0.6;
      float grain = sin(g.x) * sin(g.y * 1.1 + 1.0) * sin(g.z * 1.07 + 2.0);
      col += own * smoothstep(0.42, 0.85, grain) * (1.0 - solid) * ndv * 0.55;
    }
  }
  if (uSkin > 0.5 && uSkin < 1.5) {
    float rib = vAt.z / max(vAt.x + 0.35, 0.05) / 0.24;
    float line = step(-0.2, vAt.x) * step(abs(rib), 2.5) * (1.0 - smoothstep(0.07, 0.14, abs(fract(rib + 0.5) - 0.5)));
    col *= 1.0 - 0.55 * line * (1.0 - hair);
  }
  if (uSkin > 3.5) col += own * smoothstep(0.55, 0.95, cos(vAt.x * 15.0)) * 0.55;

  vec3 key = vec3(-0.46, 0.62, 0.635);
  float wet = pow(max(dot(N, key), 0.0), red ? 26.0 : 48.0);
  vec3 bright = mix(own, vec3(1.0), 0.32);
  float alpha;
  if (red) {
    // a clumped cell is dull: neither the scarlet ring nor the rim nor the glint
    float gloss = 1.0 - 0.86 * clamp(-vFx.x, 0.0, 1.0);
    // a full scarlet ring around a darker hollow
    float r = length(vAt.xz);
    float hollow = 1.0 - smoothstep(0.22, 0.72, r);
    // the slope of the hollow lies in the shade on the side of the light and shines on the other
    float side = dot(N.xy, vec2(-0.6, 0.8));
    col *= 1.1 - 0.62 * hollow + 0.75 * side * step(0.12, r);
    col += vec3(1.0, 0.1, 0.05) * exp(-pow((r - 0.74) / 0.2, 2.0)) * 0.22 * gloss;
    col += (vec3(1.0, 0.3, 0.2) * rim * 0.6 + vec3(1.0, 0.66, 0.58) * wet * 0.55) * gloss;
    alpha = 0.965;
  } else {
    // two walls: a dark seam under the shining rim
    float seam = smoothstep(0.42, 0.6, edge) * (1.0 - smoothstep(0.64, 0.8, edge));
    col *= 1.0 - 0.38 * seam * (1.0 - hair);
    col += bright * rim * (1.45 - 0.7 * uDead);
    col += vec3(1.0, 0.99, 0.95) * wet * (0.62 - 0.5 * uDead) * (1.0 - hair);
    alpha = mix(0.78, 1.0, smoothstep(0.25, 0.75, edge));
    alpha = max(alpha, solid * 0.94);
  }
  if (glassy) {
    // facets of cut glass with a faint play of colours
    float spark = pow(max(dot(N, normalize(vec3(0.35, 0.5, 0.8))), 0.0), 22.0);
    vec3 play = 0.5 + 0.5 * cos(6.2832 * (dot(N, vec3(0.7, 0.4, 0.9)) + vec3(0.0, 0.33, 0.67)));
    col += play * (0.12 + 0.3 * edge) + vec3(0.92, 1.0, 1.0) * spark * 0.6;
    float cut = smoothstep(0.7, 1.0, cos(vAt.x * 13.0)) + smoothstep(0.05, 0.0, abs(vAt.z) - 0.02);
    col += vec3(0.8, 1.0, 0.96) * min(cut, 1.0) * 0.28;
  }
  if (hair > 0.5) {
    // the wave of the hairs shimmers as it runs
    float lit = 0.5 + 0.5 * vFx.z;
    col = mix(own * 0.9, bright * 1.35, lit * lit);
    alpha = 0.72 + 0.28 * lit;
  }

  float shine = max(vFx.x, 0.0) * uGain;
  col *= 1.0 - 0.52 * uNight;
  col += own * (shine + uNight * 1.15 * (1.0 - uDead)) * (0.22 + 0.7 * rim + 0.6 * heart);
  float flick = 0.55 + 0.45 * sin(uTime * 15.0);
  col += vec3(1.0, 0.14, 0.08) * (vFx.y * 0.6 * flick + pow(vFx.y, 8.0) * 2.4);
  gl_FragColor = vec4(col * uExposure, alpha * (1.0 - 0.35 * uDead));
  #include <colorspace_fragment>
}`;

export function cellMaterial(bucket: OrgBucket, u: CellUniforms): THREE.ShaderMaterial {
  const inner = Array.from({ length: INNER_MAX }, (_, i) => INNER[bucket][i]);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...u,
      uMove: { value: MOVE_OF[bucket] },
      uSoft: { value: SOFT[bucket] ?? 0 },
      uSkin: { value: SKIN[bucket] ?? 0 },
      uDead: { value: bucket === "dead" ? 1 : 0 },
      uInner: { value: inner.map((x) => new THREE.Vector4(...(x?.at ?? [0, 0, 0, 0]))) },
      uTint: { value: inner.map((x) => new THREE.Vector4(...(x?.tint ?? [0, 0, 0, 0]))) },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    clipping: true,
    toneMapped: false,
  });
}
