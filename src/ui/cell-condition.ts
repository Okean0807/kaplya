import type { CellDetails } from "./inspect.ts";

/** The model keeps the energy of a cell at 90 or lower: one full scale for every place that shows it. */
export const ENERGY_FULL = 90;
/** Below these shares of the full scale a cell is starving and exhausted. */
export const STARVING = 0.15;
export const EXHAUSTED = 0.09;
/** A load above this one makes the model call the cell stressed (`stepPhysio`). */
const LOAD = 0.45;

export const energyShare = (energy: number) => Math.min(1, Math.max(0, energy / ENERGY_FULL));

export type Condition = "infected" | "resting" | "damaged" | "poisoned" | "hypoxic" | "salted" | "exhausted" | "starving" | "stressed" | "ready" | "fine";

export type ConditionInput = Pick<CellDetails, "infection" | "physio" | "readyToDivide"> & {
  physiology: { damage: number };
  energy?: number;
  stresses?: Pick<CellDetails["stresses"], "toxin" | "hypoxia" | "osmotic">;
};

/** The most urgent thing about a cell. The card, the section and its drawing all take it from here. */
export function conditionOf(d: ConditionInput): Condition {
  if (d.infection && !d.infection.lysogenic) return "infected";
  if (d.physio !== "active" && d.physio !== "stressed") return "resting";
  if (d.physiology.damage > 1) return "damaged";
  const s = d.stresses;
  if (s && s.toxin > LOAD) return "poisoned";
  if (s && s.hypoxia > LOAD) return "hypoxic";
  if (s && s.osmotic > LOAD) return "salted";
  const energy = d.energy == null ? 1 : energyShare(d.energy);
  if (energy < EXHAUSTED) return "exhausted";
  if (energy < STARVING) return "starving";
  if (d.physio === "stressed") return "stressed";
  return d.readyToDivide ? "ready" : "fine";
}

/** What the section shows of a trouble; the state is from the model, the look of it is conditional. */
/** A salt lover suffers from fresh water, not from salt. */
export const FRESH_FOR_HALO = ["Вода для неё пресная: соли не хватает", "Гипоосмотический стресс: солелюбу не хватает соли"] as const;
export const SYMPTOM_TEXT: Partial<Record<Condition, readonly [plain: string, science: string]>> = {
  infected: ["Внутри собираются вирусы, оболочка натягивается", "Сборка вирионов; форма оболочки условная"],
  damaged: ["Оболочка порвана, рисунок условный", "Разрывы оболочки по уровню повреждения, форма условная"],
  poisoned: ["Мутные пятна: клетку травит яд", "Пятна по уровню токсического стресса, форма условная"],
  hypoxic: ["Не хватает кислорода: энергостанции гаснут", "Гипоксия: митохондрии и дыхательная цепь тускнеют, оттенок условный"],
  salted: ["Соль вытянула воду, тело сжалось", "Сжатие тела (плазмолиз при жёсткой стенке) по осмотическому стрессу"],
  exhausted: ["Сил почти нет: клетка потускнела и замедлилась", "Энергия ниже 9 %: цитоплазма тускнеет, движение замедлено"],
  starving: ["Еды мало: клетка тускнеет, движение вялое", "Энергия ниже 15 %: цитоплазма тускнеет, движение замедлено"],
};
