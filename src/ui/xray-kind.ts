import { BLOOD_NOTE } from "./blood-look.ts";
import type { CellDetails } from "./inspect.ts";

export type CellKind = "rod" | "coccus" | "spirillum" | "cyano" | "parasite" | "scavenger" | "amoeba" | "shelled" | "ciliate" | "diatom" | "alga" | "flagellate" | "stinger" | "archaeon" | "halo" | "yeast" | BloodKind;
/** Plasma cells (PR 22E); a bacterium of the blood is drawn as a rod. */
export type BloodKind = "erythrocyte" | "macrophage" | "neutrophil" | "helper" | "killer" | "bcell" | "blast" | "platelet";
const BLOOD_KINDS: readonly string[] = ["erythrocyte", "macrophage", "neutrophil", "helper", "killer", "bcell", "blast", "platelet"];
export const isBloodKind = (k: string): k is BloodKind => BLOOD_KINDS.includes(k);

export const isHarpoon = (v: (key: "speed" | "size" | "venom") => number): boolean => v("speed") >= 0.85 && v("size") < 0.6 && v("venom") >= 0.24;

/** Which textbook cell stands for a cell of the model. It is the closest one by the way of life; the model has no species. */
export function kindOf(d: Pick<CellDetails, "domain" | "role" | "traits"> & Partial<Pick<CellDetails, "form" | "lost">>): CellKind {
  const v = (key: string) => d.traits.find((t) => t.key === key)?.value ?? 0;
  if (d.form === "halo") return "halo";
  if (d.domain === "archaea") return "archaeon";
  if (d.form === "yeast" || d.form === "candida") return "yeast";
  // a mast cell has no model of its own: the granular neutrophil stands for it
  if (d.form === "mast") return "neutrophil";
  // a plasma cell is a B cell grown into a factory: the model of the B cell stands for it
  if (d.form === "plasmocyte") return "bcell";
  if (d.form && isBloodKind(d.form)) return d.form;
  if (d.domain !== "eukaryote") {
    if (d.role === "latch") return "parasite";
    if (v("photo") >= 0.4) return "cyano";
    if (d.role === "scavenge") return "scavenger";
    // the model has no gene of shape: a quick cell is drawn as a spirillum, a small slow one as a ball
    if (v("speed") >= 0.5) return "spirillum";
    return v("size") < 0.36 ? "coccus" : "rod";
  }
  // a quick small hunter with a little venom fights with its spike
  if (d.role === "hunt" && isHarpoon(v)) return "stinger";
  if (d.role === "hunt") return v("speed") < 0.45 && (v("armor") > 0.35 || d.lost?.includes("wall")) ? "shelled" : "amoeba";
  if (d.role === "filter") return "ciliate";
  if (d.role === "venom") return "stinger";
  if (d.role === "photo") return v("spore") < 0.45 ? "diatom" : "alga";
  return "flagellate";
}

/** Says openly that the look is borrowed from a textbook. */
export const KIND_NOTE: Record<CellKind, readonly [plain: string, science: string]> = {
  erythrocyte: BLOOD_NOTE.erythrocyte,
  macrophage: BLOOD_NOTE.macrophage,
  neutrophil: BLOOD_NOTE.neutrophil,
  helper: BLOOD_NOTE.helper,
  killer: BLOOD_NOTE.killer,
  bcell: BLOOD_NOTE.bcell,
  blast: BLOOD_NOTE.blast,
  platelet: BLOOD_NOTE.platelet,
  rod: ["Нарисована палочкой. Формы бактерий в модели нет", "Образец: палочка. Гена формы в модели нет"],
  coccus: ["Нарисована шариком: она мелкая и медленная", "Образец: кокк (малый размер, низкая скорость). Гена формы в модели нет"],
  spirillum: ["Нарисована волной: она гладкая и быстрая", "Образец: спирилла (высокая скорость). Гена формы в модели нет"],
  cyano: ["Нарисована как цианобактерия: она живёт на свету", "Образец: цианобактерия (ген фотосинтеза от 0,4). Вида в модели нет"],
  parasite: ["Нарисована с крючками: это паразит", "Образец: паразитическая бактерия (роль «крюк»). Вида в модели нет"],
  scavenger: ["Нарисована с толстой стенкой: она ест мёртвое", "Образец: сапротрофная бактерия (роль «падаль»). Вида в модели нет"],
  amoeba: ["Нарисована как амёба: это охотник", "Образец: амёба (роль «охота»). Вида в модели нет"],
  shelled: ["Нарисована как амёба в домике: это охотник в засаде", "Образец: раковинная амёба (охота, низкая скорость). Вида в модели нет"],
  ciliate: ["Нарисована как инфузория: она цедит воду", "Образец: инфузория (роль «фильтрация»). Вида в модели нет"],
  alga: ["Нарисована как круглая зелёная водоросль: она делает споры", "Образец: коккоидная зелёная водоросль (фототроф со спорами). Вида в модели нет"],
  flagellate: ["Нарисована как жгутиконосец: он плавает и глотает еду", "Образец: гетеротрофный жгутиконосец. Вида в модели нет"],
  stinger: ["Нарисована как клетка с ядовитыми капсулами", "Образец: протист с экструсомами (роль «яд»). Вида в модели нет"],
  diatom: ["Нарисована как диатомея. Кремния в модели нет", "Образец: диатомея (фототроф без спор). Кремния в модели нет"],
  archaeon: ["Архея: снаружи похожа на бактерию, а устроена иначе", "Образец: архея с S-слоем. Соль, кислота и жар в модели действуют на неё слабее (A034)"],
  halo: ["Квадратная клетка из крепкого рассола. Пузырьки в ней не поднимают её: плавучесть не считается", "Образец: квадратная галоархея (A085). Газовые везикулы и плавучесть в физике не моделируются"],
  yeast: ["Дрожжи: гриб из одной клетки, растёт почками", "Образец: почкующиеся дрожжи (форма yeast, A035). Спирт модель не считает"],
};
