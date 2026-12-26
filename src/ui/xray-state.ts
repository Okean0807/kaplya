import { num } from "./num.ts";
import { DNA_MAX, repairCapacity } from "../sim/chemistry/phase20.ts";
import { metabolismScale } from "../sim/microbial/dormancy.ts";
import { OXIDATIVE_LETHAL_DAMAGE } from "../sim/chemistry/phase17.ts";
import { readMolecular } from "../sim/world/molecular.ts";
import type { World } from "../sim/world.ts";
import { energyShare } from "./cell-condition.ts";
import type { CellDetails } from "./inspect.ts";

export type MrnaPool = "growth" | "stress" | "repair" | "eps" | "phage";
export const MRNA_POOLS: readonly MrnaPool[] = ["growth", "stress", "repair", "eps", "phage"];

/** Fields of the model that the X-ray shows. Shares are 0..1. */
export type XrayState = {
  /** Unrepaired DNA breaks, 0..DNA_MAX. */
  breaks: number;
  /** Speed of the repair now, share of the fastest one: breaks, energy, the repair allele and activity. */
  repair: number;
  mrna: Record<MrnaPool, number>;
  translation: number;
  energy: number;
  /** Aerobic respiration: oxygen the cell gets; 0 while it uses the other pathway. */
  respiration: number;
  /** Light the cell gets for photosynthesis; null without it. */
  light: number | null;
  ros: number;
  /** Allele of catalase, 0 when the cell has no such gene yet. */
  catalase: number;
  /** Oxidative damage, share of the lethal one. */
  damage: number;
  /** Assembly of the phage, 0..1; 0 without a lytic infection. */
  phage: number;
  prophage: boolean;
  /** Metabolic scale of the resting states. */
  activity: number;
};

/** Troubles of the whole body, shares 0..1; only the drawing follows them. */
export type XrayLoads = {
  /** Reserve for a daughter; empty stores are drawn deflated. */
  reserve: number;
  hypoxia: number;
  /** Salt. */
  osmotic: number;
  toxin: number;
  /** A bite, not the oxidative damage. */
  wound: number;
};

export const ROS_FULL = 1.5;
/** A bite adds about this much to the wound of a cell. */
const WOUND_FULL = 2;

const share = (v: number, full = 1) => Math.min(1, Math.max(0, v / full));

/** Read-only: no random numbers, no lazy field, nothing is written to the cell. */
export function readXrayState(world: World, d: CellDetails): (XrayState & XrayLoads) | null {
  const o = world.find(d.id);
  if (!o || o.dead) return null;
  const m = readMolecular(o);
  const activity = metabolismScale(o.dormant ? "dormant" : o.physio);
  const p = d.physiology;
  const photo = d.traits.find((t) => t.key === "photo")?.value ?? 0;
  return {
    breaks: Math.min(DNA_MAX, Math.max(0, m.dna)),
    repair: (repairCapacity(o.energy, o.mutate, activity) * m.dna) / (2 + m.dna),
    mrna: { growth: share(m.growth), stress: share(m.stress), repair: share(m.repair), eps: share(m.eps), phage: share(m.phage) },
    translation: share(m.translation),
    energy: energyShare(d.energy),
    respiration: p.pathway === "aerobic" ? share(p.limitO2) * activity : 0,
    light: photo >= 0.4 ? share(p.limitLight) : null,
    ros: share(p.ros, ROS_FULL),
    catalase: share(d.loci.find((l) => l.locus === "catalase")?.allele ?? 0),
    damage: share(p.damage, OXIDATIVE_LETHAL_DAMAGE),
    phage: share(m.phage),
    prophage: d.infection?.lysogenic ?? false,
    reserve: share(d.reserveRatio),
    hypoxia: share(d.stresses.hypoxia),
    osmotic: share(d.stresses.osmotic),
    toxin: share(d.stresses.toxin),
    wound: share(d.stresses.wound, WOUND_FULL),
    activity,
  };
}

/** One colour per process, the same in the drawing and in the readings. */
export const XRAY_COLOR = {
  breaks: 0xff3344,
  repair: 0x58ffa0,
  growth: 0xa5ec6c,
  stress: 0xff9a3c,
  mend: 0x4fd1ff,
  eps: 0xdccbff,
  phage: 0xff5fa8,
  protein: 0xf4f0c4,
  energy: 0xffe14d,
  ros: 0xff6a2a,
  damage: 0x8d1f2a,
  catalase: 0x7fc7a0,
  light: 0x7fd650,
  power: 0xd9583f,
} as const;

export type Reading = { id: string; label: string; value: string; share: number; color: number; bad?: boolean };

const pct = (v: number) => `${Math.round(v * 100)} %`;
const level = (v: number) => (v < 0.05 ? "нет" : v < 0.34 ? "мало" : v < 0.67 ? "средне" : "много");

/** Rows of the readings: plain words by default, model terms in the scientific view. */
export function xrayReadings(s: XrayState, science: boolean): { cell: Reading[]; mrna: Reading[] } {
  const t = (plain: string, term: string) => (science ? term : plain);
  const v = (x: number) => (science ? pct(x) : level(x));
  const cell: Reading[] = [
    { id: "breaks", label: t("Поломки ДНК", "Разрывы ДНК"), value: science ? num(s.breaks, 1) : String(Math.round(s.breaks)), share: s.breaks / DNA_MAX, color: XRAY_COLOR.breaks, bad: s.breaks >= 0.5 },
    { id: "repair", label: t("Починка ДНК", "Скорость ремонта ДНК"), value: v(s.repair), share: s.repair, color: XRAY_COLOR.repair },
    { id: "translation", label: t("Сборка белков", "Трансляция"), value: science ? pct(s.translation) : s.translation < 0.05 ? "стоит" : pct(s.translation), share: s.translation, color: XRAY_COLOR.protein, bad: s.translation < 0.35 },
    { id: "energy", label: "Энергия", value: pct(s.energy), share: s.energy, color: XRAY_COLOR.energy, bad: s.energy < 0.12 },
    { id: "respiration", label: t("Дыхание", "Аэробное дыхание"), value: s.respiration === 0 ? t("без кислорода", "альтернативный путь") : pct(s.respiration), share: s.respiration, color: XRAY_COLOR.power },
    { id: "ros", label: t("Окисление", "АФК"), value: science ? num(s.ros * ROS_FULL, 2) : level(s.ros), share: s.ros, color: XRAY_COLOR.ros, bad: s.ros > 0.36 },
    { id: "damage", label: t("Раны клетки", "Окислительное повреждение"), value: pct(s.damage), share: s.damage, color: XRAY_COLOR.damage, bad: s.damage > 0.25 },
  ];
  if (s.light != null) cell.push({ id: "light", label: t("Свет", "Лимит по свету"), value: pct(s.light), share: s.light, color: XRAY_COLOR.light });
  if (s.catalase > 0) cell.push({ id: "catalase", label: t("Защита от перекиси", "Каталаза, аллель"), value: v(s.catalase), share: s.catalase, color: XRAY_COLOR.catalase });
  if (s.phage > 0) cell.push({ id: "phage", label: t("Сборка вирусов", "Сборка фагов"), value: pct(s.phage), share: s.phage, color: XRAY_COLOR.phage, bad: true });
  const names: Record<MrnaPool, [string, string]> = {
    growth: ["Рост", "Рост"],
    stress: ["Защита", "Стресс"],
    repair: ["Починка", "Репарация"],
    eps: ["Слизь", "ЭПС"],
    phage: ["Вирус", "Фаг"],
  };
  const tone: Record<MrnaPool, number> = { growth: XRAY_COLOR.growth, stress: XRAY_COLOR.stress, repair: XRAY_COLOR.mend, eps: XRAY_COLOR.eps, phage: XRAY_COLOR.phage };
  const mrna = MRNA_POOLS.map((id) => ({ id, label: names[id][science ? 1 : 0], value: v(s.mrna[id]), share: s.mrna[id], color: tone[id], bad: id === "phage" && s.mrna.phage > 0 }));
  return { cell, mrna };
}
