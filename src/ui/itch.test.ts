import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { inflateRawSync } from "node:zlib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LIMITS, problemsOf, zip } from "../../scripts/pack-itch.mjs";
import { ITCH } from "./build-target.ts";
import { safeStorage } from "./safe-storage.ts";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const file = (name: string, text = "x") => ({ name, data: Buffer.from(text) });
const index = file("index.html", '<script src="./assets/a.js"></script>');

describe("the archive for itch.io", () => {
  it("holds every file unchanged, with index.html at the root", () => {
    const files = [file("assets/a.js", "a".repeat(5000)), index];
    const packed = zip(files);
    const end = packed.length - 22;
    assert.equal(packed.toString("latin1", end, end + 4), "PK\x05\x06");
    assert.equal(packed.readUInt16LE(end + 10), 2);
    let at = packed.readUInt32LE(end + 16);
    for (const f of files) {
      assert.equal(packed.toString("latin1", at, at + 4), "PK\x01\x02");
      const [size, name, start] = [packed.readUInt32LE(at + 20), packed.readUInt16LE(at + 28), packed.readUInt32LE(at + 42)];
      assert.equal(packed.toString("utf8", at + 46, at + 46 + name), f.name);
      assert.equal(packed.toString("latin1", start, start + 4), "PK\x03\x04");
      assert.deepEqual(inflateRawSync(packed.subarray(start + 30 + name, start + 30 + name + size)), f.data);
      at += 46 + name;
    }
    assert.equal(at, end);
  });

  it("is refused above the limits, without index.html at the root and with an address that is not relative", () => {
    assert.deepEqual([LIMITS.files, LIMITS.bytes], [1000, 500 * 1024 * 1024]);
    assert.deepEqual(problemsOf([index]), []);
    assert.equal(problemsOf([index, ...Array.from({ length: 1000 }, (_, i) => file(`a${i}`))]).length, 1);
    assert.equal(problemsOf([index, file("b", "x".repeat(200))], { ...LIMITS, bytes: 100 }).length, 1);
    assert.equal(problemsOf([file("dist/index.html")]).length, 1);
    assert.equal(problemsOf([file("index.html", '<link href="/a.css">')]).length, 1);
    assert.equal(problemsOf([index, file("a.css", "a{src:url(/f.woff2)}")]).length, 1);
  });

  it("is built with relative addresses, apart from the build of the site", () => {
    const config = read("vite.itch.config.ts");
    assert.match(config, /base: "\.\/"/);
    assert.match(config, /__ITCH__: "true"/);
    assert.doesNotMatch(read("vite.config.ts"), /__ITCH__|dist-itch/);
    assert.equal(ITCH, false, "the site does not know this word");
    assert.doesNotMatch(read("itch/main.tsx"), /react-router|react-start|lib\/auth|lib\/db/);
    for (const line of ["dist-itch/", "*.zip"]) assert.ok(read(".gitignore").split("\n").includes(line), line);
  });

  it("is attached to the release with the token of the workflow only", () => {
    const flow = read(".github/workflows/release-itch.yml");
    for (const part of ["types: [published]", "workflow_dispatch:", "contents: write", "npm run build:itch", "--clobber"]) assert.ok(flow.includes(part), part);
    assert.doesNotMatch(flow, /secrets\./);
    // a tag is text of a person: it reaches the shell as a variable only
    for (const run of flow.split("run:").slice(1)) assert.doesNotMatch(run.split(/\n {6}- /)[0]!, /\$\{\{ (?:github\.event|inputs)/);
  });
});

describe("a browser that refuses the storage", () => {
  const own = Object.getOwnPropertyDescriptor(globalThis, "window");
  afterEach(() => (own ? Object.defineProperty(globalThis, "window", own) : Reflect.deleteProperty(globalThis, "window")));
  const setWindow = (value: object) => Object.defineProperty(globalThis, "window", { value, configurable: true });

  it("keeps the settings until the page is closed", () => {
    setWindow({
      get localStorage() {
        throw new DOMException("denied", "SecurityError");
      },
    });
    assert.equal(safeStorage.getItem("kaplya-mode"), null);
    safeStorage.setItem("kaplya-mode", "science");
    assert.equal(safeStorage.getItem("kaplya-mode"), "science");
    safeStorage.removeItem("kaplya-mode");
    assert.equal(safeStorage.getItem("kaplya-mode"), null);
  });

  it("uses the real storage where there is one", () => {
    const real = new Map<string, string>();
    setWindow({ localStorage: { getItem: (k: string) => real.get(k) ?? null, setItem: (k: string, v: string) => real.set(k, v), removeItem: (k: string) => real.delete(k) } });
    safeStorage.setItem("a", "1");
    assert.equal(real.get("a"), "1");
    assert.equal(safeStorage.getItem("a"), "1");
  });

  it("no component asks for the storage outside of a try", () => {
    const dir = new URL("src/components/", root);
    for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(f)) continue;
      const code = readFileSync(new URL(f, dir), "utf8").replace(/try \{[^}]*\}/g, "");
      assert.doesNotMatch(code, /(?<!["'\w])(?:window\.)?localStorage\b/, f);
    }
  });
});

it("the Datenschutz names itch.io as a host of its own, in the language of the screen", async () => {
  const { LegalText } = await import("../components/about/legal-text.tsx");
  const { showLang } = await import("../i18n/lang.ts");
  const german = "Bereitstellung über itch.io: Sofern Sie diese Anwendung über die Plattform itch.io (Itch Corp.) aufrufen";
  for (const [lang, own] of [["de", null], ["ru", "Размещение на itch.io: Если вы открываете"], ["en", "Distribution via itch.io: If you access"]] as const) {
    await showLang(lang);
    const html = renderToStaticMarkup(createElement(LegalText, { id: "datenschutz" }));
    assert.ok(html.includes(german) && html.includes("Vercel Inc."), lang);
    if (own) assert.ok(html.includes(own), lang);
    const links = html.match(/<a [^>]*itch\.io[^>]*>/g)!;
    assert.equal(links.length, own ? 2 : 1);
    for (const a of links) assert.ok(a.includes('href="https://itch.io/docs/legal/privacy-policy"') && a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'), a);
  }
  await showLang("ru");
});

it("every way out of the feedback opens a tab of its own", async () => {
  const { FeedbackSheet } = await import("../components/about/feedback-sheet.tsx");
  const html = renderToStaticMarkup(createElement(FeedbackSheet, { readTech: () => ({}) as never, onClose: () => {} }));
  const links = html.match(/<a [^>]*>/g)!;
  assert.equal(links.length, 3);
  for (const a of links) assert.ok(a.includes('target="_blank"') && a.includes('rel="noopener noreferrer"'), a);
});
