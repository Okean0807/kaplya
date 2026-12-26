/**
 * Plain water of the drop, used when the lens effect is off: a clear wall that thickens to the edge and a
 * bright meniscus at the contact line. Unlit and without textures, so it is cheap. Also the faint suspended
 * specks that show that the drop has depth; they are decoration and stand for nothing in the model.
 */
import * as THREE from "three";

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform float uCy; uniform vec3 uTint; uniform float uBody; uniform vec3 uEdge;
varying vec3 vWorld;
void main() {
  vec3 N = normalize(vWorld - vec3(0.0, uCy, 0.0));
  float ndv = dot(N, normalize(cameraPosition - vWorld));
  if (ndv <= 0.0) discard;
  float edge = 1.0 - ndv;
  edge *= edge * edge;
  float men = 1.0 - smoothstep(0.02, 0.3, vWorld.y);
  vec3 col = mix(uTint, uEdge, max(edge, men));
  gl_FragColor = vec4(col, clamp(uBody + edge * 0.6 + men * 0.5, 0.0, 0.85));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WATER_TINT = [0.2, 0.5, 0.66] as const;
const WATER_BODY = 0.09;
const WATER_EDGE = [0.75, 0.94, 1.0] as const;
const PLASMA_EDGE = [1.0, 0.5, 0.56] as const;

/** Plasma is a clear ruby with a rosy edge and less clear than water. */
export function tintWater(m: THREE.ShaderMaterial, plasma: boolean) {
  if (plasma) m.uniforms.uTint!.value.set(0.5, 0.035, 0.09);
  else m.uniforms.uTint!.value.set(...WATER_TINT);
  m.uniforms.uEdge!.value.set(...(plasma ? PLASMA_EDGE : WATER_EDGE));
  m.uniforms.uBody!.value = plasma ? 0.16 : WATER_BODY;
}

export function waterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uCy: { value: -3 }, uTint: { value: new THREE.Vector3(...WATER_TINT) }, uBody: { value: WATER_BODY }, uEdge: { value: new THREE.Vector3(...WATER_EDGE) } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

const SPECKS = 220;
/** Fixed pseudo-random numbers: the picture does not change between runs. */
const spread = (i: number, k: number) => (((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;

export class Specks {
  readonly points: THREE.Points;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPECKS * 3), 3));
    this.points = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: 0xcfeeff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.points.frustumCulled = false;
  }

  /** `radius` of the sphere the cap is cut from, `height` and footprint radius `foot`, in scene units. */
  fill(radius: number, height: number, foot: number) {
    const p = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < SPECKS; i++) {
      const y = height * (0.04 + 0.9 * spread(i, 1));
      const c = y - height + radius;
      // the widest circle that fits at this height; a cap flatter than a half sphere is widest at the bottom
      const r = Math.min(foot, Math.sqrt(Math.max(0, radius * radius - c * c))) * 0.95 * Math.sqrt(spread(i, 2));
      const a = spread(i, 3) * Math.PI * 2;
      p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
    }
    p.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
