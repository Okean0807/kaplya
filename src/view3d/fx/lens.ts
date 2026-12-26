/**
 * The ground around the drop (lazy chunk): the light that the drop gathers into a ring on the glass, its soft shade, and
 * the measuring grid when it is wanted. It also carries the colours of the substrate into the water of the drop, where
 * the refracted look, the sun spots and the grid under the water are drawn (`water.ts`), so no render target is needed.
 */
import * as THREE from "three";
import type { SubstrateId } from "../../sim/physics/surface.ts";
import type { MicroscopeMode } from "../microscope.ts";
import { SLIDE_SPAN_3D, resolveLensVisuals } from "../substrate-visuals.ts";
import { createWaterUniforms, GRID, type WaterUniforms } from "../water.ts";

const GROUND_VERT = /* glsl */ `
varying vec2 vXZ;
void main() {
  vXZ = (modelMatrix * vec4(position, 1.0)).xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GROUND_FRAG = /* glsl */ `
uniform float uA; uniform float uPower; uniform float uPlasma; uniform float uNight; uniform float uGrid; uniform vec3 uInk; uniform vec3 uLight;
varying vec2 vXZ;
${GRID}
void main() {
  // the ring of light leans away from the lamp
  float r = length(vXZ + uLight.xz * 0.05) / uA;
  float out_ = smoothstep(0.96, 1.0, length(vXZ) / uA);
  if (out_ <= 0.0 || r > 2.4) discard;
  float shade = exp(-pow((r - 1.0) / 0.09, 2.0)) * 0.55;
  float glow = exp(-(r - 1.0) * 5.5) * 0.26 * (0.4 + 0.6 * uPower);
  float grid = gridLines(vXZ) * 0.2 * (1.0 - smoothstep(1.1, 1.45, r)) * uGrid;
  vec3 tone = mix(mix(vec3(0.05, 0.5, 0.62), vec3(0.6, 0.03, 0.08), uPlasma), vec3(0.12, 0.14, 0.7), uNight * 0.7);
  float light = glow + grid;
  float a = clamp(light + shade, 0.0, 0.8) * out_;
  gl_FragColor = vec4((tone * glow + uInk * grid) / max(light + shade, 1e-4), a);
  #include <colorspace_fragment>
}`;

export class LensFx {
  readonly uniforms: WaterUniforms;
  readonly substrate: THREE.Mesh;

  /** `water`: the uniforms of the drop, so that both show the same light. */
  constructor(water: WaterUniforms = createWaterUniforms()) {
    this.uniforms = water;
    const geom = new THREE.PlaneGeometry(SLIDE_SPAN_3D, SLIDE_SPAN_3D);
    geom.rotateX(-Math.PI / 2);
    this.substrate = new THREE.Mesh(
      geom,
      new THREE.ShaderMaterial({
        uniforms: water as unknown as Record<string, THREE.IUniform>,
        vertexShader: GROUND_VERT,
        fragmentShader: GROUND_FRAG,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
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
  }

  /** On ruby plasma the lines are rosy. */
  setPlasma() {
    this.uniforms.uInk.value.setRGB(0.8, 0.42, 0.48);
  }

  dispose() {
    this.substrate.geometry.dispose();
    (this.substrate.material as THREE.Material).dispose();
  }
}
