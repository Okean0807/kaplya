/** Collective microbial state. Not a species flag and not a second genome. */

export type PhysioState = "active" | "stressed" | "dormant" | "reviving" | "persister";

export type SignalChannel = 0 | 1 | 2;

/** Phase 21A. Viruses of complex cells. */
export type VirusKind = "enveloped" | "giant";

export type PhageGenome = {
  /** Surface match. Compared with the host's armor allele, not its color. */
  receptor: number;
  /** 0 sticks to one lineage. 1 reaches further and bursts smaller. */
  breadth: number;
  adsorption: number;
  /** Seconds from adsorption to lysis. */
  latent: number;
  burst: number;
  /** Free-particle loss per second. */
  decay: number;
  prefers: number;
  /** One locus carried for rare transduction. Not the whole host genome. */
  locus: number;
  snippet: number;
  /** Absent: a bacteriophage. */
  kind?: VirusKind;
};

export type FreePhage = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  genome: PhageGenome;
};

export type Infection = {
  genome: PhageGenome;
  elapsed: number;
  lysogenic: boolean;
};

export type ContactKind = "conjugate" | "adhesion" | "signal" | "predation" | "phage";

export type CellContact = {
  a: number;
  b: number;
  distance: number;
  duration: number;
  kind: ContactKind;
};

export type BiofilmPatch = {
  ix: number;
  iy: number;
  cells: number;
  lineages: number;
  biomass: number;
  eps: number;
  thickness: number;
  depth: number;
  age: number;
};

export type MicrobialView = {
  biofilmBiomass: number;
  attachedBiomass: number;
  freeBiomass: number;
  eps: number;
  signal: number;
  phages: number;
  infected: number;
  lysogenic: number;
  lysisRate: number;
  dormant: number;
  revivalRate: number;
  cooperators: number;
  cheaters: number;
  quorum: number;
  patches: number;
  phageDiversity: number;
  /** Free viruses of complex cells. Absent while there are none. */
  viruses?: number;
};

export type RngLike = { next(): number; gauss(): number };
