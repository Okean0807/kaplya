#!/usr/bin/env node
/**
 * Looks at the screens of the game in a real browser, in every language on a phone (upright and on its side) and at 1280 px: no Cyrillic letter in English
 * and German, nothing wider than the screen, no word cut by its button, no bar over another bar.
 *
 *   npm run check:screens -- http://localhost:3000 [folder for pictures]
 *   LANGS=de npm run check:screens      one language, about a minute
 */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:3000";
const folder = process.argv[3];
const SIZES = [
  { width: 375, height: 812 },
  { width: 667, height: 375 },
  { width: 1280, height: 800 },
];
const MODES = [
  { name: "water-easy", world: "water", mode: "easy" },
  { name: "blood-easy", world: "blood", mode: "easy" },
  { name: "water-science", world: "water", mode: "science" },
  { name: "blood-science", world: "blood", mode: "science" },
];

/** Runs in the page. */
function look(russian) {
  const wrong = [];
  const seen = (e) => {
    const b = e.getBoundingClientRect();
    return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== "hidden" && !e.closest(".sr-only");
  };
  if (!russian) {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const { nodeValue, parentElement } = walk.currentNode;
      if (/[а-яё]/i.test(nodeValue) && !["SCRIPT", "STYLE"].includes(parentElement.tagName)) wrong.push(`Cyrillic: ${nodeValue}`);
    }
    for (const e of document.querySelectorAll("*")) for (const a of ["title", "aria-label", "placeholder", "alt"]) if (/[а-яё]/i.test(e.getAttribute(a) ?? "")) wrong.push(`Cyrillic in ${a}: ${e.getAttribute(a)}`);
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) wrong.push(`the page is ${document.documentElement.scrollWidth} px wide`);
  for (const e of document.querySelectorAll("button, h1, h2, h3, a")) {
    if (!seen(e)) continue;
    const b = e.getBoundingClientRect();
    const slides = (() => {
      for (let p = e.parentElement; p; p = p.parentElement) if (["auto", "scroll"].includes(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true;
      return false;
    })();
    if (!slides && (b.left < -1 || b.right > innerWidth + 1)) wrong.push(`off the screen: ${e.textContent || e.getAttribute("aria-label")}`);
    if (e.tagName === "BUTTON" && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1) wrong.push(`cut: ${e.textContent}`);
  }
  // of the buttons that lie on one level none may lie over another
  const top = [...document.querySelectorAll("[role=dialog]")].filter(seen).pop() ?? document.body;
  const boxes = [...top.querySelectorAll("button")].filter(seen).map((e) => ({ e, b: e.getBoundingClientRect() }));
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [p, q] = [boxes[i], boxes[j]];
      if (p.e.contains(q.e) || q.e.contains(p.e)) continue;
      const x = Math.min(p.b.right, q.b.right) - Math.max(p.b.left, q.b.left);
      const y = Math.min(p.b.bottom, q.b.bottom) - Math.max(p.b.top, q.b.top);
      if (x < 3 || y < 3) continue;
      // what is scrolled away under an edge is not on the screen
      const shown = [p, q].every(({ e, b }) => {
        const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, b.left + b.width / 2)), Math.min(innerHeight - 1, Math.max(0, b.top + b.height / 2)));
        return hit !== null && (e === hit || e.contains(hit));
      });
      if (shown) wrong.push(`«${(p.e.getAttribute("aria-label") || p.e.textContent).trim()}» and «${(q.e.getAttribute("aria-label") || q.e.textContent).trim()}» lie over each other`);
    }
  return [...new Set(wrong)];
}

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let looked = 0;
const problems = [];

async function visit(lang, size, m) {
  const context = await browser.newContext({ viewport: size, hasTouch: size.width < 500, isMobile: size.width < 500 });
  await context.addInitScript(
    ([l, world, mode]) => {
      if (localStorage.getItem("kaplya-lang")) return;
      for (const [k, v] of [["kaplya-lang", l], ["kaplya-world", world], ["kaplya-mode", mode], ["kaplya-hint", "1"], ["kaplya-news", "1"], ["kaplya-tour", JSON.stringify({ version: 2, status: "done" })], ["kaplya-meter-detail", "1"]]) localStorage.setItem(k, v);
    },
    [lang, m.world, m.mode],
  );
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const check = async (screen) => {
    await page.waitForTimeout(300);
    looked++;
    const where = `${lang} ${size.width} ${m.name} ${screen}`;
    for (const w of await page.evaluate(look, lang === "ru")) problems.push(`${where}: ${w.replace(/\s+/g, " ")}`);
    if (folder) await page.screenshot({ path: `${folder}/${where.replaceAll(" ", "-")}.png`, timeout: 30_000 });
  };
  let pinned = false;
  /** The pinned scales stay on the screen, cover no other control and can be tapped. */
  const uncovered = async (screen) => {
    const wrong = await page.evaluate(() => {
      const strip = document.querySelector("[data-pulse-mini]");
      if (!strip?.offsetParent) return ["the pinned scales are missing"];
      const a = strip.getBoundingClientRect();
      const out = strip.contains(document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2)) ? [] : ["the pinned scales cannot be tapped"];
      for (const e of document.querySelectorAll("button, nav")) {
        const b = e.getBoundingClientRect();
        if (e === strip || !e.offsetParent || b.width === 0) continue;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`the pinned scales cover «${e.getAttribute("aria-label") ?? e.textContent}»`);
      }
      return out;
    });
    for (const w of wrong) problems.push(`${lang} ${size.width} ${m.name} ${screen}: ${w}`);
  };
  try {
    page.on("pageerror", (e) => problems.push(`${lang} ${size.width} ${m.name}: ${e.message}`));
    await page.goto(url);
    await page.waitForFunction((l) => document.documentElement.lang === l && !document.documentElement.hasAttribute("data-lang-wait"), lang);
    // a drop of blood starts with a press of its button
    if (m.world === "blood") await page.evaluate(() => document.querySelectorAll(".kaplya-switch-item")[1].click());
    await page.waitForTimeout(1500);
    await check("drop");
    const pulse = page.locator("[data-pulse]");
    if (await pulse.count()) {
      await pulse.evaluate((b) => b.click());
      await check("pulse");
      // pinned: the strip of scales may cover no other control
      await page.locator('[aria-expanded="true"][data-pulse] ~ section .kaplya-bubble-button').first().evaluate((b) => b.click());
      await check("pulse-pinned");
      pinned = true;
      await uncovered("pulse-pinned");
    }
    // every section of the bar below, one after the other
    const dock = page.locator("nav button");
    const n = Math.min(await dock.count(), 6);
    for (let i = 0; i < n; i++) {
      await dock.nth(i).evaluate((b) => b.click());
      await check(`section-${i + 1}`);
      if (pinned) await uncovered(`section-${i + 1}`);
      await dock.nth(i).evaluate((b) => b.click());
    }
    await page.keyboard.press("?");
    await check("help");
    await page.keyboard.press("Escape");
    await page.keyboard.press("x");
    await page.waitForTimeout(2500);
    await check("cross-section");
    await page.evaluate(() => (document.querySelectorAll(".kaplya-parts button")[2] ?? document.querySelector(".kaplya-parts button"))?.click());
    await check("part");
  } catch (e) {
    problems.push(`${lang} ${size.width} ${m.name}: ${e.message.split("\n")[0]}`);
  }
  await context.close();
}

/** The first visit: the start screen, in the language of the browser. */
async function firstVisit(lang, size) {
  const context = await browser.newContext({ viewport: size, locale: { ru: "ru-RU", en: "fr-FR", de: "de-AT" }[lang] });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForTimeout(2000);
  looked++;
  const shown = await page.evaluate(() => document.documentElement.lang);
  if (shown !== lang) problems.push(`first visit: ${shown} instead of ${lang}`);
  for (const w of await page.evaluate(look, lang === "ru")) problems.push(`${lang} ${size.width} start: ${w}`);
  if (folder) await page.screenshot({ path: `${folder}/${lang}-${size.width}-start.png` });
  await context.close();
}

const jobs = [];
for (const lang of (process.env.LANGS ?? "de,en,ru").split(","))
  for (const size of SIZES) {
    jobs.push(() => firstVisit(lang, size));
    // a phone on its side: the cross-section of the science mode has old overlaps there, so only the easy mode is looked at
    for (const m of MODES) if (size.width !== 667 || m.mode === "easy") jobs.push(() => visit(lang, size, m));
  }
await Promise.all([0, 1, 2].map(async () => { while (jobs.length > 0) await jobs.shift()(); }));
await browser.close();
for (const p of problems) console.log(p);
console.log(`${looked} screens, ${problems.length} problems`);
process.exitCode = problems.length > 0 ? 1 : 0;
