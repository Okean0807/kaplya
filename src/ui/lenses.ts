import type { FieldView } from "../sim/world/shared.ts";

export type LensView = Extract<FieldView, "ph" | "oxygen" | "copper" | "peroxide" | "antibiotic" | "eps" | "flow">;

export type Lens = {
  id: string;
  /** Layers of this button; repeated taps walk through them, then switch the lens off. */
  views: readonly LensView[];
  hint: string;
  name: (view: string | null) => string;
};

const lens = (id: string, views: readonly LensView[], label: string, hint: string): Lens => ({ id, views, hint, name: () => label });

/** «Рентген капли»: the layers a person looks for first. The full list stays in «Среда → Поля». */
export const LENSES: readonly Lens[] = [
  lens("ph", ["ph"], "pH", "Кислотность по слоям"),
  lens("oxygen", ["oxygen"], "O₂", "Кислород"),
  {
    id: "toxic",
    views: ["copper", "peroxide"],
    hint: "Первое касание: медь, второе: H₂O₂, третье: выключить",
    name: (view) => (view === "copper" ? "Медь" : view === "peroxide" ? "H₂O₂" : "Медь/H₂O₂"),
  },
  lens("antibiotic", ["antibiotic"], "Антибиотик", "Концентрация антибиотика"),
  lens("eps", ["eps"], "EPS", "Слизь биоплёнки"),
  lens("flow", ["flow"], "Потоки Марангони", "Течения воды, в том числе от разницы поверхностного натяжения"),
];

export function lensIsOn(l: Lens, view: string | null): boolean {
  return (l.views as readonly string[]).includes(view ?? "");
}

export function nextLensView(l: Lens, view: string | null): LensView | null {
  const i = (l.views as readonly string[]).indexOf(view ?? "");
  return l.views[i + 1] ?? null;
}
