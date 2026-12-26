/**
 * Lens shell and substrate shaders (lazy chunk).
 *
 * The drop is still the real spherical cap; only its look changes: Fresnel rim, refraction of the substrate and
 * its grid through the water (the refracted ray is traced analytically to the substrate plane, no extra render
 * target), a specular glint of the lamp and a bright meniscus band at the contact line. The substrate plane also
 * carries the caustics: a procedural light pattern under the drop, shifted away from the lamp, animated by time only.
 */
import * as THREE from "three";
import type { SubstrateId } from "../../sim/physics/surface.ts";
import type { MicroscopeMode } from "../microscope.ts";
import { SLIDE_SPAN_3D, resolveLensVisuals } from "../substrate-visuals.ts";

export type LensUniforms = {
  uLight: { value: THREE.Vector3 };
  uPower: { value: number };
  uTime: { value: number };
  uCy: { value: number };
  uA: { value: number };
  uRim: { value: number };
  uBody: { value: number };
  uCaustic: { value: number };
  uInk: { value: THREE.Color };
  uTint: { value: THREE.Color };
  uLens: { value: number };
  /** 1 in a drop of blood: a full ruby body and a rosy sky in the glass, nothing blue. */
  uPlasma: { value: number };
};

export function createUniforms(): LensUniforms {
  return {
    uLight: { value: new THREE.Vector3(0, 8, 0) },
    uPower: { value: 1 },
    uTime: { value: 0 },
    uCy: { value: -3 },
    uA: { value: 4 },
    uRim: { value: 1 },
    uBody: { value: 1 },
    uCaustic: { value: 1 },
    uInk: { value: new THREE.Color(0.75, 0.95, 1) },
    uTint: { value: new THREE.Color(0.28, 0.6, 0.72) },
    uLens: { value: 1 },
    uPlasma: { value: 0 },
  };
}

const GRID = /* glsl */ `
float gridLines(vec2 p) {
  vec2 fw1 = fwidth(p / 0.5);
  vec2 q = abs(fract(p / 0.5 - 0.5) - 0.5) / max(fw1, vec2(1e-4));
  // Lines fade out when a pixel spans a large part of a cell (distance, grazing angles): no moire, no grey wash.
  float minor = (1.0 - min(min(q.x, q.y), 1.0)) * (1.0 - smoothstep(0.2, 0.6, max(fw1.x, fw1.y)));
  vec2 fw2 = fwidth(p / 2.5);
  vec2 r = abs(fract(p / 2.5 - 0.5) - 0.5) / max(fw2, vec2(1e-4));
  float major = (1.0 - min(min(r.x, r.y), 1.0)) * (1.0 - smoothstep(0.2, 0.6, max(fw2.x, fw2.y)));
  return max(minor * 0.45, major);
}
`;

const SHELL_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const SHELL_FRAG = /* glsl */ `
uniform vec3 uLight; uniform float uPower; uniform float uCy; uniform float uRim; uniform float uBody;
uniform vec3 uInk; uniform vec3 uTint; uniform float uLens; uniform float uA; uniform float uPlasma;
varying vec3 vWorld;
${GRID}
void main() {
  vec3 N = normalize(vWorld - vec3(0.0, uCy, 0.0));
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(N, V) <= 0.0) discard;   // only the wall facing the camera (the lathe winding is not relied on)
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 4.0);
  // Refraction (water, n = 1.333) traced to the substrate plane y = 0.
  vec3 R = refract(-V, N, 1.0 / 1.333);
  float ty = min(R.y, -1e-3);
  vec3 hit = vWorld + R * (-vWorld.y / ty);
  float g = gridLines(hit.xz) * uLens;
  // the longer the way down through the water, the deeper the colour
  float depth = smoothstep(0.0, 1.0, (vWorld.y / -ty) / max(uA * 0.7, 1e-3));
  vec3 refr = mix(mix(uTint, uTint * mix(vec3(0.25, 0.5, 0.9), vec3(0.62, 0.35, 0.5), uPlasma), depth), uInk, g);
  vec3 L = normalize(uLight - vWorld);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 260.0) * uPower * 2.6;
  float glint = pow(max(dot(N, H), 0.0), 24.0) * uPower * 0.22;
  vec3 sky = mix(vec3(0.12, 0.28, 0.36), vec3(0.75, 0.93, 1.0), N.y * 0.5 + 0.5);
  sky = mix(sky, vec3(1.0, 0.42, 0.5), uPlasma);
  float men = pow(1.0 - smoothstep(0.0, 0.55, vWorld.y), 2.0);
  // glass: a thin bright line where water meets the slide, a dark seam just above it, a soft band of the sky
  float line = 1.0 - smoothstep(0.02, 0.09, vWorld.y);
  float seam = smoothstep(0.09, 0.16, vWorld.y) * (1.0 - smoothstep(0.2, 0.4, vWorld.y));
  float band = pow(max(dot(reflect(-V, N), normalize(vec3(-0.45, 0.8, -0.4))), 0.0), 40.0) * uRim;
  vec3 col = refr * (1.0 - fres) * 0.5 * uBody + sky * fres * uRim + vec3(spec + glint) + men * mix(vec3(0.5, 0.85, 1.0), vec3(1.0, 0.45, 0.52), uPlasma) * 0.55 * uRim
    + (line * 0.6 + band * 0.35) * mix(vec3(0.85, 0.97, 1.0), vec3(1.0, 0.8, 0.82), uPlasma);
  col *= 1.0 - seam * 0.55;
  float alpha = clamp((0.15 * uBody + 0.05 * uPlasma + fres * 0.75 * uRim + spec + glint * 0.6 + men * 0.45 * uRim + g * 0.22 + depth * 0.2 * uBody + line * 0.6 * uRim + seam * 0.35 * uRim + band * 0.3), 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SUB_VERT = /* glsl */ `
varying vec2 vXZ;
void main() {
  vXZ = (modelMatrix * vec4(position, 1.0)).xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SUB_FRAG = /* glsl */ `
uniform float uTime; uniform float uA; uniform float uPower; uniform vec3 uLight; uniform float uCaustic; uniform vec3 uInk; uniform float uLens;
varying vec2 vXZ;
${GRID}
float caustic(vec2 uv, float time) {
  const float TAU = 6.28318530718;
  vec2 p = mod(uv * TAU, TAU) - 250.0;
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 5; n++) {
    float t = time * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
void main() {
  float r = length(vXZ);
  float fade = 1.0 - smoothstep(max(5.0, uA * 1.1), max(11.0, uA * 1.45), r);
  float grid = gridLines(vXZ) * 0.2 * fade * uLens;
  // The light pattern is displaced away from the lamp (the lamp is above, off-centre), so it follows moveLight.
  vec2 p = (vXZ - uLight.xz * 0.3) * 0.32;
  float inside = 1.0 - smoothstep(uA * 0.82, uA, r);
  float cs = caustic(p, uTime * 0.6) * inside * uPower * uCaustic;
  // the drop gathers the lamp light into a soft pool and a bright ring, and shades the glass just outside
  float pool = (1.0 - smoothstep(0.0, uA * 0.9, length(vXZ + uLight.xz * 0.12))) * uPower * uCaustic;
  float ring = smoothstep(uA * 0.86, uA * 0.95, r) * (1.0 - smoothstep(uA * 0.95, uA, r)) * uCaustic;
  float shade = smoothstep(uA * 0.98, uA * 1.02, r) * (1.0 - smoothstep(uA * 1.02, uA * 1.16, r));
  float light = grid + cs * 0.36 + pool * 0.1 + ring * 0.2;
  float a = clamp(light + shade * 0.4, 0.0, 0.7);
  vec3 col = mix(uInk * 0.9, vec3(0.85, 1.0, 1.0), clamp(cs + ring, 0.0, 1.0));
  col *= light / max(light + shade * 0.4, 1e-4);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class LensFx {
  readonly uniforms = createUniforms();
  readonly shellMaterial: THREE.ShaderMaterial;
  readonly substrate: THREE.Mesh;

  constructor() {
    const u = this.uniforms;
    this.shellMaterial = new THREE.ShaderMaterial({
      uniforms: u as unknown as Record<string, THREE.IUniform>,
      vertexShader: SHELL_VERT,
      fragmentShader: SHELL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const geom = new THREE.PlaneGeometry(SLIDE_SPAN_3D, SLIDE_SPAN_3D);
    geom.rotateX(-Math.PI / 2);
    this.substrate = new THREE.Mesh(
      geom,
      new THREE.ShaderMaterial({
        uniforms: u as unknown as Record<string, THREE.IUniform>,
        vertexShader: SUB_VERT,
        fragmentShader: SUB_FRAG,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.substrate.position.y = 0.004;
    this.substrate.renderOrder = 1;
  }

  setSubstrate(id: SubstrateId, mode: MicroscopeMode, causticsOn: boolean) {
    const visuals = resolveLensVisuals(id, mode, causticsOn);
    this.uniforms.uInk.value.setRGB(visuals.ink[0], visuals.ink[1], visuals.ink[2]);
    this.uniforms.uTint.value.setRGB(visuals.tint[0], visuals.tint[1], visuals.tint[2]);
    this.uniforms.uCaustic.value = visuals.caustic;
    this.uniforms.uPlasma.value = 0;
  }

  /** Plasma is not blue: its colour replaces the tint of the substrate until the substrate is set again. */
  setPlasma() {
    this.uniforms.uTint.value.setRGB(0.95, 0.07, 0.16);
    this.uniforms.uInk.value.setRGB(0.8, 0.42, 0.48);
    this.uniforms.uPlasma.value = 1;
  }

  dispose() {
    this.shellMaterial.dispose();
    this.substrate.geometry.dispose();
    (this.substrate.material as THREE.Material).dispose();
  }
}
