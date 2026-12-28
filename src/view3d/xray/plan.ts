import type { Domain } from "../../sim/chemistry/phase12.ts";
import type { CellDetails } from "../../ui/inspect.ts";
import { plasmidCut } from "../../sim/world/surgery.ts";
import { isBloodKind, kindOf, type CellKind } from "../../ui/xray-kind.ts";
import type { BloodLook } from "../../ui/blood-look.ts";
import type { PartId } from "../../ui/xray-parts.ts";
import type { QualityLevel } from "../quality.ts";
import type { PieceCuts } from "./paint.ts";

/** Which parts the drawing has. The kind of cell and the optional parts come from the cell; the rest is a textbook. */
export type CellPlan = {
  domain: Domain;
  kind: CellKind;
  hue: number;
  seed: number;
  green: boolean;
  wall: boolean;
  tail: boolean;
  plasmids: number;
  /** Yeast only: collars left by the daughters, with the one of its own birth. */
  scars?: number;
  /** Plasma cells only: what appears with a state of the model. */
  blood?: BloodFlags;
  /** Taken out by the person: neither drawn nor picked. */
  lost?: readonly PartId[];
  /** Pieces of the other parts that were taken out, by their numbers. */
  cuts?: PieceCuts;
  /** Virus particles inside, or a sleeping virus in the DNA. */
  viruses?: "active" | "sleeping";
  /** At rest, in its armour. */
  cyst: boolean;
  /** Sits on the glass, in the common slime. */
  biofilm: boolean;
  /** Share of the small parts that is drawn. */
  detail: number;
};

export type BloodFlags = { parasite: boolean; /** The parasite has divided: its young ones lie apart. */ brood?: boolean; marker: boolean; acid: boolean; antibodies: boolean };
/** A textbook sample shows the typical marks; a living cell shows what the model says. */
export const bloodFlags = (kind: CellKind, look?: BloodLook | null): BloodFlags => ({
  parasite: kind === "erythrocyte" && look != null && look.stage !== null,
  ...(kind === "erythrocyte" && look?.stage === 2 ? { brood: true } : {}),
  marker: kind === "blast" && (look == null || look.marker !== false),
  acid: kind === "blast" && (look == null || look.acid > 0.05),
  antibodies: kind === "bcell" && (look == null || look.antibodyTotal > 0),
});

export const DETAIL: Record<QualityLevel, number> = { low: 0.4, medium: 0.75, high: 1 };

export type PlanSource = Pick<CellDetails, "id" | "domain" | "hue" | "loci" | "mobileCount" | "dormant" | "attached" | "role" | "traits"> & Partial<Pick<CellDetails, "form" | "children" | "lost" | "cuts" | "infection">>;

export function planOf(d: PlanSource, level: QualityLevel, kind = kindOf(d), look?: BloodLook | null): CellPlan {
  const strong = (locus: string, min: number) => d.loci.some((l) => l.locus === locus && l.present && l.allele * Math.min(1, l.expression) >= min);
  const rings = plasmidCut(d.cuts?.plasmid, d.mobileCount);
  const cuts: PieceCuts = Object.fromEntries(Object.entries(d.cuts ?? {}).filter(([part]) => part !== "plasmid" || rings).map(([part, c]) => [part, [...c.gone].sort((a, b) => a - b)]));
  if (look?.brood.length) cuts.parasite = look.brood;
  return {
    domain: d.domain,
    kind,
    hue: Math.round(d.hue),
    seed: d.id,
    green: strong("photo", 0.4),
    wall: strong("armor", 0.1),
    tail: !d.dormant && strong("speed", 0.25),
    plasmids: d.domain !== "eukaryote" ? (rings?.of ?? Math.min(3, d.mobileCount)) : 0,
    ...(kind === "yeast" ? { scars: Math.min(6, 1 + (d.children ?? 0)) } : {}),
    ...(isBloodKind(kind) ? { blood: bloodFlags(kind, look) } : {}),
    ...(d.lost?.length ? { lost: missing(d.lost) } : {}),
    ...(Object.keys(cuts).length ? { cuts } : {}),
    ...(d.infection || look?.infected ? { viruses: d.infection?.lysogenic ? ("sleeping" as const) : ("active" as const) } : {}),
    cyst: d.dormant,
    biofilm: d.attached && !d.dormant,
    detail: DETAIL[level],
  };
}

/** What lies inside a part goes with it. */
const INSIDE: Partial<Record<PartId, readonly PartId[]>> = {
  nucleus: ["chromatin", "nucleolus"],
  macronucleus: ["chromatin", "nucleolus"],
};
const missing = (lost: readonly string[]): PartId[] => [...new Set((lost as PartId[]).flatMap((p) => [p, ...(INSIDE[p] ?? [])]))].sort();

export const planKey = (p: CellPlan) => JSON.stringify(p);
