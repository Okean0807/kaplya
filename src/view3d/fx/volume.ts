/**
 * Volume rendering of the chemistry grid inside the dome (lazy chunk, High quality only).
 *
 * The 16×16×GRID_NZ grid goes into a Data3DTexture (one byte per cell on the field's fixed range) and is raymarched inside
 * the spherical cap. The proxy geometry is a box drawn back-faced, so every ray through the box is shaded exactly
 * once; the shader intersects the ray with the sphere and the substrate analytically. Sampling reproduces the
 * trilinear convention of `sampleVolume`, a transfer function per field gives colour and opacity, and slow
 * deterministic noise (time only) makes the fog read as clouds.
 */
import * as THREE from "three";
import { GRID_NZ } from "../../sim/chemistry/environment.ts";
import type { FieldVolume } from "../../sim/world/views.ts";
import { normalizeField, transferOf } from "../volume.ts";
import type { Cap } from "../units.ts";
import { SCENE_PER_UM } from "../units.ts";

const FRAG = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uVol;
uniform vec3 uN;          // grid size
uniform float uCy;        // sphere centre height
uniform float uR;         // sphere radius
uniform float uH;         // cap height
uniform float uA;         // footprint radius
uniform int uSteps;
uniform float uTime;
uniform vec3 uLow; uniform vec3 uHigh;
uniform float uGain; uniform float uCurve; uniform float uDiverging; uniform float uCloud;
uniform float uCut;
varying vec3 vWorld;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float field(vec3 p) {
  // scene -> grid coordinates, same convention as sampleVolume (node based, clamped)
  vec3 uvw = vec3(p.x / (2.0 * uA) + 0.5, p.z / (2.0 * uA) + 0.5, p.y / uH);
  vec3 q = clamp(uvw * uN, vec3(0.0), uN - 1.001);
  return texture(uVol, (q + 0.5) / uN).r;
}
void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vWorld - cameraPosition);
  vec3 oc = ro - vec3(0.0, uCy, 0.0);
  float b = dot(oc, rd);
  float c = dot(oc, oc) - uR * uR;
  float disc = b * b - c;
  if (disc < 0.0) discard;
  float sq = sqrt(disc);
  float t0 = max(-b - sq, 0.0);
  float t1 = -b + sq;
  // keep the part above the substrate (y >= 0)
  if (abs(rd.y) > 1e-5) {
    float ty = -ro.y / rd.y;
    if (rd.y > 0.0) t0 = max(t0, ty); else t1 = min(t1, ty);
  } else if (ro.y < 0.0) discard;
  if (uCut > 0.5 && abs(rd.z) > 1e-5) {          // section: keep z <= 0
    float tz = -ro.z / rd.z;
    if (rd.z > 0.0) t1 = min(t1, tz); else t0 = max(t0, tz);
  } else if (uCut > 0.5 && ro.z > 0.0) discard;
  if (t1 <= t0) discard;
  float len = t1 - t0;
  float dt = len / float(uSteps);
  vec3 acc = vec3(0.0); float alpha = 0.0;
  float jitter = hash(vec3(gl_FragCoord.xy, 1.0)) * dt;   // screen-space dither, no random numbers
  for (int i = 0; i < 96; i++) {
    if (i >= uSteps || alpha > 0.97) break;
    vec3 p = ro + rd * (t0 + jitter + dt * float(i));
    float f = field(p);
    float w = uDiverging > 0.5 ? abs(f * 2.0 - 1.0) : f;
    float cloud = mix(1.0, 0.45 + 1.1 * vnoise(p * 3.2 + vec3(0.0, uTime * 0.03, uTime * 0.02)), uCloud);
    float dens = uGain * pow(max(w, 0.0), uCurve) * cloud;
    float a = 1.0 - exp(-dens * dt * 0.16);
    vec3 col = mix(uLow, uHigh, f);
    acc += (1.0 - alpha) * a * col;
    alpha += (1.0 - alpha) * a;
  }
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(acc / max(alpha, 1e-3), alpha * 0.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class VolumeFx {
  readonly mesh: THREE.Mesh;
  private tex: THREE.Data3DTexture;
  private data: Uint8Array;
  private dims: [number, number, number] = [16, 16, GRID_NZ];
  private uniforms: Record<string, THREE.IUniform>;
  private kind = "";

  constructor() {
    this.data = new Uint8Array(16 * 16 * GRID_NZ);
    this.tex = this.makeTexture(this.data, 16, 16, GRID_NZ);
    this.uniforms = {
      uVol: { value: this.tex },
      uN: { value: new THREE.Vector3(16, 16, GRID_NZ) },
      uCy: { value: 0 },
      uR: { value: 1 },
      uH: { value: 1 },
      uA: { value: 1 },
      uSteps: { value: 32 },
      uTime: { value: 0 },
      uLow: { value: new THREE.Vector3(0, 0, 1) },
      uHigh: { value: new THREE.Vector3(1, 1, 1) },
      uGain: { value: 5 },
      uCurve: { value: 1.3 },
      uDiverging: { value: 0 },
      uCloud: { value: 0.4 },
      uCut: { value: 0 },
    };
    this.mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    this.mesh.renderOrder = 7;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  private makeTexture(data: Uint8Array, nx: number, ny: number, nz: number) {
    const tex = new THREE.Data3DTexture(data, nx, ny, nz);
    tex.format = THREE.RedFormat;
    tex.type = THREE.UnsignedByteType;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    return tex;
  }

  hide() {
    this.mesh.visible = false;
  }

  /** Upload a new field copy (call a few times a second, not every frame). */
  upload(volume: FieldVolume) {
    if (volume.nx !== this.dims[0] || volume.ny !== this.dims[1] || volume.nz !== this.dims[2]) {
      this.dims = [volume.nx, volume.ny, volume.nz];
      this.data = new Uint8Array(volume.nx * volume.ny * volume.nz);
      this.tex.dispose();
      this.tex = this.makeTexture(this.data, volume.nx, volume.ny, volume.nz);
      this.uniforms.uVol!.value = this.tex;
      (this.uniforms.uN!.value as THREE.Vector3).set(volume.nx, volume.ny, volume.nz);
    }
    for (let i = 0; i < volume.values.length; i++) this.data[i] = Math.round(normalizeField(volume.kind, volume.values[i]!) * 255);
    this.tex.needsUpdate = true;
    if (volume.kind !== this.kind) {
      this.kind = volume.kind;
      const t = transferOf(volume.kind);
      (this.uniforms.uLow!.value as THREE.Vector3).set(...t.low);
      (this.uniforms.uHigh!.value as THREE.Vector3).set(...t.high);
      this.uniforms.uGain!.value = t.gain;
      this.uniforms.uCurve!.value = t.curve;
      this.uniforms.uDiverging!.value = t.diverging ? 1 : 0;
      this.uniforms.uCloud!.value = t.cloud;
    }
  }

  update(cap: Cap, steps: number, time: number, cut: boolean) {
    const u = this.uniforms;
    u.uCy!.value = cap.c * SCENE_PER_UM;
    u.uR!.value = cap.R * SCENE_PER_UM;
    u.uH!.value = cap.h * SCENE_PER_UM;
    u.uA!.value = cap.a * SCENE_PER_UM;
    u.uSteps!.value = steps;
    u.uTime!.value = time;
    u.uCut!.value = cut ? 1 : 0;
    const s = cap.R * SCENE_PER_UM * 2.4 + 2;
    this.mesh.scale.set(s, s, s);
    this.mesh.position.set(0, cap.c * SCENE_PER_UM, 0);
    this.mesh.visible = true;
  }

  dispose() {
    this.tex.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
