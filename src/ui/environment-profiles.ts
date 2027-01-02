import { fillLake, LAKE_BRINE } from "./lake.ts";
import { geometryFromRadiusScale } from "../sim/physics/droplet.ts";
import {
  SUBSTRATES,
  substrateOf,
  type SubstrateId,
  type SurfaceProperties,
} from "../sim/physics/surface.ts";
import type { LabControls, LabPopulation } from "../sim/lab/controls.ts";
import { DROP_RADIUS_MAX, VOL_MIN, type SeasonId, type WeatherId } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";

export type PondSubmode = "open" | "closed";

export type EnvironmentProfileId =
  "glass-slide" | "leaf-dew" | "stone-puddle" | "plastic-bead" | "brackish-biofilm" | "salt-lake" | "pond" | "plasma";

export type FluxConfig = {
  gasExchange: boolean;
  rainInput: number;
  dustInput: number;
  nutrientInput: number;
  organismInput: number;
};

export type SubstrateVisualPalette = {
  canvasBg: string;
  canvasRim: string;
  slideColor: number;
  slideRoughness: number;
  slideMetalness: number;
  slideOpacity: number;
  gridTint: string;
  causticStrength: number;
};

export type SubstrateProfile = {
  id: SubstrateId;
  label: string;
  shortLabel: string;
  note: string;
  contactAngleDeg: number;
  physics: SurfaceProperties;
  visual: SubstrateVisualPalette;
};

export type EnvironmentProfile = {
  id: EnvironmentProfileId;
  /** The salt lake: its own brine, calm sky and crystals. */
  lake?: boolean;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  substrate: SubstrateId;
  volumeUl: number;
  temperatureC: number;
  light: number;
  orbit: boolean;
  exposure: number;
  season: SeasonId;
  weather: WeatherId;
  salt: number;
  organic: number;
  mineral: number;
  nitrogen: number;
  phosphorus: number;
  eps: number;
  oxygen: number;
  co2: number;
  airflow: number;
  incline: number;
  birthCap: number;
  holdVolume: boolean;
  supportsPondSubmode: boolean;
  defaultPondSubmode?: PondSubmode;
  flux: FluxConfig;
  populations: readonly LabPopulation[];
  recommendedCamera3D: "top" | "iso" | "side";
  /** The closed plasma drop of the «Капля крови» mode: it has no water community and no weather. */
  blood?: true;
};

export type ApplySubstrateResult = {
  substrate: SubstrateId;
  contactAngleDeg: number;
  volumeUl: number;
  clamped: boolean;
};

export type ApplyEnvironmentProfileOptions = {
  resetCommunity?: boolean;
  pondSubmode?: PondSubmode;
};

export type ApplyEnvironmentProfileResult = {
  profileId: EnvironmentProfileId;
  substrate: SubstrateId;
  contactAngleDeg: number;
  volumeUl: number;
  pondSubmode?: PondSubmode;
  resetCommunity: boolean;
  volumeHeld: boolean;
};

export const SUBSTRATE_ORDER: readonly SubstrateId[] = [
  "glass",
  "plastic",
  "metal",
  "mineral",
  "organic",
  "biofilm",
];

function makeSubstrateProfile(
  id: SubstrateId,
  meta: Omit<SubstrateProfile, "id" | "contactAngleDeg" | "physics">,
): SubstrateProfile {
  const physics = SUBSTRATES[id] ?? substrateOf(id);
  return {
    id,
    ...meta,
    contactAngleDeg: (physics.contactAngle * 180) / Math.PI,
    physics,
  };
}

export const SUBSTRATE_PROFILES: Record<SubstrateId, SubstrateProfile> = {
  glass: makeSubstrateProfile("glass", {
    label: "Предметное стекло",
    shortLabel: "Стекло",
    note: "умеренное смачивание (68°), базовый мениск и ровное дно",
    visual: {
      canvasBg: "#091722",
      canvasRim: "#7dd3fc",
      slideColor: 0x1b3a4a,
      slideRoughness: 0.25,
      slideMetalness: 0.0,
      slideOpacity: 0.55,
      gridTint: "#7dd3fc",
      causticStrength: 1.0,
    },
  }),
  plastic: makeSubstrateProfile("plastic", {
    label: "Гидрофобный пластик",
    shortLabel: "Пластик",
    note: "высокий купол (98°), слабая адгезия клеток ко дну",
    visual: {
      canvasBg: "#0d1626",
      canvasRim: "#a5b4fc",
      slideColor: 0x2a3346,
      slideRoughness: 0.18,
      slideMetalness: 0.04,
      slideOpacity: 0.68,
      gridTint: "#a5b4fc",
      causticStrength: 0.85,
    },
  }),
  metal: makeSubstrateProfile("metal", {
    label: "Металлическая пластина",
    shortLabel: "Металл",
    note: "крутой край (78°), плотная твёрдая поверхность",
    visual: {
      canvasBg: "#121a24",
      canvasRim: "#cbd5e1",
      slideColor: 0x475569,
      slideRoughness: 0.34,
      slideMetalness: 0.65,
      slideOpacity: 0.85,
      gridTint: "#cbd5e1",
      causticStrength: 0.72,
    },
  }),
  mineral: makeSubstrateProfile("mineral", {
    label: "Минеральный камень",
    shortLabel: "Камень",
    note: "шероховатая подложка (62°), заметное осаждение на дне",
    visual: {
      canvasBg: "#12171b",
      canvasRim: "#d6c59c",
      slideColor: 0x3b3832,
      slideRoughness: 0.82,
      slideMetalness: 0.02,
      slideOpacity: 0.88,
      gridTint: "#d6c59c",
      causticStrength: 0.6,
    },
  }),
  organic: makeSubstrateProfile("organic", {
    label: "Поверхность листа",
    shortLabel: "Лист",
    note: "сильное смачивание (48°), широкая плоская капля",
    visual: {
      canvasBg: "#0b1a14",
      canvasRim: "#86efac",
      slideColor: 0x1e3f2b,
      slideRoughness: 0.58,
      slideMetalness: 0.0,
      slideOpacity: 0.82,
      gridTint: "#86efac",
      causticStrength: 0.75,
    },
  }),
  biofilm: makeSubstrateProfile("biofilm", {
    label: "Биоплёнка / ил",
    shortLabel: "Биоплёнка",
    note: "максимальная адгезия (40°), распластанный придонный слой",
    visual: {
      canvasBg: "#131710",
      canvasRim: "#bef264",
      slideColor: 0x353b22,
      slideRoughness: 0.74,
      slideMetalness: 0.0,
      slideOpacity: 0.86,
      gridTint: "#bef264",
      causticStrength: 0.45,
    },
  }),
};

export const ENVIRONMENT_PROFILES: readonly EnvironmentProfile[] = [
  {
    id: "glass-slide",
    label: "Предметное стекло",
    shortLabel: "Стекло",
    tagline: "Стандартная капля 0,59 мкл под микроскопом",
    description:
      "Классическая открытая капля на стекле (68°): базовые течения, смена погоды и естественное дыхание воздуха.",
    substrate: "glass",
    volumeUl: 0.59,
    temperatureC: 20,
    light: 1.0,
    orbit: true,
    exposure: 0.72,
    season: "spring",
    weather: "clear",
    salt: 0.18,
    organic: 0.24,
    mineral: 0.42,
    nitrogen: 0.36,
    phosphorus: 0.32,
    eps: 0.01,
    oxygen: 0.72,
    co2: 0.35,
    airflow: 0,
    incline: 0,
    birthCap: 520,
    holdVolume: false,
    supportsPondSubmode: false,
    flux: { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 },
    populations: [
      { preset: "algae", count: 14 },
      { preset: "spore", count: 4 },
      { preset: "grazer", count: 5 },
      { preset: "school", count: 6 },
      { preset: "filter", count: 5 },
      { preset: "sip", count: 3 },
      { preset: "symbiont", count: 3 },
      { preset: "scavenger", count: 3 },
      { preset: "jelly", count: 3 },
      { preset: "parasite", count: 2 },
    ],
    recommendedCamera3D: "top",
  },
  {
    id: "leaf-dew",
    label: "Роса на листе",
    shortLabel: "Роса",
    tagline: "Пресная капля 1,2 мкл с мягким смачиванием",
    description:
      "Органическая подложка (48°) на уклоне: много фотосинтетиков, мало соли и лёгкий ток воздуха над листом.",
    substrate: "organic",
    volumeUl: 1.2,
    temperatureC: 18,
    light: 1.15,
    orbit: true,
    exposure: 0.65,
    season: "spring",
    weather: "clear",
    salt: 0.08,
    organic: 0.32,
    mineral: 0.34,
    nitrogen: 0.34,
    phosphorus: 0.3,
    eps: 0.02,
    oxygen: 0.8,
    co2: 0.38,
    airflow: 0.15,
    incline: 0.04,
    birthCap: 520,
    // the refill of the sky aims at a much smaller drop: with it 1.2 µL ran off within seconds and the salt stayed
    holdVolume: true,
    supportsPondSubmode: false,
    flux: { gasExchange: true, rainInput: 0, dustInput: 1, nutrientInput: 1, organismInput: 1 },
    populations: [
      { preset: "algae", count: 18 },
      { preset: "spore", count: 6 },
      { preset: "grazer", count: 6 },
      { preset: "school", count: 6 },
      { preset: "filter", count: 4 },
      { preset: "sip", count: 4 },
      { preset: "symbiont", count: 4 },
      { preset: "scavenger", count: 4 },
    ],
    recommendedCamera3D: "iso",
  },
  {
    id: "stone-puddle",
    label: "Дождевая лужа на камне",
    shortLabel: "Лужа",
    tagline: "Богатая минералами вода 6,0 мкл на камне",
    description:
      "Шероховатая минеральная подложка (62°): выраженное осаждение, высокий приток солей и плотная трофическая сеть.",
    substrate: "mineral",
    volumeUl: 6.0,
    temperatureC: 17,
    light: 0.92,
    orbit: true,
    exposure: 0.85,
    season: "autumn",
    weather: "rain",
    salt: 0.12,
    organic: 0.28,
    mineral: 0.68,
    nitrogen: 0.48,
    phosphorus: 0.45,
    eps: 0.02,
    oxygen: 0.82,
    co2: 0.36,
    airflow: 0.25,
    incline: 0,
    birthCap: 520,
    holdVolume: true,
    supportsPondSubmode: false,
    flux: { gasExchange: true, rainInput: 0, dustInput: 1, nutrientInput: 1, organismInput: 1 },
    populations: [
      { preset: "algae", count: 16 },
      { preset: "spore", count: 5 },
      { preset: "grazer", count: 7 },
      { preset: "school", count: 8 },
      { preset: "filter", count: 7 },
      { preset: "scavenger", count: 6 },
      { preset: "hunter", count: 3 },
      { preset: "ambush", count: 2 },
      { preset: "symbiont", count: 3 },
    ],
    recommendedCamera3D: "iso",
  },
  {
    id: "plastic-bead",
    label: "Капля на пластике",
    shortLabel: "Пластик",
    tagline: "Высокая сферическая капля 0,8 мкл (98°)",
    description:
      "Гидрофобная подложка формирует высокий купол со слабым сцеплением со дном — удобно смотреть вертикальный 3D-профиль.",
    substrate: "plastic",
    volumeUl: 0.8,
    temperatureC: 22,
    light: 1.05,
    orbit: true,
    exposure: 0.55,
    season: "summer",
    weather: "clear",
    salt: 0.22,
    organic: 0.2,
    mineral: 0.32,
    nitrogen: 0.3,
    phosphorus: 0.28,
    eps: 0.01,
    oxygen: 0.7,
    co2: 0.34,
    airflow: 0.1,
    incline: 0,
    birthCap: 520,
    holdVolume: false,
    supportsPondSubmode: false,
    flux: { gasExchange: true, rainInput: 1, dustInput: 1, nutrientInput: 1, organismInput: 1 },
    populations: [
      { preset: "algae", count: 12 },
      { preset: "spore", count: 4 },
      { preset: "grazer", count: 5 },
      { preset: "filter", count: 6 },
      { preset: "school", count: 6 },
      { preset: "scavenger", count: 4 },
      { preset: "hunter", count: 2 },
      { preset: "jelly", count: 3 },
    ],
    recommendedCamera3D: "side",
  },
  {
    id: "brackish-biofilm",
    label: "Солоноватый ил / биоплёнка",
    shortLabel: "Ил / EPS",
    tagline: "Густая матрица EPS на адгезивном дне 2,5 мкл",
    description:
      "Среда со стартовым EPS (0.14), повышенной солёностью и богатым DOC: преобладают падальщики, сита, осмотрофы и придонные засады.",
    substrate: "biofilm",
    volumeUl: 2.5,
    temperatureC: 23,
    light: 0.85,
    orbit: true,
    exposure: 0.5,
    season: "summer",
    weather: "bloom",
    salt: 0.48,
    organic: 0.52,
    mineral: 0.58,
    nitrogen: 0.52,
    phosphorus: 0.48,
    eps: 0.14,
    oxygen: 0.58,
    co2: 0.44,
    airflow: 0,
    incline: 0,
    birthCap: 520,
    holdVolume: true,
    supportsPondSubmode: false,
    flux: { gasExchange: true, rainInput: 0, dustInput: 0, nutrientInput: 1, organismInput: 0 },
    populations: [
      { preset: "algae", count: 12 },
      { preset: "spore", count: 6 },
      { preset: "scavenger", count: 10 },
      { preset: "sip", count: 6 },
      { preset: "symbiont", count: 6 },
      { preset: "filter", count: 6 },
      { preset: "grazer", count: 5 },
      { preset: "parasite", count: 3 },
      { preset: "ambush", count: 2 },
    ],
    recommendedCamera3D: "iso",
  },
  {
    id: "salt-lake",
    lake: true,
    label: "Солёное озеро",
    shortLabel: "Озеро",
    tagline: "Крепкий рассол и розовые квадратики",
    description:
      "Рассол, который не выдерживает почти никто: квадратные солелюбы, немного водорослей и кристаллы соли. Погода спокойная, дождь разбавляет по кнопке.",
    substrate: "biofilm",
    volumeUl: 2.5,
    temperatureC: 23,
    light: 0.85,
    orbit: true,
    exposure: 0.5,
    season: "summer",
    weather: "clear",
    salt: LAKE_BRINE,
    organic: 0.52,
    mineral: 0.58,
    nitrogen: 0.52,
    phosphorus: 0.48,
    eps: 0.14,
    oxygen: 0.58,
    co2: 0.44,
    airflow: 0,
    incline: 0,
    birthCap: 520,
    holdVolume: true,
    supportsPondSubmode: false,
    flux: { gasExchange: true, rainInput: 0, dustInput: 0, nutrientInput: 1, organismInput: 0 },
    populations: [
      { preset: "halo", count: 24 },
      { preset: "algae", count: 6 },
    ],
    recommendedCamera3D: "iso",
  },
  {
    id: "pond",
    label: "Микроаквариум / Пруд",
    shortLabel: "Пруд",
    tagline: "Большой стабильный объём 15 мкл со всеми трофическими ролями",
    description:
      "Долгоживущая просторная среда на минеральной подложке со стабильным объёмом (без усадки/перелива дождём) и атмосферным газообменом O₂/CO₂.",
    substrate: "mineral",
    volumeUl: 15.0,
    temperatureC: 21,
    light: 1.0,
    orbit: true,
    exposure: 0.35,
    season: "spring",
    weather: "clear",
    salt: 0.14,
    organic: 0.38,
    mineral: 0.56,
    nitrogen: 0.48,
    phosphorus: 0.44,
    eps: 0.03,
    oxygen: 0.82,
    co2: 0.36,
    airflow: 0,
    incline: 0,
    birthCap: 620,
    holdVolume: true,
    supportsPondSubmode: true,
    defaultPondSubmode: "open",
    flux: { gasExchange: true, rainInput: 0, dustInput: 0, nutrientInput: 1, organismInput: 0 },
    populations: [
      { preset: "algae", count: 22 },
      { preset: "spore", count: 6 },
      { preset: "filter", count: 10 },
      { preset: "grazer", count: 10 },
      { preset: "school", count: 10 },
      { preset: "scavenger", count: 8 },
      { preset: "symbiont", count: 6 },
      { preset: "sip", count: 4 },
      { preset: "hunter", count: 4 },
      { preset: "ambush", count: 3 },
      { preset: "jelly", count: 3 },
    ],
    recommendedCamera3D: "iso",
  },
  {
    id: "plasma",
    label: "Плазма крови",
    shortLabel: "Кровь",
    tagline: "Закрытая капля плазмы 37 °C с клетками крови",
    description:
      "Учебная модель крови: эритроциты, макрофаги, нейтрофилы и лимфоциты в замкнутой капле без костного мозга. Не медицинский совет.",
    substrate: "glass",
    volumeUl: 0.59,
    temperatureC: 37,
    light: 0,
    orbit: false,
    exposure: 0,
    season: "summer",
    weather: "clear",
    salt: 0.3,
    organic: 0,
    mineral: 0,
    nitrogen: 0,
    phosphorus: 0,
    eps: 0,
    oxygen: 0.7,
    co2: 0.3,
    airflow: 0,
    incline: 0,
    birthCap: 520,
    holdVolume: true,
    supportsPondSubmode: false,
    flux: { gasExchange: false, rainInput: 0, dustInput: 0, nutrientInput: 0, organismInput: 0 },
    populations: [],
    recommendedCamera3D: "iso",
    blood: true,
  },
];

const ENVIRONMENT_PROFILE_BY_ID = new Map<EnvironmentProfileId, EnvironmentProfile>(
  ENVIRONMENT_PROFILES.map((profile) => [profile.id, profile]),
);

export function substrateProfileOf(id: SubstrateId): SubstrateProfile {
  return SUBSTRATE_PROFILES[id] ?? SUBSTRATE_PROFILES.glass;
}

export function substrateContactAngleDeg(id: SubstrateId): number {
  return (substrateOf(id).contactAngle * 180) / Math.PI;
}

export function substrateVolumeBoundsUl(id: SubstrateId): {
  minUl: number;
  maxUl: number;
} {
  const angle = substrateOf(id).contactAngle;
  return {
    minUl: geometryFromRadiusScale(VOL_MIN, angle).volumeUl,
    maxUl: geometryFromRadiusScale(DROP_RADIUS_MAX, angle).volumeUl,
  };
}

export function describeSubstratePhysics(id: SubstrateId): {
  contactAngleDeg: number;
  adhesion: number;
  roughness: number;
  hydrophobicity: number;
  wettability: number;
} {
  const s = substrateOf(id);
  return {
    contactAngleDeg: (s.contactAngle * 180) / Math.PI,
    adhesion: s.adhesion,
    roughness: s.roughness,
    hydrophobicity: s.hydrophobicity,
    wettability: s.wettability,
  };
}

export function environmentProfileOf(id: EnvironmentProfileId): EnvironmentProfile {
  return ENVIRONMENT_PROFILE_BY_ID.get(id) ?? ENVIRONMENT_PROFILES[0]!;
}

export function resolveProfileFlux(
  profile: EnvironmentProfile,
  pondSubmode?: PondSubmode,
): FluxConfig {
  if (!profile.supportsPondSubmode) return { ...profile.flux };
  const mode = pondSubmode ?? profile.defaultPondSubmode ?? "open";
  return {
    gasExchange: true,
    rainInput: 0,
    dustInput: 0,
    nutrientInput: mode === "open" ? 1 : 0,
    organismInput: 0,
  };
}

export function buildProfileLabControls(
  profile: EnvironmentProfile,
  resetCommunity: boolean,
): LabControls {
  const base: LabControls = {
    substrate: profile.substrate,
    contactAngleDeg: substrateContactAngleDeg(profile.substrate),
    volumeUl: profile.volumeUl,
    temperatureC: profile.temperatureC,
    light: profile.light,
    orbit: profile.orbit,
    airflow: profile.airflow,
    incline: profile.incline,
    birthCap: profile.birthCap,
    book: resetCommunity,
  };
  if (!resetCommunity) return base;
  return {
    ...base,
    salt: profile.salt,
    organic: profile.organic,
    mineral: profile.mineral,
    nitrogen: profile.nitrogen,
    phosphorus: profile.phosphorus,
    eps: profile.eps,
    oxygen: profile.oxygen,
    co2: profile.co2,
    populations: profile.populations.map((pop) => ({ ...pop })),
  };
}

export function setVolumeHold(world: World, hold: boolean): void {
  if (hold) {
    world.dryLock = false;
    world.labEvaporate = false;
    world.flux.rainInput = 0;
  } else {
    world.flux.rainInput = world.exchange === "open" ? 1 : 0;
  }
}

export function isVolumeHeld(world: Pick<World, "flux" | "dryLock" | "labEvaporate">): boolean {
  return world.flux.rainInput <= 0 && !world.dryLock && !world.labEvaporate;
}

export function detectPondSubmode(world: Pick<World, "flux">): PondSubmode {
  return world.flux.nutrientInput > 0 ? "open" : "closed";
}

export function applySubstrate(world: World, substrateId: SubstrateId): ApplySubstrateResult {
  const contactAngleDeg = substrateContactAngleDeg(substrateId);
  const requestedUl = world.droplet.volumeUl;
  world.applyLabControls({
    substrate: substrateId,
    contactAngleDeg,
    volumeUl: requestedUl,
    book: false,
  });
  const actualUl = world.droplet.volumeUl;
  return {
    substrate: world.substrate,
    contactAngleDeg: (world.droplet.contactAngle * 180) / Math.PI,
    volumeUl: actualUl,
    clamped: Math.abs(actualUl - requestedUl) / Math.max(1e-6, requestedUl) > 1e-4,
  };
}

export function applyEnvironmentProfile(
  world: World,
  profileId: EnvironmentProfileId,
  options: ApplyEnvironmentProfileOptions = {},
): ApplyEnvironmentProfileResult {
  const profile = environmentProfileOf(profileId);
  // Blood cells cannot live in pond water, and pond cells cannot live in plasma: crossing over always starts anew.
  const leavingBlood = world.blood !== null && !profile.blood;
  if (profile.blood) {
    startBlood(world, "healthy");
    return {
      profileId: profile.id,
      substrate: world.substrate,
      contactAngleDeg: (world.droplet.contactAngle * 180) / Math.PI,
      volumeUl: world.droplet.volumeUl,
      resetCommunity: true,
      volumeHeld: isVolumeHeld(world),
    };
  }
  // a lake and a pond do not share their water either, nor the crystals and the oil
  const newWater = leavingBlood || (profile.lake === true) !== (world.brine !== null);
  if (newWater) world.genesis();
  const resetCommunity = newWater || (options.resetCommunity ?? true);
  const pondSubmode = profile.supportsPondSubmode
    ? (options.pondSubmode ?? profile.defaultPondSubmode ?? "open")
    : undefined;
  const flux = resolveProfileFlux(profile, pondSubmode);

  world.mode = "sandbox";
  world.exchange = "open";
  world.protocolLock = false;
  world.experimentHold = false;
  world.simulationAssist = !(profile.supportsPondSubmode && pondSubmode === "closed");
  world.dryLock = false;
  world.evapBoost = 1;
  world.labEvaporate = false;
  world.labHumidity = null;
  world.flood = 0;
  world.snowBank = 0;
  world.season = profile.season;
  world.weather = profile.weather;

  world.applyLabControls(buildProfileLabControls(profile, resetCommunity));
  if (resetCommunity && !profile.blood) world.mixAges();

  world.exposure =
    profile.supportsPondSubmode && pondSubmode === "closed" ? 0.08 : profile.exposure;
  world.flux = { ...flux };
  world.skyHold = { light: 0, temp: 0, chem: 0, vol: 0 };
  if (profile.lake && resetCommunity) fillLake(world);

  return {
    profileId: profile.id,
    substrate: world.substrate,
    contactAngleDeg: (world.droplet.contactAngle * 180) / Math.PI,
    volumeUl: world.droplet.volumeUl,
    pondSubmode,
    resetCommunity,
    volumeHeld: isVolumeHeld(world),
  };
}
