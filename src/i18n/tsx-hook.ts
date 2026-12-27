/** Lets `node --test` draw the components of the app with the same JSX runtime as vite.config.ts. For the tests only. */
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const SRC = new URL("../", import.meta.url);
const ENDS = ["", ".ts", ".tsx", "/index.ts"];
const isFile = (u: URL) => /\.[a-z]+$/.test(u.pathname) && existsSync(fileURLToPath(u));

registerHooks({
  resolve(spec, context, next) {
    const base = spec.startsWith("@/") ? new URL(spec.slice(2), SRC) : spec.startsWith(".") && context.parentURL?.startsWith(SRC.href) ? new URL(spec, context.parentURL) : null;
    for (const end of base ? ENDS : []) {
      const u = new URL(base!.href + end);
      if (isFile(u)) return { url: u.href, shortCircuit: true };
    }
    return next(spec, context);
  },
  load(url, context, next) {
    if (!url.startsWith(SRC.href) || !/\.tsx?$/.test(url)) return next(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
      fileName: fileURLToPath(url),
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, jsxImportSource: "@/i18n" },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  },
});
