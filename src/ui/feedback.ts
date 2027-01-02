import { tr } from "../i18n/lang.ts";
import { LEGAL } from "../legal/config.ts";

/** What the feedback window hands over. It sends nothing by itself: every way out is opened by the person. */
export type FeedbackKind = "bug" | "idea" | "mood";
export const FEEDBACK_KINDS: readonly { id: FeedbackKind; icon: string; name: string; hint: string }[] = [
  { id: "bug", icon: "🐛", name: "Баг", hint: "Что случилось и что ты делал перед этим?" },
  { id: "idea", icon: "💡", name: "Идея", hint: "Чего не хватает в капле?" },
  { id: "mood", icon: "💬", name: "Впечатление", hint: "Что понравилось, а что нет?" },
];
export const MAX_TEXT = 2000;

/** Only what the checkbox names; nothing here tells who the person is. */
export type Tech = { version: string; world: "water" | "blood" | "lake"; mode: "easy" | "science"; view: "2d" | "3d"; width: number; height: number; dpr: number; fps: number | null };

export const techLines = (t: Tech): string[] => [
  `Версия: ${t.version || "неизвестна"}`,
  `Капля: ${t.world === "blood" ? "Кровь" : "Вода"}, режим «${t.mode === "easy" ? "Чайник" : "Наука"}»`,
  `Вид: ${t.view.toUpperCase()}`,
  `Экран: ${Math.round(t.width)}×${Math.round(t.height)}, ×${Math.round(t.dpr * 100) / 100}`,
  `FPS: ${t.fps === null ? "нет данных" : Math.round(t.fps)}`,
];

export type Feedback = { kind: FeedbackKind; text: string; tech: Tech | null };

const nameOf = (kind: FeedbackKind) => FEEDBACK_KINDS.find((k) => k.id === kind)!.name;
export const subjectOf = (kind: FeedbackKind): string => `Kaplya Feedback – ${tr(nameOf(kind))}`;
export const bodyOf = (f: Feedback): string => [f.text.trim(), ...(f.tech ? ["", "---", ...techLines(f.tech).map(tr)] : [])].join("\n");
/** For the clipboard: a messenger has no subject line. */
export const copyOf = (f: Feedback): string => `${subjectOf(f.kind)}\n\n${bodyOf(f)}`;

/** Mail programs expect the line ends of a letter. */
export const mailUrl = (f: Feedback): string => `mailto:${LEGAL.email}?subject=${encodeURIComponent(subjectOf(f.kind))}&body=${encodeURIComponent(bodyOf(f).replace(/\n/g, "\r\n"))}`;

/** GitHub refuses addresses longer than about 8 kB, and a Russian letter takes six characters of one. */
const MOST_URL = 7000;
const CUT = "\n\n…(текст обрезан)";

export function githubUrl(f: Feedback): { url: string; cut: boolean } {
  const build = (body: string) => `${LEGAL.githubRepoUrl}/issues/new?title=${encodeURIComponent(subjectOf(f.kind))}&body=${encodeURIComponent(body)}`;
  const whole = build(bodyOf(f));
  if (whole.length <= MOST_URL) return { url: whole, cut: false };
  // letter by letter, so that an emoji is never split
  const letters = [...f.text.trim()];
  const at = (n: number) => build(bodyOf({ ...f, text: letters.slice(0, n).join("") + tr(CUT) }));
  let low = 0;
  let high = letters.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (at(mid).length <= MOST_URL) low = mid;
    else high = mid - 1;
  }
  return { url: at(low), cut: true };
}

/** A plain click opens the window over the drop; with a key held, or with the middle button, the browser opens a tab. */
export const opensHere = (e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
