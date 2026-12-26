/**
 * The only way from the training stand and from the quick actions of the X-ray to the droplet. It calls existing public World functions and nothing else;
 * effects without such a function have no return and stay an illustration.
 */
import { num } from "../ui/num.ts";
import { ChemicalEnvironment } from "../sim/chemistry/environment.ts";
import type { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { reagentById } from "../ui/reagents.ts";
import { pipetteDispersionRadiusWorld } from "../ui/tool-preview.ts";

export type Strength = 0 | 1 | 2;
export const STRENGTH_LABEL = ["Слабо", "Средне", "Сильно"] as const;
export const LAB_LEVEL = [0.25, 0.5, 1] as const;
export const PHAGE_COUNT = [4, 8, 16] as const;
/** UV pulse (A031). Up to dose 2 the pulse breaks DNA and kills nobody by itself; 3 kills a part of the cells (Phase 20A, step 4). */
export const UV_DOSE = [0.3, 1, 3] as const;

export type PointReagent = "peroxide" | "copper" | "antibiotic";
const REAGENT_NAME: Record<PointReagent, string> = { peroxide: "H₂O₂ добавлена", copper: "Cu²⁺ добавлена", antibiotic: "Антибиотик добавлен" };

export type DropReturn =
  | { type: PointReagent; strength: Strength }
  | { type: "uv"; strength: Strength }
  | { type: "phage"; strength: Strength }
  | { type: "virus"; strength: Strength }
  | { type: "mutate" }
  | { type: "feed" }
  | { type: "shed" };

/** Laboratory actions with no public function in the model, and why. */
export const LOCAL_ONLY = {
  txBlock: "Модель считает уровни мРНК, но вещества, которое останавливает чтение ДНК, в капле нет.",
  gene: "Модель не умеет менять один выбранный ген. В капле возможна только случайная мутация.",
  virus: "Кнопка выпускает вирусы бактерий, а это сложная клетка. Её вирусы есть в рентгене и в «Атласе капли».",
} as const;

/** Concentration of a point dose at the cell, drop units: the same three doses as on the reagent rack. */
export function targetAtCell(type: PointReagent, strength: Strength): number {
  return reagentById(type)!.doses[strength];
}

/** Rise at the cell for a mean dose of 1. Measured on an empty scratch grid, so the pipette kernel is not copied. */
export function pointGain(world: World, cellId: number): number {
  const o = world.find(cellId);
  if (!o) return 0;
  const scratch = new ChemicalEnvironment();
  const at = scratch.coords(o.x, o.y, o.z, CX, CY, world.geometry.footprintRadiusWorld, world.geometry.heightUm);
  const probe = 0.01;
  scratch.addSubstance("copper", probe, at.u, at.v, at.w, 1);
  return (scratch.anyField("copper")?.sample(at.u, at.v, at.w) ?? 0) / probe;
}

/** Living cells, except this one, inside the cloud of a point dose. */
export function neighboursOf(world: World, cellId: number): number {
  const o = world.find(cellId);
  if (!o) return 0;
  const reach = pipetteDispersionRadiusWorld(world.geometry.footprintRadiusWorld);
  return world.orgs.filter((x) => !x.dead && x.id !== cellId && Math.hypot(x.x - o.x, x.y - o.y) <= reach).length;
}

/** Null when the return is allowed, otherwise the reason for the user. */
export function returnRefusal(world: World, cellId: number, action: DropReturn, busy: boolean): string | null {
  if (world.mode !== "sandbox" || world.protocolLock) return "Идёт лабораторный протокол: каплю менять нельзя.";
  if (busy) return "Идёт опыт или сценарий: каплю менять нельзя.";
  const o = world.find(cellId);
  if (!o || o.dead) return "Этой клетки в капле уже нет.";
  if (world.selectedId !== cellId) return "В капле выбрана другая клетка.";
  if (action.type === "virus") {
    if (o.form === "yeast") return "У дрожжей прочная стенка: вирусы внутрь не попадают.";
    if (o.domain !== "eukaryote") return "Этот вирус заражает только сложные клетки.";
    if (o.infection) return "Клетка уже заражена.";
  }
  if (action.type === "phage") {
    if (o.domain === "eukaryote") return LOCAL_ONLY.virus;
    if (o.domain === "archaea") return "Бактериофаг заражает только бактерии, а это архея.";
    if (o.infection) return "Клетка уже заражена.";
  }
  return null;
}

export type ReturnResult = { ok: boolean; text: string };

export function applyReturn(world: World, cellId: number, action: DropReturn, busy: boolean): ReturnResult {
  const refusal = returnRefusal(world, cellId, action, busy);
  if (refusal) return { ok: false, text: refusal };
  const o = world.find(cellId)!;
  if (action.type === "feed") {
    world.feedSelected();
    return { ok: true, text: "Клетка в капле накормлена." };
  }
  if (action.type === "shed") {
    world.shedSelected();
    return { ok: true, text: "Клетка в капле выпустила ДНК и везикулы." };
  }
  if (action.type === "mutate") {
    world.mutateSelected();
    return { ok: true, text: "Гены клетки в капле случайно изменились. «Начать заново» покажет новые." };
  }
  if (action.type === "phage") {
    const n = world.releasePhages(PHAGE_COUNT[action.strength], o.x, o.y, 1);
    return n > 0 ? { ok: true, text: `Рядом с клеткой в капле выпущено фагов: ${n}.` } : { ok: false, text: "Капля не приняла фагов." };
  }
  if (action.type === "virus") {
    const n = world.releaseViruses("enveloped", PHAGE_COUNT[action.strength], o.x, o.y, 1);
    return n > 0 ? { ok: true, text: `Рядом с клеткой в капле выпущено вирусов: ${n}.` } : { ok: false, text: "Капля не приняла вирусы." };
  }
  if (action.type === "uv") {
    const dose = UV_DOSE[action.strength];
    const n = world.uvPulse(o.x, o.y, pipetteDispersionRadiusWorld(world.geometry.footprintRadiusWorld), dose);
    return n > 0 ? { ok: true, text: `УФ-вспышка, доза ${dose}. Клеток под лучом: ${n}.` } : { ok: false, text: "Клетка вне луча." };
  }
  const gain = pointGain(world, cellId);
  if (gain <= 0) return { ok: false, text: "Клетка вне зоны пипетки." };
  const target = targetAtCell(action.type, action.strength);
  const booked = world.addSubstance(action.type, (target / gain) * world.geometry.volumeUl, o.x, o.y, o.z);
  if (booked <= 0) return { ok: false, text: "Капля не приняла вещество." };
  return { ok: true, text: `${REAGENT_NAME[action.type]} в каплю: +${num(target, 2)} у клетки.` };
}
