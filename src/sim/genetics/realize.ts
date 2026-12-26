import {
  LOCI,
  allele,
  clamp01,
  genomeSize,
  locusIndex,
  present,
  type PackedGenome,
  type Sensor,
} from "./genome.ts";

export type ExpressionContext = {
  oxygen: number;
  salt: number;
  light: number;
  temperatureC: number;
  toxin: number;
  nutrient: number;
  density: number;
  pH: number;
};

export const NEUTRAL: ExpressionContext = {
  oxygen: 0.7,
  salt: 0.18,
  light: 0.55,
  temperatureC: 20,
  toxin: 0,
  nutrient: 0.35,
  density: 0.2,
  pH: 7.6,
};

export type Phenotype = {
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
  upkeep: number;
  oxygenAffinity: number;
  nutrientAffinity: number;
  osmotolerance: number;
  heatTolerance: number;
  phTolerance: number;
  defence: number;
  growth: number;
  resistant: boolean;
  genomeSize: number;
};

function sense(env: ExpressionContext, sensor: Sensor): number {
  switch (sensor) {
    case "oxygen":
      return env.oxygen;
    case "salt":
      return env.salt;
    case "light":
      return env.light;
    case "heat":
      return env.temperatureC / 40;
    case "toxin":
      return env.toxin;
    case "nutrient":
      return env.nutrient;
    case "density":
      return env.density;
    default:
      return env.pH / 14;
  }
}

/** Index of every locus: `locusIndex` searches the list, and `realize` runs for each cell of each step. */
const AT = Object.fromEntries(LOCI.map((locus) => [locus, locusIndex(locus)])) as Record<(typeof LOCI)[number], number>;

/** Shift of expression of every locus in the present medium; working memory of one `realize`. */
const deltas = new Float64Array(LOCI.length);

/** One walk over the rules. The shifts of a locus are added in the order of the rules. */
function readRules(g: PackedGenome, env: ExpressionContext) {
  deltas.fill(0);
  for (const rule of g.rules) {
    if (!(rule.target >= 0 && rule.target < deltas.length)) continue;
    const s = sense(env, rule.sensor);
    const hit = rule.when === 0 ? s < rule.threshold : s > rule.threshold;
    if (!hit) continue;
    const span = rule.when === 0 ? Math.max(0.08, rule.threshold) : Math.max(0.08, 1.2 - rule.threshold);
    const depth = rule.when === 0 ? (rule.threshold - s) / span : (s - rule.threshold) / span;
    deltas[rule.target]! += rule.gain * Math.max(0, Math.min(1.2, depth));
  }
}

/** Expressed level of a locus. Call `readRules` first. */
function raw(g: PackedGenome, locus: (typeof LOCI)[number]): number {
  const i = AT[locus];
  if (!present(g, i)) return 0;
  const scale = Math.min(1.4, Math.max(0.45, (g.e[i] ?? 1) + deltas[i]!));
  return clamp01((g.a[i] ?? 0) * scale);
}

function resistant(g: PackedGenome): boolean {
  return g.mobile.some((m) => m.id === "resist");
}

/** Same genes, different medium → different phenotype. Hue comes only from pigment. */
export function realize(g: PackedGenome, env: ExpressionContext): Phenotype {
  readRules(g, env);
  const photo = raw(g, "photo");
  const armor = raw(g, "armor");
  const speed = clamp01(raw(g, "speed") * (1 - 0.07 * armor));
  const hunt = clamp01(raw(g, "hunt") * (0.86 + 0.28 * speed));
  const reproduction = raw(g, "reproduction");
  const life = clamp01(raw(g, "life") * (1 - 0.1 * reproduction));
  const venom = raw(g, "venom");
  const sense = raw(g, "sense");
  const size = raw(g, "size");
  const latch = raw(g, "latch");
  const mutate = raw(g, "mutate");
  const graze = raw(g, "graze");
  const scavenge = raw(g, "scavenge");
  const filter = raw(g, "filter");
  const sip = raw(g, "sip");
  const school = raw(g, "school");
  const spore = raw(g, "spore");
  const oxygenAffinity = raw(g, "oxygen");
  const nutrientAffinity = clamp01(0.2 + 0.8 * raw(g, "nutrient"));
  const osmotolerance = clamp01(0.2 + 0.8 * raw(g, "osmotic"));
  const heatTolerance = raw(g, "heat");
  const phTolerance = clamp01(0.35 + armor * 0.4 + raw(g, "osmotic") * 0.2);
  const pigment = raw(g, "pigment");
  const resist = resistant(g);
  const mobileCost = g.mobile.reduce((s, m) => s + Math.max(0, m.cost), 0);
  const extra =
    0.16 * Math.max(0, speed - 0.4) +
    0.22 * Math.max(0, venom - 0.08) +
    0.08 * Math.max(0, sense - 0.45) +
    0.1 * Math.max(0, size - 0.4) +
    0.14 * Math.max(0, latch - 0.15) +
    0.1 * Math.max(0, mutate - 0.4) +
    0.012 * Math.max(0, photo - 0.5) +
    0.08 * heatTolerance +
    0.05 * raw(g, "eps");
  const upkeep = Math.min(1.45, Math.max(0.82, 1 + extra + mobileCost + 0.008 * Math.max(0, genomeSize(g) - 20)));
  return {
    photo,
    graze,
    hunt,
    scavenge,
    filter,
    sip,
    venom,
    school,
    spore,
    latch,
    speed,
    sense,
    size,
    armor,
    life,
    mutate,
    hue: (pigment * 360) % 360,
    upkeep,
    oxygenAffinity,
    nutrientAffinity,
    osmotolerance,
    heatTolerance,
    phTolerance,
    defence: clamp01(armor * 0.7 + venom * 0.2 + (resist ? 0.25 : 0)),
    growth: clamp01(reproduction),
    resistant: resist,
    genomeSize: genomeSize(g),
  };
}

/**
 * Growth is how well this phenotype pays its costs in THIS medium.
 * It is not a sum of genes and it does not name a winner.
 */
export function contextualGrowth(ph: Phenotype, env: ExpressionContext): number {
  const o2 = 1 - Math.abs(env.oxygen - ph.oxygenAffinity);
  const light = Math.max(0, Math.min(1.25, env.light));
  const bright = light > 1.05 ? 0.72 + 0.28 * ph.defence : 1;
  const photo = ph.photo * light * bright;
  const hetero = (ph.scavenge * 0.55 + ph.graze * 0.35 + ph.filter * 0.25) * (0.3 + env.nutrient) * (0.5 + 0.5 * ph.nutrientAffinity);
  const saltGap = Math.max(0, env.salt - ph.osmotolerance);
  const salt = Math.max(0, 1 - saltGap * 2.2);
  const heatGap = Math.abs(env.temperatureC - 20) / 25;
  const heat = Math.max(0, 1 - Math.max(0, heatGap - ph.heatTolerance));
  const resist = ph.resistant ? 0.55 : 0;
  const tox = env.toxin > 0 ? Math.max(0.05, 1 - env.toxin * (1 - Math.min(0.9, ph.armor * 0.65 + resist))) : 1;
  const gross = 0.12 + photo * 0.75 + hetero * 0.6 + o2 * 0.5;
  const cost = Math.max(0, ph.upkeep - 1);
  return Math.max(0, gross * salt * heat * tox * (1 - Math.min(0.7, cost * 0.85)));
}

export function fitnessLandscape(g: PackedGenome, locus: (typeof LOCI)[number], env: ExpressionContext) {
  const i = locusIndex(locus);
  const points: { allele: number; fitness: number }[] = [];
  for (let step = 0; step <= 10; step++) {
    const alleleValue = step / 10;
    const next: PackedGenome = {
      ...g,
      a: g.a.slice(),
      e: g.e.slice(),
      on: g.on | (1 << i),
      rules: g.rules,
      mobile: g.mobile,
    };
    next.a[i] = alleleValue;
    const fit = contextualGrowth(realize(next, env), env);
    points.push({ allele: alleleValue, fitness: fit });
  }
  return points;
}

export function hasAllele(g: PackedGenome, locus: (typeof LOCI)[number]): number {
  return allele(g, locus);
}
