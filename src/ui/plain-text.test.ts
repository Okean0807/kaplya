import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DISTURBANCES } from "../sim/ecology/disturbance.ts";
import { ROLE_LABEL } from "../sim/world/shared.ts";
import { ENVIRONMENT_PROFILES, SUBSTRATE_PROFILES } from "./environment-profiles.ts";
import { formatJournalEntry } from "./events.ts";
import { plainText, profileText, volumeName } from "./plain-text.ts";
import { SCENARIOS, SCENARIO_STATUS_LABELS } from "./scenarios.ts";

const JARGON =
  /[₀-₉⁺⁻]|\b(?:pH|DOC|EPS)\b|ЭДТА|ЭПС|мкл|мкм|(?<![а-яё])(?:фаг|цист)|трансформац|конъюгац|трансдукц|везикул|горизонтальн|бактериостат|трофи|биоплён|матрикс|матриц|адгез/i;
const plain = (text: string) => plainText(text, false);
const ok = (text: string) => assert.doesNotMatch(plain(text), JARGON, `${text} => ${plain(text)}`);

/** Every sentence that the model can put into the chronicle, with X in place of names. */
function chronicle(): string[] {
  const dir = new URL("../sim/world/", import.meta.url);
  const files = [
    new URL("../sim/world.ts", import.meta.url),
    new URL("../sim/microbial/processes.ts", import.meta.url),
    ...readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => new URL(f, dir)),
  ];
  const out: string[] = [];
  for (const file of files) {
    for (const [, a, b] of readFileSync(file, "utf8").matchAll(/"([^"\n]*[а-яё][^"\n]*)"|`([^`\n]*[а-яё][^`\n]*)`/gi)) {
      out.push((a ?? b)!.replace(/\$\{[^}]*\}/g, "X"));
    }
  }
  return out;
}

describe("plain sentences", () => {
  it("translates everything the model writes into the chronicle", () => {
    const lines = chronicle();
    assert.ok(lines.length > 40, String(lines.length));
    for (const needle of ["Фаг разорвал клетку", "Циста не скрещивается", "Трансдукция: фаг внёс «X» из X в X"]) assert.ok(lines.includes(needle), needle);
    for (const line of lines) ok(line);
    assert.equal(plain("Фаг разорвал клетку"), "Вирус разорвал клетку");
    assert.equal(plain("Конъюгация: Рябь-1 → Тень-5, ген «броня»"), "Рябь-1 → Тень-5: ген «броня» передан по мостику");
    assert.equal(plain("Новый вид: Искра-9 от Рябь-1, световой"), "Новый вид: Искра-9 от Рябь-1, живёт на свету");
    assert.equal(plain("Искра-9 сменил облик: сосун → пастух"), "Искра-9 изменился: раньше пьёт нектар, теперь пасётся");
  });

  it("translates the codes of the laboratory journal", () => {
    const causes = ["hypoxia", "osmoticStress", "temperature", "pH", "oxidative", "toxicity", "predation", "lysis", "age", "starvation"];
    const entries = [
      ...causes.map((detail) => ({ type: "death", detail })),
      ...DISTURBANCES.map((detail) => ({ type: "disturbance", detail })),
      { type: "bottleneck", detail: "осталось 4" },
      { type: "speciation", detail: "" },
      { type: "phageLysis", detail: "Фаг разорвал клетку" },
      { type: "invasion", detail: "7" },
      { type: "pipette", detail: "copper 0.05" },
    ];
    for (const e of entries) {
      const text = plain(formatJournalEntry({ ...e, time: 1 } as Parameters<typeof formatJournalEntry>[0]));
      assert.doesNotMatch(text, /[A-Za-z]/, text);
      assert.doesNotMatch(text, JARGON, text);
    }
  });

  it("covers scenarios, ready drops, surfaces and records", () => {
    for (const s of SCENARIOS) [s.title, s.summary, ...s.events.map((e) => e.label)].forEach(ok);
    Object.values(SCENARIO_STATUS_LABELS).forEach(ok);
    for (const p of ENVIRONMENT_PROFILES) {
      ok(p.label);
      const text = profileText(p, false);
      assert.notEqual(text.tagline, p.tagline, p.id);
      assert.doesNotMatch(`${text.tagline} ${text.description}`, JARGON, p.id);
      assert.equal(profileText(p, true).description, p.description);
    }
    for (const p of Object.values(SUBSTRATE_PROFILES)) [p.label, p.shortLabel].forEach(ok);
    assert.equal(plain("Дольше всех под H₂O₂"), "Дольше всех под перекисью водорода");
    assert.equal(plain("Скачок pH"), "Скачок кислотности");
  });

  it("changes nothing in the scientific view and keeps the volume exact", () => {
    for (const line of [...chronicle(), ...Object.values(ROLE_LABEL)]) assert.equal(plainText(line, true), line);
    assert.equal(volumeName(0.59, true), "0,59 мкл");
    assert.equal(volumeName(0.59, false), "0,59 мм³");
    assert.equal(plain("Объём 60.00 мкл приведён к 52.6 мкл"), "Объём 60,00 мм³ приведён к 52,6 мм³");
  });
});
