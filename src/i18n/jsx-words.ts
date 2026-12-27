import { getLang, tr } from "./lang.ts";

/**
 * Words of a host element in the language of the screen. Neighbouring strings and numbers are one sentence («Осталось», 3,
 * «клетки»), so they are translated together; the result stands in the first place and the others stay empty, so React
 * keeps every element where it was.
 */
const WORDY = ["title", "aria-label", "aria-description", "aria-valuetext", "aria-roledescription", "placeholder", "alt", "label"] as const;
const isBlank = (c: unknown) => c === null || c === undefined || typeof c === "boolean";
const isWord = (c: unknown): c is string | number => typeof c === "string" || typeof c === "number";

export function wordsOf(children: unknown): unknown {
  if (typeof children === "string") return tr(children);
  if (!Array.isArray(children)) return children;
  let out: unknown[] | null = null;
  let from = -1;
  let text = "";
  let words = 0;
  const flush = (to: number) => {
    if (words > 0 && from >= 0) {
      const said = tr(text);
      if (said !== text) {
        out ??= [...children];
        for (let i = from; i < to; i++) if (isWord(children[i])) out[i] = null;
        const at = children.findIndex((c, i) => i >= from && isWord(c));
        out[at] = said;
      }
    }
    from = -1;
    text = "";
    words = 0;
  };
  children.forEach((c: unknown, i) => {
    if (isWord(c)) {
      if (from < 0) from = i;
      text += String(c);
      if (typeof c === "string") words++;
    } else if (Array.isArray(c)) {
      flush(i);
      const inner = wordsOf(c);
      if (inner !== c) {
        out ??= [...children];
        out[i] = inner;
      }
    } else if (!isBlank(c)) flush(i);
  });
  flush(children.length);
  return out ?? children;
}

type Props = Record<string, unknown>;

/** Properties with their words translated; the same object when there is nothing to do. */
export function wordyProps(props: Props): Props {
  if (getLang() === "ru") return props;
  let out = props;
  const set = (k: string, v: unknown) => {
    if (out === props) out = { ...props };
    out[k] = v;
  };
  for (const k of WORDY) {
    const v = props[k];
    if (typeof v !== "string") continue;
    const said = tr(v);
    if (said !== v) set(k, said);
  }
  if (props.translate !== "no") {
    const said = wordsOf(props.children);
    if (said !== props.children) set("children", said);
  }
  return out;
}
