import type { BloodLook } from "../../ui/blood-look.ts";
import { STARVING } from "../../ui/cell-condition.ts";
import { MRNA_POOLS, type MrnaPool, type XrayLoads, type XrayState } from "../../ui/xray-state.ts";
import { shareLeft, VIRUS_CROWD, type Cuts } from "../../sim/world/surgery.ts";
import type { Symptom } from "./symptoms.ts";

/** Brightness of the organelles, 0..1. */
export type Channel = "power" | "leaf" | "ribosome" | "peroxisome" | "slime";
export const CHANNELS: readonly Channel[] = ["power", "leaf", "ribosome", "peroxisome", "slime"];

/** What is drawn for a state of the model. Every number here follows one field; tests hold the table. */
export type Visual = {
  breaks: number;
  repairs: number;
  mrna: Record<MrnaPool, number>;
  proteins: number;
  atp: number;
  ros: number;
  wounds: number;
  shield: number;
  phages: number;
  prophage: number;
  levels: Record<Channel, number>;
  /** Signs of trouble over the whole section, 0..1. */
  signs: Record<Symptom, number>;
  /** Speed of all movement in the cell. */
  pace: number;
};

/** Most items of a kind that can be on the screen. */
export const CAPACITY = { breaks: 40, repairs: 8, mrna: 14, proteins: 26, atp: 28, ros: 36, wounds: 18, shield: 14, phages: VIRUS_CROWD, prophage: 8 } as const;

export function visualOf(s: XrayState & XrayLoads): Visual {
  const mrna = {} as Record<MrnaPool, number>;
  for (const id of MRNA_POOLS) mrna[id] = Math.round(s.mrna[id] * CAPACITY.mrna);
  // the plasm begins to fade a little before the cell is called starving, and is grey when nothing is left
  const hunger = Math.min(1, Math.max(0, 1 - s.energy / (STARVING * 1.6)));
  const breaks = Math.round(s.breaks);
  return {
    breaks,
    repairs: Math.min(breaks, Math.ceil(s.repair * CAPACITY.repairs)),
    mrna,
    proteins: Math.round(s.translation * CAPACITY.proteins),
    atp: Math.round(s.energy * CAPACITY.atp),
    ros: Math.round(s.ros * CAPACITY.ros),
    wounds: Math.round(s.damage * CAPACITY.wounds),
    shield: Math.round(s.catalase * CAPACITY.shield),
    phages: s.phage > 0 ? Math.max(1, Math.floor(s.phage * CAPACITY.phages)) : 0,
    prophage: s.prophage ? CAPACITY.prophage : 0,
    levels: { power: s.respiration, leaf: s.light ?? 0, ribosome: s.translation * (1 - 0.5 * s.toxin), peroxisome: s.catalase, slime: s.mrna.eps },
    signs: {
      hunger,
      stores: Math.sqrt(s.reserve),
      strain: Math.max(0, (s.phage - 0.4) / 0.6),
      cold: s.hypoxia,
      squeeze: s.osmotic,
      murk: s.toxin,
      tear: Math.max(s.damage, s.wound),
    },
    pace: s.activity * (1 - 0.6 * hunger),
  };
}

/** Nothing comes out of a part that was taken away, and less out of one that lost some pieces. */
export function withoutParts(v: Visual, lost: readonly string[], cuts?: Cuts): Visual {
  if (lost.length === 0 && !cuts) return v;
  const cell = { lost: [...lost], cuts };
  const builders = shareLeft(cell, "builder");
  const none = { growth: 0, stress: 0, repair: 0, eps: 0, phage: 0 };
  return {
    ...v,
    ...(shareLeft(cell, "core") === 0 ? { breaks: 0, repairs: 0, prophage: 0, mrna: none } : {}),
    proteins: Math.round(v.proteins * builders),
    ...(builders === 0 ? { mrna: none } : {}),
    ...(shareLeft(cell, "power") === 0 ? { atp: 0 } : {}),
  };
}

/** Blast breaks come from the drug damage of the model (share of the lethal one), not from the water-cell DNA count. */
export function bloodVisual(v: Visual, look: BloodLook): Visual {
  const calm = { growth: 0, stress: 0, repair: 0, eps: 0, phage: 0 };
  return {
    ...v,
    breaks: Math.max(v.breaks, Math.round(look.damage * 24)),
    repairs: 0,
    mrna: calm,
    proteins: 0,
    atp: 0,
    ros: 0,
    wounds: Math.round(Math.min(1, look.swelling) * 18),
    shield: 0,
    phages: look.viruses,
    prophage: 0,
    levels: { power: 0.6, leaf: 0, ribosome: look.form === "blast" ? 1 : 0.6, peroxisome: 0, slime: 0 },
    signs: { hunger: Math.min(1, Math.max(0, 1 - look.energy / 12)), stores: 1, strain: 0, cold: 0, squeeze: 0, murk: look.acid * 0.6, tear: Math.min(1, look.swelling) },
    pace: 0.6,
  };
}
