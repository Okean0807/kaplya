import type { Domain } from "../chemistry/phase12.ts";
import type { CellForm } from "../chemistry/phase21.ts";
import { bloodKind, bloodSpeciesByName } from "./species22.ts";
import { finishGenome, PRESETS, presetDomain, type Genome } from "./shared.ts";
import { PLAY_SPECIES, playSpeciesByName } from "./species-play.ts";

/**
 * Phase 21B: species that never enter a drop by themselves, only by seeding. They are kept out of PRESETS on purpose: that list
 * also decides the domain of cells in old saves (`inferDomain`), the starting pond and the benchmark scene.
 */
export const NEW_SPECIES: Record<"archaeon" | "yeast" | "halo", { genome: Genome; domain: Domain; form?: CellForm }> = {
  halo: {
    genome: finishGenome({ photo: 0.02, scavenge: 1, speed: 0.06, sense: 0.4, size: 0.22, armor: 0.1, life: 0.7, mutate: 0.3, hue: 330 }),
    domain: "archaea",
    form: "halo",
  },
  archaeon: {
    genome: finishGenome({ photo: 0.02, scavenge: 0.7, speed: 0.3, sense: 0.5, size: 0.22, armor: 0.6, life: 0.7, mutate: 0.3, hue: 300 }),
    domain: "archaea",
  },
  yeast: {
    genome: finishGenome({ photo: 0.02, scavenge: 0.72, sip: 0.3, speed: 0.04, sense: 0.4, size: 0.4, armor: 0.55, life: 0.6, mutate: 0.36, hue: 48 }),
    domain: "eukaryote",
    form: "yeast",
  },
};

type Founding = { genome: Genome; domain: Domain; form?: CellForm };
const BY_OBJECT = new Map<Genome, Founding>([...Object.values(NEW_SPECIES), ...Object.values(PLAY_SPECIES)].map((s) => [s.genome, s]));

export function speciesByName(name: string): Genome | undefined {
  return PRESETS[name] ?? bloodSpeciesByName(name) ?? (name === "archaeon" || name === "yeast" || name === "halo" ? NEW_SPECIES[name].genome : playSpeciesByName(name));
}

/** Domain and form of a founding genome object. */
export function foundingKind(g: Genome): { domain: Domain; form?: CellForm } {
  const blood = bloodKind(g);
  if (blood) return blood;
  const s = BY_OBJECT.get(g);
  return s ? { domain: s.domain, ...(s.form ? { form: s.form } : {}) } : { domain: presetDomain(g) };
}
