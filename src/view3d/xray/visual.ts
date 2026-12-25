import { STARVING } from "../../ui/cell-condition.ts";
import { MRNA_POOLS, type MrnaPool, type XrayLoads, type XrayState } from "../../ui/xray-state.ts";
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
export const CAPACITY = { breaks: 40, repairs: 8, mrna: 14, proteins: 26, atp: 28, ros: 36, wounds: 18, shield: 14, phages: 24, prophage: 8 } as const;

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
    phages: Math.floor(s.phage * CAPACITY.phages),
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
