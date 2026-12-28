import * as THREE from "three";
import type { PartId } from "../../ui/xray-parts.ts";
import type { Zone } from "./parts.ts";
import { FRAGMENT_HEAD, healthy, lookFragment, roleOf, STORE_VERTEX, TEAR_FRAGMENT, VERTEX_HEAD, vertexBody, type SymptomUniforms } from "./symptoms.ts";
import type { Channel } from "./visual.ts";

/** Uniforms shared by every material of one section. */
export type XrayUniforms = { uTime: { value: number }; uFade: { value: number }; uDim: { value: number }; uPulse: { value: number }; uYaw: { value: number }; signs: SymptomUniforms; levels: Record<Channel | "life", { value: number }> };

export type Paint = {
  color: number;
  opacity?: number;
  rough?: number;
  /** Light edge seen at grazing angles; soft tissue looks wet with it. */
  rim?: number;
  glow?: number;
  /** Swinging of a tail along x, amplitude in cell units. */
  wave?: number;
  flat?: boolean;
  /** Beating of hairs that are drawn as copies: how far the free end goes, in lengths of the hair. */
  beat?: number;
  /** The part dims and brightens with this level of the model; slime becomes transparent. */
  channel?: Channel | "life";
  /** Part of the list that this belongs to; by default the current one of the workshop. */
  part?: PartId;
  piece?: number;
};

/** Pieces that were taken out of the cell, by part. */
export type PieceCuts = Partial<Record<PartId, readonly number[]>>;

const LEVEL = {
  none: "",
  slime: "diffuseColor.a *= max(uLevel, uPick * uDim);",
  organelle: `float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          totalEmissiveRadiance = mix(totalEmissiveRadiance * 0.3, totalEmissiveRadiance + diffuseColor.rgb * 0.22, uLevel);
          diffuseColor.rgb = mix(vec3(grey) * 0.45, diffuseColor.rgb, 0.12 + 0.88 * uLevel);`,
};

const SIBLING = 0.4;

/** Collects geometry and materials of a section, so that all of it is released together. */
export class Workshop {
  readonly group = new THREE.Group();
  private current: PartId | undefined;
  /** Piece of the current part, when the part lies in the cell as several pieces that can be taken out one by one. */
  private piece: number | undefined;
  /** How many pieces each such part has, those that were taken out included. */
  readonly pieces = new Map<PartId, number>();
  /** Middles of the power stations and places of the protein makers that are still in the cell. */
  readonly stations: THREE.Vector3[] = [];
  readonly makers: THREE.Vector3[] = [];
  /** What is lit now; `last` stays for a moment after the choice is gone. */
  readonly chosen: { part: PartId | null; piece: number | null; last: number | null } = { part: null, piece: null, last: null };
  readonly zones: Zone[] = [];
  /** Parts that the cell does not have any more: they are built, so that the rest stays where it was, but never shown. */
  readonly gone: ReadonlySet<PartId>;
  /** The body has a firm coat; known when the section is built, before its first frame. */
  walled = false;
  readonly uniforms: XrayUniforms = {
    uTime: { value: 0 },
    uFade: { value: 0 },
    uDim: { value: 0 },
    uPulse: { value: 0 },
    uYaw: { value: 0 },
    signs: healthy(),
    levels: { power: { value: 1 }, leaf: { value: 1 }, ribosome: { value: 1 }, peroxisome: { value: 1 }, slime: { value: 1 }, life: { value: 1 } },
  };
  private readonly picks = new Map<string, { part: PartId; piece: number | undefined; value: number }>();
  private readonly paints = new Map<string, THREE.Material>();
  private readonly geoms = new Set<THREE.BufferGeometry>();
  private readonly instanced: THREE.InstancedMesh[] = [];

  private readonly cuts: PieceCuts;

  constructor(gone: readonly PartId[] = [], cuts: PieceCuts = {}) {
    this.gone = new Set(gone);
    this.cuts = cuts;
  }

  /** Everything made from now on belongs to this part. */
  get part(): PartId | undefined {
    return this.current;
  }
  set part(p: PartId | undefined) {
    this.current = p;
    this.piece = undefined;
  }

  /** The same for one piece of a part; without a number the next one. The numbers follow the order of building and never change. */
  startPiece(part: PartId, piece = this.pieces.get(part) ?? 0) {
    this.current = part;
    this.piece = piece;
    this.pieces.set(part, Math.max(this.pieces.get(part) ?? 0, piece + 1));
  }

  /** Was the current piece, or the whole part, taken out? */
  get absent(): boolean {
    return this.isGone(this.current, this.piece);
  }
  private isGone(part: PartId | undefined, piece: number | undefined): boolean {
    return part !== undefined && (this.gone.has(part) || (piece !== undefined && this.cuts[part]?.includes(piece) === true));
  }

  /** On no layer at all: neither the camera nor the light sees it, whatever a builder does with `visible`. */
  private hide(m: THREE.Object3D, p: Paint) {
    const part = p.part ?? this.part;
    if (this.isGone(part, p.piece ?? this.piece)) m.layers.disableAll();
  }

  /** Tap area of the current part, in the coordinates of the section. */
  zone(points: readonly THREE.Vector3[], r: number, kind: Pick<Zone, "closed" | "outer" | "exact" | "flat" | "rank" | "shown"> = {}) {
    if (this.part && !this.absent) this.zones.push({ part: this.part, points, r, ...(this.piece !== undefined ? { piece: this.piece } : {}), ...kind });
  }

  painted(): PartId[] {
    return [...new Set([...this.picks.values()].map((p) => p.part))];
  }

  /** Lights one part, or one piece of it, and dims the others; `k` is the share of the way done in this frame. */
  focus(part: PartId | null, k: number, piece: number | null = null) {
    const u = this.uniforms;
    this.chosen.part = part;
    this.chosen.piece = piece;
    if (piece !== null || part === null) this.chosen.last = piece;
    u.uDim.value += ((part ? 1 : 0) - u.uDim.value) * k;
    if (!part) return;
    for (const pick of this.picks.values()) {
      // the other pieces of the chosen part stay half lit, so that the chosen one is seen among its own
      const lit = pick.part !== part ? 0 : piece === null || pick.piece === undefined || pick.piece === piece ? 1 : SIBLING;
      pick.value += (lit - pick.value) * k;
    }
  }

  private pickOf(part: PartId | undefined, piece: number | undefined) {
    if (!part) return { value: 1 };
    const key = `${part}/${piece}`;
    let u = this.picks.get(key);
    if (!u) this.picks.set(key, (u = { part, piece, value: 0 }));
    return u;
  }

  material(paint: Paint): THREE.Material {
    const p = { part: this.part, piece: this.piece, ...paint };
    const key = JSON.stringify(p);
    const known = this.paints.get(key);
    if (known) return known;
    const opacity = p.opacity ?? 1;
    const m = new THREE.MeshStandardMaterial({
      color: p.color,
      roughness: p.rough ?? 0.55,
      metalness: 0,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity >= 1,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      emissive: p.color,
      emissiveIntensity: p.glow ?? 0.06,
      flatShading: p.flat ?? false,
    });
    const rim = p.rim ?? 0.35;
    const wave = p.wave ?? 0;
    const beat = p.beat ?? 0;
    const channel = p.channel;
    const pick = this.pickOf(p.part, p.piece);
    const role = roleOf(p.part);
    const none = { value: 0 };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uniforms.uTime;
      sh.uniforms.uFade = this.uniforms.uFade;
      sh.uniforms.uDim = this.uniforms.uDim;
      sh.uniforms.uPulse = this.uniforms.uPulse;
      sh.uniforms.uPick = pick;
      sh.uniforms.uLevel = channel ? this.uniforms.levels[channel] : { value: 1 };
      const { signs } = this.uniforms;
      sh.uniforms.uYaw = this.uniforms.uYaw;
      sh.uniforms.uSqueeze = role.coat && this.walled ? none : signs.squeeze;
      sh.uniforms.uStrain = signs.strain;
      sh.uniforms.uStores = signs.stores;
      sh.uniforms.uHunger = signs.hunger;
      sh.uniforms.uCold = signs.cold;
      sh.uniforms.uMurk = signs.murk;
      sh.uniforms.uTear = signs.tear;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`).replace("#include <project_vertex>", vertexBody(role));
      if (role.store) sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n${STORE_VERTEX}`);
      if (role.skin) sh.fragmentShader = sh.fragmentShader.replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\n${TEAR_FRAGMENT}`);
      if (wave > 0) {
        sh.vertexShader = sh.vertexShader
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            float tail = max(0.0, abs(position.x) - 0.9);
            transformed.z += sin(position.x * 5.0 + uTime * 5.0) * min(1.0, tail * 1.6) * ${wave.toFixed(3)};
            transformed.y += cos(position.x * 4.2 + uTime * 4.1) * min(1.0, tail * 1.6) * ${(wave * 0.4).toFixed(3)};`,
          );
      }
      if (beat > 0) {
        // neighbours beat a little later: a wave runs over the cell
        sh.vertexShader = sh.vertexShader
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            float bend = position.y * position.y * ${beat.toFixed(3)};
            float turn = uTime * 7.0 + instanceMatrix[3].x * 9.0 + instanceMatrix[3].z * 5.0;
            transformed.x += sin(turn) * bend;
            transformed.z += cos(turn) * bend * 0.4;`,
          );
      }
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOrg;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOrg = position;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vOrg;\nuniform float uFade;\nuniform float uLevel;\nuniform float uDim;\nuniform float uPick;\nuniform float uPulse;\n" + FRAGMENT_HEAD)
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
          float edge = pow(1.0 - facing, 2.6);
          // soft living matter: uneven colour, and light that gets through the thin edges
          float mottle = sin(vOrg.x * 9.0 + 2.0 * sin(vOrg.y * 7.0 + vOrg.z * 5.0)) * sin(vOrg.y * 8.0 + 2.0 * sin(vOrg.x * 6.0 - vOrg.z * 9.0));
          diffuseColor.rgb *= 1.0 + 0.2 * mottle;
          totalEmissiveRadiance += diffuseColor.rgb * (1.0 - facing) * 0.24 + diffuseColor.rgb * max(mottle, 0.0) * 0.08;
          totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.35) * edge * ${rim.toFixed(3)};
          ${LEVEL[channel === "slime" ? "slime" : channel ? "organelle" : "none"]}`,
        )
        .replace(
          "#include <dithering_fragment>",
          `#include <dithering_fragment>
          ${lookFragment(role)}
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11))) * 0.55, uFade);
          gl_FragColor.rgb *= 1.0 - 0.66 * uDim * (1.0 - uPick);
          gl_FragColor.rgb += uDim * uPick * ${p.part ? "1.0" : "0.0"} * (gl_FragColor.rgb * 0.18 + vec3(0.03, 0.05, 0.045) + edge * 0.25) * (1.0 + 0.5 * sin(uPulse * 3.5));`,
        );
    };
    m.customProgramCacheKey = () => `kaplya-xray|${rim}|${wave}|${beat}|${channel === "slime" ? "slime" : channel ? "organelle" : "none"}|${p.part ? 1 : 0}|${Object.values(role).map(Number).join("")}`;
    this.paints.set(key, m);
    return m;
  }

  mesh(g: THREE.BufferGeometry, p: Paint, parent: THREE.Object3D = this.group): THREE.Mesh {
    this.geoms.add(g);
    const m = new THREE.Mesh(g, this.material(p));
    const solid = (p.opacity ?? 1) >= 1;
    m.castShadow = solid;
    m.receiveShadow = solid;
    this.hide(m, p);
    parent.add(m);
    return m;
  }

  /** Many small equal parts in one draw call. */
  many(g: THREE.BufferGeometry, p: Paint, places: readonly THREE.Matrix4[], parent: THREE.Object3D = this.group): THREE.InstancedMesh | null {
    if (places.length === 0) {
      g.dispose();
      return null;
    }
    this.geoms.add(g);
    const m = new THREE.InstancedMesh(g, this.material(p), places.length);
    places.forEach((x, i) => m.setMatrixAt(i, x));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    this.instanced.push(m);
    this.hide(m, p);
    parent.add(m);
    return m;
  }

  tube(points: readonly THREE.Vector3[], radius: number, p: Paint, parent?: THREE.Object3D, closed = false, detail = 4): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3([...points], closed, "centripetal");
    return this.mesh(new THREE.TubeGeometry(curve, points.length * detail, radius, 7, closed), p, parent);
  }

  dispose() {
    for (const m of this.instanced) m.dispose();
    for (const g of this.geoms) g.dispose();
    for (const m of this.paints.values()) m.dispose();
    this.group.clear();
  }
}

/** Things that are too many and too small to be taken out one by one go by groups. */
export const GROUPS = 6;
/** Splits small things into groups by sectors round the cell, none of them empty. `flat`: width of the cell as a share of its length. */
export function sectors<T>(items: readonly T[], at: (item: T) => THREE.Vector3, flat = 1): T[][] {
  const angle = (item: T) => {
    const v = at(item);
    return Math.atan2(v.z / flat, v.x);
  };
  const sorted = items.map((item) => ({ item, a: angle(item) })).sort((p, q) => p.a - q.a);
  const n = Math.min(GROUPS, sorted.length);
  return Array.from({ length: n }, (_, k) => sorted.slice(Math.floor((k * sorted.length) / n), Math.floor(((k + 1) * sorted.length) / n)).map((p) => p.item));
}

export function place(x: number, y: number, z: number, s = 1): THREE.Matrix4 {
  return new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y, z);
}
