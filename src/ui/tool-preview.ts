import { PIPETTE_DOSES, rampRgb, substanceOf, type SubstanceId } from "../sim/chemistry/substances.ts";
import { radiusOf, type Genome } from "../sim/world/shared.ts";

export type PipetteDeliveryMode = "spread" | "uniform" | "surface";

export type CursorPreview2D = {
  kind: "pipette" | "seed" | "cross" | "brush";
  x: number;
  y: number;
  radius: number;
  tone: string;
  label?: string;
  sublabel?: string;
  mode?: PipetteDeliveryMode;
  uniformRadius?: number;
  fromX?: number;
  fromY?: number;
  hue?: number;
};

/**
 * Spatial footprint of the pipette truncated Gaussian kernel (`d2 <= 4`, radius 2 cells on `16×16×GRID_NZ`).
 */
export function pipetteDispersionRadiusWorld(footprintRadiusWorld: number, gridNx = 16): number {
  return Math.max(16, (4 * Math.max(40, footprintRadiusWorld)) / Math.max(1, gridNx));
}

export function buildCursorPreview2D(opts: {
  tool: string;
  x: number;
  y: number;
  footprintRadiusWorld: number;
  membraneRadius0: number;
  pipetteId: SubstanceId;
  pipetteDoseIndex: number;
  pipetteMode: PipetteDeliveryMode;
  /** Reagent chosen in the rack; replaces the substance and dose of the simple pipette. */
  reagent?: { label: string; dose: string; tone: string; cells: boolean } | null;
  presetLabel: string;
  presetGene: Pick<Genome, "size" | "hue">;
  mate: { x: number; y: number; name?: string } | null;
}): CursorPreview2D | null {
  const { tool, x, y } = opts;
  if (!Number.isFinite(x) || !Number.isFinite(y) || tool === "watch") return null;

  if (tool === "pipette") {
    const def = substanceOf(opts.pipetteId);
    const dose = PIPETTE_DOSES[opts.pipetteDoseIndex] ?? PIPETTE_DOSES[1] ?? 0.08;
    const rgb = def ? rampRgb(def.display.palette, 0.85) : ([140, 224, 255] as [number, number, number]);
    const tone = opts.reagent?.tone ?? `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    const label = opts.reagent ? `${opts.reagent.label} ${opts.reagent.dose}` : `${def?.formula ?? opts.pipetteId} +${dose}`;
    if (opts.pipetteMode === "surface") {
      return {
        kind: "pipette",
        x,
        y,
        radius: 18,
        uniformRadius: Math.max(40, opts.membraneRadius0),
        tone,
        label,
        sublabel: "на поверхность",
        mode: "surface",
      };
    }
    if (opts.pipetteMode === "uniform") {
      return {
        kind: "pipette",
        x,
        y,
        radius: 18,
        uniformRadius: Math.max(40, opts.membraneRadius0),
        tone,
        label,
        sublabel: "равномерно 3D (uniform: 1)",
        mode: "uniform",
      };
    }
    return {
      kind: "pipette",
      x,
      y,
      radius: pipetteDispersionRadiusWorld(opts.footprintRadiusWorld) * (opts.reagent?.cells ? 1.5 : 1),
      tone,
      label,
      sublabel: "точечно (spread)",
      mode: "spread",
    };
  }

  if (tool === "seed") {
    return {
      kind: "seed",
      x,
      y,
      radius: Math.max(8, radiusOf(opts.presetGene.size) + 4),
      hue: opts.presetGene.hue,
      tone: `hsl(${Math.round(opts.presetGene.hue)} 76% 66%)`,
      label: opts.presetLabel,
      sublabel: "посев",
    };
  }

  if (tool === "cross") {
    return {
      kind: "cross",
      x,
      y,
      radius: 18,
      tone: "#ff8ec7",
      fromX: opts.mate?.x,
      fromY: opts.mate?.y,
      label: "Скрестить",
      sublabel: opts.mate
        ? opts.mate.name
          ? `от ${opts.mate.name}`
          : "выберите вторую клетку"
        : "выберите 1-ю клетку",
    };
  }

  if (tool === "light") {
    return { kind: "brush", x, y, radius: 48, tone: "#ffe49a", label: "Свет" };
  }
  if (tool === "nutrient") {
    return { kind: "brush", x, y, radius: 36, tone: "#c6e35a", label: "Корм" };
  }
  if (tool === "toxin") {
    return { kind: "brush", x, y, radius: 78, tone: "#ff6b4a", label: "Яд" };
  }
  if (tool === "favor") {
    return { kind: "brush", x, y, radius: 22, tone: "#d6f25a", label: "Отбор" };
  }
  return null;
}

export type EscapeAction =
  | "close-shortcuts"
  | "close-drawer"
  | "exit-xray"
  | "exit-microscope"
  | "reset-tool"
  | "clear-selection"
  | "none";

export function resolveEscapeAction(state: {
  shortcutsOpen: boolean;
  activeDrawer: string | null;
  xrayOn?: boolean;
  microscopeOn: boolean;
  tool: string;
  hasMate: boolean;
  hasSelection: boolean;
}): EscapeAction {
  if (state.shortcutsOpen) return "close-shortcuts";
  if (state.activeDrawer != null) return "close-drawer";
  if (state.xrayOn) return "exit-xray";
  if (state.microscopeOn) return "exit-microscope";
  if (state.tool !== "watch") return "reset-tool";
  if (state.hasSelection || state.hasMate) return "clear-selection";
  return "none";
}

export type ShortcutGroup = {
  title: string;
  items: readonly { keys: string; description: string }[];
};

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: "Движение по капле",
    items: [
      { keys: "Колёсико / щипок", description: "Приблизить и отдалить" },
      { keys: "Правая кнопка / Пробел + левая", description: "Сдвинуть каплю с любым инструментом в руке" },
      { keys: "WASD / Стрелки", description: "Плавно двигаться по капле" },
      { keys: "+ / −", description: "Приблизить или отдалить от центра" },
      { keys: "0", description: "Показать всю каплю" },
      { keys: "Двойной клик", description: "Открыть рентген клетки" },
    ],
  },
  {
    title: "Наблюдение",
    items: [
      { keys: "X", description: "Рентген: показать клетку в разрезе; капля при этом живёт дальше" },
      { keys: "M", description: "Включить или выключить микроскоп (2D и 3D)" },
      { keys: "F", description: "Следить за выбранной клеткой или видом" },
      { keys: "Пробел (коротко)", description: "Пауза и продолжение" },
      { keys: "1–6", description: "Скорость времени ×1, ×5, ×10, ×20, ×50, ×100 (ещё раз 1 даёт ×½); мышью: нажмите на «День» вверху" },
    ],
  },
  {
    title: "Меню и инструменты",
    items: [
      { keys: "?", description: "Открыть или закрыть эту справку" },
      { keys: "Esc", description: "Закрыть меню, окно, рентген или микроскоп; убрать инструмент; снять выбор клетки" },
    ],
  },
];
