import type { CellDetails } from "./inspect.ts";

export type CellKind = "cell" | "amoeba" | "shelled" | "ciliate" | "diatom" | "alga" | "flagellate" | "stinger";

/** Which textbook cell stands for a cell of the model. It is the closest one by the way of life; the model has no species. */
export function kindOf(d: Pick<CellDetails, "domain" | "role" | "traits">): CellKind {
  if (d.domain !== "eukaryote") return "cell";
  const v = (key: string) => d.traits.find((t) => t.key === key)?.value ?? 0;
  if (d.role === "hunt") return v("speed") < 0.45 && v("armor") > 0.35 ? "shelled" : "amoeba";
  if (d.role === "filter") return "ciliate";
  if (d.role === "venom") return "stinger";
  if (d.role === "photo") return v("spore") < 0.45 ? "diatom" : "alga";
  return "flagellate";
}

/** Says openly that the look is borrowed from a textbook. */
export const KIND_NOTE: Record<CellKind, readonly [plain: string, science: string]> = {
  cell: ["Форма условная, состояние из модели", "Форма условная, состояние из модели"],
  amoeba: ["Нарисована как амёба: это охотник", "Образец: амёба (роль «охота»). Вида в модели нет"],
  shelled: ["Нарисована как амёба в домике: это охотник в засаде", "Образец: раковинная амёба (охота, низкая скорость). Вида в модели нет"],
  ciliate: ["Нарисована как инфузория: она цедит воду", "Образец: инфузория (роль «фильтрация»). Вида в модели нет"],
  alga: ["Нарисована как круглая зелёная водоросль: она делает споры", "Образец: коккоидная зелёная водоросль (фототроф со спорами). Вида в модели нет"],
  flagellate: ["Нарисована как жгутиконосец: он плавает и глотает еду", "Образец: гетеротрофный жгутиконосец. Вида в модели нет"],
  stinger: ["Нарисована как клетка с ядовитыми капсулами", "Образец: протист с экструсомами (роль «яд»). Вида в модели нет"],
  diatom: ["Нарисована как диатомея. Кремния в модели нет", "Образец: диатомея (фототроф без спор). Кремния в модели нет"],
};
