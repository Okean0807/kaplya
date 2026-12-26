/**
 * 30-second interactive tour (v1.2). Pure data and functions: no DOM, no World access,
 * no randomness. The overlay component only renders what this module describes.
 */

export const TOUR_STORAGE_KEY = "kaplya-tour";
/** Bump to show the tour once more to everybody after a big UI change. */
export const TOUR_VERSION = 2;

export type TourAnchor = "scale" | "dock" | "microscope" | "help";

export type TourStep = {
  id: string;
  title: string;
  body: string;
  /** The same step in a drop of plasma, where the water words do not fit. */
  blood?: string;
  /** Value of the `data-tour` attribute of the element to highlight. */
  anchor: TourAnchor;
};

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "drop",
    title: "Это капля",
    body: "Внутри живут клетки. Коснитесь любой, и появится карточка с энергией и здоровьем. Приблизить: двумя пальцами или колесом мыши. Линейка показывает настоящий размер.",
    anchor: "scale",
  },
  {
    id: "sections",
    title: "Четыре раздела",
    body: "«Вещества»: добавить еду, свет, яды и вирусы. «Капля»: погода, размер, поверхность. «Клетки»: виды, посев, скрещивание. «Опыты»: сценарии, хроника, рекорды.",
    blood: "«Вещества»: лекарства. «Капля»: что в крови сейчас и с какой болезни начать. «Клетки»: кто здесь живёт и атлас. «Опыты»: сценарии, хроника, рекорды.",
    anchor: "dock",
  },
  {
    id: "microscope",
    title: "Слои и микроскоп",
    body: "Эта кнопка раскрашивает воду: видно, где кислород, медь или слизь. Здесь же микроскоп и вид на всю каплю.",
    blood: "Эта кнопка раскрашивает плазму: видно, где она кислее и где больше кислорода. Здесь же микроскоп и вид на всю каплю.",
    anchor: "microscope",
  },
  {
    id: "help",
    title: "Справка и настройки",
    body: "За кнопкой «?» клавиши, плавность и «Научные термины» с формулами и точными единицами. Тур можно пройти снова оттуда.",
    anchor: "help",
  },
];

export const tourBody = (step: TourStep, blood: boolean): string => (blood && step.blood) || step.body;

export type TourStatus = "done" | "skipped";

export type TourRecord = { version: number; status: TourStatus };

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export function parseTourRecord(raw: string | null): TourRecord | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { version, status } = value as Record<string, unknown>;
    if (typeof version !== "number" || !Number.isFinite(version)) return null;
    if (status !== "done" && status !== "skipped") return null;
    return { version, status };
  } catch {
    return null;
  }
}

/** The tour starts on its own only once per version, after the first-run hint is dismissed. */
export function shouldAutoStartTour(storage: StorageLike | null, hintDismissed: boolean): boolean {
  if (!hintDismissed) return false;
  if (!storage) return false;
  let raw: string | null;
  try {
    raw = storage.getItem(TOUR_STORAGE_KEY);
  } catch {
    return false;
  }
  const record = parseTourRecord(raw);
  return record === null || record.version < TOUR_VERSION;
}

export function saveTourRecord(storage: StorageLike | null, status: TourStatus): void {
  if (!storage) return;
  try {
    storage.setItem(TOUR_STORAGE_KEY, JSON.stringify({ version: TOUR_VERSION, status }));
  } catch {
    /* private mode: the tour simply may show again */
  }
}

export function clampStep(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.min(TOUR_STEPS.length - 1, Math.max(0, Math.trunc(index)));
}

export function nextStep(index: number): number | "finish" {
  const i = clampStep(index);
  return i >= TOUR_STEPS.length - 1 ? "finish" : i + 1;
}

export function prevStep(index: number): number {
  return clampStep(clampStep(index) - 1);
}

export function reducedMotionPreferred(
  matchMedia: ((query: string) => { matches: boolean }) | null | undefined,
): boolean {
  if (!matchMedia) return false;
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export type TourRect = { top: number; left: number; width: number; height: number };

/** Highlight frame with padding, kept inside the viewport. */
export function highlightFrame(
  rect: TourRect | null,
  viewport: { width: number; height: number },
  pad = 6,
): TourRect | null {
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  const left = Math.max(0, rect.left - pad);
  const top = Math.max(0, rect.top - pad);
  const right = Math.min(viewport.width, rect.left + rect.width + pad);
  const bottom = Math.min(viewport.height, rect.top + rect.height + pad);
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}
