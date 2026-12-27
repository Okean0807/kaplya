import { makeTranslator, type Dictionary, type Translator } from "./translate.ts";

export type Lang = "ru" | "en" | "de";
export const LANGS: readonly Lang[] = ["ru", "en", "de"];
/** A key of its own: the save of the drop is another key and is never touched. */
export const LANG_KEY = "kaplya-lang";

const isLang = (v: unknown): v is Lang => v === "ru" || v === "en" || v === "de";

/** The first language of the browser that the game speaks, else English. */
export function detectLang(wanted: readonly string[]): Lang {
  for (const tag of wanted) {
    const short = tag.toLowerCase().split("-")[0];
    if (isLang(short)) return short;
  }
  return "en";
}

export function firstLang(storage: Pick<Storage, "getItem"> | null, wanted: readonly string[]): Lang {
  let kept: string | null = null;
  try {
    kept = storage?.getItem(LANG_KEY) ?? null;
  } catch {
    // a browser that refuses the storage gets its own language
  }
  return isLang(kept) ? kept : detectLang(wanted);
}

/** The same choice before React starts: the page made on the server is Russian and would flash. */
export const EARLY_SCRIPT = `(function(){var d=document.documentElement,l=null;try{l=localStorage.getItem("${LANG_KEY}")}catch(e){}if(l!=="ru"&&l!=="en"&&l!=="de"){l="en";var a=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||""];for(var i=0;i<a.length;i++){var s=a[i].toLowerCase().split("-")[0];if(s==="ru"||s==="en"||s==="de"){l=s;break}}}if(l!=="ru"){d.lang=l;d.setAttribute("data-lang-wait","");setTimeout(function(){d.removeAttribute("data-lang-wait")},4000)}})()`;

export const TITLE: Record<Lang, string> = {
  ru: "Капля (Kaplya) — живая песочница микромира",
  en: "Kaplya: a living micro-world sandbox",
  de: "Kaplya: lebendiger Mikrokosmos zum Spielen",
};

let lang: Lang = "ru";
let translate: Translator | null = null;
let turn = 0;
const listeners = new Set<() => void>();
const ready: Partial<Record<Lang, Translator>> = {};

export const getLang = (): Lang => lang;
export function onLang(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

/** Shows a text of the app in the language of the screen. Russian goes through untouched. */
export const tr = (text: string): string => (translate ? translate(text) : text);

/** `one` for 1 and `many` for the rest: the forms of a word in English and German. */
export const pluralOf = (n: number): "one" | "many" => (new Intl.PluralRules(lang === "ru" ? "en" : lang).select(n) === "one" ? "one" : "many");

async function load(l: "en" | "de"): Promise<Translator> {
  const dict: Dictionary = l === "en" ? (await import("./dict/en.ts")).EN : (await import("./dict/de.ts")).DE;
  return (ready[l] ??= makeTranslator(dict, l));
}

/** Switches the words on the screen and nothing else. The last call wins; false when the words could not be loaded. */
export async function showLang(next: Lang): Promise<boolean> {
  const mine = ++turn;
  let words: Translator | null = null;
  if (next !== "ru") {
    try {
      words = ready[next] ?? (await load(next));
    } catch {
      return false;
    }
  }
  if (mine !== turn) return false;
  lang = next;
  translate = words;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  for (const f of [...listeners]) f();
  return true;
}

/** The person chose a language: it is remembered. */
export function chooseLang(next: Lang): Promise<boolean> {
  try {
    window.localStorage.setItem(LANG_KEY, next);
  } catch {
    // it still works until the page is closed
  }
  return showLang(next);
}
