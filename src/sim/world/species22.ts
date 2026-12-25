import type { Domain } from "../chemistry/phase12.ts";
import type { CellForm } from "../chemistry/phase21.ts";
import { finishGenome, type Genome } from "./shared.ts";

/**
 * Phase 22A: representative cells of the plasma world. These genomes are not in PRESETS: the water drop never meets them.
 * hunt/graze stay 0 on purpose: the generic predation code must not touch blood cells; phagocytosis is the blood module's own step.
 */
export type BloodForm = "erythrocyte" | "macrophage" | "neutrophil" | "bacterium";
export const BLOOD_FORMS: readonly BloodForm[] = ["erythrocyte", "macrophage", "neutrophil", "bacterium"];

export function isBloodForm(form: CellForm | undefined): form is BloodForm {
  return form === "erythrocyte" || form === "macrophage" || form === "neutrophil" || form === "bacterium";
}

export const BLOOD_SPECIES: Record<BloodForm, { genome: Genome; domain: Domain; form: BloodForm }> = {
  erythrocyte: {
    genome: finishGenome({ photo: 0, speed: 0.05, sense: 0, size: 0.28, armor: 0.1, life: 0.9, mutate: 0, hue: 4 }),
    domain: "eukaryote",
    form: "erythrocyte",
  },
  macrophage: {
    genome: finishGenome({ photo: 0, speed: 0.18, sense: 0.7, size: 0.8, armor: 0.1, life: 1, mutate: 0, hue: 38 }),
    domain: "eukaryote",
    form: "macrophage",
  },
  neutrophil: {
    genome: finishGenome({ photo: 0, speed: 0.34, sense: 0.6, size: 0.5, armor: 0.05, life: 0.3, mutate: 0, hue: 200 }),
    domain: "eukaryote",
    form: "neutrophil",
  },
  /** Phase 22B (A043): a generic plasma bacterium. Its growth is the blood module's own step, not the water metabolism. */
  bacterium: {
    genome: finishGenome({ photo: 0, speed: 0.12, sense: 0.1, size: 0.12, armor: 0.05, life: 0.5, mutate: 0, hue: 120 }),
    domain: "prokaryote",
    form: "bacterium",
  },
};

const BY_OBJECT = new Map<Genome, { domain: Domain; form: BloodForm }>(
  BLOOD_FORMS.map((f) => [BLOOD_SPECIES[f].genome, { domain: BLOOD_SPECIES[f].domain, form: f }]),
);

export function bloodKind(g: Genome): { domain: Domain; form: BloodForm } | undefined {
  return BY_OBJECT.get(g);
}

export function bloodSpeciesByName(name: string): Genome | undefined {
  return (BLOOD_FORMS as readonly string[]).includes(name) ? BLOOD_SPECIES[name as BloodForm].genome : undefined;
}
