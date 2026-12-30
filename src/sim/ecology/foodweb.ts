export type EcoBody = {
  photo: number;
  graze: number;
  hunt: number;
  scavenge: number;
  filter: number;
  sip: number;
  venom: number;
  armor: number;
  latch: number;
  radius: number;
  lineage: number;
  dormant?: boolean;
  favored?: boolean;
  host?: number;
};

/** Data-style score. Callers should not grow a private if/else for diet. */
export function biteScore(predator: EcoBody, prey: EcoBody): number {
  // no mouth for either diet: every branch below needs one of the two, so the score is zero
  if (predator.graze <= 0.22 && predator.hunt <= 0.28) return 0;
  const herbOk = prey.photo >= 0.45 && predator.graze > 0.22 && prey.radius <= predator.radius * 1.45;
  const animal = prey.photo < 0.45;
  const sizeOk = prey.radius < predator.radius * (0.7 + predator.hunt * 0.45) && prey.radius < predator.radius * 1.08;
  let herb = herbOk ? predator.graze * prey.photo * (1 - prey.venom * 0.25) * 0.95 : 0;
  let pred = predator.hunt > 0.32 && animal && sizeOk ? predator.hunt * (1 - prey.armor * 0.5) * (1 - prey.venom * 0.62) : 0;
  if (predator.venom > 0.58 && animal && predator.hunt > 0.28 && prey.radius < predator.radius * 0.98) {
    pred = Math.max(pred, predator.venom * (0.35 + predator.hunt) * (1 - prey.armor * 0.35) * 0.72);
  }
  if (prey.latch > 0.7 && prey.radius < predator.radius * 0.72) pred *= 0.5;
  if (prey.venom > 0.72 && predator.venom + 0.2 < prey.venom) pred *= 0.42;
  if (prey.dormant) {
    herb *= 0.22;
    pred *= 0.22;
  }
  if ((prey.host ?? -1) >= 0) pred *= 0.45;
  if (predator.lineage === prey.lineage) {
    herb *= 0.35;
    pred *= 0.45;
  }
  if (prey.favored) {
    herb *= 0.72;
    pred *= 0.58;
  }
  return Math.max(herb, pred);
}

/** Larger is not automatically the eater. Size has to match the mouth and the prey can still be armoured. */
export function captureProbability(predator: EcoBody, prey: EcoBody): number {
  const ratio = prey.radius / Math.max(0.5, predator.radius);
  const fit = ratio < 0.2 ? 0.25 : ratio < 1.15 ? 1 - Math.abs(ratio - 0.62) * 0.35 : 0.15;
  const defence = Math.max(0.08, 1 - prey.armor * 0.4 - Math.min(0.35, prey.venom * 0.25));
  const skill = 0.35 + predator.hunt * 0.4 + predator.graze * 0.2;
  return Math.max(0, Math.min(0.92, fit * defence * skill));
}

export function encounterWeight(distance: number, speed: number, flow: number): number {
  const reach = 16 + speed * 18 + Math.min(20, flow);
  return Math.exp(-Math.max(0, distance) / reach);
}

/** Assimilated carbon stays in the hunter. The rest is detritus, not free energy. */
export function partitionMeal(carbon: number, efficiency: number) {
  const meal = Math.max(0, carbon);
  const eff = Math.min(0.8, Math.max(0.05, efficiency));
  const kept = meal * eff;
  return { kept, waste: meal - kept };
}

export function toxinHarm(concentration: number, tolerance: number): number {
  const hit = Math.max(0, concentration);
  return hit * (1 - Math.min(0.9, Math.max(0, tolerance)));
}

export type WebKind = "predation" | "parasitism" | "competition" | "cross-feeding" | "inhibition";

export type WebNode = { id: number; photo: number; hunt: number; graze: number; scavenge: number; venom: number; latch: number; /** Absent: the size is not judged. */ radius?: number };

/** The hunting mouth of `biteScore`: only animal cells, and only those that fit. */
function hunts(a: WebNode, b: WebNode): boolean {
  if (a.hunt <= 0.35 || b.photo >= 0.45) return false;
  return a.radius === undefined || b.radius === undefined || b.radius < a.radius * Math.min(1.08, 0.7 + a.hunt * 0.45);
}

export function webEdges(nodes: WebNode[]): { from: number; to: number; kind: WebKind }[] {
  const edges: { from: number; to: number; kind: WebKind }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const a = nodes[i]!;
      const b = nodes[j]!;
      if (hunts(a, b)) edges.push({ from: a.id, to: b.id, kind: "predation" });
      else if (a.graze > 0.4 && b.photo > 0.4) edges.push({ from: a.id, to: b.id, kind: "predation" });
      if (a.latch > 0.5 && b.photo + b.hunt > 0.4) edges.push({ from: a.id, to: b.id, kind: "parasitism" });
      if (a.venom > 0.6 && b.hunt > 0.3) edges.push({ from: a.id, to: b.id, kind: "inhibition" });
      if (a.photo > 0.45 && b.scavenge > 0.35) edges.push({ from: a.id, to: b.id, kind: "cross-feeding" });
      if (i < j && a.photo > 0.4 && b.photo > 0.4) edges.push({ from: a.id, to: b.id, kind: "competition" });
    }
  }
  return edges;
}
