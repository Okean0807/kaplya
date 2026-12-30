/**
 * Turns a Russian text of the app into another language. The Russian text itself is the key, as in gettext, so the
 * model and its save never learn which language is on the screen. Pure: no browser, no React.
 */
export type Dictionary = Readonly<Record<string, string>>;
export type Target = "en" | "de";

const CYR = /[а-яё]/i;
export const isRussian = (text: string): boolean => CYR.test(text);
const HOLE = /\{(\d+)(?:\|([^}]*))?\}/g;
/** Enough for every text of a long session; the cache is dropped as a whole when it is full. */
const MOST_CACHED = 4000;
const MOST_DEEP = 6;

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A text with numbers in the Russian way («7,4», «54%») in the way of the other language. */
export function localNumbers(text: string, to: Target): string {
  if (to === "en") return text.replace(/(?<![\d.,])(\d+),(\d+)(?![\d,]*\d)/g, "$1.$2");
  return text.replace(/(\d)%/g, "$1 %");
}

type Template = { re: RegExp; holes: string[]; piece: string; weight: number; say: string };

function templateOf(key: string, say: string): Template {
  const holes: string[] = [];
  let body = "";
  // «{0} с» is a time, but the «с» of a longer word is not
  const edge = (s: string) => (/^[а-яё]/i.test(s) ? "(?<![а-яё])" : "") + escapeRe(s) + (/[а-яё]$/i.test(s) ? "(?![а-яё])" : "");
  let from = 0;
  let piece = "";
  let weight = 0;
  const literal = (s: string) => {
    body += edge(s);
    // letters decide; of two with the same letters the one that also knows the marks between them comes first
    weight += s.replace(/[^а-яёa-z]/gi, "").length + s.trim().length / 100;
    if (s.trim().length > piece.length) piece = s.trim();
  };
  for (const m of key.matchAll(HOLE)) {
    literal(key.slice(from, m.index));
    holes.push(m[1]!);
    body += "(.*?)";
    from = m.index + m[0].length;
  }
  literal(key.slice(from));
  return { re: new RegExp(`^${body}$`, "s"), holes, piece, weight, say };
}

/** Where a joined line may be cut when it is not known as a whole. */
const CUTS: readonly [RegExp, boolean][] = [
  [/(\n+)/, false],
  [/(^[·•×] | [·•|¦] )/, false],
  [/((?<=[.!?…])\s+)/, false],
  [/(\s*[()«»“”„]\s*)/, true],
  [/(; )/, false],
  [/(: )/, false],
  [/(, )/, false],
  [/( [→—–/+] )/, false],
  // pieces that are left of a part: «Энергостанции 2/3»
  [/( \d+\/\d+)$/, false],
  // the name of a lineage: a word and a number
  [/(-\d+)$/, false],
  // a count before a label: «57 живёт на свету»
  [/^(\d+ )/, false],
];

export type Translator = (text: string) => string;

/** `onMiss` hears of every text that stays Russian, for the tests. */
export function makeTranslator(dict: Dictionary, to: Target, onMiss?: (text: string) => void): Translator {
  const templates = Object.keys(dict)
    .filter((k) => k.includes("{"))
    .map((k) => templateOf(k, dict[k]!))
    .sort((a, b) => b.weight - a.weight || b.piece.length - a.piece.length);
  const plural = new Intl.PluralRules(to);
  const quotes = to === "en" ? ["“", "”"] : ["„", "“"];
  const cache = new Map<string, string>();
  const own = (k: string): string | undefined => (Object.hasOwn(dict, k) ? dict[k] : undefined);

  const fill = (t: Template, args: readonly string[]) =>
    t.say.replace(HOLE, (_, n: string, forms?: string) => {
      const arg = args[t.holes.indexOf(n)] ?? "";
      if (forms === undefined) return arg;
      const count = Number(arg.replace(",", "."));
      const all = forms.split("|");
      return (plural.select(count) === "one" ? all[0] : all[all.length - 1])!;
    });

  /** A part that only repeats a known one with another first letter or with a mark at its end. */
  const near = (s: string): string | undefined => {
    const first = s.charAt(0);
    if (first !== first.toLowerCase()) {
      const low = own(lower(s));
      if (low !== undefined) return upper(low);
    } else {
      const high = own(upper(s));
      // a German noun keeps its capital
      if (high !== undefined) return to === "en" ? lower(high) : high;
    }
    const mark = /^(.*[^\s.…:!?,])([.…:!?,]+)$/s.exec(s);
    if (mark) {
      const bare = own(mark[1]!);
      if (bare !== undefined) return bare + mark[2]!;
    }
    const dotted = own(`${s}.`);
    return dotted?.replace(/\.$/, "");
  };

  /** The same text with the spaces around it: they part it from its neighbours. */
  const go = (raw: string, deep: number): string => (CYR.test(raw) ? /^\s*/.exec(raw)![0] + say(flat(raw), deep) + /\s*$/.exec(raw)![0] : localNumbers(raw, to));

  const say = (s: string, deep: number): string => {
    const kept = cache.get(s);
    if (kept !== undefined) return kept;
    const known = own(s) ?? near(s);
    let out = known;
    let half: string | undefined;
    if (out === undefined && deep < MOST_DEEP) {
      for (const t of templates) {
        if (!s.includes(t.piece)) continue;
        const m = t.re.exec(s);
        if (!m) continue;
        const said = fill(t, m.slice(1).map((a) => go(a ?? "", deep + 1)));
        if (!CYR.test(said)) {
          out = said;
          break;
        }
        half ??= said;
      }
    }
    if (out === undefined && deep < MOST_DEEP) {
      // «name: text» first: the text may have a colon of its own and is known as a whole
      const colon = s.indexOf(": ");
      if (colon > 0) {
        const said = `${go(s.slice(0, colon), deep + 1)}: ${go(s.slice(colon + 2), deep + 1)}`;
        if (!CYR.test(said)) out = said;
      }
    }
    if (out === undefined && deep < MOST_DEEP) {
      for (const [cut, quoted] of CUTS) {
        const parts = s.split(cut);
        if (parts.length < 2) continue;
        const said = parts
          .map((p, i) => (i % 2 === 0 ? (p === "" ? "" : go(p, deep + 1)) : quoted ? p.replace("«", quotes[0]!).replace("»", quotes[1]!) : p))
          .join("");
        if (!CYR.test(said)) {
          out = said;
          break;
        }
        half ??= said;
      }
    }
    const done = out ?? half ?? s;
    if (cache.size > MOST_CACHED) cache.clear();
    cache.set(s, done);
    return done;
  };

  return (text) => {
    if (!CYR.test(text)) return localNumbers(text, to);
    const said = go(text, 0);
    if (onMiss && CYR.test(said)) onMiss(text);
    return said;
  };
}
