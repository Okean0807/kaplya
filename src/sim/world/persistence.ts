import { packBlood, syncHeld, unpackBlood, type BloodPack } from "../blood/blood.ts";
import * as particles from "./particles.ts";
import { normalizeBrine, normalizeCrystals, normalizeOil } from "./lake.ts";
import { biomassPg } from "../physics/biomass.ts";
import { densityOf } from "../physics/sediment.ts";
import type { Domain } from "../chemistry/phase12.ts";
import { ChemicalEnvironment, poolCarbon } from "../chemistry/environment.ts";
import { encodeTraits } from "../genetics/genome.ts";
import { MicrobialProcesses } from "../microbial/processes.ts";
import { substrateOf, type SubstrateId } from "../physics/surface.ts";
import { normalizePhys } from "../physiology/model.ts";
import { normalizeMol } from "./molecular.ts";
import { normalizeCuts, normalizeLost } from "./surgery.ts";
import { normalizeBubbles } from "./toys.ts";
import type { World } from "../world.ts";
import { CX, CY, DROP_RADIUS_MAX, SAVE_KEY, SAVE_KEY_V1, VOL_MIN, WEATHER_LABEL, bodyStores, clamp, emptyHgt, finishGenome, inferDomain, nearestSpeed, radiusOf, seasonOf } from "./shared.ts";
import type { ExchangeMode, FieldView, HgtKind, Lineage, Mote, Organism, SeasonId, SimMode, Spore, WeatherId, WorldEvent } from "./shared.ts";

const isDomain = (d: unknown): d is Domain => d === "eukaryote" || d === "prokaryote" || d === "archaea";

export function capture(w: World) {
  return {
      v: 4,
      time: w.time,
      nextOrg: w.nextOrg,
      nextLineage: w.nextLineage,
      nameSerial: w.nameSerial,
      eventSeq: w.eventSeq,
      temp: w.temp,
      mutation: w.mutation,
      chemistry: w.chemistry,
      volume: w.volume,
      lightPower: w.lightPower,
      orbit: w.orbit,
      season: w.season,
      weather: w.weather,
      exposure: w.exposure,
      mineralRich: w.mineralRich,
      organic: w.organic,
      salt: w.salt,
      silt: w.silt,
      influx: w.influx,
      flood: w.flood,
      sediment: w.sediment,
      weatherLeft: w.weatherLeft,
      rngState: w.rng.state,
      mode: w.mode,
      exchange: w.exchange,
      simulationAssist: w.simulationAssist,
      fieldView: w.fieldView,
      chem: w.chemicals.pack(),
      speed: w.speed,
      paused: w.paused,
      light: w.light,
      selectedId: w.selectedId,
      highlightLineage: w.highlightLineage,
      events: w.events,
      orgs: w.orgs.filter((o) => !o.dead).map(canonicalExtras),
      motes: w.motes,
      detritus: w.detritus,
      plankton: w.plankton,
      nectar: w.nectar,
      spores: w.spores,
      lineages: [...w.lineages.values()],
      hgt: w.hgtCounts,
      phages: w.microbes.capture(),
      substrate: w.substrate,
      contactAngle: w.contactAngle,
      incline: w.incline,
      dryLock: w.dryLock,
      surfaceC: w.temperature.surfaceC,
      bulkC: w.temperature.celsius,
      airC: w.temperature.airC,
      substrateC: w.temperature.substrateC,
      protocolLock: w.protocolLock,
      labEvaporate: w.labEvaporate,
      labHumidity: w.labHumidity,
      birthCap: w.birthCap,
      evapBoost: w.evapBoost,
      airflow: w.airflow,
      airflowLeft: w.airflowLeft,
      lastLossRate: w.lastLossRate,
      netWaterRate: w.netWaterRate,
      arriveClock: w.arriveClock,
      lastHgt: w.lastHgt,
      hgtClock: w.hgtClock,
      microClock: w.microClock,
      rateClock: w.rateClock,
      photoSum: w.photoSum,
      respSum: w.respSum,
      birthSum: w.birthSum,
      deathSum: w.deathSum,
      // Stage R: everything below is NEW. Removing this key gives the previous capture() byte for byte.
      exact: captureExact(w),
      // Phase 22: present only in the plasma world, so a water save is byte for byte what it was.
      ...(w.blood ? { blood: packBlood(w.blood) } : {}),
      // air bubbles of the person («Чайник»): present only while there are some
      ...(w.bubbles ? { bubbles: w.bubbles.map((b) => ({ ...b })) } : {}),
      // the salt lake (A086–A088): likewise present only while there is something of it
      ...(w.crystals ? { crystals: w.crystals.map((k) => ({ ...k })) } : {}),
      ...(w.oil ? { oil: w.oil.map((s) => ({ ...s })) } : {}),
      ...(w.brine !== null ? { brine: w.brine } : {}),
    };
}

type Loose = Record<string, unknown>;

/**
 * World fields that step() reads before it rewrites them, or that only accumulate. They are copied as they are.
 * Not listed on purpose (rebuilt by step() before any read): spatial, near, moteMap, detMap, planMap, necMap,
 * foodPool, foodPoolN, occupied, mated, headcount, latchers, venoms, meter, history (view only).
 */
const EXACT_FIELDS = [
  "toxins", "puffs", "sparks", "parcels", "pili",
  "water", "saltMass", "mineralMass", "organicMass", "siltMass",
  "oxygenMean", "predationSum", "decompSum", "predationRate", "decompositionRate", "rates",
  "outsideAcc", "skyHold", "mineralAcc", "sampleAcc", "stirPower", "snowBank", "bioAcc",
  "lastFace", "lastHatch", "lastSpec", "lastCross", "lastDeathNote", "planRescue", "rescueAcc",
  "floodMark", "mineralUse", "organicUse", "exudate", "alkalinityBias", "inclineAz", "windX", "windY",
  "lastVolume", "bloomed", "producers", "mateId", "experimentHold", "flux",
  "mineralMoteOrigin", "seepOrigin", "performanceMode",
  "mutationLog", "labLog", "journal", "phylogeny",
] as const;

const PHAGE_FIELDS = ["nextId", "lysisWindow", "lysisTime", "revivalWindow"] as const;

export type ExactBlock = {
  fields: Loose;
  shade: [number, number][];
  geometry: World["geometry"];
  books: ChemicalEnvironment["books"];
  phage: Loose;
};

export function captureExact(w: World): ExactBlock {
  const fields: Loose = {};
  const src = w as unknown as Loose;
  for (const k of EXACT_FIELDS) fields[k] = src[k];
  const phage: Loose = {};
  const mb = w.microbes as unknown as Loose;
  for (const k of PHAGE_FIELDS) phage[k] = mb[k];
  return { fields, shade: [...w.shade], geometry: w.geometry, books: w.chemicals.books, phage };
}

function applyExact(w: World, ex: Partial<ExactBlock> | undefined) {
  if (!ex || typeof ex !== "object") return;
  const dst = w as unknown as Loose;
  if (ex.fields && typeof ex.fields === "object") {
    for (const k of EXACT_FIELDS) {
      const v = ex.fields[k];
      if (v !== undefined && v !== null && typeof v === typeof dst[k] && Array.isArray(v) === Array.isArray(dst[k])) dst[k] = v;
    }
  }
  relinkAliases(w);
  if (Array.isArray(ex.shade)) w.shade = new Map(ex.shade);
  if (ex.geometry && typeof ex.geometry.volumeUl === "number") {
    w.geometry = ex.geometry;
    w.contactAngle = ex.geometry.contactAngle;
  }
  if (ex.books && typeof ex.books === "object") Object.assign(w.chemicals.books, ex.books);
  if (ex.phage && typeof ex.phage === "object") {
    const mb = w.microbes as unknown as Loose;
    for (const k of PHAGE_FIELDS) {
      const v = ex.phage[k];
      if (typeof v === "number" && Number.isFinite(v)) mb[k] = v;
    }
  }
}

/**
 * parcel.donor and spore.origin are shallow copies of an organism (`{ ...o }`), so while that organism lives
 * their nested genes / phys / infection are the SAME objects it keeps updating. JSON loses the sharing; give it back
 * where the saved copy still equals the live organism's value (these objects change every step, so equality means sharing).
 */
function relinkAliases(w: World) {
  const live = new Map<number, Organism>();
  for (const o of w.orgs) if (!o.dead) live.set(o.id, o);
  const link = (copy: unknown) => {
    const c = copy as Partial<Organism> | undefined;
    if (!c || typeof c.id !== "number") return;
    const o = live.get(c.id);
    if (!o) return;
    for (const k of ["genes", "phys", "infection"] as const) {
      const mine = c[k];
      const theirs = o[k];
      if (mine && theirs && mine !== theirs && JSON.stringify(mine) === JSON.stringify(theirs)) (c as Record<string, unknown>)[k] = theirs;
    }
  };
  for (const p of w.parcels) link(p.donor);
  for (const sp of w.spores) link(sp.origin);
}

/** finishGenome without its last-bit hue rounding: a hue already in [0, 360) is kept as it is. */
function exactGenome(raw: Partial<Organism>) {
  const g = finishGenome(raw);
  if (typeof raw.hue === "number" && raw.hue >= 0 && raw.hue < 360) g.hue = raw.hue;
  return g;
}

export function persist(w: World) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(capture(w)));
  } catch {
    /* quota or private mode */
  }
}

export function restore(w: World) {
  try {
    let raw = localStorage.getItem(SAVE_KEY);
    let fromOld = false;
    if (!raw) {
      raw = localStorage.getItem(SAVE_KEY_V1);
      fromOld = true;
    }
    if (!raw) return false;
    return applyCapture(w, raw, fromOld);
  } catch {
    w.genesis();
    return false;
  }
}

export function applyCapture(w: World, raw: string, fromOld = false) {
  try {
    const data = JSON.parse(raw) as {
      v?: number;
      blood?: Partial<BloodPack>;
      bubbles?: unknown;
      crystals?: unknown;
      oil?: unknown;
      brine?: unknown;
      orgs?: Organism[];
      motes?: Mote[];
      detritus?: Mote[];
      plankton?: Mote[];
      nectar?: Mote[];
      spores?: Spore[];
      lineages?: Lineage[];
      time?: number;
      nextOrg?: number;
      nextLineage?: number;
      nameSerial?: number;
      eventSeq?: number;
      temp?: number;
      mutation?: number;
      chemistry?: number;
      volume?: number;
      lightPower?: number;
      orbit?: boolean;
      season?: SeasonId;
      weather?: WeatherId;
      exposure?: number;
      mineralRich?: number;
      organic?: number;
      salt?: number;
      silt?: number;
      influx?: number;
      flood?: number;
      sediment?: number;
      weatherLeft?: number;
      rngState?: number;
      mode?: SimMode;
      exchange?: ExchangeMode;
      simulationAssist?: boolean;
      fieldView?: FieldView | null;
      chem?: ReturnType<ChemicalEnvironment["pack"]>;
      speed?: number;
      paused?: boolean;
      light?: { x: number; y: number };
      selectedId?: number | null;
      highlightLineage?: number | null;
      events?: WorldEvent[];
      hgt?: Partial<Record<HgtKind, number>>;
      phages?: ReturnType<MicrobialProcesses["capture"]>;
      substrate?: SubstrateId;
      contactAngle?: number;
      incline?: number;
      dryLock?: boolean;
      surfaceC?: number;
      bulkC?: number;
      airC?: number;
      substrateC?: number;
      protocolLock?: boolean;
      labEvaporate?: boolean;
      labHumidity?: number | null;
      birthCap?: number;
      evapBoost?: number;
      airflow?: number;
      airflowLeft?: number;
      lastLossRate?: number;
      netWaterRate?: number;
      arriveClock?: number;
      lastHgt?: number;
      hgtClock?: Record<HgtKind, number>;
      microClock?: Record<string, number>;
      rateClock?: number;
      photoSum?: number;
      respSum?: number;
      birthSum?: number;
      deathSum?: number;
      exact?: Partial<ExactBlock>;
    };
    if ((data.v !== 1 && data.v !== 2 && data.v !== 3 && data.v !== 4) || !data.orgs || data.orgs.length === 0 || !data.lineages) return false;
    w.genesis();
    w.lineages.clear();
    for (const l of data.lineages) {
      w.lineages.set(l.id, {
        ...l,
        proto: exactGenome(l.proto ?? {}),
        parent: typeof l.parent === "number" ? l.parent : null,
        born: typeof l.born === "number" ? l.born : 0,
        births: typeof l.births === "number" ? l.births : 0,
        deaths: typeof l.deaths === "number" ? l.deaths : 0,
        anchor: l.anchor ?? encodeTraits(exactGenome(l.proto ?? {})),
        extinctAt: typeof l.extinctAt === "number" ? l.extinctAt : 0,
        extinctCause: typeof l.extinctCause === "string" ? l.extinctCause : "",
        lastDeath: typeof l.lastDeath === "string" ? l.lastDeath : "",
      });
    }
    w.orgs = data.orgs.map((o) => revive(w, o));
    w.motes = data.motes ?? [];
    w.detritus = data.detritus ?? [];
    w.plankton = data.plankton ?? [];
    w.nectar = data.nectar ?? [];
    w.spores = (data.spores ?? []).map((s) => ({
      ...s,
      genome: exactGenome(s.genome ?? {}),
      // capture() writes the whole parent organism here; keep it as it was, genes made exact
      origin: { ...(s.origin ?? {}), ...exactGenome(s.origin ?? s.genome ?? {}) },
      banked: Boolean(s.banked),
      carbon: typeof s.carbon === "number" ? s.carbon : 0,
      n: typeof s.n === "number" ? s.n : 0,
      p: typeof s.p === "number" ? s.p : 0,
      genes: s.genes,
      domain:
        isDomain(s.domain)
          ? s.domain
          : (s.origin as Partial<Organism> | undefined)?.domain ?? inferDomain(w.lineages.get(s.lineage)?.proto ?? exactGenome(s.genome ?? {})),
    }));
    w.time = data.time ?? 0;
    w.nextOrg = data.nextOrg ?? w.orgs.reduce((m, o) => Math.max(m, o.id + 1), 1);
    w.nextLineage = data.nextLineage ?? data.lineages.reduce((m, l) => Math.max(m, l.id + 1), 1);
    w.nameSerial = data.nameSerial ?? 1;
    w.eventSeq = data.eventSeq ?? 1;
    w.temp = data.temp ?? 1;
    w.mutation = data.mutation ?? 1;
    w.chemistry = data.chemistry ?? 0;
    w.lightPower = data.lightPower ?? 1;
    w.orbit = data.orbit ?? true;
    w.season = seasonOf(w.time);
    w.weather = data.weather && data.weather in WEATHER_LABEL ? data.weather : "clear";
    w.exposure = clamp(data.exposure ?? 0.72, 0, 1);
    w.mineralRich = clamp(data.mineralRich ?? 0.42, 0, 1);
    w.organic = clamp(data.organic ?? 0.24, 0, 1);
    w.salt = clamp(data.salt ?? 0.18, 0, 1);
    w.silt = clamp(data.silt ?? 0.06, 0, 1);
    w.influx = clamp(data.influx ?? 0.05, 0, 1);
    w.flood = clamp(data.flood ?? 0, 0, 1);
    w.sediment = clamp(data.sediment ?? 0.08, 0, 1);
    if (data.substrate && data.substrate in { glass: 1, plastic: 1, metal: 1, mineral: 1, organic: 1, biofilm: 1 }) {
      w.substrate = data.substrate;
    }
    w.contactAngle = typeof data.contactAngle === "number" ? data.contactAngle : substrateOf(w.substrate).contactAngle;
    w.incline = typeof data.incline === "number" ? data.incline : 0;
    w.dryLock = data.dryLock === true;
    w.evapBoost = typeof data.evapBoost === "number" ? data.evapBoost : w.dryLock ? 8 : 1;
    w.labEvaporate = data.labEvaporate === true;
    w.labHumidity = typeof data.labHumidity === "number" ? data.labHumidity : null;
    w.airflow = typeof data.airflow === "number" ? data.airflow : 0;
    w.airflowLeft = typeof data.airflowLeft === "number" ? data.airflowLeft : 0;
    w.adoptVolume(clamp(data.volume ?? 1, VOL_MIN, DROP_RADIUS_MAX), false);
    w.lastVolume = w.volume;
    w.weatherLeft = data.weatherLeft ?? 80;
    w.speed = nearestSpeed(data.speed);
    // as written: Mulberry32 adds a constant and truncates with |0 before use, so signed and unsigned are the same stream
    if (typeof data.rngState === "number" && Number.isInteger(data.rngState)) w.rng.state = data.rngState;
    if (data.mode === "sandbox" || data.mode === "laboratory") w.mode = data.mode;
    if (data.exchange === "open" || data.exchange === "closed") w.exchange = data.exchange;
    if (typeof data.simulationAssist === "boolean") w.simulationAssist = data.simulationAssist;
    w.fieldView = data.fieldView ?? null;
    if (data.chem) w.chemicals.unpack(data.chem);
    else {
      w.chemicals.syncSolids(w.salt);
      w.chemicals.doc.scaleToMean(w.organic);
    }
    w.paused = Boolean(data.paused);
    if (data.light) w.light = data.light;
    w.selectedId = data.selectedId ?? null;
    w.highlightLineage = data.highlightLineage ?? null;
    w.events = data.events ?? [];
    if (data.hgt) {
      const base = emptyHgt();
      for (const k of Object.keys(base) as HgtKind[]) {
        const n = data.hgt[k];
        if (typeof n === "number" && Number.isFinite(n)) base[k] = n;
      }
      w.hgtCounts = base;
    }
    w.history = [];
    w.microbes.restore(data.phages);
    if (typeof data.bulkC === "number") w.temperature.celsius = data.bulkC;
    if (typeof data.airC === "number") w.temperature.airC = data.airC;
    if (typeof data.surfaceC === "number") w.temperature.surfaceC = data.surfaceC;
    if (typeof data.substrateC === "number") w.temperature.substrateC = data.substrateC;
    if (typeof data.birthCap === "number") w.setBirthCap(data.birthCap);
    w.setProtocolLock(data.protocolLock === true);
    w.lastLossRate = typeof data.lastLossRate === "number" ? data.lastLossRate : 0;
    w.netWaterRate = typeof data.netWaterRate === "number" ? data.netWaterRate : 0;
    w.arriveClock = typeof data.arriveClock === "number" ? data.arriveClock : -30;
    w.lastHgt = typeof data.lastHgt === "number" ? data.lastHgt : -20;
    if (data.hgtClock) w.hgtClock = { ...w.hgtClock, ...data.hgtClock };
    w.microClock = data.microClock && typeof data.microClock === "object" ? { ...data.microClock } : {};
    w.rateClock = typeof data.rateClock === "number" ? data.rateClock : 0;
    w.photoSum = typeof data.photoSum === "number" ? data.photoSum : 0;
    w.respSum = typeof data.respSum === "number" ? data.respSum : 0;
    w.birthSum = typeof data.birthSum === "number" ? data.birthSum : 0;
    w.deathSum = typeof data.deathSum === "number" ? data.deathSum : 0;
    w.blood = data.blood ? unpackBlood(data.blood) : null;
    w.bubbles = normalizeBubbles(data.bubbles);
    w.crystals = normalizeCrystals(data.crystals);
    w.oil = normalizeOil(data.oil);
    w.brine = normalizeBrine(data.brine);
    syncHeld(w);
    w.resetWaterBook();
    if (fromOld) particles.seedPlankton(w, 22);
    w.recount();
    w.sample(0);
    w.markBooks();
    applyExact(w, data.exact);
    // saves before Phase 25 have spores without a height: they lie on the glass (the drop has its final shape only now)
    for (const s of w.spores) if (!Number.isFinite(s.z)) s.z = particles.sporeHeight(w, s.x, s.y, particles.SPORE_RADIUS_UM);
    return true;
  } catch {
    w.genesis();
    return false;
  }
}

/**
 * Phase 11: the optional per-cell fields (copper held, drug growth multiplier, drug hold; Phase 20: mol) are written last and in a
 * fixed order, so a restored world re-captures to the same text whatever order they were first set in at run time.
 * Cells that never met copper or a drug are passed through untouched (same object, same bytes as before).
 */
function canonicalExtras(o: Organism): Organism {
  if (o.cu === undefined && o.growthMult === undefined && o.drugHold === undefined && o.mol === undefined && o.lost === undefined && o.cuts === undefined) return o;
  const { cu, growthMult, drugHold, mol, lost, cuts, ...rest } = o;
  return {
    ...rest,
    ...(cu !== undefined ? { cu } : {}),
    ...(growthMult !== undefined ? { growthMult } : {}),
    ...(drugHold !== undefined ? { drugHold } : {}),
    ...(mol !== undefined ? { mol: { ...mol } } : {}),
    ...(lost !== undefined ? { lost: [...lost] } : {}),
    ...(cuts !== undefined ? { cuts: Object.fromEntries(Object.entries(cuts).map(([part, c]) => [part, { of: c.of, gone: [...c.gone] }])) } : {}),
  };
}

export function revive(w: World, raw: Partial<Organism>): Organism  {
  const mol = normalizeMol(raw.mol);
  const lost = normalizeLost(raw.lost);
  const cuts = normalizeCuts(raw.cuts, lost);
  const g = exactGenome(raw);
  return {
    ...g,
    id: raw.id ?? w.nextOrg++,
    x: raw.x ?? CX,
    y: raw.y ?? CY,
    z: typeof raw.z === "number" ? raw.z : 300,
    vx: raw.vx ?? 0,
    vy: raw.vy ?? 0,
    vz: typeof raw.vz === "number" ? raw.vz : 0,
    angle: raw.angle ?? 0,
    wander: raw.wander ?? 0,
    energy: raw.energy ?? 24,
    age: raw.age ?? 0,
    minerals: raw.minerals ?? 0.6,
    generation: raw.generation ?? 1,
    lineage: raw.lineage ?? 1,
    children: raw.children ?? 0,
    favored: Boolean(raw.favored),
    dead: false,
    radius: typeof raw.radius === "number" ? raw.radius : radiusOf(g.size),
    focus: raw.focus ?? -1,
    dash: raw.dash ?? 0,
    host: typeof raw.host === "number" ? raw.host : -1,
    hostX: typeof raw.hostX === "number" ? raw.hostX : 0,
    hostY: typeof raw.hostY === "number" ? raw.hostY : 0,
    dormant: raw.dormant === true,
    sated: typeof raw.sated === "number" ? raw.sated : 0,
    biomass: typeof raw.biomass === "number" ? raw.biomass : biomassPg(radiusOf(g.size)),
    density: typeof raw.density === "number" ? raw.density : densityOf(g.photo, g.spore),
    ...bodyStores(biomassPg(radiusOf(g.size))),
    structuralC: typeof raw.structuralC === "number" ? raw.structuralC : Math.min(poolCarbon(biomassPg(radiusOf(g.size))), Math.max(0, raw.reduced ?? 0)),
    structuralN: typeof raw.structuralN === "number" ? raw.structuralN : Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.16, Math.max(0, raw.reducedN ?? 0)),
    structuralP: typeof raw.structuralP === "number" ? raw.structuralP : Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.03, Math.max(0, raw.reducedP ?? 0)),
    reduced: typeof raw.structuralC === "number" ? Math.max(0, raw.reduced ?? 0) : Math.max(0, (raw.reduced ?? 0) - Math.min(poolCarbon(biomassPg(radiusOf(g.size))), Math.max(0, raw.reduced ?? 0))),
    reducedN: typeof raw.structuralN === "number" ? Math.max(0, raw.reducedN ?? 0) : Math.max(0, (raw.reducedN ?? 0) - Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.16, Math.max(0, raw.reducedN ?? 0))),
    reducedP: typeof raw.structuralP === "number" ? Math.max(0, raw.reducedP ?? 0) : Math.max(0, (raw.reducedP ?? 0) - Math.min(poolCarbon(biomassPg(radiusOf(g.size))) * 0.03, Math.max(0, raw.reducedP ?? 0))),
    hypoxia: typeof raw.hypoxia === "number" ? raw.hypoxia : 0,
    osmoticHurt: typeof raw.osmoticHurt === "number" ? raw.osmoticHurt : 0,
    heatHurt: typeof raw.heatHurt === "number" ? raw.heatHurt : 0,
    phHurt: typeof raw.phHurt === "number" ? raw.phHurt : 0,
    toxinStress: typeof raw.toxinStress === "number" ? raw.toxinStress : 0,
    nutrientStress: typeof raw.nutrientStress === "number" ? raw.nutrientStress : 0,
    wound: typeof raw.wound === "number" ? raw.wound : 0,
    phase: raw.phase === "stressed" || raw.phase === "dormant" || raw.phase === "dead" ? raw.phase : "active",
    attached: raw.attached === true,
    cue: typeof raw.cue === "number" && Number.isFinite(raw.cue) ? raw.cue : 0.24,
    genes: raw.genes?.a ? raw.genes : encodeTraits(g),
    parentId: typeof raw.parentId === "number" ? raw.parentId : -1,
    bornAt: typeof raw.bornAt === "number" ? raw.bornAt : 0,
    upkeep: typeof raw.upkeep === "number" ? raw.upkeep : 1,
    migrations: typeof raw.migrations === "number" ? raw.migrations : 0,
    lastZone: typeof raw.lastZone === "string" ? raw.lastZone : "",
    physio: raw.physio === "stressed" || raw.physio === "dormant" || raw.physio === "reviving" || raw.physio === "persister" ? raw.physio : "active",
    quorumOn: raw.quorumOn === true,
    revivalLeft: typeof raw.revivalLeft === "number" ? raw.revivalLeft : 0,
    lysogenic: raw.lysogenic === true,
    infection: raw.infection?.genome ? raw.infection : null,
    aggregate: typeof raw.aggregate === "number" ? raw.aggregate : 0,
    phys: normalizePhys(raw.phys),
    // Phase 12 (A017): an old save has no domain; it is derived once from the founder's traits of the lineage
    domain: isDomain(raw.domain) ? raw.domain : inferDomain(w.lineages.get(raw.lineage ?? 1)?.proto ?? g),
    ...(raw.form === "halo" || raw.form === "yeast" || raw.form === "cleaner" || raw.form === "erythrocyte" || raw.form === "macrophage" || raw.form === "neutrophil" || raw.form === "bacterium" || raw.form === "helper" || raw.form === "killer" || raw.form === "bcell" || raw.form === "blast" || raw.form === "candida" || raw.form === "platelet" || raw.form === "mast" || raw.form === "plasmocyte" ? { form: raw.form } : {}),
    // Phase 11: only present in worlds that had copper / a drug
    ...(typeof raw.cu === "number" ? { cu: raw.cu } : {}),
    ...(typeof raw.growthMult === "number" ? { growthMult: raw.growthMult } : {}),
    ...(typeof raw.drugHold === "boolean" ? { drugHold: raw.drugHold } : {}),
    // Phase 20: only present in cells that met a stress
    ...(mol ? { mol } : {}),
    // only present in cells that the person operated on
    ...(lost ? { lost } : {}),
    ...(cuts ? { cuts } : {}),
  };
}
