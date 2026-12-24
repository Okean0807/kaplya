import type { Domain } from "../chemistry/phase12.ts";
import type { FreePhage, Infection, PhageGenome, RngLike } from "./types.ts";

export type PhageHost = {
  id: number;
  x: number;
  y: number;
  radius: number;
  lineage: number;
  dead: boolean;
  armor: number;
  defence: number;
  dormant: boolean;
  toxinStress: number;
  energy: number;
  infection: Infection | null;
  lysogenic: boolean;
  /** Phase 21. Absent: a bacterium. */
  domain?: Domain;
};

const GRID = 36;

/** Phase 21: a bacteriophage needs a bacterial host, for its own genome and for the host genes it carries by mistake. */
export function hostsBacteriophage(domain: Domain | undefined): boolean {
  return domain === undefined || domain === "prokaryote";
}

export function clonePhage(g: PhageGenome): PhageGenome {
  return { ...g };
}

export function mutatePhage(g: PhageGenome, amp: number, rng: RngLike): PhageGenome {
  const n = clonePhage(g);
  const j = (v: number, scale = 1) => Math.min(1, Math.max(0, v + rng.gauss() * amp * scale));
  n.receptor = j(n.receptor);
  n.breadth = j(n.breadth, 0.6);
  n.adsorption = Math.min(3, Math.max(0.05, n.adsorption + rng.gauss() * amp * 0.4));
  n.latent = Math.min(40, Math.max(0.35, n.latent + rng.gauss() * amp * 2));
  n.burst = Math.min(48, Math.max(2, n.burst + rng.gauss() * amp * 4));
  n.decay = Math.min(1.5, Math.max(0.005, n.decay + rng.gauss() * amp * 0.05));
  return n;
}

/** Wider host range costs a smaller burst. Resistance is not free for the host either. */
export function effectiveBurst(g: PhageGenome): number {
  return Math.max(2, g.burst * (1 - 0.4 * Math.min(1, g.breadth)));
}

/**
 * Encounter, not a coin flip at any distance.
 * dt stays in the probability so a single frame cannot guarantee infection.
 */
export function infectionProbability(g: PhageGenome, host: PhageHost, dt: number): number {
  if (host.dead || host.infection || !hostsBacteriophage(host.domain)) return 0;
  const match = Math.exp(-6.2 * Math.abs(g.receptor - host.armor));
  const kin = g.prefers < 0 || g.prefers === host.lineage ? 1 : 0.15 + 0.85 * g.breadth;
  const defence = Math.min(0.92, Math.max(0, host.defence));
  const p = g.adsorption * match * kin * (1 - defence) * Math.max(0, dt);
  return Math.min(0.85, Math.max(0, p));
}

export function phageDefence(armor: number, crispr: boolean): number {
  return Math.min(0.92, armor * 0.62 + (crispr ? 0.38 : 0));
}

export type PhageTick = {
  phages: FreePhage[];
  hosts: PhageHost[];
  dt: number;
  rng: RngLike;
  nextId: number;
  flow?: (x: number, y: number) => { x: number; y: number };
};

export type PhageResult = {
  phages: FreePhage[];
  nextId: number;
  infected: { hostId: number; infection: Infection }[];
  lysis: { hostId: number; burst: FreePhage[]; transduce: boolean }[];
  inductions: number;
};

function key(x: number, y: number) {
  return Math.floor(x / GRID) + Math.floor(y / GRID) * 4096;
}

/** One substep. Callers with a long dt should split it. */
export function stepPhages(tick: PhageTick): PhageResult {
  const { hosts, dt, rng } = tick;
  let nextId = tick.nextId;
  const infected: PhageResult["infected"] = [];
  const lysis: PhageResult["lysis"] = [];
  let inductions = 0;
  const flow = tick.flow ?? (() => ({ x: 0, y: 0 }));

  const bins = new Map<number, number[]>();
  for (let i = 0; i < hosts.length; i++) {
    const h = hosts[i]!;
    if (h.dead) continue;
    const k = key(h.x, h.y);
    const list = bins.get(k);
    if (list) list.push(i);
    else bins.set(k, [i]);
  }

  const free: FreePhage[] = [];
  for (const p of tick.phages) {
    const f = flow(p.x, p.y);
    p.vx = p.vx * 0.9 + f.x * 0.15 + (rng.next() - 0.5) * 8;
    p.vy = p.vy * 0.9 + f.y * 0.15 + (rng.next() - 0.5) * 8;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.age += dt;
    if (rng.next() < 1 - Math.exp(-p.genome.decay * dt)) continue;
    const reach = GRID;
    const ix = Math.floor(p.x / GRID);
    const iy = Math.floor(p.y / GRID);
    let adsorbed = false;
    for (let dy = -1; dy <= 1 && !adsorbed; dy++) {
      for (let dx = -1; dx <= 1 && !adsorbed; dx++) {
        const list = bins.get(ix + dx + (iy + dy) * 4096);
        if (!list) continue;
        for (const hi of list) {
          const h = hosts[hi]!;
          if (h.dead || h.infection || !hostsBacteriophage(h.domain)) continue;
          const dist = Math.hypot(h.x - p.x, h.y - p.y);
          if (dist > h.radius + reach * 0.35) continue;
          if (rng.next() > infectionProbability(p.genome, h, dt)) continue;
          const lysogenic = (h.dormant || h.toxinStress > 0.55 || h.energy < 12) && rng.next() < 0.22;
          const infection: Infection = { genome: clonePhage(p.genome), elapsed: 0, lysogenic };
          h.infection = infection;
          h.lysogenic = lysogenic;
          infected.push({ hostId: h.id, infection });
          adsorbed = true;
          break;
        }
      }
    }
    if (!adsorbed) free.push(p);
  }

  for (const h of hosts) {
    if (h.dead || !h.infection) continue;
    const inf = h.infection;
    if (inf.lysogenic) {
      const induce = !h.dormant && (h.toxinStress > 0.62 || h.energy > 40) && rng.next() < dt * 0.15;
      if (!induce) continue;
      inf.lysogenic = false;
      h.lysogenic = false;
      inf.elapsed = inf.genome.latent * 0.72;
      inductions++;
    }
    inf.elapsed += dt;
    if (inf.elapsed < inf.genome.latent) continue;
    const n = Math.max(2, Math.round(effectiveBurst(inf.genome) * (0.75 + rng.next() * 0.5)));
    const burst: FreePhage[] = [];
    for (let i = 0; i < n; i++) {
      const ang = rng.next() * Math.PI * 2;
      const genome = mutatePhage(inf.genome, 0.08, rng);
      burst.push({
        id: nextId++,
        x: h.x + Math.cos(ang) * (h.radius + 2),
        y: h.y + Math.sin(ang) * (h.radius + 2),
        vx: Math.cos(ang) * (12 + rng.next() * 18),
        vy: Math.sin(ang) * (12 + rng.next() * 18),
        age: 0,
        genome,
      });
    }
    lysis.push({ hostId: h.id, burst, transduce: rng.next() < 0.08 });
    h.infection = null;
    h.lysogenic = false;
    h.dead = true;
    free.push(...burst);
  }

  return { phages: free, nextId, infected, lysis, inductions };
}

export function receptorSpread(phages: FreePhage[]): number {
  if (phages.length < 2) return 0;
  let m = 0;
  for (const p of phages) m += p.genome.receptor;
  m /= phages.length;
  let v = 0;
  for (const p of phages) v += (p.genome.receptor - m) ** 2;
  return Math.sqrt(v / phages.length);
}
