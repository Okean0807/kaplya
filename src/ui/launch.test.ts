import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, it } from "node:test";
import { injectGrokPwaHead } from "../../scripts/grok-pwa-shared.mjs";
import { LEGAL } from "../legal/config.ts";
import { LEGAL_DOCUMENTS, leaves, textOf, type Line } from "../legal/documents.ts";
import { bodyOf, copyOf, FEEDBACK_KINDS, githubUrl, mailUrl, MAX_TEXT, opensHere, subjectOf, techLines, type Tech } from "./feedback.ts";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const linksOf = (id: "impressum" | "datenschutz") =>
  LEGAL_DOCUMENTS[id].sections.flatMap((s) => s.blocks.flatMap((b) => ("p" in b ? [b.p] : "lines" in b ? b.lines : b.list)).flatMap((l: Line) => l.filter((x) => typeof x !== "string"))).map((x) => x.href);

describe("legal pages", () => {
  it("the Impressum names the operator and two ways to reach them", () => {
    const text = textOf(LEGAL_DOCUMENTS.impressum);
    for (const part of ["Juri Vollmer", "Blumhardtstr. 23", "30625 Hannover, Deutschland", "jurivollmer84@gmail.com", "@Juri_Vollmer", "§ 5 DDG", "Juri Vollmer, Anschrift wie oben", "Haftung für Links", "Dezember 2026"]) assert.ok(text.includes(part), part);
    assert.ok(!/TMG|Telemediengesetz/.test(text), "the old law is gone");
    assert.deepEqual(linksOf("impressum"), ["mailto:jurivollmer84@gmail.com", "https://t.me/Juri_Vollmer"]);
  });

  it("says in German and in Russian that this is no medical advice", () => {
    const text = textOf(LEGAL_DOCUMENTS.impressum);
    assert.ok(text.includes("Bildungs- und Unterhaltungssimulation, keine medizinische Beratung. Alle dargestellten Krankheiten, Medikamente und biologischen Prozesse sind stark vereinfachte Modelle."));
    assert.ok(text.includes("не медицинская консультация"));
  });

  it("the Datenschutzerklärung covers hosting, storage, feedback, cookies and rights", () => {
    const text = textOf(LEGAL_DOCUMENTS.datenschutz);
    for (const part of ["Juri Vollmer", "Blumhardtstr. 23", "jurivollmer84@gmail.com", "Vercel Inc.", "Art. 6 Abs. 1 lit. f DSGVO", "EU-US Data Privacy Framework", "SCC", "IP-Adresse", "localStorage", "IndexedDB", "Telegram", "GitHub", "Cookie-Banner", "Auskunft", "Berichtigung", "Löschung", "Einschränkung", "Widerspruch", "Beschwerde", "Niedersachsen", "Prinzenstraße 5", "30159 Hannover"])
      assert.ok(text.includes(part), part);
  });

  it("what it says about cookies and foreign servers is true of the code", () => {
    const files = (dir: string): string[] => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}${f.name}/`) : [`${dir}${f.name}`]));
    // `lib/auth`, `lib/multiplayer` and `lib/app-data` belong to the platform and are not loaded by any page
    const own = files("src/").filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\.|\/lib\/(auth|multiplayer|app-data)\//.test(f));
    for (const f of own) {
      const code = read(f);
      assert.ok(!/document\.cookie\s*=|sendBeacon\(|XMLHttpRequest|googletagmanager|google-analytics|fonts\.googleapis|@vercel\/(analytics|speed-insights)/.test(code), f);
      assert.ok(!/(?:src|import\()\s*=?\s*["'(]https?:|url\(["']?https?:|\bfetch\(/.test(code), f);
    }
    assert.ok(!/analytics|sentry|posthog|gtag/i.test(read("package.json")));
  });

  it("both have an address of their own that does not start or touch the drop", () => {
    for (const id of ["impressum", "datenschutz"] as const) {
      assert.equal(LEGAL_DOCUMENTS[id].path, `/${id}`);
      assert.ok(read(`src/routes/${id}.tsx`).includes(`createFileRoute("/${id}")`));
      assert.ok(read("src/routeTree.gen.ts").includes(`'/${id}'`));
      assert.ok(!/droplet-app|sim\//.test(read(`src/routes/${id}.tsx`)));
    }
    for (const f of readdirSync(new URL("src/components/about/", root))) assert.ok(!/localStorage|indexedDB|@\/sim\/|location\.(href|assign|replace)/.test(read(`src/components/about/${f}`)), f);
  });

  it("a plain click opens the window over the drop, any other one a tab", () => {
    const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    assert.ok(opensHere(click));
    for (const other of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) assert.ok(!opensHere({ ...click, ...other }));
    const links = read("src/components/about/about-links.tsx");
    assert.match(links, /e\.preventDefault\(\);\s+onOpen\(id\)/);
    assert.ok(leaves(LEGAL.telegramUrl) && !leaves(`mailto:${LEGAL.email}`) && !leaves("/impressum"));
  });

  it("the links stand on the start screen and in the help of both modes", () => {
    for (const f of ["src/components/easy/world-choice.tsx", "src/components/hud/shortcuts-modal.tsx"]) assert.ok(read(f).includes("<AboutLinks onOpen={onAbout} />"), f);
    for (const f of ["src/components/easy/top-arc.tsx", "src/components/hud/top-hud.tsx"]) assert.ok(read(f).includes('label="Обратная связь"'), f);
  });
});

describe("feedback", () => {
  const tech: Tech = { version: "v2.0.2", world: "blood", mode: "easy", view: "3d", width: 375, height: 812, dpr: 3, fps: 59.6 };
  const params = (url: string) => new URL(url).searchParams;

  it("a letter carries its kind, its text and nothing technical unless asked", () => {
    const f = { kind: "bug" as const, text: " Кнопка & звук\nне та ", tech: null };
    const url = mailUrl(f);
    assert.ok(url.startsWith("mailto:jurivollmer84@gmail.com?subject="));
    assert.equal(params(url).get("subject"), "Kaplya Feedback – Баг");
    assert.equal(params(url).get("body"), "Кнопка & звук\r\nне та");
    for (const word of ["Версия", "Экран", "FPS"]) assert.ok(!copyOf(f).includes(word), word);
  });

  it("the checkbox adds exactly what it names", () => {
    const text = bodyOf({ kind: "idea", text: "Больше фагов", tech });
    assert.equal(text, "Больше фагов\n\n---\nВерсия: v2.0.2\nКапля: Кровь, режим «Чайник»\nВид: 3D\nЭкран: 375×812, ×3\nFPS: 60");
    assert.equal(techLines(tech).length, 5);
    assert.ok(!/userAgent|platform|language/.test(read("src/ui/feedback.ts") + read("src/components/about/about-window.tsx")));
    assert.ok(techLines({ ...tech, fps: null }).at(-1)!.includes("нет данных"));
  });

  it("an issue is filled in and its address is never too long", () => {
    const short = githubUrl({ kind: "mood", text: "Красиво 💧", tech });
    assert.ok(!short.cut && short.url.startsWith("https://github.com/Okean0807/kaplya/issues/new?title="));
    assert.equal(params(short.url).get("title"), "Kaplya Feedback – Впечатление");
    assert.ok(params(short.url).get("body")!.startsWith("Красиво 💧\n\n---\nВерсия"));
    const long = githubUrl({ kind: "bug", text: "💧ы".repeat(MAX_TEXT / 3), tech });
    assert.ok(long.cut && long.url.length <= 7000 && long.url.length > 6500);
    // the technical lines stay, and no emoji is torn apart
    assert.match(params(long.url).get("body")!, /текст обрезан\)\n\n---\nВерсия/);
    assert.ok(!params(long.url).get("body")!.includes("\ufffd"));
  });

  it("three kinds, four ways out, and the clipboard text has its subject", () => {
    assert.deepEqual(FEEDBACK_KINDS.map((k) => k.name), ["Баг", "Идея", "Впечатление"]);
    assert.ok(copyOf({ kind: "idea", text: "x", tech: null }).startsWith(subjectOf("idea")));
    const sheet = read("src/components/about/feedback-sheet.tsx");
    for (const way of ["Отправить на E-Mail", "Написать в Telegram (", "Создать задачу на GitHub", "Скопировать текст"]) assert.ok(sheet.includes(way), way);
    assert.ok(sheet.includes("LEGAL.telegramUrl") && sheet.includes('rel: "noopener noreferrer"'));
  });
});

describe("share card and icons", () => {
  const png = (path: string) => {
    const b = readFileSync(new URL(path, root));
    assert.equal(b.toString("latin1", 1, 4), "PNG", path);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  const page = '<html><head><title>x</title><link rel="manifest" href="/manifest.webmanifest"/><link rel="apple-touch-icon" href="/apple-touch-icon.png"/></head></html>';
  const cwd = new URL(".", root).pathname;

  it("the public address and its previews show the cover", () => {
    for (const host of ["kaplya.vercel.app", "kaplya-git-x-okean0807.vercel.app"]) {
      const out = injectGrokPwaHead(page, { host, cwd });
      for (const [key, value] of [["og:title", "Капля (Kaplya)"], ["og:description", "Живая капля"], ["og:type", 'website"'], ["og:url", 'https://kaplya.vercel.app/"'], ["og:image", 'https://kaplya.vercel.app/og-cover.png"'], ["og:image:width", '1200"']]) assert.ok(out.includes(`<meta property="${key}" content="${value}`), key);
      assert.ok(out.includes('<meta name="twitter:card" content="summary_large_image">'));
      assert.equal(out.split("og:type").length, 2);
      assert.ok(!out.includes("/__grok/"), "the icon and the manifest are its own");
    }
  });

  it("cover and icons have the sizes that they promise", () => {
    assert.deepEqual(png("public/og-cover.png"), [1200, 630]);
    // heavier pictures are skipped by the readers of links
    assert.ok(statSync(new URL("public/og-cover.png", root)).size < 600 * 1024);
    assert.deepEqual(png("public/apple-touch-icon.png"), [180, 180]);
    const manifest = JSON.parse(read("public/manifest.webmanifest")) as { short_name: string; start_url: string; icons: { src: string; sizes: string }[] };
    assert.equal(manifest.short_name, "Капля");
    for (const i of manifest.icons.filter((i) => i.src.endsWith(".png"))) assert.equal(png(`public${i.src}`).join("x"), i.sizes);
    assert.match(read("public/robots.txt"), /User-agent: \*\nAllow: \//);
  });
});
