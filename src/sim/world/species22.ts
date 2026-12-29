import type { Domain } from "../chemistry/phase12.ts";
import type { CellForm } from "../chemistry/phase21.ts";
import { finishGenome, type Genome } from "./shared.ts";

/**
 * Phase 22A: representative cells of the plasma world. These genomes are not in PRESETS: the water drop never meets them.
 * hunt/graze stay 0 on purpose: the generic predation code must not touch blood cells; phagocytosis is the blood module's own step.
 */
export type BloodForm = "erythrocyte" | "macrophage" | "neutrophil" | "bacterium" | "helper" | "killer" | "bcell" | "blast" | "candida" | "platelet" | "mast" | "plasmocyte";
export const BLOOD_FORMS: readonly BloodForm[] = ["erythrocyte", "macrophage", "neutrophil", "bacterium", "helper", "killer", "bcell", "blast", "candida", "platelet", "mast", "plasmocyte"];
/** Phase 22C: cells of the adaptive answer. */
export const LYMPH_FORMS = ["helper", "killer", "bcell"] as const;
export type LymphForm = (typeof LYMPH_FORMS)[number];

export function isBloodForm(form: CellForm | undefined): form is BloodForm {
  return (BLOOD_FORMS as readonly (string | undefined)[]).includes(form);
}

export function isLymphForm(form: CellForm | undefined): form is LymphForm {
  return form === "helper" || form === "killer" || form === "bcell";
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
  /** T helper (CD4+): the cell that lets the killers and the B cells work. The only gate helperVirus enters by (A053). */
  helper: {
    genome: finishGenome({ photo: 0, speed: 0.2, sense: 0.5, size: 0.33, armor: 0.05, life: 1, mutate: 0, hue: 268 }),
    domain: "eukaryote",
    form: "helper",
  },
  killer: {
    genome: finishGenome({ photo: 0, speed: 0.26, sense: 0.55, size: 0.34, armor: 0.05, life: 1, mutate: 0, hue: 308 }),
    domain: "eukaryote",
    form: "killer",
  },
  bcell: {
    genome: finishGenome({ photo: 0, speed: 0.14, sense: 0.4, size: 0.36, armor: 0.05, life: 1, mutate: 0, hue: 176 }),
    domain: "eukaryote",
    form: "bcell",
  },
  /** Phase 22D (A048): a blast of leukaemia. Its division and its fermentation are the blood module's own step. */
  blast: {
    genome: finishGenome({ photo: 0, speed: 0.1, sense: 0.2, size: 0.4, armor: 0.1, life: 1, mutate: 0, hue: 92 }),
    domain: "eukaryote",
    form: "blast",
  },
  /** Clinic (A058): a yeast of the blood. Only the hand of the person brings it. */
  candida: {
    genome: finishGenome({ photo: 0, speed: 0.05, sense: 0.1, size: 0.62, armor: 0.6, life: 1, mutate: 0, hue: 48 }),
    domain: "eukaryote",
    form: "candida",
  },
  /** Clinic (A058): a platelet, a scrap of a cell that sticks and spins fibrin. */
  platelet: {
    genome: finishGenome({ photo: 0, speed: 0.05, sense: 0.1, size: 0.08, armor: 0.05, life: 0.4, mutate: 0, hue: 326 }),
    domain: "eukaryote",
    form: "platelet",
  },
  /** Stage B3 (A071): a mast cell, a sentry of the tissue full of granules. It only comes with the pollen of the clinic. */
  mast: {
    genome: finishGenome({ photo: 0, speed: 0.03, sense: 0.3, size: 0.68, armor: 0.05, life: 1, mutate: 0, hue: 16 }),
    domain: "eukaryote",
    form: "mast",
  },
  /** Stage B4 (A074): a plasma cell gone wrong, a factory of M protein. It only comes with the trait of thick blood. */
  plasmocyte: {
    genome: finishGenome({ photo: 0, speed: 0.04, sense: 0.2, size: 0.6, armor: 0.05, life: 1, mutate: 0, hue: 224 }),
    domain: "eukaryote",
    form: "plasmocyte",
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
