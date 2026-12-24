import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const SRC = new URL("../", import.meta.url);

describe("fonts are served by the app", () => {
  it("no source file asks Google for a font", () => {
    for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
      if (!/\.(tsx?|css|html)$/.test(f) || f.endsWith(".test.ts")) continue;
      assert.doesNotMatch(readFileSync(new URL(f, SRC), "utf8"), /fonts\.(googleapis|gstatic)\.com/, f);
    }
  });

  it("every font file of the style sheet exists, with its licence", () => {
    const css = readFileSync(new URL("fonts.css", SRC), "utf8");
    const files = [...css.matchAll(/url\("\.\/([^"]+)"\)/g)].map((m) => m[1]!);
    assert.equal(files.length, 4);
    for (const f of files) assert.equal(readFileSync(new URL(f, SRC)).subarray(0, 4).toString(), "wOF2", f);
    for (const name of ["Fraunces", "Outfit"]) assert.ok(existsSync(new URL(`assets/fonts/${name}-OFL.txt`, SRC)), name);
  });
});
