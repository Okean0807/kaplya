/** Geometry of the cell section. Units: the cell is about 2 wide, (0, 0) is its centre, y points down. */
import type { Domain } from "../sim/chemistry/phase12.ts";
import type { CellDetails } from "../ui/inspect.ts";
import type { OrganelleId } from "./genes.ts";
import type { Transcript } from "./flow.ts";

export type Point = { x: number; y: number };
export type Shape = { id: OrganelleId; x: number; y: number; rx: number; ry: number; rot: number; ring?: number };

export const VIEW_W = 2.6;
export const VIEW_H = 1.9;
export const NUCLEUS = { x: -0.3, y: -0.04, rx: 0.36, ry: 0.32 };
export const PORES = 8;
export const BODY: Record<Domain, { rx: number; ry: number }> = {
  prokaryote: { rx: 0.98, ry: 0.56 },
  eukaryote: { rx: 1, ry: 0.78 },
};

const shape = (id: OrganelleId, x: number, y: number, rx: number, ry: number, rot = 0, ring?: number): Shape => ({ id, x, y, rx, ry, rot, ring });

/** Which parts this cell has. Optional parts follow the loci that the droplet model stores. */
export function shapesFor(details: CellDetails): Shape[] {
  const strong = (locus: string, min: number) => details.loci.some((l) => l.locus === locus && l.present && l.allele * Math.min(1, l.expression) >= min);
  const { rx, ry } = BODY[details.domain];
  const out: Shape[] = [];
  if (strong("eps", 0.35)) out.push(shape("eps", 0, 0, rx + 0.17, ry + 0.17, 0, 0.09));
  if (strong("speed", 0.25)) out.push(shape("flagellum", rx + 0.15, 0, 0.16, 0.1));
  if (strong("armor", 0.1)) out.push(shape("wall", 0, 0, rx + 0.05, ry + 0.05, 0, 0.045));
  out.push(shape("membrane", 0, 0, rx, ry, 0, 0.045));
  const green = strong("photo", 0.4);
  if (details.domain === "prokaryote") {
    // no mitochondria in bacteria: the respiratory chain sits in the cell membrane
    out.push(shape("power", 0, -ry + 0.03, 0.3, 0.06), shape("power", 0, ry - 0.03, 0.3, 0.06));
    if (green) out.push(shape("plastid", 0.68, -0.12, 0.13, 0.17));
    out.push(shape("ribosomes", -0.72, 0.08, 0.12, 0.12));
    if (details.mobileCount > 0) out.push(shape("plasmid", 0.5, -0.3, 0.09, 0.07));
    out.push(shape("dna", 0, 0, 0.5, 0.29));
    return out;
  }
  out.push(shape("er", 0.24, -0.05, 0.15, 0.36));
  out.push(shape("golgi", 0.47, 0.36, 0.17, 0.11, -0.3));
  out.push(shape("power", 0.68, -0.16, 0.17, 0.09, 0.4), shape("power", -0.42, 0.5, 0.17, 0.09, 0.15), shape("power", 0.36, -0.58, 0.16, 0.08, -0.15));
  if (green) out.push(shape("plastid", 0.02, 0.56, 0.17, 0.1, -0.1), shape("plastid", -0.55, -0.48, 0.15, 0.09, 0.6));
  out.push(shape("peroxisome", 0.76, 0.12, 0.06, 0.06), shape("peroxisome", -0.12, -0.55, 0.06, 0.06));
  out.push(shape("vacuole", -0.8, 0.12, 0.1, 0.15));
  out.push(shape("ribosomes", 0.52, 0.09, 0.1, 0.07));
  out.push(shape("pores", NUCLEUS.x, NUCLEUS.y, NUCLEUS.rx, NUCLEUS.ry, 0, 0.03));
  out.push(shape("dna", NUCLEUS.x, NUCLEUS.y, NUCLEUS.rx - 0.05, NUCLEUS.ry - 0.05));
  return out;
}

/** Topmost organelle under the point; a ring (membrane, wall) reacts only near its line. */
export function organelleAt(shapes: readonly Shape[], p: Point, slack = 0.02): OrganelleId | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    const s = shapes[i]!;
    const c = Math.cos(-s.rot);
    const n = Math.sin(-s.rot);
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const r = Math.hypot((dx * c - dy * n) / (s.rx + slack), (dx * n + dy * c) / (s.ry + slack));
    if (s.ring === undefined ? r <= 1 : r <= 1.02 && r >= 1 - (s.ring + 2 * slack) / Math.min(s.rx, s.ry)) return s.id;
  }
  return null;
}

/** Bacterial nucleoid: one closed looping line, u in 0..1. */
export function nucleoidPoint(u: number): Point {
  const a = u * Math.PI * 2;
  const k = 1 + 0.24 * Math.cos(6 * a);
  return { x: 0.36 * k * Math.cos(a), y: 0.2 * k * Math.sin(a) };
}

export const CHROMOSOMES = 4;

/** Eukaryotic chromosome c, u in 0..1 along its length. */
export function chromosomePoint(c: number, u: number): Point {
  const tilt = [0.35, -0.5, 0.6, -0.25][c % CHROMOSOMES]!;
  const x = (u - 0.5) * 0.23;
  const y = 0.022 * Math.sin(u * Math.PI * 4);
  return {
    x: NUCLEUS.x + (c % 2 === 0 ? -0.135 : 0.135) + x * Math.cos(tilt) - y * Math.sin(tilt),
    y: NUCLEUS.y + (c < 2 ? -0.105 : 0.105) + x * Math.sin(tilt) + y * Math.cos(tilt),
  };
}

export function genePoint(domain: Domain, gene: number, count: number): Point {
  if (domain === "prokaryote") return nucleoidPoint((gene + 0.5) / count);
  const per = Math.ceil(count / CHROMOSOMES);
  return chromosomePoint(Math.floor(gene / per), ((gene % per) + 0.5) / per);
}

export function porePoint(k: number): Point {
  const a = (k / PORES) * Math.PI * 2 + 0.2;
  return { x: NUCLEUS.x + Math.cos(a) * NUCLEUS.rx, y: NUCLEUS.y + Math.sin(a) * NUCLEUS.ry };
}

const frac = (v: number) => v - Math.floor(v);
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Ribosome that reads the particle: at the nucleoid in bacteria, on the ER or free in the cytoplasm in eukaryotes. */
export function ribosomePoint(domain: Domain, p: Transcript, count: number): Point {
  const spread = frac(p.dice * 7.3);
  if (p.gene < 0) return { x: -0.45 + 0.9 * p.dice, y: (domain === "prokaryote" ? 0.36 : 0.44) * (spread < 0.5 ? -1 : 1) };
  if (domain === "prokaryote") {
    const g = genePoint(domain, p.gene, count);
    const a = Math.atan2(g.y / 0.2, g.x / 0.36) + (p.dice - 0.5) * 0.5;
    const far = 1.25 + 0.35 * spread;
    return { x: g.x * 0.25 + 0.36 * far * Math.cos(a), y: g.y * 0.25 + 0.24 * far * Math.sin(a) };
  }
  if (p.dice < 0.7) {
    const row = Math.floor((p.dice / 0.7) * 4);
    return { x: 0.12 + row * 0.08 + 0.02, y: -0.36 + 0.62 * spread };
  }
  return { x: 0.42 + 0.2 * frac(p.dice * 31), y: 0.02 + 0.16 * spread };
}

export function transcriptPoint(domain: Domain, p: Transcript, count: number, still = false): Point {
  const end = ribosomePoint(domain, p, count);
  if (p.stage === "bound") return end;
  const t = still ? 0.5 : p.t;
  const from = p.gene < 0 ? { x: 0, y: domain === "prokaryote" ? 0 : 0.4 } : genePoint(domain, p.gene, count);
  if (domain === "prokaryote") return mix(from, end, t);
  if (p.gene < 0) return mix(from, end, t);
  const pore = porePoint([0, 1, 7, 0, 6][Math.floor(p.dice * 5)] ?? 0);
  return p.stage === "made" ? mix(from, pore, t) : mix(pore, end, t);
}

export type Fit = { scale: number; ox: number; oy: number };

export function fitView(width: number, height: number): Fit {
  return { scale: Math.min(width / VIEW_W, height / VIEW_H), ox: width / 2, oy: height / 2 };
}

export function toCell(fit: Fit, px: number, py: number): Point {
  return { x: (px - fit.ox) / fit.scale, y: (py - fit.oy) / fit.scale };
}
