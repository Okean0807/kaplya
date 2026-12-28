import { metabolismScale } from "../microbial/dormancy.ts";
import {
  DNA_MAX,
  DNA_REPAIR_COST,
  dnaStep,
  phageMrna,
  relaxReadout,
  repairCapacity,
  steadyProfile,
  uvHit,
  UV_MAX_DOSE,
  type MolProfile,
  type MolSignals,
} from "../chemistry/phase20.ts";
import type { World } from "../world.ts";
import { CX, CY, type Organism } from "./shared.ts";

/** Reused every call: a step creates no signal object per cell. */
const SIGNALS: MolSignals = { growth: 0, ros: 0, eps: 0, drugGrowth: 1, activity: 1 };

/** The same traits and thresholds that make a cell shed slime (`epsShedMass`), 0..1. */
function epsSignal(o: Organism): number {
  if (o.school < 0.4 && o.armor < 0.5 && o.latch < 0.4) return 0;
  return ((o.school * 0.6 + o.armor * 0.3 + o.latch * 0.4) / 1.3) * (o.quorumOn ? 1 : 1 / 2.6);
}

function signalsOf(o: Organism): MolSignals {
  SIGNALS.growth = o.phys?.growth ?? 0;
  SIGNALS.ros = o.phys?.ros ?? 0;
  SIGNALS.eps = epsSignal(o);
  SIGNALS.drugGrowth = o.growthMult ?? 1;
  SIGNALS.activity = metabolismScale(o.dormant ? "dormant" : o.physio);
  return SIGNALS;
}

/** The profile of a cell; it starts from the steady levels at the first stress. */
export function ensureMol(o: Organism): MolProfile {
  return (o.mol ??= steadyProfile(0, signalsOf(o)));
}

/** One step of the molecular profile (A030); returns the energy spent on repair. Cells that never met a stress have none. */
export function stepMolecular(o: Organism, damageAdded: number, dt: number): number {
  if (!o.mol && damageAdded <= 0 && o.growthMult === undefined) return 0;
  const m = ensureMol(o);
  const s = signalsOf(o);
  let cost = 0;
  if (m.dna > 0 || damageAdded > 0) {
    const step = dnaStep(m.dna, damageAdded, repairCapacity(o.energy, o.mutate, s.activity), dt);
    m.dna = step.dna;
    cost = step.repaired * DNA_REPAIR_COST;
  }
  relaxReadout(m, s, dt);
  return cost;
}

/**
 * UV pulse (A031): every living cell within `radius` gets the full dose at once: DNA breaks and reactive oxygen. It carries no matter
 * and uses no random numbers. Returns the number of cells hit; 0 when refused (a locked protocol, a point outside the drop).
 */
export function uvPulse(w: World, x: number, y: number, radius: number, dose: number): number {
  if (w.protocolLock || !(radius > 0) || !(dose > 0) || !w.contains(x, y, 0)) return 0;
  let hit = 0;
  // Phase 24 (A062): the same pulse breaks the drug in the water under the beam
  const foot = w.geometry.footprintRadiusWorld;
  const at = w.chemicals.coords(x, y, 0, CX, CY, foot, w.geometry.heightUm);
  w.chemicals.lazy?.uvDrug(at.u, at.v, radius / (2 * foot), dose, w.geometry.volumeUl);
  for (const o of w.orgs) {
    if (o.dead || Math.hypot(o.x - x, o.y - y) > radius) continue;
    const m = ensureMol(o);
    const after = uvHit(m.dna, o.phys.ros, dose);
    m.dna = after.dna;
    o.phys.ros = after.ros;
    hit++;
  }
  if (hit > 0) w.logLab("uv", `доза ${Math.min(UV_MAX_DOSE, dose).toFixed(1)}`);
  return hit;
}

/** Read-only levels for the view: the profile, or the steady levels of a cell without one. Never writes to the cell. */
export function readMolecular(o: Organism): MolProfile & { phage: number } {
  return { ...(o.mol ?? steadyProfile(0, signalsOf(o))), phage: phageMrna(o.infection) };
}

/** Fixed key order and bounds; undefined when the save has no profile. */
export function normalizeMol(raw: unknown): MolProfile | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Partial<Record<keyof MolProfile, unknown>>;
  const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
  return {
    dna: num(r.dna, DNA_MAX),
    growth: num(r.growth, 1),
    stress: num(r.stress, 1),
    repair: num(r.repair, 1),
    eps: num(r.eps, 1),
    translation: num(r.translation, 1),
  };
}
