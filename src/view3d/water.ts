/**
 * Water of the drop in two thin shaders, without lights, textures from files or extra render passes.
 *
 * `bodyMaterial` lies behind the cells: the look goes through the wall, bends, and ends on the glass or on the far wall.
 * The longer the way, the fuller the colour, so the drop is deep emerald blue (dark ruby in plasma) and the cells stand
 * clear in front of it. The sun spots on the glass are one small tile of light, slid over itself.
 * `shellMaterial` lies over the cells and stays empty in the middle: a rim of light, a thin bent glint, the bright line
 * where water meets the glass, needles of ice in the frost and gold in the heat.
 * The suspended specks only show that the drop has depth; they stand for nothing in the model.
 */
import * as THREE from "three";
import { HAZE_SIDE, type EnvLook } from "../ui/drop-env.ts";

export type WaterUniforms = {
  uTime: { value: number };
  uLight: { value: THREE.Vector3 };
  uPower: { value: number };
  /** Centre of the sphere, height and foot radius of the cap, scene units. */
  uCy: { value: number };
  uH: { value: number };
  uA: { value: number };
  /** Steepest wall that the camera sees, rad: the glint keeps near the edge at every angle. */
  uSteep: { value: number };
  uPlasma: { value: number };
  uNight: { value: number };
  uWarm: { value: number };
  uFrost: { value: number };
  uSalt: { value: number };
  uAcid: { value: number };
  uBase: { value: number };
  uDim: { value: number };
  uHazy: { value: number };
  /** Poison and storm over the plane of the drop, colour already multiplied by the opacity. */
  uHaze: { value: THREE.DataTexture };
  uCaustic: { value: number };
  uGrid: { value: number };
  uLens: { value: number };
  uRim: { value: number };
  uInk: { value: THREE.Color };
  uTint: { value: THREE.Color };
  uWeb: { value: THREE.Texture };
};

const WEB = 256;
let web: THREE.DataTexture | null = null;

/** One tile of the net of light that waves throw on a floor; it is computed once and repeats without a seam. */
export function causticTile(size = WEB): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const TAU = Math.PI * 2;
  const INTENSITY = 0.005;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const px = (i / size) * TAU - 250;
      const py = (j / size) * TAU - 250;
      let x = px;
      let y = py;
      let c = 1;
      for (let n = 0; n < 4; n++) {
        const t = 3.1 * (1 - 3.5 / (n + 1));
        const nx = px + Math.cos(t - x) + Math.sin(t + y);
        const ny = py + Math.sin(t - y) + Math.cos(t + x);
        x = nx;
        y = ny;
        c += 1 / Math.hypot(px / (Math.sin(x + t) / INTENSITY), py / (Math.cos(y + t) / INTENSITY));
      }
      c = 1.17 - (c / 4) ** 1.4;
      const v = Math.round(255 * Math.min(1, Math.abs(c) ** 7 * 1.25));
      const k = (j * size + i) * 4;
      out[k] = out[k + 1] = out[k + 2] = v;
      out[k + 3] = 255;
    }
  }
  return out;
}

function webTexture(): THREE.DataTexture {
  if (web) return web;
  web = new THREE.DataTexture(causticTile(), WEB, WEB, THREE.RGBAFormat);
  web.wrapS = web.wrapT = THREE.RepeatWrapping;
  web.magFilter = THREE.LinearFilter;
  web.minFilter = THREE.LinearMipmapLinearFilter;
  web.generateMipmaps = true;
  web.needsUpdate = true;
  return web;
}

function hazeTexture(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(HAZE_SIDE * HAZE_SIDE * 4), HAZE_SIDE, HAZE_SIDE);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
}

/** Acid, base, lack of oxygen and the haze of poison; null under the microscope, where the water has no mood. */
export function showMedium(u: WaterUniforms, env: EnvLook | null) {
  u.uAcid.value = env?.acid ?? 0;
  u.uBase.value = env?.base ?? 0;
  u.uDim.value = env?.dim ?? 0;
  u.uHazy.value = env?.hazy ? 1 : 0;
  const t = u.uHaze.value;
  if (!env?.hazy || t.userData.stamp === env.stamp) return;
  t.userData.stamp = env.stamp;
  const to = t.image.data as Uint8Array;
  for (let i = 0; i < to.length; i += 4) {
    const a = env.haze[i + 3]! / 255;
    for (let c = 0; c < 3; c++) to[i + c] = (env.haze[i + c]! / 255) ** 2.2 * a * 255;
    to[i + 3] = a * 255;
  }
  t.needsUpdate = true;
}

export function createWaterUniforms(): WaterUniforms {
  return {
    uTime: { value: 0 },
    uLight: { value: new THREE.Vector3(0, 8, 0) },
    uPower: { value: 1 },
    uCy: { value: -3 },
    uH: { value: 2 },
    uA: { value: 4 },
    uSteep: { value: 1 },
    uPlasma: { value: 0 },
    uNight: { value: 0 },
    uWarm: { value: 0 },
    uFrost: { value: 0 },
    uSalt: { value: 0 },
    uAcid: { value: 0 },
    uBase: { value: 0 },
    uDim: { value: 0 },
    uHazy: { value: 0 },
    uHaze: { value: hazeTexture() },
    uCaustic: { value: 0 },
    uGrid: { value: 0 },
    uLens: { value: 0 },
    uRim: { value: 1 },
    uInk: { value: new THREE.Color(0.75, 0.95, 1) },
    uTint: { value: new THREE.Color(0.28, 0.6, 0.72) },
    uWeb: { value: webTexture() },
  };
}

export const GRID = /* glsl */ `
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

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const BODY_FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uLight; uniform float uPower; uniform float uCy; uniform float uH; uniform float uA;
uniform float uPlasma; uniform float uNight; uniform float uWarm; uniform float uFrost; uniform float uCaustic; uniform float uGrid; uniform float uLens;
uniform vec3 uInk; uniform vec3 uTint; uniform sampler2D uWeb;
uniform float uAcid; uniform float uBase; uniform float uDim; uniform float uHazy; uniform sampler2D uHaze;
varying vec3 vWorld;
${GRID}
void main() {
  vec3 mid = vec3(0.0, uCy, 0.0);
  vec3 N = normalize(vWorld - mid);
  vec3 V = normalize(cameraPosition - vWorld);
  if (dot(N, V) <= 0.0) discard;   // only the wall facing the camera (the lathe winding is not relied on)
  vec3 R = uLens > 0.5 ? refract(-V, N, 1.0 / 1.333) : -V;
  float wall = max(0.0, -2.0 * dot(vWorld - mid, R));
  float down = R.y < -1e-3 ? -vWorld.y / R.y : 1e5;
  float way = min(wall, down);
  float onGlass = step(down, wall);
  vec3 hit = vWorld + R * way;
  float depth = 1.0 - exp(-1.9 * way / max(uH, 0.05));
  float r = length(hit.xz) / uA;

  vec3 lit = mix(vec3(0.004, 0.155, 0.185) * mix(vec3(1.0), uTint * 1.9, 0.35), vec3(0.26, 0.004, 0.02), uPlasma);
  vec3 deep = mix(vec3(0.001, 0.02, 0.06), vec3(0.042, 0.0005, 0.007), uPlasma);
  vec2 q = (hit.xz - uLight.xz * 0.28) / uA;
  float pool = exp(-1.9 * dot(q, q));
  float day = clamp(uPower, 0.0, 1.3);
  vec3 col = mix(deep, lit, (0.2 + 0.8 * pool) * mix(0.35 + 0.65 * day, 1.0, uPlasma) * (1.0 - 0.45 * r * r));
  col = mix(col, vec3(0.006, 0.018, 0.085) + lit * 0.14, uNight * 0.75);
  col += vec3(0.13, 0.062, 0.006) * uWarm * (0.35 + 0.65 * pool);
  col = mix(col, col + vec3(0.03, 0.075, 0.11), uFrost * 0.6);
  col = mix(col, mix(vec3(0.58, 0.6, 0.01), vec3(0.42, 0.16, 0.01), uPlasma), uAcid * 0.4);
  col = mix(col, vec3(0.16, 0.1, 0.46), uBase * 0.45);
  col *= 1.0 - uDim * 0.5;
  if (uHazy > 0.5) {
    vec4 haze = texture2D(uHaze, hit.xz / uA * 0.5 + 0.5);
    col = col * (1.0 - haze.a) + haze.rgb * 0.75;
  }
  if (uCaustic > 0.0) {
    // two copies of the tile slide over each other: where both are bright, a sun spot dances
    vec2 p = (hit.xz - uLight.xz * 0.3) * 0.34;
    float a = texture2D(uWeb, p + vec2(uTime * 0.017, uTime * 0.011)).r;
    float b = texture2D(uWeb, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.83 + vec2(-uTime * 0.013, uTime * 0.019) + 0.37).r;
    float spot = pow(min(a, b), 1.5) * 2.6 + a * b * 0.7;
    spot *= onGlass * (1.0 - smoothstep(0.7, 1.0, r)) * uCaustic * (0.35 + 0.65 * pool) * mix(0.22 + 0.78 * day, 0.45, max(uPlasma, uNight));
    col += spot * mix(mix(vec3(0.12, 0.55, 0.46), vec3(0.5, 0.03, 0.05), uPlasma), vec3(0.1, 0.16, 0.5), uNight);
  }
  if (uGrid > 0.0) col = mix(col, uInk * mix(0.5, 0.28, uPlasma), gridLines(hit.xz) * 0.4 * uGrid * onGlass);
  gl_FragColor = vec4(col, mix(0.62, 0.97, depth));
  #include <colorspace_fragment>
}`;

const SHELL_FRAG = /* glsl */ `
uniform float uTime; uniform float uCy; uniform float uH; uniform float uSteep; uniform float uPlasma; uniform float uNight; uniform float uWarm; uniform float uFrost; uniform float uSalt; uniform float uRim;
varying vec3 vWorld;
float dice(float n) { return fract(sin(n * 91.7) * 4375.85); }
/** Height of a needle of ice over the place \`x\` of the edge, 0..1. */
float needle(float x, float seed) {
  float i = floor(x);
  float d = abs(fract(x) - 0.5 + (dice(i + seed) - 0.5) * 0.5) * 2.0;
  return max(0.0, 1.0 - d * 1.5) * (0.35 + 0.65 * dice(i * 1.7 + seed));
}
void main() {
  vec3 N = normalize(vWorld - vec3(0.0, uCy, 0.0));
  vec3 V = normalize(cameraPosition - vWorld);
  float ndv = dot(N, V);
  if (ndv <= 0.0) discard;
  float y = vWorld.y / max(uH, 0.05);
  float fres = pow(1.0 - ndv, 4.0);
  // the middle of the drop shows nothing of the shell: no blending there
  if (y > 0.65 && fres < 0.004 && uFrost < 0.01 && acos(min(ndv, 1.0)) < 0.6 * uSteep) discard;
  // light gathers where the water thins out to the glass
  float men = pow(1.0 - smoothstep(0.0, 0.5, y), 2.6);
  float line = 1.0 - smoothstep(0.012, 0.045, y);
  float seam = smoothstep(0.04, 0.07, y) * (1.0 - smoothstep(0.08, 0.2, y));

  // a thin bent glint near the upper left edge and its faint answer below right, as on a glass bead
  vec3 nv = (viewMatrix * vec4(N, 0.0)).xyz;
  vec2 dir = normalize(nv.xy + vec2(1e-5));
  float tilt = acos(min(ndv, 1.0)) / uSteep;
  float g1 = smoothstep(0.62, 0.97, dot(dir, vec2(-0.64, 0.768)));
  float g2 = smoothstep(0.84, 0.99, dot(dir, vec2(0.68, -0.733)));
  float arc = g1 * exp(-pow((tilt - 0.8) / (0.012 + 0.026 * g1), 2.0)) + 0.4 * g2 * exp(-pow((tilt - 0.86) / 0.018, 2.0));

  vec3 glow = mix(vec3(0.2, 0.74, 1.0), vec3(1.0, 0.16, 0.12), uPlasma);
  glow = mix(glow, vec3(0.3, 0.36, 1.0), uNight * 0.6);
  glow = mix(glow, vec3(1.0, 0.62, 0.16), uWarm * 0.85);
  glow = mix(glow, vec3(0.66, 0.9, 1.0), uFrost * 0.8);
  glow = mix(glow, vec3(1.0, 0.98, 0.92), uSalt * 0.7);
  vec3 white = mix(vec3(0.94, 0.99, 1.0), vec3(1.0, 0.9, 0.87), uPlasma);
  float halo = clamp(fres * 0.6 + men * (0.5 + 0.35 * uWarm), 0.0, 1.0) * uRim;
  halo *= 1.0 - 0.45 * seam;
  float cut = clamp(line * 0.7 * uRim + arc * 0.9, 0.0, 1.0);

  float ice = 0.0;
  if (uFrost > 0.01) {
    float turn = atan(vWorld.z, vWorld.x) / 6.2832;
    float reach = uFrost * 0.62;
    float tall = max(needle(turn * 64.0, 1.0), max(needle(turn * 117.0 + 0.3, 7.0) * 0.62, needle(turn * 31.0 + 0.6, 3.0)));
    ice = smoothstep(0.0, 0.16, tall * reach - y) * (0.5 + 0.5 * smoothstep(0.1, 0.0, abs(tall * reach - y) - 0.02));
    ice *= 0.86 + 0.14 * sin(turn * 700.0 + uTime * 1.3);
  }
  float alpha = clamp(halo * 0.8 + cut + ice * 0.7, 0.0, 0.96);
  vec3 col = (glow * halo * 0.8 + white * cut + vec3(0.78, 0.94, 1.0) * ice * 0.7) / max(alpha, 1e-3);
  gl_FragColor = vec4(min(col, vec3(1.0)), alpha);
  #include <colorspace_fragment>
}`;

const layer = (u: WaterUniforms, fragmentShader: string) =>
  new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexShader: VERT,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });

export const bodyMaterial = (u: WaterUniforms) => layer(u, BODY_FRAG);
export const shellMaterial = (u: WaterUniforms) => layer(u, SHELL_FRAG);

const SPECKS = 260;
/** Fixed pseudo-random numbers: the picture does not change between runs. */
const spread = (i: number, k: number) => (((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;

export class Specks {
  readonly points: THREE.Points;
  readonly uniforms: { uTime: { value: number }; uPlasma: { value: number }; uScale: { value: number } };

  constructor() {
    this.uniforms = { uTime: { value: 0 }, uPlasma: { value: 0 }, uScale: { value: 1 } };
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPECKS * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(Float32Array.from({ length: SPECKS }, (_, i) => spread(i, 4)), 1));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uScale;
          attribute float aSeed;
          varying float vA;
          void main() {
            // the whole haze turns slowly round the axis, so no speck can leave the drop
            float w = uTime * (0.012 + 0.03 * aSeed);
            float c = cos(w), s = sin(w);
            vec3 p = vec3(c * position.x - s * position.z, position.y * (0.94 + 0.06 * sin(uTime * 0.3 + aSeed * 40.0)), s * position.x + c * position.z);
            vA = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (0.5 + aSeed) + aSeed * 60.0), 3.0);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(uScale * (0.035 + 0.05 * aSeed) / -mv.z, 1.5, 26.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uPlasma;
          varying float vA;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float a = pow(max(0.0, 1.0 - d), 2.0);
            gl_FragColor = vec4(mix(vec3(0.55, 0.95, 0.9), vec3(1.0, 0.45, 0.3), uPlasma), a * vA * 0.5);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 1.35;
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
