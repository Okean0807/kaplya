/**
 * Everything the 3D view reads from the model, as plain typed arrays. No three.js here, and no writes:
 * these functions only read `World` (so the test can prove the view never changes the model).
 * Animation noise comes from noise.ts (id and time only), never from the simulation RNG.
 */
import { CX, CY, roleOf, ROLE_KEYS, type Organism, type World } from "../sim/world.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { capHeightAt, capOf, worldToScene, umToScene, type Cap, type Vec3 } from "./units.ts";
import { valueNoise2 } from "./noise.ts";
import { PoseBuffer, type Pose } from "./interp.ts";
import { BEING_BODIES, bodyOf, type BeingBody } from "../ui/bodies.ts";
import { lightLevelAt } from "../sim/world/views.ts";

/** Instance buckets: one per leading role, plus dead cells. One InstancedMesh (one draw call) per bucket. */
export const ROLE_BUCKETS = [...ROLE_KEYS, "dead"] as const;
/**
 * Plasma cells (PR 22E). One draw call each and no far/near pair, so the blood view adds at most seven of them; in the water drop they stay empty.
 * The three lymphocytes share a body and differ by their colour.
 */
export const BLOOD_BUCKETS = ["erythrocyte", "macrophage", "neutrophil", "lymphocyte", "blast", "germ", "platelet"] as const;
export type BloodBucket = (typeof BLOOD_BUCKETS)[number];
/** Water cells whose genes give them a silhouette of their own; empty groups are hidden and cost nothing. */
export const ORG_BUCKETS = [...ROLE_BUCKETS, ...BLOOD_BUCKETS, ...BEING_BODIES] as const;
export type OrgBucket = (typeof ROLE_BUCKETS)[number] | BloodBucket | BeingBody;
export const DEAD_BUCKET = ROLE_BUCKETS.length - 1;
export const isBloodBucket = (b: number) => b > DEAD_BUCKET && b <= DEAD_BUCKET + BLOOD_BUCKETS.length;
const FIRST_BODY = ROLE_BUCKETS.length + BLOOD_BUCKETS.length;
/** Water cells that died lie in the dead bucket; plasma cells carry the flag instead. */
export const isDeadAt = (f: { bucket: Uint8Array; flags: Uint8Array }, i: number) => f.bucket[i] === DEAD_BUCKET || (f.flags[i]! & FLAG_DEAD) !== 0;

const BLOOD_BUCKET_OF: Record<string, BloodBucket> = { erythrocyte: "erythrocyte", macrophage: "macrophage", neutrophil: "neutrophil", helper: "lymphocyte", killer: "lymphocyte", bcell: "lymphocyte", blast: "blast", bacterium: "germ", platelet: "platelet", mast: "neutrophil", plasmocyte: "lymphocyte" };

export const FLAG_DORMANT = 1;
export const FLAG_ATTACHED = 2;
export const FLAG_FAVORED = 4;
export const FLAG_SELECTED = 8;
export const FLAG_MATE = 16;
export const FLAG_LINEAGE = 32;
/** A dead plasma cell keeps its own body and turns grey (no extra draw call for the dead bucket). */
export const FLAG_DEAD = 64;
/** A red cell that sticks to a clump after a wrong transfusion (A069): it carries no oxygen and is drawn dark and dull. */
export const FLAG_STUCK = 128;

export const ORG_CAPACITY = 1024;

export type OrgFrame = {
  count: number;
  id: Int32Array;
  bucket: Uint8Array;
  /** Scene position. */
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** Rotation about the up axis, rad. */
  yaw: Float32Array;
  /** Cell radius in scene units. */
  radius: Float32Array;
  hue: Float32Array;
  flags: Uint8Array;
  /** 0..1 energy proxy for brightness. */
  vigor: Float32Array;
  /** Emission of photosynthesizers: their photosynthetic trait times the light they get (0..~1.4). */
  glow: Float32Array;
  /** 0..1 how fast the cell swims (zero for dormant, attached or dead cells); drives the flagella. */
  motile: Float32Array;
  /** 1 for a grazer that keeps to a school: the flat view draws it as a dart. */
  school: Float32Array;
  /** Division pulse: 1 right after birth, decays to 0. */
  born: Float32Array;
  /** 0..1 phage infection progress (flicker, lysis flash). */
  infect: Float32Array;
  /** 0..1 real speed of the cell in the model, and the direction of its way against its head, rad. */
  swim: Float32Array;
  way: Float32Array;
  /** 1 for a cell that sleeps or is dead: nothing on it moves. */
  rest: Uint8Array;
  /** Cells that were seen in a clump: the model forgets one at the bite, but it is still shown on its way into the mouth. */
  clumped: Set<number>;
};

export function createOrgFrame(capacity = ORG_CAPACITY): OrgFrame {
  return {
    count: 0,
    id: new Int32Array(capacity),
    bucket: new Uint8Array(capacity),
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    z: new Float32Array(capacity),
    yaw: new Float32Array(capacity),
    radius: new Float32Array(capacity),
    hue: new Float32Array(capacity),
    flags: new Uint8Array(capacity),
    vigor: new Float32Array(capacity),
    glow: new Float32Array(capacity),
    motile: new Float32Array(capacity),
    school: new Float32Array(capacity),
    born: new Float32Array(capacity),
    infect: new Float32Array(capacity),
    swim: new Float32Array(capacity),
    way: new Float32Array(capacity),
    rest: new Uint8Array(capacity),
    clumped: new Set(),
  };
}

/** World units a second at which hairs beat with full force; the flat view uses the same. */
const QUICK_SPEED = 60;

const poseScratch: Pose = { x: 0, y: 0, z: 0, angle: 0 };
const sceneScratch: Vec3 = { x: 0, y: 0, z: 0 };

/** Record the model's current poses in the buffer (cheap; only does work when the model time changed). */
export function recordPoses(world: World, poses: PoseBuffer, wallSeconds: number): boolean {
  if (!poses.begin(world.time, wallSeconds)) return false;
  for (const o of world.orgs) poses.set(o.id, o.x, o.y, o.z, o.angle);
  return true;
}

function bucketOf(o: Organism): number {
  const blood = o.form ? BLOOD_BUCKET_OF[o.form] : undefined;
  if (blood) return ROLE_BUCKETS.length + BLOOD_BUCKETS.indexOf(blood);
  if (o.dead) return DEAD_BUCKET;
  const body = bodyOf(o);
  if (body) return FIRST_BODY + BEING_BODIES.indexOf(body);
  return ROLE_KEYS.indexOf(roleOf(o));
}

/** Fill `frame` with every cell, interpolated between the last two model states. Returns the count. */
export function collectOrganisms(world: World, poses: PoseBuffer, wallSeconds: number, frame: OrgFrame, cellScale = 1): number {
  const cap = capOf(world.droplet);
  const selected = world.selectedId;
  const mate = world.mateId;
  const lineage = world.highlightLineage;
  const stuck = world.blood?.groups?.stuck;
  if (!stuck) frame.clumped.clear();
  let n = 0;
  const limit = frame.id.length;
  for (const o of world.orgs) {
    if (n >= limit) break;
    if (!poses.sample(o.id, wallSeconds, poseScratch)) continue;
    const rUm = Math.max(2, o.radius * UM_PER_WORLD) * cellScale;
    // Visual clamp: a cell sits on the substrate or under the surface instead of poking through.
    const radial = Math.hypot(poseScratch.x - CX, poseScratch.y - CY) * UM_PER_WORLD;
    const top = Math.max(rUm, capHeightAt(cap, Math.min(radial, cap.a)) - rUm);
    const zUm = Math.min(top, Math.max(rUm, poseScratch.z));
    worldToScene(poseScratch.x, poseScratch.y, zUm, sceneScratch);
    const clumped = stuck !== undefined && o.form === "erythrocyte" && !o.dead && stuck.has(o.id);
    if (clumped) frame.clumped.add(o.id);
    frame.id[n] = o.id;
    frame.bucket[n] = bucketOf(o);
    frame.x[n] = sceneScratch.x;
    frame.y[n] = sceneScratch.y;
    frame.z[n] = sceneScratch.z;
    frame.yaw[n] = -poseScratch.angle;
    frame.radius[n] = umToScene(rUm);
    frame.hue[n] = o.hue;
    frame.flags[n] =
      (o.dormant ? FLAG_DORMANT : 0) |
      (o.attached ? FLAG_ATTACHED : 0) |
      (o.favored ? FLAG_FAVORED : 0) |
      (o.id === selected ? FLAG_SELECTED : 0) |
      (o.id === mate ? FLAG_MATE : 0) |
      (lineage != null && o.lineage === lineage ? FLAG_LINEAGE : 0) |
      (o.dead ? FLAG_DEAD : 0) |
      (clumped ? FLAG_STUCK : 0);
    frame.school[n] = o.school > 0.55 ? 1 : 0;
    frame.vigor[n] = Math.min(1, Math.max(0, o.energy / 60));
    const alive = !o.dead && !o.dormant;
    frame.glow[n] = alive && o.photo > 0.2 ? Math.min(1, o.photo) * Math.min(1.4, lightLevelAt(world, o.x, o.y)) : 0;
    frame.motile[n] = alive && !o.attached ? Math.min(1, o.speed / 0.9) : 0;
    frame.born[n] = alive ? Math.max(0, 1 - (world.time - o.bornAt) / 2.5) : 0;
    frame.infect[n] = !o.dead && o.infection ? 1 - Math.exp(-o.infection.elapsed / 3) : 0;
    const pace = alive ? Math.min(1, Math.hypot(o.vx, o.vy) / QUICK_SPEED) : 0;
    frame.swim[n] = pace;
    frame.way[n] = pace > 0.03 ? Math.atan2(o.vy, o.vx) - o.angle : 0;
    frame.rest[n] = alive ? 0 : 1;
    n++;
  }
  frame.count = n;
  return n;
}

/** A cell that is no more, on its way into a mouth: one more body at the end of the frame. Its looks come from the event. */
export function addGhost(frame: OrgFrame, who: Organism, at: Vec3, radius: number, turn: number): boolean {
  const n = frame.count;
  if (n >= frame.id.length) return false;
  frame.id[n] = -who.id - 2;
  frame.bucket[n] = bucketOf(who.dead ? { ...who, dead: false } : who);
  frame.x[n] = at.x;
  frame.y[n] = at.y;
  frame.z[n] = at.z;
  frame.yaw[n] = turn - who.angle;
  frame.radius[n] = radius;
  frame.hue[n] = who.hue;
  frame.flags[n] = frame.clumped.has(who.id) ? FLAG_STUCK : 0;
  frame.school[n] = who.school > 0.55 ? 1 : 0;
  frame.vigor[n] = 0.5;
  frame.glow[n] = frame.motile[n] = frame.born[n] = frame.infect[n] = frame.way[n] = 0;
  frame.swim[n] = 0.9;
  frame.rest[n] = 0;
  frame.count = n + 1;
  return true;
}

/** Particle kinds. The model keeps them as 2D layers (no height), so height is a deterministic visual placement. */
export const PARTICLE_KINDS = ["mineral", "detritus", "plankton", "nectar", "spore", "dna", "phage", "vesicle"] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];

/** [low, high] fraction of the local water column, and a noise seed per kind. */
const BAND: Record<ParticleKind, [number, number, number]> = {
  mineral: [0.02, 0.2, 11],
  detritus: [0.03, 0.4, 23],
  plankton: [0.2, 0.9, 37],
  nectar: [0.55, 0.95, 41],
  spore: [0.0, 0.15, 53],
  dna: [0.25, 0.9, 61],
  phage: [0.2, 0.9, 67],
  vesicle: [0.25, 0.9, 71],
};

export const PARTICLE_CAPACITY = 640;

export type ParticleFrame = {
  /** Xyz triples in scene units. */
  pos: Record<ParticleKind, Float32Array>;
  count: Record<ParticleKind, number>;
  /** Toxin clouds: x, y, z, radius (scene units) per entry. */
  toxin: Float32Array;
  toxinCount: number;
};

export function createParticleFrame(): ParticleFrame {
  const pos = {} as Record<ParticleKind, Float32Array>;
  const count = {} as Record<ParticleKind, number>;
  for (const k of PARTICLE_KINDS) {
    pos[k] = new Float32Array(PARTICLE_CAPACITY * 3);
    count[k] = 0;
  }
  return { pos, count, toxin: new Float32Array(64 * 4), toxinCount: 0 };
}

/** Scene position of a particle; its height is only a drawing. */
export function placeParticle(cap: Cap, kind: ParticleKind, x: number, y: number, out: Vec3, zUm?: number): Vec3 {
  const [lo, hi, seed] = BAND[kind];
  const rUm = Math.min(Math.hypot(x - CX, y - CY) * UM_PER_WORLD, cap.a);
  const column = Math.max(0, capHeightAt(cap, rUm));
  const f = lo + (hi - lo) * valueNoise2(x * 0.012, y * 0.012, seed);
  // a spore has its own height in the model (Phase 25); the others are spread over a band of the column
  worldToScene(x, y, zUm === undefined ? column * f : Math.min(zUm, column), out);
  return out;
}

function fillKind(cap: Cap, kind: ParticleKind, list: ReadonlyArray<{ x: number; y: number; z?: number }>, scale: number, frame: ParticleFrame) {
  const out = frame.pos[kind];
  const total = list.length;
  const want = Math.min(PARTICLE_CAPACITY, Math.max(0, Math.ceil(total * scale)));
  // Deterministic thinning: every k-th particle. No random numbers.
  const stride = want > 0 ? total / want : 1;
  let n = 0;
  for (let s = 0; s < want; s++) {
    const p = list[Math.min(total - 1, Math.floor(s * stride))]!;
    placeParticle(cap, kind, p.x, p.y, sceneScratch, kind === "spore" ? p.z : undefined);
    out[n * 3] = sceneScratch.x;
    out[n * 3 + 1] = sceneScratch.y;
    out[n * 3 + 2] = sceneScratch.z;
    n++;
  }
  frame.count[kind] = n;
}

/** Fill `frame` from the model's particle layers. `scale` (0..1) thins them for low quality. */
export function collectParticles(world: World, scale: number, frame: ParticleFrame): void {
  const cap = capOf(world.droplet);
  const s = Math.min(1, Math.max(0, scale));
  fillKind(cap, "mineral", world.motes, s, frame);
  fillKind(cap, "detritus", world.detritus, s, frame);
  fillKind(cap, "plankton", world.plankton, s, frame);
  fillKind(cap, "nectar", world.nectar, s, frame);
  fillKind(cap, "spore", world.spores, s, frame);
  const dna: { x: number; y: number }[] = [];
  const ves: { x: number; y: number }[] = [];
  const phage: { x: number; y: number }[] = [];
  for (const p of world.parcels) (p.kind === "dna" ? dna : p.kind === "vesicle" ? ves : phage).push(p);
  for (const p of world.microbes.phages) phage.push(p);
  // virus particles of the blood (phase 22C); read only
  if (world.blood) for (const p of world.blood.adaptive.particles) phage.push(p);
  fillKind(cap, "dna", dna, s, frame);
  fillKind(cap, "vesicle", ves, s, frame);
  fillKind(cap, "phage", phage, s, frame);
  let t = 0;
  const clouds = [...world.toxins, ...world.puffs];
  for (const c of clouds) {
    if (t >= 64) break;
    const rUm = Math.min(Math.hypot(c.x - CX, c.y - CY) * UM_PER_WORLD, cap.a);
    const y = Math.max(0, capHeightAt(cap, rUm)) * 0.12;
    worldToScene(c.x, c.y, y, sceneScratch);
    frame.toxin[t * 4] = sceneScratch.x;
    frame.toxin[t * 4 + 1] = sceneScratch.y;
    frame.toxin[t * 4 + 2] = sceneScratch.z;
    frame.toxin[t * 4 + 3] = umToScene(Math.max(8, c.r * UM_PER_WORLD));
    t++;
  }
  frame.toxinCount = t;
}

export type LightFrame = {
  x: number;
  y: number;
  z: number;
  /** Model light power (≈ 0.5 dusk … 1.2 noon). */
  power: number;
  weather: string;
  season: string;
};

/** The model's light source as a scene position above the drop, plus sky state. */
export function collectLight(world: World, out: LightFrame): LightFrame {
  const cap = capOf(world.droplet);
  worldToScene(world.light.x, world.light.y, cap.h + 450, sceneScratch);
  out.x = sceneScratch.x;
  out.y = sceneScratch.y;
  out.z = sceneScratch.z;
  out.power = world.lightPower;
  out.weather = world.weather;
  out.season = world.season;
  return out;
}

/** Sky gradient (near, far) per weather; same palette as the 2D view. */
export function skyColors(weather: string, season: string, blood = false): [string, string] {
  if (blood) return ["#46151a", "#140508"];
  switch (weather) {
    case "rain":
      return ["#123044", "#050c14"];
    case "drought":
      return ["#3a2814", "#110e0a"];
    case "frost":
      return ["#1c3a52", "#070e16"];
    case "bloom":
      return ["#163828", "#06120e"];
    case "haze":
      return ["#2e2a16", "#0c0e0a"];
    case "snow":
      return ["#243e52", "#070d14"];
    case "dust":
      return ["#3a2c16", "#120e08"];
    default:
      return season === "summer" ? ["#1c3c42", "#08141a"] : ["#0c2230", "#050d12"];
  }
}
