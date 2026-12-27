/**
 * Finds every Russian message of the app: string literals, templates and lines of JSX. The dictionaries must have all of
 * them (src/i18n/i18n.test.ts, which prints the missing ones).
 */
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const CYR = /[а-яё]/i;
/** Texts of tools and of the audit journal that no screen shows, and texts that have their own translation by hand. */
export const NOT_SHOWN = /\.test\.|^src\/(i18n|legal|sim\/perf|sim\/validate)\/|^src\/ui\/plain-text\.ts$/;

const clean = (s) => s.replace(/\s+/g, " ").trim();

/** `Клетка ${a}` and "Клетка " + a both read «Клетка {0}». */
function templateOf(node) {
  let n = 0;
  const go = (x) => {
    if (ts.isParenthesizedExpression(x)) return go(x.expression);
    if (ts.isStringLiteralLike(x)) return x.text;
    if (ts.isTemplateExpression(x)) return x.head.text + x.templateSpans.map((s) => hole(s.expression) + s.literal.text).join("");
    if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken && textual(x)) return go(x.left) + go(x.right);
    return `{${n++}}`;
  };
  const hole = (x) => (ts.isNumericLiteral(x) ? x.text : `{${n++}}`);
  return go(node);
}
function textual(x) {
  if (ts.isParenthesizedExpression(x)) return textual(x.expression);
  if (ts.isStringLiteralLike(x) || ts.isTemplateExpression(x)) return true;
  return ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken && (textual(x.left) || textual(x.right));
}
function hasElement(n) {
  let found = false;
  const go = (x) => {
    if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) found = true;
    else if (!found) ts.forEachChild(x, go);
  };
  go(n);
  return found;
}
/** Text of JSX as React joins it: lines are trimmed, a break between lines is one space. */
function jsxText(raw) {
  const lines = raw.split("\n");
  return lines.map((l, i) => (i > 0 ? l.trimStart() : l)).map((l, i) => (i < lines.length - 1 ? l.trimEnd() : l)).filter(Boolean).join(" ");
}

export function messagesOf(file, source) {
  const out = new Set();
  const add = (t) => {
    const c = clean(t);
    if (CYR.test(c) && !/^\{\d+\}$/.test(c)) out.add(c);
  };
  const src = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const children = (list) => {
    let run = "";
    let n = 0;
    const flush = () => {
      add(run);
      run = "";
      n = 0;
    };
    for (const c of list) {
      if (ts.isJsxText(c)) run += jsxText(c.text).replace(/&nbsp;/g, " ").replace(/&laquo;/g, "«").replace(/&raquo;/g, "»");
      else if (ts.isJsxExpression(c) && c.expression && !hasElement(c.expression)) {
        if (ts.isStringLiteralLike(c.expression)) run += c.expression.text;
        else if (ts.isTemplateExpression(c.expression)) run += templateOf(c.expression).replace(/\{\d+\}/g, () => `{${n++}}`);
        else run += `{${n++}}`;
      } else if (ts.isJsxExpression(c) && !c.expression) continue;
      else flush();
    }
    flush();
  };
  /** Stems to look for in a text, and the endings that a person name takes, are never shown by themselves. */
  const isSearch = (node) => ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(includes|startsWith|endsWith|indexOf)$/.test(node.expression.name.text);
  const visit = (node) => {
    if (isSearch(node)) return visit(node.expression);
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      children(node.children);
    } else if (ts.isTemplateExpression(node) || (ts.isBinaryExpression(node) && textual(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      add(templateOf(node));
      const inner = (x) => {
        if (ts.isTemplateSpan(x)) visit(x.expression);
        else if (ts.isStringLiteralLike(x) || x.kind === ts.SyntaxKind.TemplateHead) return;
        else if (ts.isTemplateExpression(x) || (ts.isBinaryExpression(x) && textual(x)) || ts.isParenthesizedExpression(x)) ts.forEachChild(x, inner);
        else visit(x);
      };
      ts.forEachChild(node, inner);
      return;
    } else if (ts.isStringLiteralLike(node)) add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(src);
  return [...out];
}

/** Every message with the files that say it. */
export function allMessages() {
  const all = new Map();
  for (const file of globSync("src/**/*.{ts,tsx}", { cwd: ROOT }).map((f) => f.replaceAll("\\", "/")).sort()) {
    if (NOT_SHOWN.test(file)) continue;
    for (const m of messagesOf(file, readFileSync(ROOT + file, "utf8"))) all.set(m, [...(all.get(m) ?? []), file]);
  }
  return all;
}
