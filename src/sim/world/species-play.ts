import type { Domain } from "../chemistry/phase12.ts";
import type { CellForm } from "../chemistry/phase21.ts";
import { finishGenome, type Genome } from "./shared.ts";

/**
 * Residents of «Чайник»: they enter a drop only from the hand of the person. Nothing here is new to the model: each one is
 * a set of the usual genes, chosen so that its way of life is easy to see. Like `NEW_SPECIES` they stay out of PRESETS,
 * because that list decides the domain of cells in old saves, the starting pond and the benchmark scene.
 */
export type PlaySpeciesId = "amoeba" | "ciliate" | "spirillum" | "diatom" | "chain" | "whale" | "harpoon" | "armadillo" | "cleaner";

export const PLAY_SPECIES: Record<PlaySpeciesId, { genome: Genome; domain: Domain; form?: CellForm }> = {
  /** Large, slow and soft: walks up to its prey and closes around it. */
  amoeba: {
    genome: finishGenome({ hunt: 0.92, graze: 0.3, speed: 0.22, sense: 0.6, size: 0.95, armor: 0.05, life: 0.7, mutate: 0.3, hue: 288 }),
    domain: "eukaryote",
  },
  ciliate: {
    genome: finishGenome({ filter: 0.9, graze: 0.2, speed: 0.95, sense: 0.7, size: 0.5, armor: 0.12, life: 0.5, mutate: 0.36, hue: 188 }),
    domain: "eukaryote",
  },
  spirillum: {
    genome: finishGenome({ sip: 0.92, speed: 0.98, sense: 0.82, size: 0.42, armor: 0.06, life: 0.5, mutate: 0.42, hue: 326 }),
    domain: "prokaryote",
  },
  /** Its armour is the glass house; without spores. */
  diatom: {
    genome: finishGenome({ photo: 0.95, speed: 0.08, sense: 0.4, size: 0.62, armor: 0.92, life: 0.72, mutate: 0.28, hue: 168 }),
    domain: "eukaryote",
  },
  /** A green bacterium that hardly ever leaves its sisters. */
  chain: {
    genome: finishGenome({ photo: 0.82, school: 0.98, speed: 0.36, sense: 0.6, size: 0.4, armor: 0.2, life: 0.62, mutate: 0.26, hue: 132 }),
    domain: "prokaryote",
  },
  whale: {
    genome: finishGenome({ filter: 0.96, scavenge: 0.5, speed: 0.18, sense: 0.66, size: 1, armor: 0.55, life: 0.86, mutate: 0.22, hue: 214 }),
    domain: "eukaryote",
  },
  /** A little venom arms the spike; more of it would poison the hunter itself. */
  harpoon: {
    genome: finishGenome({ hunt: 0.96, venom: 0.34, speed: 0.98, sense: 0.95, size: 0.46, armor: 0.12, life: 0.44, mutate: 0.34, hue: 4 }),
    domain: "eukaryote",
  },
  /** Thick wall and the strongest wish to sit out a bad time as a spore. */
  armadillo: {
    genome: finishGenome({ scavenge: 0.86, spore: 0.95, speed: 0.12, sense: 0.5, size: 0.66, armor: 0.96, life: 0.9, mutate: 0.24, hue: 30 }),
    domain: "prokaryote",
  },
  /** Phase 24: a rod like Pseudomonas. Its form, not a gene, carries the enzyme that destroys the drug. */
  cleaner: {
    genome: finishGenome({ scavenge: 0.8, speed: 0.55, sense: 0.6, size: 0.36, armor: 0.3, life: 0.66, mutate: 0.3, hue: 176 }),
    domain: "prokaryote",
    form: "cleaner",
  },
};

export const playSpeciesByName = (name: string): Genome | undefined => (Object.hasOwn(PLAY_SPECIES, name) ? PLAY_SPECIES[name as PlaySpeciesId].genome : undefined);
