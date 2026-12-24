import { clonePhage, drift, effectiveBurst, hostBins, infectionProbability, mutatePhage, phageDefence, type PhageHost } from "./phage.ts";
import type { FreePhage, Infection, PhageGenome, RngLike, VirusKind } from "./types.ts";

/**
 * Phase 21A (A033): two viruses of complex cells. They share the particle list and the genome fields with the
 * bacteriophages; `genome.kind` tells them apart and is absent in a bacteriophage. All numbers are assigned, not measured.
 */
export const VIRUS_KINDS: readonly VirusKind[] = ["enveloped", "giant"];

/** An enveloped virus leaves a living cell one by one: `burst` particles per this many seconds. */
export const BUDDING_WINDOW = 20;
/** Energy that the host pays for one budded particle. */
export const BUDDING_COST = 0.6;
/** Chance per second that a full-time eater swallows a giant virus within its reach. */
export const ENGULF_RATE = 0.6;
/** A cell that eats less than this does not take in whole particles. */
export const ENGULF_MIN = 0.4;

const REACH = 36 * 0.35;

export function isVirusKind(v: unknown): v is VirusKind {
  return v === "enveloped" || v === "giant";
}

/** Bacteria have their own phages. A giant virus also needs a cell that swallows its food. */
export function hostsVirus(kind: VirusKind, host: Pick<PhageHost, "domain" | "engulf" | "walled">): boolean {
  if (host.domain !== "eukaryote" || host.walled) return false;
  return kind === "enveloped" || (host.engulf ?? 0) >= ENGULF_MIN;
}

export function virusEntryProbability(g: PhageGenome, host: PhageHost, dt: number): number {
  if (!g.kind || host.dead || host.infection || !hostsVirus(g.kind, host)) return 0;
  if (g.kind === "giant") return host.dormant ? 0 : 1 - Math.exp(-ENGULF_RATE * (host.engulf ?? 0) * Math.max(0, dt));
  return infectionProbability(g, { ...host, domain: undefined, defence: phageDefence(host.armor, false) }, dt);
}

export function virusGenome(kind: VirusKind, host: { armor: number; lineage: number }, rng: RngLike): PhageGenome {
  const giant = kind === "giant";
  return {
    receptor: Math.min(1, Math.max(0, host.armor + (rng.next() - 0.5) * 0.2)),
    breadth: 0.25 + rng.next() * 0.35,
    adsorption: 0.55,
    latent: giant ? 24 + rng.next() * 8 : 8 + rng.next() * 4,
    burst: giant ? 6 + Math.floor(rng.next() * 4) : 7 + Math.floor(rng.next() * 4),
    decay: giant ? 0.006 : 0.03,
    prefers: rng.next() < 0.7 ? host.lineage : -1,
    locus: 0,
    snippet: 0,
    kind,
  };
}

export type VirusTick = {
  viruses: FreePhage[];
  hosts: PhageHost[];
  dt: number;
  rng: RngLike;
  nextId: number;
  flow?: (x: number, y: number) => { x: number; y: number };
};

export type VirusResult = { viruses: FreePhage[]; nextId: number; infected: number; lysis: number[]; budded: number };

function release(h: PhageHost, genome: PhageGenome, rng: RngLike, id: number, speed: number): FreePhage {
  const ang = rng.next() * Math.PI * 2;
  return {
    id,
    x: h.x + Math.cos(ang) * (h.radius + 2),
    y: h.y + Math.sin(ang) * (h.radius + 2),
    vx: Math.cos(ang) * speed,
    vy: Math.sin(ang) * speed,
    age: 0,
    genome: mutatePhage(genome, 0.08, rng),
  };
}

/** One substep. Writes `infection`, `energy` and `dead` of the hosts; draws no random number when there is no virus. */
export function stepViruses(tick: VirusTick): VirusResult {
  const { hosts, dt, rng } = tick;
  let nextId = tick.nextId;
  let infected = 0;
  let budded = 0;
  const lysis: number[] = [];
  const free: FreePhage[] = [];
  const near = tick.viruses.length > 0 ? hostBins(hosts) : null;

  for (const p of tick.viruses) {
    drift(p, dt, rng, tick.flow);
    if (rng.next() < 1 - Math.exp(-p.genome.decay * dt)) continue;
    let entered = false;
    for (const h of near!(p.x, p.y)) {
      if (h.dead || h.infection || !hostsVirus(p.genome.kind!, h)) continue;
      if (Math.hypot(h.x - p.x, h.y - p.y) > h.radius + REACH) continue;
      if (rng.next() > virusEntryProbability(p.genome, h, dt)) continue;
      h.infection = { genome: clonePhage(p.genome), elapsed: 0, lysogenic: false } satisfies Infection;
      infected++;
      entered = true;
      break;
    }
    if (!entered) free.push(p);
  }

  for (const h of hosts) {
    const inf = h.infection;
    if (h.dead || !inf?.genome.kind) continue;
    inf.elapsed += dt;
    if (inf.elapsed < inf.genome.latent) continue;
    if (inf.genome.kind === "enveloped") {
      if (h.dormant || h.energy < BUDDING_COST) continue;
      if (rng.next() >= 1 - Math.exp((-inf.genome.burst / BUDDING_WINDOW) * dt)) continue;
      h.energy -= BUDDING_COST;
      free.push(release(h, inf.genome, rng, nextId++, 8));
      budded++;
      continue;
    }
    const n = Math.max(2, Math.round(effectiveBurst(inf.genome) * (0.75 + rng.next() * 0.5)));
    for (let i = 0; i < n; i++) free.push(release(h, inf.genome, rng, nextId++, 12 + rng.next() * 18));
    h.infection = null;
    h.dead = true;
    lysis.push(h.id);
  }
  return { viruses: free, nextId, infected, lysis, budded };
}
