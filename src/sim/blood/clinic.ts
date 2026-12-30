import { bindSimRng, simGauss, simRandom } from "../physics/rng.ts";
import { GRID_NZ } from "../chemistry/environment.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { isLymphForm, type BloodForm } from "../world/species22.ts";
import { kill } from "../world/reproduction.ts";
import type { World } from "../world.ts";
import { addAntibody, addLymph, type VirusKind } from "./adaptive.ts";
import { addBloodCell, CYTOKINE_N, cytokineTotal, isForeign, releaseAcid, releaseCytokine, syncHeld, type BloodState } from "./blood.ts";
import { STAGE_SECONDS, splitCell, takeNutrients } from "./disease.ts";
import { killerPh, SHIELD } from "./leukemia.ts";
import { STORM_THRESHOLD } from "./profile.ts";
import { sprinkle, takeHistamine } from "./allergy.ts";
import { parasitePace, THICK, washProtein } from "./traits.ts";
import { groupsOf, receive, tear, type BloodGroup } from "./vessel.ts";

/**
 * The clinic (A058): illnesses and treatments that the person puts into the plasma with a finger. A teaching toy, not
 * medical advice. `BloodState.clinic` exists only after such a touch: the four scenarios of the science mode, and any drop
 * that was never touched, run bit for bit as before and save no new field.
 * Illness runs faster here than in the scenarios (`PACE`), so that a person sees its course within minutes.
 * Matter that comes or goes with a tool is written in the books; drugs carry no C, N or P, like the drug of phase 22D.
 */
export const DISEASE_IDS = ["sepsis", "malaria", "spyVirus", "stormVirus", "blasts", "candida", "clot", "autoimmune"] as const;
export const DRUG_IDS = ["antibiotic", "antiviral", "antiparasite", "antifungal", "chemo", "lytic", "steroid", "cooler", "antihistamine"] as const;
export const BIOTECH_IDS = ["serum", "cart", "phage", "vaccine", "transfusion", "macrophage", "neutrophil", "killer", "platelet"] as const;
export const PROCEDURE_IDS = ["filter", "ultrasound", "drip"] as const;
/** Stage B2 (A068): a tear of the vessel wall. Its own list: the numbers of the duty cases follow `DISEASE_IDS`. */
export const VESSEL_IDS = ["wound"] as const;
/** Stage B3 (A071): the pollen that wakes the mast cells. Its own list too: the cases of the duty doctor follow `DISEASE_IDS`. */
export const ALLERGY_IDS = ["pollen"] as const;
export type DiseaseId = (typeof DISEASE_IDS)[number];
export type DrugId = (typeof DRUG_IDS)[number];
export type BiotechId = (typeof BIOTECH_IDS)[number];
export type ProcedureId = (typeof PROCEDURE_IDS)[number];
export type AllergyId = (typeof ALLERGY_IDS)[number];
export type ClinicId = DiseaseId | DrugId | BiotechId | ProcedureId | (typeof VESSEL_IDS)[number] | (typeof ALLERGY_IDS)[number];

/** What stands in the plasma around a touched point for a while. `toxin` comes from the bacteria themselves. */
export type PatchKind = DrugId | "serum" | "vaccine" | "filter" | "drip" | "toxin";
/** `r` world units, `life` model seconds left. */
export type Patch = { kind: PatchKind; x: number; y: number; r: number; life: number };
export const PATCH: Record<PatchKind, { r: number; life: number }> = {
  antibiotic: { r: 88, life: 6 },
  antiviral: { r: 88, life: 6 },
  antiparasite: { r: 88, life: 6 },
  antifungal: { r: 88, life: 6 },
  chemo: { r: 88, life: 6 },
  lytic: { r: 80, life: 5 },
  // calms for STEROID_ACTS, then what is left of the patch only holds the guards down (A065)
  steroid: { r: 100, life: 24 },
  cooler: { r: 100, life: 6 },
  // binds histamine for its whole life and shuts the cells to it (A072)
  antihistamine: { r: 100, life: 30 },
  serum: { r: 92, life: 7 },
  vaccine: { r: 110, life: 6 },
  // washes for FILTER_WASHES, binds poison for its whole life (A081)
  filter: { r: 80, life: 6 },
  // feeds the weak cells for DRIP_ACTS; its sugar stays in the blood for the rest (A067)
  drip: { r: 76, life: 16 },
  toxin: { r: 34, life: 4 },
};
const MAX_PATCHES = 40;
/** Model seconds a fresh steroid patch still calms the storm and the attack on the own cells. */
export const STEROID_ACTS = 6;
/** Model seconds a fresh drip patch still feeds the cells around it. */
export const DRIP_ACTS = 2;
/**
 * A065: while a steroid holds the guards, a virus and a yeast run this many times faster, the killers this much slower,
 * free virus is cleared this much slower, and the unchecked yeast grows into the own cells within `reach` of it.
 */
export const DAMPED = { virus: 2, yeast: 2, killer: 0.25, clear: 0.2, reach: 60, invade: 9 } as const;
/**
 * A066: with at least so many bacteria in the drop, each one the antibiotic tears open spills its reserve and leaves a
 * cloud of poison. Below that the germs die one by one and the plasma copes.
 */
export const SHOCK = { germs: 24, r: 70, life: 6, clouds: 24, drain: 10, acid: 0.08, fever: 0.03 } as const;
/** Model seconds a touch of the filter washes signal, acid and protein out. */
export const FILTER_WASHES = 1.2;
/**
 * A081: the whole blood runs through the filter, and its sorbent goes on binding poison as long as an antibiotic acts: every
 * cloud in the drop loses so many seconds of its life per second. The clouds stand over each other and kill within two
 * seconds, so a filter that comes after them is late.
 */
export const FILTER_BINDS = 20;
/** A067: sugar of the drip makes the blasts run this many times faster, their ferment and its acid with them. */
export const SWEET = 1.35;
/** A067: at this mean pH of the sandbox plasma the blasts stop souring it, with the drip or without it. */
export const SOUREST = 6.5;
const MAX_TOXINS = 12;

/** A thread between two cells: fibrin of a clot, or the hypha that joins a yeast with its bud. */
export type Thread = { a: number; b: number; rest: number; kind: "fibrin" | "hypha" };
const MAX_THREADS = 170;
export type BloodPhage = { x: number; y: number; life: number };
const MAX_PHAGES = 48;

export type Clinic = {
  patches: Patch[];
  threads: Thread[];
  /** Platelets that stick. */
  sticky: Set<number>;
  /** Bacteria that the antibiotic does not hurt. */
  resistant: Set<number>;
  phages: BloodPhage[];
  /** Bacteria with phages inside: seconds until they burst. */
  lysis: Map<number, number>;
  /** Foreign cells covered with antibodies: seconds left. */
  tags: Map<number, number>;
  /** Engineered killers. */
  cart: Set<number>;
  /** Seconds that the immune cells still attack the red ones. */
  rage: number;
  /** Seconds that the vaccine still helps. */
  trained: number;
  /** 0..1. */
  fever: number;
  toxinClock: number;
  /** Counted again at the start of every step, so it is not saved. */
  now: { germs: number; yeasts: number; tied: Map<number, number>; slowed: boolean; damped: boolean; sweet: boolean; blocked: boolean };
};
export type ClinicPack = Pick<Clinic, "patches" | "threads" | "phages" | "rage" | "trained" | "fever" | "toxinClock"> & { sticky: number[]; resistant: number[]; cart: number[]; lysis: [number, number][]; tags: [number, number][] };

/** How many times faster an illness runs than in the scenarios. */
export const PACE = { parasite: 10, virus: 8, germ: 9, blast: 4 } as const;
/** Bacteria of the sandbox swim this many times faster than those of the scenarios. */
export const DART = 2;
/** A tumour of the sandbox sours the plasma this many times faster; the protons are booked as input. */
export const SOUR = 3;
/** Malaria tears its cells together, at every multiple of this many model seconds. */
export const WAVE_SECONDS = 12;
/** Ceilings that keep a neglected drop smooth on a phone. */
const MOST = { bacterium: 80, candida: 32, blast: 60, living: 300 } as const;

const CLOT_REACH = 75;
const CLOT_PULL = 26;
const STIR_RATE = 2;
const HUNT_SPEED = 62;
const PHAGE_SPEED = 120;
/** Energy per second that the matching drug takes from an ill-doer (a full cell holds 40..60). */
const KILL_RATE = 34;

export function newClinic(): Clinic {
  return { patches: [], threads: [], sticky: new Set(), resistant: new Set(), phages: [], lysis: new Map(), tags: new Map(), cart: new Set(), rage: 0, trained: 0, fever: 0, toxinClock: 0, now: { germs: 0, yeasts: 0, tied: new Map(), slowed: false, damped: false, sweet: false, blocked: false } };
}

export function packClinic(c: Clinic): ClinicPack {
  return {
    patches: c.patches.map((p) => ({ ...p })), threads: c.threads.map((t) => ({ ...t })), phages: c.phages.map((p) => ({ ...p })),
    sticky: [...c.sticky], resistant: [...c.resistant], cart: [...c.cart], lysis: [...c.lysis], tags: [...c.tags],
    rage: c.rage, trained: c.trained, fever: c.fever, toxinClock: c.toxinClock,
  };
}

export function unpackClinic(raw: Partial<ClinicPack>): Clinic {
  const c = newClinic();
  const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  c.patches = list<Patch>(raw.patches).filter((p) => p && p.kind in PATCH).map((p) => ({ ...p }));
  c.threads = list<Thread>(raw.threads).map((t) => ({ ...t }));
  c.phages = list<BloodPhage>(raw.phages).map((p) => ({ ...p }));
  c.sticky = new Set(list<number>(raw.sticky));
  c.resistant = new Set(list<number>(raw.resistant));
  c.cart = new Set(list<number>(raw.cart));
  c.lysis = new Map(list<[number, number]>(raw.lysis));
  c.tags = new Map(list<[number, number]>(raw.tags));
  c.rage = num(raw.rage);
  c.trained = num(raw.trained);
  c.fever = num(raw.fever);
  c.toxinClock = num(raw.toxinClock);
  return c;
}

// ---------------------------------------------------------------- the hand of the person

function patch(c: Clinic, kind: PatchKind, x: number, y: number) {
  const { r, life } = PATCH[kind];
  // a stroke renews what it has just poured instead of piling it up
  const old = c.patches.find((p) => p.kind === kind && Math.hypot(p.x - x, p.y - y) < r * 0.3);
  if (old) old.life = life;
  else c.patches.push({ kind, x, y, r, life });
  if (c.patches.length > MAX_PATCHES) c.patches.shift();
}

const near = (w: World, form: BloodForm, x: number, y: number) =>
  w.orgs
    .filter((o) => !o.dead && o.form === form)
    .map((o) => ({ o, d: Math.hypot(o.x - x, o.y - y) }))
    .sort((a, b) => a.d - b.d || a.o.id - b.o.id);

/** Even places around the point, moved into the drop. */
function around(w: World, x: number, y: number, i: number, gap: number) {
  const a = i * 2.39996;
  const r = i === 0 ? 0 : gap * Math.sqrt(i);
  const p = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  return w.contains(p.x, p.y, 12) ? p : { x: x + (CX - x) * 0.06 * i, y: y + (CY - y) * 0.06 * i };
}

function plant(w: World, form: BloodForm, x: number, y: number, count: number, gap: number): Organism[] {
  const out: Organism[] = [];
  for (let i = 0; i < count && w.living() < MOST.living; i++) {
    const p = around(w, x, y, i, gap);
    const o = isLymphForm(form) ? addLymph(w, form, p.x, p.y) : addBloodCell(w, form, p.x, p.y);
    if (!o) break;
    // one of a group must not beat in step with the others
    o.angle = o.wander = simRandom() * Math.PI * 2;
    out.push(o);
  }
  return out;
}

const RESISTANT_HUE = 24;
const CART_HUE = 46;

function infect(w: World, b: BloodState, c: Clinic, id: DiseaseId, x: number, y: number, stroke: boolean): boolean {
  if (id === "sepsis") {
    b.disease.active = true;
    const germs = plant(w, "bacterium", x, y, stroke ? 1 : 5, 13);
    // one of the five carries a gene of resistance
    const tough = stroke ? null : germs[4];
    if (tough) {
      c.resistant.add(tough.id);
      tough.hue = RESISTANT_HUE;
    }
    return germs.length > 0;
  }
  if (id === "malaria") {
    b.disease.active = true;
    const fresh = near(w, "erythrocyte", x, y).filter((e) => !b.disease.parasites.has(e.o.id));
    const reached = fresh.filter((e, i) => i < (stroke ? 1 : 3) && (i === 0 || e.d < 160));
    for (const { o } of reached) {
      b.disease.parasites.set(o.id, { stage: 0, t: 0, pC: 0, pN: 0 });
      b.disease.books.infections++;
    }
    return reached.length > 0;
  }
  if (id === "spyVirus" || id === "stormVirus") {
    const kind: VirusKind = id === "spyVirus" ? "helperVirus" : "macrophageVirus";
    b.adaptive.active = true;
    const n = stroke ? 2 : 9;
    for (let i = 0; i < n; i++) b.adaptive.particles.push({ ...around(w, x, y, i, 9), kind, life: 220 });
    return true;
  }
  if (id === "blasts") {
    b.leukemia.active = true;
    const list = plant(w, "blast", x, y, stroke ? 1 : 4, 17);
    for (const o of list) b.leukemia.blasts.set(o.id, { marker: 1, shield: SHIELD, stem: false });
    return list.length > 0;
  }
  if (id === "candida") {
    const list = plant(w, "candida", x, y, stroke ? 1 : 3, 22);
    for (let i = 1; i < list.length; i++) join(c, list[0]!, list[i]!, "hypha");
    return list.length > 0;
  }
  if (id === "clot") {
    const list = plant(w, "platelet", x, y, stroke ? 2 : 10, 17);
    for (const o of list) c.sticky.add(o.id);
    // red cells that lie in the way are caught at once
    for (const { o, d } of near(w, "erythrocyte", x, y).slice(0, stroke ? 1 : 5)) {
      const hook = d < 90 ? closest(list, o, 60) : null;
      if (hook) join(c, hook, o, "fibrin");
    }
    for (let i = 0; i < list.length; i++)
      for (let k = i + 1; k < list.length; k++) if (Math.hypot(list[i]!.x - list[k]!.x, list[i]!.y - list[k]!.y) < 33) join(c, list[i]!, list[k]!, "fibrin");
    return list.length > 0;
  }
  c.rage = Math.min(40, c.rage + (stroke ? 3 : 16));
  return true;
}

function join(c: Clinic, a: Organism, b: Organism, kind: Thread["kind"]) {
  if (c.threads.length >= MAX_THREADS || c.threads.some((t) => (t.a === a.id && t.b === b.id) || (t.a === b.id && t.b === a.id))) return;
  c.threads.push({ a: a.id, b: b.id, rest: a.radius + b.radius + (kind === "hypha" ? 7 : 8), kind });
}

/** One touch of a tool. False when nothing happened: a point outside, no room, nobody to infect. `donor`: the group of a transfusion. */
export function treat(w: World, id: ClinicId, x: number, y: number, stroke = false, donor?: BloodGroup): boolean {
  const b = w.blood;
  if (!b || !Number.isFinite(x) || !Number.isFinite(y) || !w.contains(x, y, 0)) return false;
  bindSimRng(w.rng);
  // a tear away from the edge leaves the drop as it was, so the sandbox is not opened for it
  if (id === "wound" && !tear(w, x, y, stroke)) return false;
  const c = (b.clinic ??= newClinic());
  const done = id === "wound" || act(w, b, c, id, x, y, stroke, donor);
  tally(w, c);
  syncHeld(w);
  w.recount();
  return done;
}

function act(w: World, b: BloodState, c: Clinic, id: ClinicId, x: number, y: number, stroke: boolean, donor?: BloodGroup): boolean {
  if (id === "pollen") return sprinkle(w, b, x, y, stroke);
  if ((DISEASE_IDS as readonly string[]).includes(id)) return infect(w, b, c, id as DiseaseId, x, y, stroke);
  if ((DRUG_IDS as readonly string[]).includes(id)) {
    if (id === "chemo") b.leukemia.active = true;
    patch(c, id as DrugId, x, y);
    return true;
  }
  switch (id) {
    case "serum":
      patch(c, "serum", x, y);
      addAntibody(w, b, x, y, stroke ? 2e-6 : 8e-6);
      return true;
    case "vaccine":
      patch(c, "vaccine", x, y);
      c.trained = Math.min(60, c.trained + (stroke ? 4 : 30));
      return true;
    case "cart": {
      const list = plant(w, "killer", x, y, stroke ? 1 : 3, 18);
      for (const o of list) {
        c.cart.add(o.id);
        o.hue = CART_HUE;
        const st = b.adaptive.lymph.get(o.id);
        if (st) st.state = "memory";
      }
      return list.length > 0;
    }
    case "phage":
      for (let i = 0; i < (stroke ? 2 : 9); i++) c.phages.push({ ...around(w, x, y, i, 8), life: 10 });
      if (c.phages.length > MAX_PHAGES) c.phages.splice(0, c.phages.length - MAX_PHAGES);
      return true;
    case "transfusion": {
      // the measure of the oxygen reading is taken before the donor cells arrive
      if (donor) groupsOf(w, b);
      const given = plant(w, "erythrocyte", x, y, stroke ? 1 : 6, 17);
      if (donor) receive(w, b, donor, given);
      return given.length > 0;
    }
    case "macrophage":
    case "neutrophil":
    case "killer":
    case "platelet":
      return plant(w, id, x, y, 1, 0).length > 0;
    case "filter":
      patch(c, "filter", x, y);
      return true;
    case "drip":
      patch(c, "drip", x, y);
      w.addSubstance("oxygen", stroke ? 0.02 : 0.08, x, y);
      w.addSubstance("glucose", stroke ? 0.02 : 0.08, x, y);
      return true;
    case "ultrasound":
      buzz(w, c, x, y);
      return true;
    default:
      return false;
  }
}

export const BUZZ_REACH = 84;
/** Waves of ultrasound shake a clot and a dense heap of germs apart. Loose blood cells are only rocked. */
function buzz(w: World, c: Clinic, x: number, y: number) {
  const at = placesOf(w);
  const inside = w.orgs.filter((o) => !o.dead && Math.hypot(o.x - x, o.y - y) < BUZZ_REACH + o.radius);
  c.threads = c.threads.filter((t) => {
    const p = at.get(t.a);
    const q = at.get(t.b);
    const hit = p !== undefined && q !== undefined && Math.hypot((p.x + q.x) / 2 - x, (p.y + q.y) / 2 - y) < BUZZ_REACH;
    return !hit || simRandom() > (t.kind === "fibrin" ? 0.9 : 0.35);
  });
  const traits = w.blood?.traits;
  if (traits) {
    const shaken = new Set(inside.map((o) => o.id));
    traits.links = traits.links.filter(([a, b]) => !(shaken.has(a) || shaken.has(b)) || simRandom() > 0.9);
  }
  const germs = inside.filter((o) => isForeign(o));
  for (const o of inside) {
    if (c.sticky.has(o.id) && simRandom() < 0.85) c.sticky.delete(o.id);
    if (isForeign(o) && germs.filter((n) => n !== o && Math.hypot(n.x - o.x, n.y - o.y) < 44).length >= 3) o.energy -= 14;
    const d = Math.hypot(o.x - x, o.y - y) || 1;
    const push = 9 * (1 - Math.min(1, d / (BUZZ_REACH + o.radius)));
    o.x += ((o.x - x) / d) * push + simGauss();
    o.y += ((o.y - y) / d) * push + simGauss();
    w.contain(o);
  }
  // it also drives thin clouds apart
  for (const p of c.patches) if (p.kind === "toxin" && Math.hypot(p.x - x, p.y - y) < BUZZ_REACH) p.life -= 1.5;
}

// ---------------------------------------------------------------- what the other parts of the blood step ask

function placesOf(w: World) {
  const at = new Map<number, Organism>();
  for (const o of w.orgs) if (!o.dead) at.set(o.id, o);
  return at;
}

function tally(w: World, c: Clinic) {
  const { now } = c;
  now.germs = now.yeasts = 0;
  for (const o of w.orgs) {
    if (o.dead) continue;
    if (o.form === "bacterium") now.germs++;
    else if (o.form === "candida") now.yeasts++;
  }
  now.tied.clear();
  for (const t of c.threads) {
    now.tied.set(t.a, (now.tied.get(t.a) ?? 0) + 1);
    now.tied.set(t.b, (now.tied.get(t.b) ?? 0) + 1);
  }
  now.slowed = c.patches.some((p) => p.kind === "antiviral");
  now.damped = c.patches.some((p) => p.kind === "steroid");
  now.sweet = c.patches.some((p) => p.kind === "drip");
  // the antihistamine shuts the cells to histamine for as long as it stands (A072); a steroid calms them through `damped`
  now.blocked = c.patches.some((p) => p.kind === "antihistamine");
}

/** Called once before the cells of a step. */
export const beginClinic = (w: World, c: Clinic) => tally(w, c);

/** The steroid holds the phagocytes back, the vaccine drives them on. */
export function clinicVigor(c: Clinic, vigor: number): number {
  const v = c.trained > 0 ? Math.max(vigor, 0.75) : vigor;
  return c.patches.some((p) => p.kind === "steroid") ? v * 0.4 : v;
}

/** Readiness of a phagocyte to swallow this cell: a yeast is too large, antibodies help. */
export function appetite(c: Clinic, prey: Organism): number {
  return (prey.form === "candida" ? 0.006 : 1) * (c.tags.has(prey.id) ? 5 : 1);
}

/** Rate of a viral infection against the scenarios. The antiviral holds it whatever else is in the drop. */
export const viralPace = (c: Clinic | undefined) => (c ? (c.now.slowed ? 0.3 : PACE.virus * (c.now.damped ? DAMPED.virus : 1)) : 1);
/** Share of its own rate at which a killer lyses an infected cell. */
export const killerPace = (c: Clinic | undefined) => (c?.now.damped ? DAMPED.killer : 1);
/** Share of its own rate at which a free virus is cleared from the plasma. */
export const virusClearing = (c: Clinic | undefined) => (c?.now.damped ? DAMPED.clear : 1);
/** Rate of the blasts against the scenarios. */
export const blastPace = (c: Clinic | undefined) => (c ? PACE.blast * (c.now.sweet ? SWEET : 1) : 1);
/** Room for one more bacterium. */
export const germRoom = (c: Clinic | undefined) => !c || c.now.germs < MOST.bacterium;
export const blastRoom = (c: Clinic | undefined, blasts: number) => !c || blasts < MOST.blast;

/** A new bacterium inherits the resistance of its mother. */
export function inheritResistance(c: Clinic, mother: Organism, child: Organism) {
  c.now.germs++;
  if (!c.resistant.has(mother.id)) return;
  c.resistant.add(child.id);
  child.hue = mother.hue;
}

/** Cells in a net or on a hypha do not drift: they only tremble. True when the cell is held. */
export function heldStill(w: World, c: Clinic, o: Organism, dt: number): boolean {
  if (!c.now.tied.has(o.id)) return false;
  tremble(w, o, dt);
  return true;
}

export function tremble(w: World, o: Organism, dt: number) {
  o.vx *= Math.max(0, 1 - dt * 6);
  o.vy *= Math.max(0, 1 - dt * 6);
  o.x += o.vx * dt + simGauss() * 0.35 * Math.sqrt(dt);
  o.y += o.vy * dt + simGauss() * 0.35 * Math.sqrt(dt);
  o.age += dt;
  w.contain(o);
}

/** Growth of a yeast: it takes food from the plasma and puts out a bud that stays on its hypha. */
export function stepCandida(w: World, o: Organism, b: BloodState, dt: number) {
  const c = b.clinic;
  if (!c) return;
  const env = w.chemicals;
  const uv = uvOf(w, o);
  const cap = w.geometry.volumeUl / env.doc.values.length;
  const bloom = c.now.damped ? DAMPED.yeast : 1;
  const got = takeNutrients(env, uv, (0.085 * bloom * dt * o.structuralC) / cap) * cap;
  o.reduced += got;
  o.reducedN += got * 0.16;
  o.reducedP += got * 0.03;
  o.energy = Math.min(60, o.energy + (got > 0 ? 1.4 * bloom : -0.6) * dt);
  if (o.reduced < o.structuralC || o.reducedN < o.structuralN || o.reducedP < o.structuralP || o.energy <= 12 || c.now.yeasts >= MOST.candida) return;
  const child = splitCell(w, o);
  if (!child) return;
  c.now.yeasts++;
  const a = o.wander + 2.39996 * (c.now.yeasts % 7);
  child.x = o.x + Math.cos(a) * (o.radius + child.radius + 5);
  child.y = o.y + Math.sin(a) * (o.radius + child.radius + 5);
  child.angle = child.wander = a;
  w.contain(child);
  join(c, o, child, "hypha");
}

// ---------------------------------------------------------------- the step

function uvOf(w: World, o: { x: number; y: number; z: number }) {
  return w.chemicals.coords(o.x, o.y, o.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
}

/** Every grid cell whose middle lies in the circle; nothing is allocated. */
function columns(w: World, x: number, y: number, r: number, hit: (index: number) => void) {
  const { nx, ny } = w.chemicals;
  const span = w.geometry.footprintRadiusWorld * 2;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const cx = CX + ((i + 0.5) / nx - 0.5) * span;
      const cy = CY + ((j + 0.5) / ny - 0.5) * span;
      if (Math.hypot(cx - x, cy - y) > r) continue;
      for (let k = 0; k < GRID_NZ; k++) hit(i + nx * (j + ny * k));
    }
}

/** Cytokine leaves the field: into the solution as it does by itself, or out of the drop through the filter. */
function takeCytokine(w: World, b: BloodState, index: number, share: number, out: boolean) {
  const have = b.cyto.values[index] ?? 0;
  const d = have * share;
  if (d <= 0) return;
  const env = w.chemicals;
  b.cyto.values[index] = have - d;
  if (out) {
    env.books.carbonOut += d;
    env.books.nitrogenOut += d * CYTOKINE_N;
  } else {
    const cell = w.geometry.volumeUl / b.cyto.values.length;
    env.doc.values[index] = (env.doc.values[index] ?? 0) + d / cell;
    env.ammonium.values[index] = (env.ammonium.values[index] ?? 0) + (d * CYTOKINE_N) / cell;
    b.books.cytokineDecayedC += d;
  }
}

/** Protons leave the acid field, bound by the drug or washed out: for the book of the acid both are less input. */
function takeAcid(w: World, index: number, share: number) {
  const lazy = w.chemicals.lazy;
  const acid = lazy?.fields.acid;
  if (!lazy || !acid) return;
  const d = (acid.values[index] ?? 0) * share;
  if (d <= 0) return;
  acid.values[index] = (acid.values[index] ?? 0) - d;
  lazy.reagentBooks.acidIn -= (d * w.geometry.volumeUl) / acid.values.length;
}

function touchFields(w: World, b: BloodState) {
  b.cyto.touch();
  w.chemicals.doc.touch();
  w.chemicals.ammonium.touch();
  w.chemicals.lazy?.fields.acid?.touch();
}

/** Straight to the target, past the drift of the plasma. True on contact. */
function rush(w: World, o: Organism, t: Organism, speed: number, dt: number): boolean {
  const dx = t.x - o.x;
  const dy = t.y - o.y;
  const d = Math.hypot(dx, dy) || 1;
  if (d <= o.radius + t.radius + 3) return true;
  const go = Math.min(speed * dt, d - o.radius - t.radius);
  o.x += (dx / d) * go;
  o.y += (dy / d) * go;
  o.vx = (dx / d) * speed * 0.5;
  o.vy = (dy / d) * speed * 0.5;
  w.contain(o);
  return false;
}

function closest(list: readonly Organism[], o: { x: number; y: number }, reach: number): Organism | null {
  let best: Organism | null = null;
  let bestD = reach;
  for (const n of list) {
    if (n.dead) continue;
    const d = Math.hypot(n.x - o.x, n.y - o.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

const own = (o: Organism) => !isForeign(o) && o.form !== "blast";

/** What a patch does to the cells in it. A drug hurts its own target only: that is the lesson of the toy. */
function soak(w: World, b: BloodState, c: Clinic, p: Patch, cells: readonly Organism[], dt: number) {
  const inside = (q: { x: number; y: number }, body = 0) => Math.hypot(q.x - p.x, q.y - p.y) < p.r + body;
  const hurt = (o: Organism, share = 1) => {
    o.energy -= KILL_RATE * share * dt;
  };
  switch (p.kind) {
    case "antibiotic":
      for (const o of cells) {
        if (o.form !== "bacterium" || c.resistant.has(o.id) || !inside(o, o.radius)) continue;
        const was = o.energy;
        hurt(o);
        if (was > 0 && o.energy <= 0 && c.now.germs >= SHOCK.germs) shock(w, b, c, o);
      }
      return;
    case "antifungal":
      for (const o of cells) if (o.form === "candida" && inside(o, o.radius)) hurt(o);
      c.threads = c.threads.filter((t) => t.kind !== "hypha" || simRandom() > 0.5 * dt || !threadInside(w, t, p));
      return;
    case "antiviral": {
      const a = b.adaptive;
      a.particles = a.particles.filter((v) => !inside(v) || simRandom() > 1.6 * dt);
      for (const o of cells) if (a.infected.has(o.id) && inside(o, o.radius) && simRandom() < 0.7 * dt) a.infected.delete(o.id);
      return;
    }
    case "antiparasite": {
      const d = b.disease;
      for (const o of cells) {
        const par = d.parasites.get(o.id);
        if (!par || !inside(o, o.radius) || simRandom() > 1.1 * dt) continue;
        w.chemicals.bury(par.pC, par.pN, 0);
        d.parasites.delete(o.id);
        d.books.cleared++;
      }
      for (const f of d.free) if (inside(f)) f.n = 0;
      return;
    }
    case "chemo": {
      const l = b.leukemia;
      for (const o of cells) {
        if (!inside(o, o.radius)) continue;
        const st = l.blasts.get(o.id);
        // healthy cells that divide or live fast pay as well
        const rate = st ? (st.stem ? 0.2 : 0.62) : isLymphForm(o.form) ? (b.adaptive.lymph.get(o.id)?.state === "activated" ? 0.2 : 0.05) : 0;
        if (rate > 0) l.damage.set(o.id, Math.min(1.2, (l.damage.get(o.id) ?? 0) + rate * dt));
        else if (o.form === "neutrophil") o.energy -= 3 * dt;
        else if (o.form === "plasmocyte") o.energy -= 14 * dt;
      }
      return;
    }
    case "lytic":
      c.threads = c.threads.filter((t) => t.kind !== "fibrin" || simRandom() > 1.5 * dt || !threadInside(w, t, p));
      if (b.traits) b.traits.links = b.traits.links.filter((l) => simRandom() > 1.5 * dt || !linkInside(w, l, p));
      for (const o of cells) if (c.sticky.has(o.id) && inside(o, o.radius) && simRandom() < 1.5 * dt) c.sticky.delete(o.id);
      return;
    case "steroid":
      if (p.life <= PATCH.steroid.life - STEROID_ACTS) return;
      // it spreads with the blood, so the storm falls in the whole drop, and first of all around the finger
      columns(w, p.x, p.y, p.r, (i) => takeCytokine(w, b, i, 1 - Math.exp(-2.5 * dt), false));
      for (let i = 0; i < b.cyto.values.length; i++) takeCytokine(w, b, i, 1 - Math.exp(-0.5 * dt), false);
      touchFields(w, b);
      c.rage = Math.max(0, c.rage - 5 * dt);
      return;
    case "cooler":
      columns(w, p.x, p.y, p.r, (i) => takeAcid(w, i, 1 - Math.exp(-2.5 * dt)));
      for (let i = 0; i < b.cyto.values.length; i++) takeAcid(w, i, 1 - Math.exp(-0.4 * dt));
      touchFields(w, b);
      c.fever = Math.max(0, c.fever - 0.5 * dt);
      return;
    case "antihistamine": {
      const al = b.allergy;
      if (!al?.his) return;
      columns(w, p.x, p.y, p.r, (i) => takeHistamine(w, al, i, 1 - Math.exp(-2.5 * dt)));
      for (let i = 0; i < al.his.values.length; i++) takeHistamine(w, al, i, 1 - Math.exp(-0.4 * dt));
      al.his.touch();
      w.chemicals.doc.touch();
      w.chemicals.ammonium.touch();
      return;
    }
    case "serum": {
      const a = b.adaptive;
      a.particles = a.particles.filter((v) => !inside(v) || simRandom() > 0.8 * dt);
      for (const o of cells) if ((o.form === "bacterium" || o.form === "candida") && inside(o, o.radius)) c.tags.set(o.id, 10);
      // more antibodies only feed an attack on the own cells
      if (c.rage > 0) c.rage = Math.min(40, c.rage + 0.8 * dt);
      return;
    }
    case "vaccine":
      for (const o of cells) {
        const st = isLymphForm(o.form) ? b.adaptive.lymph.get(o.id) : undefined;
        if (st?.state !== "resting" || simRandom() > (inside(o, o.radius) ? 1 : 0.1) * dt) continue;
        st.state = "memory";
        st.clock = 0;
        b.adaptive.books.memory++;
      }
      if (c.rage > 0) c.rage = Math.min(40, c.rage + 0.8 * dt);
      return;
    case "filter":
      for (const t of c.patches) if (t.kind === "toxin") t.life -= FILTER_BINDS * dt;
      if (p.life <= PATCH.filter.life - FILTER_WASHES) return;
      columns(w, p.x, p.y, p.r, (i) => {
        takeCytokine(w, b, i, 1 - Math.exp(-3 * dt), true);
        takeAcid(w, i, 1 - Math.exp(-3 * dt));
      });
      if (b.traits?.protein) {
        // the whole blood runs through the filter, the protein with it (A074)
        for (let i = 0; i < b.traits.protein.values.length; i++) washProtein(w, b.traits, i, 1 - Math.exp(-THICK.wash * dt));
        b.traits.protein.touch();
      }
      touchFields(w, b);
      return;
    case "drip":
      if (p.life <= PATCH.drip.life - DRIP_ACTS) return;
      for (const o of cells) {
        if (!own(o) || !inside(o, o.radius)) continue;
        o.energy = Math.min(60, o.energy + 16 * dt);
        o.osmoticHurt = Math.max(0, o.osmoticHurt - dt);
        const d = b.leukemia.damage.get(o.id);
        if (d !== undefined) b.leukemia.damage.set(o.id, Math.max(0, d - 0.3 * dt));
      }
      return;
    case "toxin": {
      // the cloud of a torn heap is the stronger poison (A066)
      const drain = p.r === SHOCK.r ? SHOCK.drain : 3;
      for (const o of cells) if (own(o) && inside(o, o.radius)) o.energy -= drain * dt;
    }
  }
}

/**
 * A066: a germ torn open in a dense heap gives its reserve to the plasma as signal (carbon and nitrogen stay in the books,
 * the rest goes with the dead body), sours the place and leaves a poison that hurts the own cells around.
 */
function shock(w: World, b: BloodState, c: Clinic, germ: Organism) {
  releaseCytokine(w, germ, b, germ.reduced);
  const env = w.chemicals;
  releaseAcid(w, env.coords(germ.x, germ.y, germ.z, CX, CY, w.geometry.footprintRadiusWorld, w.geometry.heightUm), SHOCK.acid);
  c.fever = Math.min(1, c.fever + SHOCK.fever);
  let clouds = 0;
  for (const p of c.patches) if (p.kind === "toxin" && p.r === SHOCK.r) clouds++;
  if (clouds < SHOCK.clouds) c.patches.push({ kind: "toxin", x: germ.x, y: germ.y, r: SHOCK.r, life: SHOCK.life });
  if (c.patches.length > MAX_PATCHES) c.patches.shift();
}

/** A073: one of the two bent cells that hold each other lies in the patch. */
function linkInside(w: World, [a, b]: [number, number], p: Patch): boolean {
  return [a, b].some((id) => {
    const o = w.find(id);
    return o != null && Math.hypot(o.x - p.x, o.y - p.y) < p.r;
  });
}

function threadInside(w: World, t: Thread, p: Patch): boolean {
  const a = w.find(t.a);
  const b = w.find(t.b);
  return a != null && b != null && Math.hypot((a.x + b.x) / 2 - p.x, (a.y + b.y) / 2 - p.y) < p.r;
}

/** Threads pull their ends together; a clot catches red cells and loose platelets that touch it. */
function stepThreads(w: World, c: Clinic, cells: readonly Organism[], at: Map<number, Organism>, dt: number) {
  c.threads = c.threads.filter((t) => {
    const a = at.get(t.a);
    const b = at.get(t.b);
    if (!a || !b || a.dead || b.dead) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    // a whirl or a hand tears it
    if (d > t.rest * 2 + 40) return false;
    const pull = ((d - t.rest) / d) * Math.min(0.45, dt * 3);
    a.x += dx * pull;
    a.y += dy * pull;
    b.x -= dx * pull;
    b.y -= dy * pull;
    return true;
  });
  if (c.sticky.size === 0) return;
  const { tied } = c.now;
  const melts = c.patches.filter((p) => p.kind === "lytic");
  const glue = cells.filter((o) => c.sticky.has(o.id) && !melts.some((p) => Math.hypot(p.x - o.x, p.y - o.y) < p.r));
  for (const o of cells) {
    if (o.dead || (o.form !== "erythrocyte" && o.form !== "platelet")) continue;
    const loose = o.form === "platelet" && !c.sticky.has(o.id);
    const holds = tied.get(o.id) ?? 0;
    if (o.form === "erythrocyte" && holds > 0) {
      // squeezed in the net it gets no fresh plasma
      o.energy -= 2.6 * dt;
      if (holds > 2) continue;
    } else if (!loose && holds > 5) continue;
    for (const g of glue) {
      if (g === o || (tied.get(g.id) ?? 0) > 6) continue;
      const d = Math.hypot(g.x - o.x, g.y - o.y);
      const gap = d - g.radius - o.radius;
      if (gap > CLOT_REACH) continue;
      if (gap > 14 && holds === 0) {
        // the open ends of the net draw in what swims by
        o.x += ((g.x - o.x) / d) * CLOT_PULL * dt;
        o.y += ((g.y - o.y) / d) * CLOT_PULL * dt;
        break;
      }
      if (gap > 14 || simRandom() > 1.4 * dt) continue;
      if (loose) c.sticky.add(o.id);
      const before = c.threads.length;
      join(c, g, o, "fibrin");
      if (c.threads.length > before) {
        tied.set(g.id, (tied.get(g.id) ?? 0) + 1);
        tied.set(o.id, (tied.get(o.id) ?? 0) + 1);
      }
      break;
    }
  }
}

function stepPhages(w: World, c: Clinic, cells: readonly Organism[], dt: number) {
  const germs = cells.filter((o) => o.form === "bacterium" && !o.dead);
  // a doomed bacterium needs no more phages
  const free = germs.filter((g) => !c.lysis.has(g.id));
  const kept: BloodPhage[] = [];
  for (const p of c.phages) {
    p.life -= dt;
    if (p.life <= 0) continue;
    const prey = closest(free, p, 400);
    if (prey) {
      const d = Math.hypot(prey.x - p.x, prey.y - p.y) || 1;
      if (d < prey.radius + 5) {
        if (!c.lysis.has(prey.id)) {
          c.lysis.set(prey.id, 1.1);
          continue;
        }
      } else {
        const go = Math.min(PHAGE_SPEED * DART * dt, d);
        p.x += ((prey.x - p.x) / d) * go;
        p.y += ((prey.y - p.y) / d) * go;
      }
    }
    p.x += simGauss() * 7 * Math.sqrt(dt);
    p.y += simGauss() * 7 * Math.sqrt(dt);
    if (w.contains(p.x, p.y, 2)) kept.push(p);
  }
  c.phages = kept;
  for (const [id, left] of [...c.lysis]) {
    const o = germs.find((g) => g.id === id);
    if (!o || o.dead) {
      c.lysis.delete(id);
      continue;
    }
    if (left - dt > 0) {
      c.lysis.set(id, left - dt);
      continue;
    }
    c.lysis.delete(id);
    kill(w, o, true, "lysis");
    for (let i = 0; i < 4 && c.phages.length < MAX_PHAGES; i++) c.phages.push({ x: o.x + simGauss() * 4, y: o.y + simGauss() * 4, life: 10 });
  }
}

/** Engineered killers cross the whole drop to a blast. A sour place slows them, a lost marker nearly hides the blast. */
function stepCart(w: World, b: BloodState, c: Clinic, cells: readonly Organism[], dt: number) {
  if (c.cart.size === 0) return;
  const l = b.leukemia;
  const blasts = cells.filter((o) => l.blasts.has(o.id));
  // a targeted strike reaches the plasma cells of thick blood too, after the blasts (A074)
  const plasma = cells.filter((o) => o.form === "plasmocyte");
  if (blasts.length === 0 && plasma.length === 0) return;
  const marked = blasts.filter((o) => (l.blasts.get(o.id)?.marker ?? 0) > 0);
  for (const o of cells) {
    if (o.dead || !c.cart.has(o.id)) continue;
    const target = closest(marked, o, Infinity) ?? closest(blasts, o, Infinity) ?? closest(plasma, o, Infinity);
    if (!target) return;
    const uv = uvOf(w, o);
    const pace = killerPh(w.chemicals.sampleAt(uv.u, uv.v, uv.w).pH);
    if (!rush(w, o, target, HUNT_SPEED * (0.5 + 0.5 * pace), dt)) continue;
    const seen = target.form === "plasmocyte" || (l.blasts.get(target.id)?.marker ?? 0) > 0 ? 1 : 0.15;
    if (simRandom() > 1.3 * pace * seen * dt) continue;
    releaseCytokine(w, target, b, target.reduced * 0.05);
    l.blasts.delete(target.id);
    l.damage.delete(target.id);
    kill(w, target, true, "predation");
    if (target.form !== "plasmocyte") l.books.lysed++;
  }
}

/** The immune cells take the red ones for enemies. */
function stepRage(w: World, b: BloodState, c: Clinic, cells: readonly Organism[], dt: number) {
  if (c.rage <= 0) return;
  c.rage = Math.max(0, c.rage - dt);
  attackOwn(w, b, cells, dt, c.cart);
}

/** One step of that attack; engineered killers (`spare`) keep out of it. */
export function attackOwn(w: World, b: BloodState, cells: readonly Organism[], dt: number, spare?: ReadonlySet<number>) {
  const red = cells.filter((o) => o.form === "erythrocyte");
  for (const o of cells) {
    if (o.dead || (o.form !== "macrophage" && o.form !== "neutrophil" && o.form !== "killer") || spare?.has(o.id)) continue;
    const target = closest(red, o, 190);
    if (!target || !rush(w, o, target, 44, dt)) continue;
    target.energy -= 9 * dt;
    releaseCytokine(w, o, b, o.reduced * 0.01 * dt);
  }
}

/** Virus particles and the young of malaria look for their gate instead of drifting blindly. */
function steerViruses(w: World, b: BloodState, cells: readonly Organism[], dt: number) {
  const fresh = b.disease.free.length > 0 ? cells.filter((o) => o.form === "erythrocyte" && !b.disease.parasites.has(o.id)) : [];
  for (const f of b.disease.free) {
    const t = closest(fresh, f, Infinity);
    if (!t) continue;
    const d = Math.hypot(t.x - f.x, t.y - f.y);
    if (d < 30) continue;
    f.x += ((t.x - f.x) / d) * 40 * dt;
    f.y += ((t.y - f.y) / d) * 40 * dt;
  }
  const a = b.adaptive;
  if (a.particles.length === 0) return;
  const hosts: Record<VirusKind, Organism[]> = { helperVirus: [], macrophageVirus: [] };
  for (const o of cells) {
    if (o.dead || a.infected.has(o.id)) continue;
    if (o.form === "helper") hosts.helperVirus.push(o);
    else if (o.form === "macrophage") hosts.macrophageVirus.push(o);
  }
  for (const p of a.particles) {
    const t = closest(hosts[p.kind], p, Infinity);
    if (!t) continue;
    const d = Math.hypot(t.x - p.x, t.y - p.y) || 1;
    if (d < t.radius + 4) continue;
    const x = p.x + ((t.x - p.x) / d) * 34 * dt;
    const y = p.y + ((t.y - p.y) / d) * 34 * dt;
    if (w.contains(x, y, 2)) {
      p.x = x;
      p.y = y;
    }
  }
}

/** The stages of malaria run fast, and ripe cells wait for the common moment, so they burst in waves. */
function stepWaves(w: World, b: BloodState, dt: number) {
  const { parasites } = b.disease;
  if (parasites.size === 0) return;
  const strikes = Math.floor(w.time / WAVE_SECONDS) !== Math.floor((w.time - dt) / WAVE_SECONDS);
  const ripe = STAGE_SECONDS[2] - 0.5;
  for (const [id, p] of parasites) {
    if (p.stage === 2 && p.t >= ripe) p.t = strikes ? STAGE_SECONDS[2] : ripe;
    else {
      p.t += dt * (PACE.parasite - 1) * parasitePace(b, id);
      if (p.stage === 2) p.t = Math.min(p.t, ripe);
    }
  }
}

/** Bacteria let toxin out; it hurts the own cells around and sours the plasma. */
function stepToxins(w: World, c: Clinic, cells: readonly Organism[], dt: number) {
  if (c.now.germs === 0) return;
  c.toxinClock += dt;
  if (c.toxinClock < 0.9) return;
  c.toxinClock = 0;
  const germs = cells.filter((o) => o.form === "bacterium" && !o.dead);
  if (germs.length === 0 || c.patches.filter((p) => p.kind === "toxin").length >= MAX_TOXINS) return;
  const o = germs[Math.floor(simRandom() * germs.length)]!;
  c.patches.push({ kind: "toxin", x: o.x, y: o.y, ...PATCH.toxin });
  releaseAcid(w, uvOf(w, o), 0.004);
}

/** A065: with the guards held down the threads of the yeast grow into the cells beside it. */
function stepInvasion(c: Clinic, cells: readonly Organism[], dt: number) {
  if (!c.now.damped || c.now.yeasts === 0) return;
  const yeasts = cells.filter((o) => o.form === "candida" && !o.dead);
  for (const o of cells) {
    if (o.dead || !own(o)) continue;
    if (yeasts.some((y) => Math.hypot(y.x - o.x, y.y - o.y) < y.radius + o.radius + DAMPED.reach)) o.energy -= DAMPED.invade * dt;
  }
}

/** The blood runs, so food comes to a heap of growing cells from the whole drop. Every total stays as it was. */
function stirFood(w: World, dt: number) {
  const env = w.chemicals;
  const k = Math.min(1, STIR_RATE * dt);
  for (const f of [env.ensureLazy("glucose"), env.ammonium, env.phosphate]) {
    let sum = 0;
    for (let i = 0; i < f.values.length; i++) sum += f.values[i] ?? 0;
    const mean = sum / f.values.length;
    for (let i = 0; i < f.values.length; i++) f.values[i] = (f.values[i] ?? 0) + (mean - (f.values[i] ?? 0)) * k;
    f.touch();
  }
}

/** Storm and high fever wear the red cells out; some are sturdier, so they do not all go at one moment. */
function wear(cells: readonly Organism[], c: Clinic, storm: number, dt: number) {
  const drain = Math.min(1, Math.max(0, storm - 1) / 3) * 1.9 + Math.max(0, c.fever - 0.6) * 0.8;
  if (drain <= 0) return;
  for (const o of cells) if (o.form === "erythrocyte") o.energy -= drain * (0.25 + 1.5 * ((o.id * 0.618034) % 1)) * dt;
}

export function stormOf(b: BloodState): number {
  return cytokineTotal(b) / STORM_THRESHOLD;
}

/** After the cells and before the adaptive part of a step. */
export function tickClinic(w: World, b: BloodState, dt: number) {
  const c = b.clinic;
  if (!c) return;
  const cells = w.orgs.filter((o) => !o.dead);
  const at = new Map<number, Organism>();
  for (const o of cells) at.set(o.id, o);
  for (const p of c.patches) {
    soak(w, b, c, p, cells, dt);
    p.life -= dt;
  }
  c.patches = c.patches.filter((p) => p.life > 0);
  stepToxins(w, c, cells, dt);
  stepInvasion(c, cells, dt);
  stepThreads(w, c, cells, at, dt);
  stepPhages(w, c, cells, dt);
  stepCart(w, b, c, cells, dt);
  stepRage(w, b, c, cells, dt);
  steerViruses(w, b, cells, dt);
  stepWaves(w, b, dt);
  c.trained = Math.max(0, c.trained - dt);
  if (c.now.germs + c.now.yeasts + b.leukemia.blasts.size > 0) stirFood(w, dt);
  const storm = stormOf(b);
  const heat = Math.min(1, Math.max(0, storm - 0.3) * 0.25 + c.now.germs / 60 + (c.rage > 0 ? 0.35 : 0));
  c.fever += (heat - c.fever) * Math.min(1, dt * 0.12);
  wear(cells, c, storm, dt);
  for (const [id, left] of c.tags) {
    if (left > dt && at.get(id)?.dead === false) c.tags.set(id, left - dt);
    else c.tags.delete(id);
  }
  for (const set of [c.sticky, c.resistant, c.cart]) for (const id of set) if (at.get(id)?.dead !== false) set.delete(id);
}
