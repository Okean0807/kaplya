import type { PartId } from "../../ui/xray-parts.ts";
import type { Zone } from "./parts.ts";

/** Signs of trouble that change the look of the whole section, 0..1 each; `stores` is 1 when the reserve is full. */
export type Symptom = "hunger" | "stores" | "strain" | "cold" | "squeeze" | "murk" | "tear";
export const SYMPTOMS: readonly Symptom[] = ["hunger", "stores", "strain", "cold", "squeeze", "murk", "tear"];
export type SymptomUniforms = Record<Symptom, { value: number }>;
export const healthy = (): SymptomUniforms => ({ hunger: { value: 0 }, stores: { value: 1 }, strain: { value: 0 }, cold: { value: 0 }, squeeze: { value: 0 }, murk: { value: 0 }, tear: { value: 0 } });

/** Not a part of the body: neighbours, common slime, the armour of a resting cell, drops in the water. */
const FREE = new Set<PartId>(["biofilm", "mates", "cystWall", "enzymes"]);
/** A firm coat does not follow a body that shrinks; what grows through it stays with it. */
const WALL = new Set<PartId>(["wall", "sLayer", "chitinWall", "frustule"]);
const COAT = new Set<PartId>([...WALL, "slime", "budScars", "bud", "flagellum", "archaellum", "pili", "hooks"]);
const STORE = new Set<PartId>(["sapVacuole", "oil", "granules"]);
const SKIN = new Set<PartId>(["membrane", "etherMembrane", "pellicle", "wall", "sLayer", "chitinWall"]);

/** What a part does when the body suffers. */
export type Role = { free: boolean; coat: boolean; store: boolean; skin: boolean; plasm: boolean };
export function roleOf(part: PartId | undefined): Role {
  if (!part) return { free: false, coat: false, store: false, skin: false, plasm: false };
  return { free: FREE.has(part), coat: COAT.has(part), store: STORE.has(part), skin: SKIN.has(part), plasm: part === "plasm" };
}

export const isWalled = (zones: readonly Zone[]) => zones.some((z) => WALL.has(z.part));

/** The body at the highest load is this much smaller, a store without anything in it this much of its full size. */
export const SHRINK = 0.15;
export const EMPTY_STORE = 0.55;
export const bodyScale = (squeeze: number) => 1 - SHRINK * squeeze;
export const storeScale = (stores: number) => EMPTY_STORE + (1 - EMPTY_STORE) * stores;

/** Tap areas of the body as it is drawn now. */
export function zonesNow(zones: readonly Zone[], u: SymptomUniforms): readonly Zone[] {
  const body = bodyScale(u.squeeze.value);
  const store = storeScale(u.stores.value);
  if (body > 0.999 && store > 0.999) return zones;
  const walled = isWalled(zones);
  return zones.map((z) => {
    const role = roleOf(z.part);
    const k = role.free || (walled && role.coat) ? 1 : body;
    const r = z.r * k * (role.store ? store : 1);
    return k === 1 && r === z.r ? z : { ...z, points: z.points.map((p) => p.clone().multiplyScalar(k)), r, rank: z.rank == null ? undefined : z.rank * k };
  });
}

const f = (x: number) => x.toFixed(3);

/** Vertex side: `vBody` is the place in the cell, the same for every mesh, so that a tear runs through all layers. */
export const VERTEX_HEAD = "uniform float uYaw;\nuniform float uSqueeze;\nuniform float uStrain;\nuniform float uStores;\nuniform float uTime;\nvarying vec3 vBody;";
export function vertexBody(role: Role): string {
  const move = role.free
    ? ""
    : `float bodyA = atan(vBody.z, vBody.x);
      float rimward = smoothstep(0.3, 0.9, length(vBody.xz));
      float grow = 1.0 - uSqueeze * (${f(SHRINK)} + 0.05 * rimward * (0.5 + 0.5 * sin(bodyA * 9.0)));
      grow *= 1.0 + uStrain * rimward * (0.05 + 0.035 * sin(bodyA * 5.0 + 1.0) + 0.02 * sin(bodyA * 8.0 + uTime * 1.5));
      bodyAt.xyz *= grow;`;
  return `vec4 bodyAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        bodyAt = instanceMatrix * bodyAt;
      #endif
      bodyAt = modelMatrix * bodyAt;
      vBody = vec3(cos(uYaw) * bodyAt.x - sin(uYaw) * bodyAt.z, bodyAt.y, sin(uYaw) * bodyAt.x + cos(uYaw) * bodyAt.z);
      ${move}
      vec4 mvPosition = viewMatrix * bodyAt;
      gl_Position = projectionMatrix * mvPosition;`;
}
export const STORE_VERTEX = `transformed *= mix(${f(EMPTY_STORE)}, 1.0, uStores);`;

export const FRAGMENT_HEAD = "uniform float uHunger;\nuniform float uCold;\nuniform float uMurk;\nuniform float uTear;\nvarying vec3 vBody;";
/** Gaps in the envelope around the cut edge; the threshold falls with the wounds, so they open one after another. */
export const TEAR_FRAGMENT = `float gapA = atan(vBody.z, vBody.x);
      float gap = sin(gapA * 3.0 + 1.3) + 0.7 * sin(gapA * 7.0 + 4.1) + 0.5 * sin(gapA * 13.0 + 0.7) + 0.2 * sin(vBody.y * 38.0 + gapA * 5.0);
      float gapFrom = 2.3 - 1.5 * uTear;
      if (uTear > 0.02 && gap > gapFrom && vBody.y > -0.3) discard;`;

export function lookFragment(role: Role): string {
  return `float bodyLum = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, bodyLum * vec3(0.62, 0.66, 0.6), uHunger * ${role.plasm ? "0.85" : "0.38"});
      gl_FragColor.rgb = mix(gl_FragColor.rgb, bodyLum * vec3(0.6, 0.85, 1.35), uCold * 0.6);
      ${
        role.plasm
          ? `float spot = sin(vBody.x * 9.0 + 1.3 * sin(vBody.z * 7.0)) * sin(vBody.z * 10.0 + 1.1 * sin(vBody.x * 6.0 + 2.0));
      spot = smoothstep(0.75 - 0.6 * uMurk, 0.95 - 0.4 * uMurk, spot) * step(0.01, uMurk);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.27, 0.3, 0.07), spot * 0.9);
      gl_FragColor.a = mix(gl_FragColor.a, 0.9, spot);`
          : ""
      }
      ${role.skin ? "if (uTear > 0.02) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.55, 0.09, 0.1), smoothstep(gapFrom - 0.3, gapFrom, gap) * 0.85);" : ""}`;
}
