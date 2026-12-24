import type { Domain } from "../sim/chemistry/phase12.ts";
import type { CellLocusInfo } from "../ui/inspect.ts";

export type OrganelleId =
  | "dna"
  | "plasmid"
  | "pores"
  | "ribosomes"
  | "er"
  | "golgi"
  | "power"
  | "plastid"
  | "peroxisome"
  | "vacuole"
  | "membrane"
  | "wall"
  | "flagellum"
  | "eps";

export type LabLocus = CellLocusInfo["locus"];

/** The section has two plans: without a nucleus (bacteria and archaea) and with one. */
export type CellPlan = Exclude<Domain, "archaea">;
export const planOf = (domain: Domain): CellPlan => (domain === "eukaryote" ? "eukaryote" : "prokaryote");

type Product = { protein: string; prokaryote: OrganelleId; eukaryote: OrganelleId };

/** Illustration: what a functional locus of the model could build. The model itself stores no proteins. */
export const GENE_PRODUCT: Record<LabLocus, Product> = {
  photo: { protein: "Фотосистемы", prokaryote: "plastid", eukaryote: "plastid" },
  graze: { protein: "Пищеварительные ферменты", prokaryote: "membrane", eukaryote: "vacuole" },
  hunt: { protein: "Белки захвата", prokaryote: "membrane", eukaryote: "vacuole" },
  scavenge: { protein: "Гидролазы", prokaryote: "membrane", eukaryote: "vacuole" },
  filter: { protein: "Белки улавливания частиц", prokaryote: "membrane", eukaryote: "membrane" },
  sip: { protein: "Каналы питания", prokaryote: "membrane", eukaryote: "membrane" },
  venom: { protein: "Токсин и его насос", prokaryote: "membrane", eukaryote: "golgi" },
  school: { protein: "Сигнальные белки", prokaryote: "membrane", eukaryote: "golgi" },
  spore: { protein: "Белки споры", prokaryote: "dna", eukaryote: "dna" },
  latch: { protein: "Адгезины", prokaryote: "wall", eukaryote: "membrane" },
  speed: { protein: "Белки жгутика", prokaryote: "flagellum", eukaryote: "flagellum" },
  sense: { protein: "Рецепторы", prokaryote: "membrane", eukaryote: "membrane" },
  size: { protein: "Белки роста", prokaryote: "ribosomes", eukaryote: "er" },
  armor: { protein: "Ферменты стенки", prokaryote: "wall", eukaryote: "wall" },
  life: { protein: "Белки поддержания", prokaryote: "dna", eukaryote: "dna" },
  mutate: { protein: "Полимеразы копирования", prokaryote: "dna", eukaryote: "dna" },
  oxygen: { protein: "Дыхательная цепь", prokaryote: "power", eukaryote: "power" },
  nutrient: { protein: "Транспортёры C, N, P", prokaryote: "membrane", eukaryote: "membrane" },
  osmotic: { protein: "Водные и ионные каналы", prokaryote: "membrane", eukaryote: "membrane" },
  heat: { protein: "Белки теплового шока", prokaryote: "ribosomes", eukaryote: "er" },
  pigment: { protein: "Ферменты пигмента", prokaryote: "membrane", eukaryote: "vacuole" },
  eps: { protein: "Ферменты слизи", prokaryote: "eps", eukaryote: "eps" },
  reproduction: { protein: "Белки деления", prokaryote: "dna", eukaryote: "dna" },
  catalase: { protein: "Каталаза", prokaryote: "ribosomes", eukaryote: "peroxisome" },
};

export function organelleOf(locus: LabLocus, domain: Domain): OrganelleId {
  return GENE_PRODUCT[locus][planOf(domain)];
}
