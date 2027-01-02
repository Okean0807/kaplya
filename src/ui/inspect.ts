import type { Cuts } from "../sim/world/surgery.ts";
import { num } from "./num.ts";
import { poolCarbon } from "../sim/chemistry/environment.ts";
import type { Domain } from "../sim/chemistry/phase12.ts";
import {
  LOCI,
  LOCUS_CATEGORY,
  present,
  type GeneCategory,
  type Locus,
  type ReproductionMode,
} from "../sim/genetics/genome.ts";
import type { PhysioState } from "../sim/microbial/types.ts";
import { zoneAt, type BoundaryZone } from "../sim/physics/boundary.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import {
  defaultPhys,
  RESERVE_N_PER_C,
  RESERVE_P_PER_C,
  reserveReadiness,
  type PathwayId,
  type StrategyId,
} from "../sim/physiology/model.ts";
import { MATURE_FRACTION } from "../sim/world/reproduction.ts";
import { sleepsHungry } from "../sim/world/organisms.ts";
import {
  behaviorsOf,
  CX,
  CY,
  ROLE_LABEL,
  roleOf,
  TRAITS,
  type Role,
} from "../sim/world/shared.ts";
import type { CellForm } from "../sim/chemistry/phase21.ts";
import { BLOOD_NAME } from "./blood-look.ts";
import { lightLevelAt } from "../sim/world/views.ts";
import type { World } from "../sim/world.ts";

export const DOMAIN_LABEL: Record<Domain, string> = {
  prokaryote: "Прокариот",
  eukaryote: "Эукариот",
  archaea: "Архея",
};

export const PHYSIO_LABEL: Record<PhysioState, string> = {
  active: "Активна",
  stressed: "Стресс",
  dormant: "Циста (покой)",
  reviving: "Пробуждение",
  persister: "Персистер",
};

export const ZONE_LABEL: Record<BoundaryZone, string> = {
  surface: "Поверхность",
  interior: "Толща воды",
  bottom: "Придонный слой",
  contact: "Край капли / стенка",
};

export const REPRO_MODE_LABEL: Record<ReproductionMode, string> = {
  fission: "Деление пополам",
  budding: "Почкование",
  spore: "Спорообразование",
  sexual: "Половой обмен",
  flexible: "Смешанное",
};

export const STRATEGY_LABEL: Record<StrategyId, string> = {
  aerobic: "Аэроб",
  facultative: "Факультатив",
  anaerobic: "Анаэроб",
};

export const PATHWAY_LABEL: Record<PathwayId, string> = {
  aerobic: "Аэробное дыхание",
  alternative: "Брожение / альтернативный путь",
};

export const LOCUS_LABEL: Record<Locus, string> = {
  photo: "Фотосинтез",
  graze: "Фаго-/детритотрофия",
  hunt: "Хищничество",
  scavenge: "Сапрофития",
  filter: "Фильтрация",
  sip: "Осмотрофия",
  venom: "Выброс токсина",
  school: "Стайное поведение",
  spore: "Споруляция",
  latch: "Адгезия / крюк",
  speed: "Подвижность",
  sense: "Таксис и сенсорика",
  size: "Крупность клетки",
  armor: "Клеточная стенка",
  life: "Долголетие",
  mutate: "Мутабельность",
  oxygen: "Дыхательная цепь O₂",
  nutrient: "Транспорт C/N/P",
  osmotic: "Осморегуляция",
  heat: "Термоустойчивость",
  pigment: "Защитный пигмент",
  eps: "Синтез ЭПС",
  reproduction: "Режим размножения",
};

export const LOCUS_GROUP_LABEL: Record<GeneCategory, string> = {
  metabolism: "Питание и обмен",
  transport: "Транспорт веществ",
  motility: "Движение и стая",
  sensing: "Сенсорика",
  phototaxis: "Фототаксис",
  chemotaxis: "Хемотаксис",
  osmoregulation: "Осморегуляция",
  temperature: "Терморегуляция",
  stress: "Ответ на стресс",
  predation: "Хищничество",
  defence: "Защита и токсины",
  reproduction: "Размножение и ресурс",
  growth: "Рост и размер",
  adhesion: "Адгезия",
  eps: "Биоплёнка (ЭПС)",
  pigment: "Пигментация",
};

export type DivisionGateId = "state" | "age" | "energy" | "maturity" | "reserve" | "space";

export type DivisionGate = {
  id: DivisionGateId;
  label: string;
  met: boolean;
  detail: string;
};

export type CellLocusInfo = {
  locus: Locus | "catalase";
  label: string;
  category: GeneCategory;
  groupLabel: string;
  present: boolean;
  allele: number;
  expression: number;
};

export type CellTraitInfo = {
  key: (typeof TRAITS)[number]["key"];
  label: string;
  value: number;
};

export type CellDetails = {
  id: number;
  name: string;
  lineageId: number;
  ancestry: string;
  role: Role;
  roleLabel: string;
  domain: Domain;
  /** Yeast and plasma cells. */
  form?: CellForm;
  /** Parts that the person took out in the section. */
  lost?: readonly string[];
  cuts?: Cuts;
  domainLabel: string;
  hue: number;
  generation: number;
  children: number;
  favored: boolean;
  dormant: boolean;
  attached: boolean;
  quorumOn: boolean;
  physio: PhysioState;
  physioLabel: string;
  behaviors: string[];

  zone: BoundaryZone;
  zoneLabel: string;
  position: {
    xWorld: number;
    yWorld: number;
    zUm: number;
    depthUm: number;
    radialUm: number;
    speed: number;
    neighbors42: number;
  };

  age: number;
  expectedLifespanS: number;
  radiusUm: number;
  biomassPg: number;
  densityKgM3: number;
  energy: number;
  minerals: number;
  upkeep: number;
  migrations: number;

  structuralC: number;
  structuralN: number;
  structuralP: number;
  targetC: number;
  matureFraction: number;
  structuralRatio: number;
  structuralCPercent: number;
  structuralMature: boolean;

  reserveC: number;
  reserveN: number;
  reserveP: number;
  reserveRatio: number;
  reserveCNRatio: number;
  reserveCPRatio: number;

  reproMode: ReproductionMode;
  reproModeLabel: string;
  childReserveRequired: number;
  readyToDivide: boolean;
  divisionGates: DivisionGate[];

  physiology: {
    strategy: StrategyId;
    strategyLabel: string;
    pathway: PathwayId;
    pathwayLabel: string;
    switchLeft: number;
    growth: number;
    limitC: number;
    limitN: number;
    limitP: number;
    limitO2: number;
    limitLight: number;
    liebigMin: number;
    ros: number;
    damage: number;
    memoryO2: number;
    memoryNutrient: number;
    memoryStress: number;
    copperHeld: number;
    growthMult: number;
    drugHold: boolean;
    /** The grazer sleeps because there are too few algae (A083). */
    hungrySleep?: boolean;
  };

  stresses: {
    hypoxia: number;
    osmotic: number;
    heat: number;
    ph: number;
    toxin: number;
    nutrient: number;
    wound: number;
  };

  infection: {
    lysogenic: boolean;
    latent: boolean;
    elapsed: number;
  } | null;

  medium: {
    light: number;
    oxygen: number;
    co2: number;
    doc: number;
    ammonium: number;
    nitrate: number;
    nitrogen: number;
    phosphorus: number;
    solids: number;
    pH: number;
    eps: number;
    glucose: number | null;
    antibiotic: number | null;
    copper: number | null;
    peroxide: number | null;
    hardness: number | null;
    temperatureC: number;
  };

  traits: CellTraitInfo[];
  loci: CellLocusInfo[];
  activeLociCount: number;
  rulesCount: number;
  mobileCount: number;
};

/**
 * Pure read-only cellular readout for the Microscope inspector.
 * Never mutates World, never touches simRng(), never allocates lazy chemical fields,
 * and never triggers `countNear()` / `ensureGenes()`.
 */
export function readCellDetails(world: World, cellId: number | null): CellDetails | null {
  const o = world.find(cellId);
  if (!o) return null;

  const line = world.lineages.get(o.lineage);
  const role = roleOf(o);
  const domain: Domain = o.domain ?? "prokaryote";
  const physio: PhysioState = o.physio ?? "active";
  const phys = o.phys ?? defaultPhys();

  let alive = 0;
  let sameRoleCount = 0;
  let neighbors42 = 0;
  for (const other of world.orgs) {
    if (other.dead) continue;
    alive++;
    if (roleOf(other) === role) sameRoleCount++;
    if (other.id !== o.id) {
      const dx = other.x - o.x;
      const dy = other.y - o.y;
      if (dx * dx + dy * dy <= 42 * 42) neighbors42++;
    }
  }

  const zone = zoneAt(
    o.x,
    o.y,
    o.z,
    CX,
    CY,
    world.geometry.footprintRadiusWorld,
    world.geometry.heightUm,
  );
  const depthUm = Math.max(0, world.geometry.heightUm - o.z);
  const radialUm = Math.hypot(o.x - CX, o.y - CY) * UM_PER_WORLD;

  const targetC = Math.max(1e-12, poolCarbon(o.biomass || 0));
  const matureTargetC = targetC * MATURE_FRACTION;
  const structuralC = Math.max(0, o.structuralC);
  const structuralRatio = Math.max(0, Math.min(1.5, structuralC / targetC));
  const structuralCPercent = structuralRatio * 100;
  const structuralMature = structuralC + 1e-12 >= matureTargetC;

  const reserveC = Math.max(0, o.reduced);
  const reserveN = Math.max(0, o.reducedN);
  const reserveP = Math.max(0, o.reducedP);
  const reserveRatio = reserveReadiness(reserveC, reserveN, reserveP, Math.max(1e-12, structuralC));
  const reserveCNRatio =
    reserveN > 1e-12 ? reserveC / reserveN : reserveC > 1e-12 ? Infinity : 1 / RESERVE_N_PER_C;
  const reserveCPRatio =
    reserveP > 1e-12 ? reserveC / reserveP : reserveC > 1e-12 ? Infinity : 1 / RESERVE_P_PER_C;

  const genes = o.genes;
  const reproMode: ReproductionMode = genes?.mode ?? "flexible";
  const childReserveRequired = reproMode === "fission" ? 0.46 : 0.34;

  // Read-only mirror of reproduction gates in `src/sim/world/reproduction.ts`.
  const eco = world.carryingCapacity();
  const pressure = Math.max(0, (alive - eco * 0.45) / Math.max(40, eco * 0.4));
  const onHost = o.host >= 0;
  const scarce = world.producers < 48 && o.photo >= 0.5;
  const rare = scarce ? 0.55 : 1;
  const latchTax = o.latch > 0.55 ? (onHost ? 0.8 : 1.12) : 1;
  const packed = neighbors42 * (1 + pressure * 0.2);
  const local = onHost ? Math.min(packed, 3) : packed;
  const energyThreshold =
    (24 + o.size * 12 + local * 4.5) * rare * latchTax * (1 + Math.min(pressure, 1.3) * 0.16);
  let room = Math.max(4, (o.latch > 0.55 ? 12 : 7) - pressure * 0.85);
  if (scarce) room += 5;
  if (alive > 80 && sameRoleCount / alive > 0.42) room = Math.max(1.5, room * 0.5);
  const minAge = o.latch > 0.55 ? 6.5 : 5.5;

  const stateIssues: string[] = [];
  if (o.dormant) stateIssues.push("циста");
  if (physio === "persister") stateIssues.push("персистер");
  if (phys.damage > 1) stateIssues.push(`поврежд. ${num(phys.damage, 2)}`);
  if (o.nutrientStress > 0.85) stateIssues.push("стресс питания");

  const divisionGates: DivisionGate[] = [
    {
      id: "state",
      label: "Состояние и целостность",
      met: stateIssues.length === 0,
      detail: stateIssues.length === 0 ? "активна" : stateIssues.join(", "),
    },
    {
      id: "age",
      label: "Возраст клетки",
      met: o.age >= minAge,
      detail: `${num(o.age, 1)} / ${num(minAge, 1)} с`,
    },
    {
      id: "energy",
      label: "Энергия деления",
      met: o.energy >= energyThreshold,
      detail: `${num(o.energy, 1)} / ${num(energyThreshold, 1)}`,
    },
    {
      id: "maturity",
      label: "Созревание тела (A018)",
      met: structuralMature,
      detail: `${num(structuralCPercent, 1)}% / ${(MATURE_FRACTION * 100).toFixed(0)}%`,
    },
    {
      id: "reserve",
      label: "Запас C:N:P на потомка",
      met: reserveRatio + 1e-12 >= childReserveRequired,
      detail: `${(reserveRatio * 100).toFixed(0)}% / ${(childReserveRequired * 100).toFixed(0)}%`,
    },
    {
      id: "space",
      label: "Свободное пространство",
      met: onHost || neighbors42 <= room,
      detail: onHost ? "на хозяине" : `${neighbors42} / ${Math.floor(room)} соседей`,
    },
  ];

  const c = world.chemicals.coords(
    o.x,
    o.y,
    o.z,
    CX,
    CY,
    world.geometry.footprintRadiusWorld,
    world.geometry.heightUm,
  );
  const chem = world.chemicals.sampleAt(c.u, c.v, c.w);
  const glucoseField = world.chemicals.anyField("glucose");
  const antibioticField = world.chemicals.anyField("antibiotic");
  const copperField = world.chemicals.anyField("copper");
  const peroxideField = world.chemicals.anyField("peroxide");
  const hardnessField = world.chemicals.anyField("hardness");

  const loci: CellLocusInfo[] = LOCI.map((locus, i) => {
    const isOn = genes ? present(genes, i) : true;
    return {
      locus,
      label: LOCUS_LABEL[locus],
      category: LOCUS_CATEGORY[locus],
      groupLabel: LOCUS_GROUP_LABEL[LOCUS_CATEGORY[locus]],
      present: isOn,
      allele: genes ? (genes.a[i] ?? 0) : 0,
      expression: genes ? (genes.e[i] ?? 0) : 0,
    };
  });

  // Phase 18 (A027): the optional catalase gene, present only after contact with H₂O₂
  if (genes?.catalase !== undefined) {
    loci.push({ locus: "catalase", label: "Каталаза", category: "stress", groupLabel: LOCUS_GROUP_LABEL.stress, present: true, allele: genes.catalase, expression: 1 });
  }

  const activeLociCount = loci.filter((item) => item.present).length;
  const hungrySleep = sleepsHungry(world, o);
  const expectedLifespanS =
    o.dormant || physio === "persister" ? 48 + o.life * 300 : 20 + o.life * 64;

  return {
    id: o.id,
    name: line?.name ?? "Неизвестный",
    lineageId: o.lineage,
    ancestry: world.ancestryOf(o.lineage),
    role,
    roleLabel: ROLE_LABEL[role],
    domain,
    ...(o.form ? { form: o.form } : {}),
    ...(o.lost ? { lost: o.lost } : {}),
    ...(o.cuts ? { cuts: o.cuts } : {}),
    domainLabel: o.form === "yeast" ? "Эукариот, дрожжи" : o.form === "cleaner" ? "Прокариот, санитар" : o.form === "halo" ? "Архея, галоархея" : o.form && o.form in BLOOD_NAME ? BLOOD_NAME[o.form as keyof typeof BLOOD_NAME][1] : DOMAIN_LABEL[domain],
    hue: o.hue,
    generation: o.generation,
    children: o.children,
    favored: o.favored,
    dormant: o.dormant,
    attached: o.attached,
    quorumOn: o.quorumOn,
    physio,
    physioLabel: PHYSIO_LABEL[physio],
    behaviors: behaviorsOf(o),

    zone,
    zoneLabel: ZONE_LABEL[zone],
    position: {
      xWorld: o.x,
      yWorld: o.y,
      zUm: o.z,
      depthUm,
      radialUm,
      speed: Math.hypot(o.vx, o.vy),
      neighbors42,
    },

    age: o.age,
    expectedLifespanS,
    radiusUm: o.radius * UM_PER_WORLD,
    biomassPg: o.biomass,
    densityKgM3: o.density,
    energy: o.energy,
    minerals: o.minerals,
    upkeep: o.upkeep,
    migrations: o.migrations,

    structuralC,
    structuralN: Math.max(0, o.structuralN),
    structuralP: Math.max(0, o.structuralP),
    targetC,
    matureFraction: MATURE_FRACTION,
    structuralRatio,
    structuralCPercent,
    structuralMature,

    reserveC,
    reserveN,
    reserveP,
    reserveRatio,
    reserveCNRatio,
    reserveCPRatio,

    reproMode,
    reproModeLabel: REPRO_MODE_LABEL[reproMode],
    childReserveRequired,
    readyToDivide: divisionGates.every((gate) => gate.met),
    divisionGates,

    physiology: {
      strategy: phys.mode,
      strategyLabel: STRATEGY_LABEL[phys.mode],
      pathway: phys.pathway,
      pathwayLabel: PATHWAY_LABEL[phys.pathway],
      switchLeft: phys.switchLeft,
      growth: phys.growth,
      limitC: phys.limitC,
      limitN: phys.limitN,
      limitP: phys.limitP,
      limitO2: phys.limitO2,
      limitLight: phys.limitLight,
      liebigMin: Math.min(phys.limitC, phys.limitN, phys.limitP, phys.limitO2, phys.limitLight),
      ros: phys.ros,
      damage: phys.damage,
      memoryO2: phys.memoryO2,
      memoryNutrient: phys.memoryNutrient,
      memoryStress: phys.memoryStress,
      copperHeld: o.cu ?? 0,
      growthMult: o.growthMult ?? 1,
      // the same mark holds a hungry cyst closed; without a drug that slows the cell it is no drug
      drugHold: Boolean(o.drugHold) && !(hungrySleep && (o.growthMult ?? 1) > 0.99),
      ...(hungrySleep ? { hungrySleep } : {}),
    },

    stresses: {
      hypoxia: o.hypoxia,
      osmotic: o.osmoticHurt,
      heat: o.heatHurt,
      ph: o.phHurt,
      toxin: o.toxinStress,
      nutrient: o.nutrientStress,
      wound: o.wound,
    },

    infection:
      o.infection || o.lysogenic
        ? {
            lysogenic: Boolean(o.infection?.lysogenic || o.lysogenic),
            latent: Boolean(o.infection?.genome?.latent),
            elapsed: o.infection?.elapsed ?? 0,
          }
        : null,

    medium: {
      light: lightLevelAt(world, o.x, o.y),
      oxygen: chem.oxygen,
      co2: chem.co2,
      doc: chem.doc,
      ammonium: chem.ammonium,
      nitrate: chem.nitrate,
      nitrogen: chem.nitrogen,
      phosphorus: chem.phosphorus,
      solids: chem.solids,
      pH: chem.pH,
      eps: world.chemicals.eps.sample(c.u, c.v, c.w),
      glucose: glucoseField ? glucoseField.sample(c.u, c.v, c.w) : null,
      antibiotic: antibioticField ? antibioticField.sample(c.u, c.v, c.w) : null,
      copper: copperField ? copperField.sample(c.u, c.v, c.w) : null,
      peroxide: peroxideField ? peroxideField.sample(c.u, c.v, c.w) : null,
      hardness: hardnessField ? hardnessField.sample(c.u, c.v, c.w) : null,
      temperatureC: world.temperature.celsius,
    },

    traits: TRAITS.map((t) => ({ key: t.key, label: t.label, value: o[t.key] })),
    loci,
    activeLociCount,
    rulesCount: genes?.rules.length ?? 0,
    mobileCount: genes?.mobile.length ?? 0,
  };
}
