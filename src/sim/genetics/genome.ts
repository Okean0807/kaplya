/** Functional gene-level genome. Not a DNA string, and not a phenotype. */

export const LOCI = [
  "photo",
  "graze",
  "hunt",
  "scavenge",
  "filter",
  "sip",
  "venom",
  "school",
  "spore",
  "latch",
  "speed",
  "sense",
  "size",
  "armor",
  "life",
  "mutate",
  "oxygen",
  "nutrient",
  "osmotic",
  "heat",
  "pigment",
  "eps",
  "reproduction",
] as const;

export type Locus = (typeof LOCI)[number];

export type GeneCategory =
  | "metabolism"
  | "transport"
  | "motility"
  | "sensing"
  | "phototaxis"
  | "chemotaxis"
  | "osmoregulation"
  | "temperature"
  | "stress"
  | "predation"
  | "defence"
  | "reproduction"
  | "growth"
  | "adhesion"
  | "eps"
  | "pigment";

export const LOCUS_CATEGORY: Record<Locus, GeneCategory> = {
  photo: "metabolism",
  graze: "metabolism",
  hunt: "predation",
  scavenge: "metabolism",
  filter: "transport",
  sip: "transport",
  venom: "defence",
  school: "motility",
  spore: "reproduction",
  latch: "adhesion",
  speed: "motility",
  sense: "sensing",
  size: "growth",
  armor: "defence",
  life: "reproduction",
  mutate: "stress",
  oxygen: "transport",
  nutrient: "transport",
  osmotic: "osmoregulation",
  heat: "temperature",
  pigment: "pigment",
  eps: "eps",
  reproduction: "reproduction",
};

export type Sensor = "oxygen" | "salt" | "light" | "heat" | "toxin" | "nutrient" | "density" | "ph";

export type RegulatoryRule = {
  sensor: Sensor;
  threshold: number;
  /** Index into LOCI. */
  target: number;
  /** 0 = below threshold, 1 = above. */
  when: 0 | 1;
  gain: number;
};

export type MobileElement = {
  id: string;
  locus: number;
  allele: number;
  cost: number;
  transfer: number;
};

export type ReproductionMode = "fission" | "budding" | "spore" | "sexual" | "flexible";

/** Alleles, baseline expression, presence mask, rules, mobile elements. */
export type PackedGenome = {
  a: number[];
  e: number[];
  on: number;
  rules: RegulatoryRule[];
  mobile: MobileElement[];
  mode: ReproductionMode;
  /** Phase 18 (A027): catalase allele. Absent until the cell or an ancestor met H₂O₂; kept out of LOCI so other worlds draw the same random numbers. */
  catalase?: number;
};

export type TraitBag = {
  photo: number;
  graze: number;
  hunt: number;
  scavenge: number;
  filter: number;
  sip: number;
  venom: number;
  school: number;
  spore: number;
  latch: number;
  speed: number;
  sense: number;
  size: number;
  armor: number;
  life: number;
  mutate: number;
  hue: number;
};

export type RngLike = { next(): number; gauss(): number };

export type MutationKind = "allele" | "expression" | "regulatory" | "deletion" | "duplication";

export type MutationEvent = {
  locus: string;
  kind: MutationKind;
  previous: number;
  next: number;
};

const DISTANCE_SKIP: Locus = "pigment";

export function locusIndex(locus: Locus): number {
  return LOCI.indexOf(locus);
}

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function bit(i: number): number {
  return 1 << i;
}

export function present(g: PackedGenome, i: number): boolean {
  return (g.on & bit(i)) !== 0;
}

export function allele(g: PackedGenome, locus: Locus): number {
  const i = locusIndex(locus);
  if (i < 0 || !present(g, i)) return 0;
  return g.a[i] ?? 0;
}

export function defaultRules(): RegulatoryRule[] {
  const at = (locus: Locus) => locusIndex(locus);
  return [
    { sensor: "salt", threshold: 0.5, target: at("osmotic"), when: 1, gain: 0.28 },
    { sensor: "oxygen", threshold: 0.28, target: at("scavenge"), when: 0, gain: 0.16 },
    { sensor: "oxygen", threshold: 0.28, target: at("oxygen"), when: 0, gain: -0.12 },
    { sensor: "light", threshold: 1.02, target: at("photo"), when: 1, gain: -0.12 },
    { sensor: "light", threshold: 1.02, target: at("armor"), when: 1, gain: 0.1 },
    { sensor: "nutrient", threshold: 0.16, target: at("nutrient"), when: 0, gain: 0.22 },
    { sensor: "density", threshold: 0.65, target: at("latch"), when: 1, gain: 0.12 },
    { sensor: "density", threshold: 0.65, target: at("reproduction"), when: 1, gain: -0.12 },
    { sensor: "toxin", threshold: 0.35, target: at("armor"), when: 1, gain: 0.14 },
    { sensor: "heat", threshold: 0.7, target: at("heat"), when: 1, gain: 0.16 },
  ];
}

export function inferMode(t: TraitBag): ReproductionMode {
  if (t.spore > 0.72) return "spore";
  if (t.latch > 0.7) return "budding";
  if (t.school > 0.65 || (t.sip > 0.55 && t.photo < 0.55)) return "flexible";
  return "fission";
}

export function encodeTraits(t: TraitBag): PackedGenome {
  const a = LOCI.map((locus) => {
    if (locus === "pigment") return ((t.hue % 360) + 360) % 360 / 360;
    if (locus === "oxygen") {
      if (t.scavenge > 0.55 && t.photo < 0.25) return 0.22;
      if (t.photo > 0.55) return 0.52;
      return 0.7;
    }
    if (locus === "nutrient") return clamp01(t.sense * 0.65 + t.filter * 0.35);
    if (locus === "osmotic") return 0.38;
    if (locus === "heat") return 0.34;
    if (locus === "eps") return clamp01(t.school * 0.45 + t.armor * 0.2);
    if (locus === "reproduction") return clamp01(0.32 + t.mutate * 0.28 + (1 - t.life) * 0.2);
    return clamp01(t[locus]);
  });
  const e = LOCI.map(() => 1);
  let on = 0;
  for (let i = 0; i < LOCI.length; i++) on |= bit(i);
  return { a, e, on, rules: defaultRules(), mobile: [], mode: inferMode(t) };
}

export function cloneGenome(g: PackedGenome): PackedGenome {
  return {
    a: g.a.slice(),
    e: g.e.slice(),
    on: g.on,
    rules: g.rules.map((r) => ({ ...r })),
    mobile: g.mobile.map((m) => ({ ...m })),
    mode: g.mode,
    ...(g.catalase !== undefined ? { catalase: g.catalase } : {}),
  };
}

/** Functional distance. Pigment/hue is not a genetic trait. */
export function geneticDistance(a: PackedGenome, b: PackedGenome): number {
  let s = 0;
  for (let i = 0; i < LOCI.length; i++) {
    if (LOCI[i] === DISTANCE_SKIP) continue;
    const w = i >= 16 ? 0.35 : 1;
    const da = (present(a, i) ? (a.a[i] ?? 0) : 0) - (present(b, i) ? (b.a[i] ?? 0) : 0);
    s += da * da * w;
  }
  return Math.sqrt(s);
}

export function reproductiveCompatibility(a: PackedGenome, b: PackedGenome): number {
  const mode = a.mode === b.mode || a.mode === "flexible" || b.mode === "flexible" ? 1 : 0.4;
  return Math.exp(-1.35 * geneticDistance(a, b)) * mode;
}

export function canMate(g: PackedGenome): boolean {
  return g.mode === "sexual" || g.mode === "flexible";
}

export function genomeSize(g: PackedGenome): number {
  let n = g.mobile.length;
  for (let i = 0; i < LOCI.length; i++) if (present(g, i)) n++;
  return n;
}

/** Costly loci are easier to lose. Pigment is nearly free and is not a distance trait. */
export function locusCost(i: number, value: number): number {
  const name = LOCI[i];
  if (!name || name === "pigment") return 0;
  if (name === "venom" || name === "speed" || name === "heat" || name === "eps" || name === "mutate") return value;
  return value * 0.15;
}

export function mutate(
  g: PackedGenome,
  amp: number,
  rng: RngLike,
  stress = 0,
): { genome: PackedGenome; events: MutationEvent[] } {
  if (amp <= 0) return { genome: cloneGenome(g), events: [] };
  const out = cloneGenome(g);
  const events: MutationEvent[] = [];
  const mutI = locusIndex("mutate");
  const repair = 1 - (out.a[mutI] ?? 0.4) * 0.45;
  const scale = Math.max(0.002, amp) * (1 + Math.max(0, stress) * 0.8) * (1.05 - 0.35 * repair);
  const structural = Math.max(1, amp / 0.02);
  for (let i = 0; i < LOCI.length; i++) {
    if (!present(out, i)) continue;
    const prev = out.a[i] ?? 0;
    const next = clamp01(prev + rng.gauss() * scale);
    out.a[i] = next;
    if (Math.abs(next - prev) > 1e-4) {
      events.push({ locus: LOCI[i] ?? "?", kind: "allele", previous: prev, next });
    }
    const e0 = out.e[i] ?? 1;
    const e1 = Math.min(1.35, Math.max(0.45, e0 + rng.gauss() * scale * 0.35));
    out.e[i] = e1;
    if (Math.abs(e1 - e0) > 0.02) {
      events.push({ locus: LOCI[i] ?? "?", kind: "expression", previous: e0, next: e1 });
    }
    const drop = 0.00035 * structural * (1 + locusCost(i, next) * 5) * (1 + Math.max(0, stress));
    if (rng.next() < drop && LOCI[i] !== "photo" && LOCI[i] !== "size") {
      out.on &= ~bit(i);
      events.push({ locus: LOCI[i] ?? "?", kind: "deletion", previous: next, next: 0 });
    } else if (rng.next() < 0.0025 * structural) {
      out.e[i] = Math.min(1.4, (out.e[i] ?? 1) + 0.12);
      events.push({ locus: LOCI[i] ?? "?", kind: "duplication", previous: e1, next: out.e[i] ?? e1 });
    }
  }
  if (out.rules.length > 0 && rng.next() < 0.008 * structural * (1 + Math.max(0, stress))) {
    const rule = out.rules[Math.floor(rng.next() * out.rules.length)]!;
    const prev = rule.gain;
    rule.gain = Math.max(-0.35, Math.min(0.45, prev + rng.gauss() * 0.06));
    events.push({
      locus: LOCI[rule.target] ?? "rule",
      kind: "regulatory",
      previous: prev,
      next: rule.gain,
    });
  }
  out.mobile = out.mobile.filter((m) => {
    const lose = rng.next() < 0.015 * structural * (1 + m.cost * 4);
    if (lose) events.push({ locus: m.id, kind: "deletion", previous: 1, next: 0 });
    return !lose;
  });
  if (out.catalase !== undefined) {
    const previous = out.catalase;
    out.catalase = clamp01(previous + rng.gauss() * scale);
    events.push({ locus: "catalase", kind: "allele", previous, next: out.catalase });
  }
  return { genome: out, events };
}

export function recombine(a: PackedGenome, b: PackedGenome, amp: number, rng: RngLike): PackedGenome {
  const child = cloneGenome(a);
  for (let i = 0; i < LOCI.length; i++) {
    if (rng.next() < 0.5) {
      child.a[i] = b.a[i] ?? 0;
      child.e[i] = b.e[i] ?? 1;
      if (present(b, i)) child.on |= bit(i);
      else child.on &= ~bit(i);
    }
    child.a[i] = clamp01((child.a[i] ?? 0) + rng.gauss() * amp * 0.45);
  }
  child.mode = rng.next() < 0.5 ? a.mode : b.mode;
  if (a.mode === "flexible" || b.mode === "flexible") child.mode = rng.next() < 0.65 ? "flexible" : child.mode;
  if (a.catalase !== undefined || b.catalase !== undefined) {
    const own = a.catalase ?? b.catalase ?? 0;
    child.catalase = clamp01((rng.next() < 0.5 ? own : (b.catalase ?? own)) + rng.gauss() * amp * 0.45);
  }
  const donated = b.mobile.filter((m) => rng.next() < m.transfer * 0.5);
  for (const m of donated) {
    if (!child.mobile.some((x) => x.id === m.id)) child.mobile.push({ ...m });
  }
  return child;
}

export function blendGenes(base: PackedGenome, toward: PackedGenome, pull: number): PackedGenome {
  const out = cloneGenome(base);
  const p = Math.max(0, Math.min(1, pull));
  for (let i = 0; i < LOCI.length; i++) {
    if (LOCI[i] === "pigment") continue;
    out.a[i] = clamp01((out.a[i] ?? 0) * (1 - p) + (toward.a[i] ?? 0) * p);
  }
  return out;
}
