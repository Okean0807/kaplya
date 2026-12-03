import { CX, CY } from "../sim/world.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import type { DropletGeometry } from "../sim/physics/droplet.ts";

/**
 * Scene units. 1 scene unit = 100 µm (SCENE_PER_UM = 0.01): the reference drop (footprint ≈ 800 µm)
 * is about 8 units wide, a cell (radius ≈ 18 µm) about 0.2. Float32 precision is plentiful.
 *
 * Axes: world x → scene x, world y → scene z, height above the substrate (µm) → scene y (up).
 * Camera "top" looks down -y with up = -z, so the picture matches the 2D view (world +y is down the screen).
 */
export const SCENE_PER_UM = 0.01;

export type Vec3 = { x: number; y: number; z: number };

/** World (x, y in world px, zUm in µm) → scene. */
export function worldToScene(x: number, y: number, zUm: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  out.x = (x - CX) * UM_PER_WORLD * SCENE_PER_UM;
  out.y = zUm * SCENE_PER_UM;
  out.z = (y - CY) * UM_PER_WORLD * SCENE_PER_UM;
  return out;
}

/** Scene → world. `zUm` is the height above the substrate in µm. */
export function sceneToWorld(sx: number, sy: number, sz: number): { x: number; y: number; zUm: number } {
  return {
    x: CX + sx / (UM_PER_WORLD * SCENE_PER_UM),
    y: CY + sz / (UM_PER_WORLD * SCENE_PER_UM),
    zUm: sy / SCENE_PER_UM,
  };
}

/** µm length → scene length. */
export function umToScene(um: number): number {
  return um * SCENE_PER_UM;
}

/** Spherical cap resting on the substrate (y = 0). All lengths in µm. */
export type Cap = {
  /** Sphere radius. */
  R: number;
  /** Height of the sphere centre above the substrate (negative for a flat cap). */
  c: number;
  /** Cap height. */
  h: number;
  /** Footprint (wetted) radius. */
  a: number;
  /** Half opening angle of the cap measured at the sphere centre from the apex, rad. */
  alpha: number;
};

export function capOf(g: Pick<DropletGeometry, "radiusUm" | "heightUm" | "footprintRadiusUm">): Cap {
  const R = Math.max(1e-6, g.radiusUm);
  const h = Math.max(0, g.heightUm);
  const a = Math.max(0, g.footprintRadiusUm);
  const s = Math.asin(Math.min(1, a / R));
  const alpha = h <= R ? s : Math.PI - s;
  return { R, c: h - R, h, a, alpha };
}

/** Height of the free surface above the substrate at radial distance r (µm); -1 outside the cap. */
export function capHeightAt(cap: Cap, rUm: number): number {
  if (rUm > cap.a + 1e-9 && cap.h <= cap.R) return -1;
  if (rUm > cap.R) return -1;
  return cap.c + Math.sqrt(Math.max(0, cap.R * cap.R - rUm * rUm));
}

/** Outer radius of the drop at height zUm (µm); 0 above the apex. Handles contact angles beyond 90°. */
export function capRadiusAt(cap: Cap, zUm: number): number {
  if (zUm < 0 || zUm > cap.h) return 0;
  const dz = zUm - cap.c;
  const r2 = cap.R * cap.R - dz * dz;
  return r2 <= 0 ? 0 : Math.sqrt(r2);
}

/** True if a world position (x, y world px; zUm µm) is inside the water. */
export function pointInDrop(g: Pick<DropletGeometry, "radiusUm" | "heightUm" | "footprintRadiusUm">, x: number, y: number, zUm: number): boolean {
  const cap = capOf(g);
  if (zUm < 0 || zUm > cap.h) return false;
  const rUm = Math.hypot(x - CX, y - CY) * UM_PER_WORLD;
  const dz = zUm - cap.c;
  return rUm * rUm + dz * dz <= cap.R * cap.R;
}

/** (r, y) profile in µm from the apex to the contact line, for a lathe surface. */
export function capProfile(cap: Cap, segments: number): { r: number; y: number }[] {
  const out: { r: number; y: number }[] = [];
  for (let i = 0; i <= segments; i++) {
    const phi = (cap.alpha * i) / segments;
    out.push({ r: cap.R * Math.sin(phi), y: cap.c + cap.R * Math.cos(phi) });
  }
  return out;
}

export type RayHit = { x: number; y: number; z: number; kind: "surface" | "substrate" };

/**
 * First intersection of a ray (origin, unit direction; both in µm, scene axes) with the water surface,
 * else with the substrate inside the footprint. Pure; the picking module feeds it camera rays.
 */
export function rayDropHit(cap: Cap, o: Vec3, d: Vec3): RayHit | null {
  const cy = cap.c;
  const ox = o.x;
  const oy = o.y - cy;
  const oz = o.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - cap.R * cap.R;
  const disc = b * b - cc;
  if (disc >= 0) {
    const sq = Math.sqrt(disc);
    for (const t of [-b - sq, -b + sq]) {
      if (t <= 0) continue;
      const y = o.y + d.y * t;
      if (y < -1e-9 || y > cap.h + 1e-9) continue;
      return { x: o.x + d.x * t, y, z: o.z + d.z * t, kind: "surface" };
    }
  }
  if (Math.abs(d.y) > 1e-12) {
    const t = -o.y / d.y;
    if (t > 0) {
      const x = o.x + d.x * t;
      const z = o.z + d.z * t;
      if (Math.hypot(x, z) <= cap.a + 1e-6) return { x, y: 0, z, kind: "substrate" };
    }
  }
  return null;
}
