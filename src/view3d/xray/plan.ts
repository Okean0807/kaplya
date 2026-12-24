import type { Domain } from "../../sim/chemistry/phase12.ts";
import type { CellDetails } from "../../ui/inspect.ts";
import type { QualityLevel } from "../quality.ts";

/** Which parts the drawing has. The kind of cell and the optional parts come from the cell; the rest is a textbook. */
export type CellPlan = {
  domain: Domain;
  hue: number;
  seed: number;
  green: boolean;
  slime: boolean;
  wall: boolean;
  tail: boolean;
  plasmids: number;
  /** Share of the small parts that is drawn. */
  detail: number;
};

const DETAIL: Record<QualityLevel, number> = { low: 0.4, medium: 0.75, high: 1 };

export function planOf(d: Pick<CellDetails, "id" | "domain" | "hue" | "loci" | "mobileCount">, level: QualityLevel): CellPlan {
  const strong = (locus: string, min: number) => d.loci.some((l) => l.locus === locus && l.present && l.allele * Math.min(1, l.expression) >= min);
  return {
    domain: d.domain,
    hue: Math.round(d.hue),
    seed: d.id,
    green: strong("photo", 0.4),
    slime: strong("eps", 0.35),
    wall: strong("armor", 0.1),
    tail: strong("speed", 0.25),
    plasmids: d.domain === "prokaryote" ? Math.min(3, d.mobileCount) : 0,
    detail: DETAIL[level],
  };
}

export const planKey = (p: CellPlan) => JSON.stringify(p);
