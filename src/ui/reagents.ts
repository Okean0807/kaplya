import { num } from "./num.ts";
import { ABX_IC50 } from "../sim/chemistry/phase11.ts";
import { unitsToGermanDegrees } from "../sim/chemistry/hardness.ts";
import { unitsToMicromolar } from "../sim/chemistry/phase17.ts";
import { PIPETTE_MAX_MEAN, rampRgb, substanceOf, type SubstanceId } from "../sim/chemistry/substances.ts";
import type { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { pipetteDispersionRadiusWorld, type PipetteDeliveryMode } from "./tool-preview.ts";

export type ReagentTab = "food" | "gases" | "stress" | "biology";

export const REAGENT_TABS: readonly { id: ReagentTab; label: string }[] = [
  { id: "food", label: "Питание" },
  { id: "gases", label: "Газы и pH" },
  { id: "stress", label: "Стресс и защита" },
  { id: "biology", label: "Биология" },
];

/** Dose of a substance: mean concentration after mixing, relative units. Dose of life: number of cells or particles. */
export type ReagentKind =
  | { type: "substance"; substance: SubstanceId }
  | { type: "cells"; preset: string }
  | { type: "phage" };

export type Reagent = {
  id: string;
  tab: ReagentTab;
  label: string;
  formula: string;
  /** What will happen, one short sentence. */
  role: string;
  kind: ReagentKind;
  /** Little, normal, shock. */
  doses: readonly [number, number, number];
};

export const DOSE_LABELS = ["Мало", "Норма", "Ударная"] as const;

export const DELIVERY_MODES: readonly { id: PipetteDeliveryMode; label: string }[] = [
  { id: "spread", label: "Точечно пипеткой" },
  { id: "uniform", label: "Равномерно 3D" },
  { id: "surface", label: "Поверхность" },
];

const chem = (
  tab: ReagentTab,
  substance: SubstanceId,
  label: string,
  doses: readonly [number, number, number],
  role: string,
  formula = substanceOf(substance)?.formula ?? substance,
): Reagent => ({ id: substance, tab, label, formula, role, kind: { type: "substance", substance }, doses });

const life = (preset: string, label: string, formula: string, role: string): Reagent => ({
  id: `cells-${preset}`,
  tab: "biology",
  label,
  formula,
  role,
  kind: { type: "cells", preset },
  doses: [3, 8, 20],
});

export const REAGENTS: readonly Reagent[] = [
  chem("food", "glucose", "Глюкоза", [0.05, 0.15, 0.4], "Быстрая еда для гетеротрофов: рост ускорится, кислород пойдёт вниз."),
  chem("food", "doc", "Органика", [0.05, 0.2, 0.6], "Растворённый углерод для разлагателей: дыхание усилится, pH снизится."),
  chem("food", "ammonium", "Аммоний", [0.05, 0.15, 0.5], "Легкодоступный азот. В щелочной воде часть его станет ядовитым NH₃."),
  chem("food", "nitrate", "Нитрат", [0.05, 0.15, 0.5], "Азот про запас: усваивается дороже аммония, зато безопасен при высоком pH."),
  chem("food", "phosphate", "Фосфат", [0.03, 0.1, 0.3], "Снимет нехватку фосфора: на свету возможно цветение."),
  chem("gases", "oxygen", "Кислород", [0.05, 0.15, 0.4], "Дышать станет легче. Избыток уйдёт в воздух через поверхность."),
  chem("gases", "carbonDioxide", "Углекислый газ", [0.05, 0.2, 0.6], "Подкормит водоросли и подкислит воду, пока его не съедят."),
  chem("gases", "acid", "Кислота", [0.1, 0.3, 0.5], "Истратит буфер, затем обрушит pH и усилит токсичность меди.", "H⁺"),
  chem("gases", "base", "Щёлочь", [0.1, 0.3, 0.5], "Свяжет CO₂ в гидрокарбонат и поднимет pH. Без CO₂ водоросли голодают.", "OH⁻"),
  chem("gases", "bicarbonate", "Гидрокарбонат", [0.1, 0.3, 0.8], "Буфер: немного поднимет pH и смягчит удар кислоты.", "HCO₃⁻"),
  chem("stress", "antibiotic", "Антибиотик", [0.02, 0.08, 0.2], "Остановит деление бактерий, часть клеток заснёт персистерами."),
  chem("stress", "copper", "Медь", [0.02, 0.1, 0.3], "Окислительный яд: ударная доза убивает бактерии меньше чем за минуту."),
  chem("stress", "peroxide", "Перекись водорода", [0.05, 0.2, 0.6], "Жжёт клетки со слабой защитой и распадается на воду и O₂."),
  chem("stress", "chelator", "ЭДТА", [0.05, 0.2, 0.4], "Свяжет свободную медь один к одному и снимет отравление.", "ЭДТА"),
  chem("stress", "hardness", "Жёсткость", [0.5, 3, 10], "Прикроет клетки от меди, но займёт ЭДТА: спасение ею пойдёт медленнее.", "Ca²⁺/Mg²⁺"),
  chem("stress", "dissolvedSolids", "Соль", [0.05, 0.15, 0.4], "Осмотический удар: вода потянется из клеток.", "NaCl"),
  {
    id: "phage",
    tab: "biology",
    label: "Фаги",
    formula: "вирусы",
    role: "Найдут подходящий род, размножатся в клетках и разорвут их.",
    kind: { type: "phage" },
    doses: [8, 20, 50],
  },
  life("algae", "Водоросли", "свет + CO₂", "Дадут кислород, съедят CO₂ и поднимут pH."),
  life("school", "Слизеобразователи", "EPS", "Стайные клетки выделяют слизь: она тормозит яды и держит медь."),
  life("hunter", "Хищники", "охота", "Проредят мелких соседей и сами умрут без добычи."),
  life("scavenger", "Сапротрофы", "DOC → CO₂", "Разложат остатки, вернут азот и фосфор в воду."),
  life("cleaner", "Санитары", "ABX → ∅", "Разрушают антибиотик ферментом. В чистой воде растут чуть медленнее."),
  life("halo", "Солелюбы", "K⁺ внутри", "Квадратные клетки крепкого рассола. В пресной воде им плохо, соль им нужна."),
  life("spore", "Спорообразователи", "споры", "Переждут засуху и голод и прорастут позже."),
];

export function reagentById(id: string): Reagent | undefined {
  return REAGENTS.find((r) => r.id === id);
}

export function reagentsOf(tab: ReagentTab): Reagent[] {
  return REAGENTS.filter((r) => r.tab === tab);
}

/** Phages move in the plane of the drop, so a separate surface dose has no meaning for them. */
export function deliveriesOf(reagent: Reagent): readonly PipetteDeliveryMode[] {
  return reagent.kind.type === "phage" ? ["spread", "uniform"] : ["spread", "uniform", "surface"];
}

export type DoseRange = { min: number; max: number; step: number };

/** Slider range. A point dose of a substance is capped by the pipette itself (PIPETTE_MAX_MEAN). */
export function doseRange(reagent: Reagent, mode: PipetteDeliveryMode): DoseRange {
  if (reagent.kind.type !== "substance") return { min: 1, max: reagent.doses[2], step: 1 };
  return mode === "spread" ? { min: 0.002, max: PIPETTE_MAX_MEAN, step: 0.002 } : { min: 0.01, max: reagent.doses[2] * 1.5, step: 0.01 };
}

/** The three preset doses that this delivery can really give. */
export function doseChips(reagent: Reagent, mode: PipetteDeliveryMode): [number, number, number] {
  if (reagent.kind.type === "substance" && mode === "spread") {
    return [PIPETTE_MAX_MEAN * 0.1, PIPETTE_MAX_MEAN * 0.4, PIPETTE_MAX_MEAN];
  }
  return [...reagent.doses];
}

export function clampDose(reagent: Reagent, mode: PipetteDeliveryMode, dose: number): number {
  const { min, max } = doseRange(reagent, mode);
  return Number.isFinite(dose) ? Math.min(max, Math.max(min, dose)) : doseChips(reagent, mode)[1];
}

/** Dose with a real-world unit where the model defines one (A022). Salt and the conditional drug have none. */
export function formatDose(reagent: Reagent, dose: number): string {
  if (reagent.kind.type === "phage") return `${Math.round(dose)} частиц`;
  if (reagent.kind.type === "cells") return `${Math.round(dose)} кл.`;
  const rel = `+${dose < 0.01 ? num(dose, 3) : num(dose, 2)}`;
  if (reagent.id === "dissolvedSolids") return `${rel} отн. ед.`;
  if (reagent.id === "antibiotic") return `${rel} (${num(dose / ABX_IC50, 1)} × IC50)`;
  const um = unitsToMicromolar(dose);
  const unit = reagent.id === "acid" || reagent.id === "base" ? "экв/л" : "M";
  const text = um >= 1000 ? `${num(um / 1000, 2)} м${unit === "M" ? "М" : unit}` : `${um < 10 ? num(um, 1) : um.toFixed(0)} мк${unit === "M" ? "М" : unit}`;
  if (reagent.id === "hardness") return `${rel} ≈ ${text} (${num(unitsToGermanDegrees(dose), 1)} °dH)`;
  return `${rel} ≈ ${text}`;
}

export function reagentTone(reagent: Reagent): string {
  if (reagent.kind.type === "substance") {
    const def = substanceOf(reagent.kind.substance);
    if (def) {
      const [r, g, b] = rampRgb(def.display.palette, 0.85);
      return `rgb(${r}, ${g}, ${b})`;
    }
  }
  if (reagent.kind.type === "cells") return `hsl(${Math.round(speciesByName(reagent.kind.preset)?.hue ?? 150)}, 76%, 66%)`;
  return "rgb(226, 110, 160)";
}

/** Points on a Vogel spiral: even cover of a disc without random numbers. */
export function spiral(n: number, radius: number, x = CX, y = CY): { x: number; y: number }[] {
  return Array.from({ length: Math.max(0, Math.floor(n)) }, (_, i) => {
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const r = radius * Math.sqrt((i + 0.5) / n);
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  });
}

export type DoseTarget = { x: number; y: number; zUm?: number };

/**
 * Gives one reagent to the drop through the public actions of World (the same ones as the pipette and the seeding tool).
 * Returns what was accepted: mean concentration, cells or particles. Zero = nothing happened.
 */
export function applyReagent(world: World, reagent: Reagent, dose: number, mode: PipetteDeliveryMode, at: DoseTarget): number {
  const amount = clampDose(reagent, mode, dose);
  if (mode !== "uniform" && !world.contains(at.x, at.y, 0)) return 0;
  const kind = reagent.kind;
  const volume = Math.max(1e-6, world.geometry.volumeUl);
  if (kind.type === "substance") {
    const units = amount * volume;
    const booked =
      mode === "uniform"
        ? world.addSubstanceUniform(kind.substance, units)
        : mode === "surface"
          ? world.addSubstanceSurface(kind.substance, units)
          : world.addSubstance(kind.substance, units, at.x, at.y, at.zUm);
    return booked / volume;
  }
  const cloud = pipetteDispersionRadiusWorld(world.geometry.footprintRadiusWorld) * 1.5;
  if (kind.type === "phage") {
    return mode === "uniform" ? world.releasePhages(amount, CX, CY) : world.releasePhages(amount, at.x, at.y, cloud * 1.5);
  }
  const gene = speciesByName(kind.preset);
  if (!gene) return 0;
  const before = world.living();
  const spots = mode === "spread" ? spiral(amount, cloud, at.x, at.y) : spiral(amount, world.membraneRadius(0) * 0.82);
  const z = mode === "surface" ? world.geometry.heightUm : undefined;
  for (const p of spots) world.sow(gene, p.x, p.y, z);
  return world.living() - before;
}

export type CocktailStep = { reagent: string; dose: number; mode: PipetteDeliveryMode };

export type Cocktail = {
  id: string;
  label: string;
  role: string;
  /** Read-only look at the drop, then a fixed list of doses. */
  steps: (world: World) => CocktailStep[];
};

const uniform = (reagent: string, dose: number): CocktailStep => ({ reagent, dose, mode: "uniform" });

/** EDTA needed to bind all copper outside the cells, with a 20 % excess. */
export function edtaForCopper(world: World): number {
  const lazy = world.chemicals.lazy;
  const copper = (lazy?.fields.copper?.mean() ?? 0) + (lazy?.copperEps?.mean() ?? 0);
  return Math.min(0.6, Math.max(0.05, copper * 1.2 - (lazy?.fields.chelator?.mean() ?? 0)));
}

export const COCKTAILS: readonly Cocktail[] = [
  {
    id: "broth",
    label: "Питательный бульон",
    role: "Глюкоза, органика, азот и фосфор: бактерии рванут в рост, кислород просядет.",
    steps: () => [uniform("glucose", 0.15), uniform("doc", 0.2), uniform("ammonium", 0.15), uniform("phosphate", 0.08)],
  },
  {
    id: "acid-rain",
    label: "Кислотный дождь",
    role: "Кислота ложится на поверхность и опускается вглубь: буфер кончится, pH упадёт ниже 5.",
    steps: () => [{ reagent: "acid", dose: 0.45, mode: "surface" }],
  },
  {
    id: "edta-rescue",
    label: "Спасение от меди (EDTA)",
    role: "Столько ЭДТА, сколько нужно на всю медь в воде и слизи, и ещё 20 %.",
    steps: (world) => [uniform("chelator", edtaForCopper(world))],
  },
  {
    id: "phage-attack",
    label: "Фаговая атака",
    role: "Полсотни фагов по всей капле: многочисленный род пострадает первым.",
    steps: () => [uniform("phage", 50)],
  },
  {
    id: "algal-bloom",
    label: "Цветение водорослей",
    role: "Водоросли, CO₂, азот и фосфор: на свету вода позеленеет, pH и O₂ вырастут.",
    steps: () => [uniform("phosphate", 0.12), uniform("ammonium", 0.2), uniform("carbonDioxide", 0.3), uniform("cells-algae", 12)],
  },
];

/** Applies a cocktail step by step; returns labels of the parts the drop accepted. */
export function applyCocktail(world: World, cocktail: Cocktail): string[] {
  const done: string[] = [];
  for (const step of cocktail.steps(world)) {
    const reagent = reagentById(step.reagent);
    if (reagent && applyReagent(world, reagent, step.dose, step.mode, { x: CX, y: CY }) > 0) done.push(reagent.label);
  }
  return done;
}
