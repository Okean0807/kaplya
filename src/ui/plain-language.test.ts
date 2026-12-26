import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { pipetteSubstances, SUBSTANCES } from "../sim/chemistry/substances.ts";
import { LOCI } from "../sim/genetics/genome.ts";
import { ROLE_KEYS } from "../sim/world/shared.ts";
import { DOMAIN_LABEL, PHYSIO_LABEL, ZONE_LABEL } from "./inspect.ts";
import {
  PLAIN_FIELD,
  PLAIN_SUBSTANCE,
  PLAIN_GATE,
  PLAIN_STRESS,
  acidityName,
  cellStatus,
  cocktailText,
  domainName,
  energyShare,
  healthShare,
  infectionName,
  lengthName,
  loadScience,
  locusName,
  physioName,
  reagentDose,
  reagentName,
  reagentRole,
  roleName,
  saveScience,
  substanceName,
  zoneName,
} from "./plain-language.ts";
import { COCKTAILS, REAGENTS, deliveriesOf, doseChips, reagentById } from "./reagents.ts";

const BANNED_CLAIMS_RE =
  /(физически точн|реалистичн|доказывает биолог|как в природе|настоящая биолог|верифицирован|calibrated against real|true to nature|physically exact)/i;
/** Formulas, letters of science and units that the plain view must not show. */
const JARGON = /[₀-₉⁺⁻]|\b(?:pH|DOC|EPS|EDTA|IC50|NaCl|ROS)\b|ЭДТА|ЭПС|АФК|укариот|ерсистер|литич|лизоген|мкл|мкм|мкМ|локус/;
const plainOk = (text: string, where: string) => {
  assert.ok(text.trim().length > 1, where);
  assert.doesNotMatch(text, JARGON, where);
};

describe("plain language", () => {
  it("has an everyday name without formulas for everything the user can meet", () => {
    assert.deepEqual(Object.keys(PLAIN_SUBSTANCE).sort(), SUBSTANCES.map((s) => s.id).sort());
    for (const s of SUBSTANCES) plainOk(substanceName(s.id, false), s.id);
    for (const [id, text] of Object.entries(PLAIN_FIELD)) plainOk(text, id);
    for (const id of Object.keys(PHYSIO_LABEL) as (keyof typeof PHYSIO_LABEL)[]) plainOk(physioName(id, false), id);
    for (const id of Object.keys(DOMAIN_LABEL) as (keyof typeof DOMAIN_LABEL)[]) plainOk(domainName(id, false), id);
    for (const id of Object.keys(ZONE_LABEL) as (keyof typeof ZONE_LABEL)[]) plainOk(zoneName(id, false), id);
    for (const text of [...Object.values(PLAIN_STRESS), ...Object.values(PLAIN_GATE)]) plainOk(text, "cell card");
    for (const id of ROLE_KEYS) plainOk(roleName(id, false), id);
    for (const id of [...LOCI, "catalase" as const]) plainOk(locusName(id, false), id);
    for (const lysogenic of [true, false]) plainOk(infectionName({ lysogenic }, false), "infection");
    for (const pH of [3, 6, 7.4, 8.5, 11]) plainOk(acidityName(pH, false), `pH ${pH}`);
    for (const r of REAGENTS) {
      plainOk(reagentName(r, false), r.id);
      plainOk(reagentRole(r, false), r.id);
      for (const mode of deliveriesOf(r)) {
        const words = doseChips(r, mode).map((d) => reagentDose(r, mode, d, false));
        for (const text of words) plainOk(text, r.id);
        if (r.kind.type === "substance") assert.deepEqual(words, ["мало", "норма", "много"], `${r.id} ${mode}`);
      }
    }
    for (const c of COCKTAILS) {
      plainOk(cocktailText(c, false).label, c.id);
      plainOk(cocktailText(c, false).role, c.id);
    }
  });

  it("keeps different states apart and returns the old terms in the scientific view", () => {
    const states = Object.keys(PHYSIO_LABEL) as (keyof typeof PHYSIO_LABEL)[];
    assert.equal(new Set(states.map((s) => physioName(s, false))).size, states.length);
    assert.equal(physioName("persister", true), "Персистер");
    assert.equal(domainName("eukaryote", true), "Эукариот");
    assert.equal(reagentName(reagentById("chelator")!, true), "ЭДТА");
    assert.equal(reagentName(reagentById("chelator")!, false), "Нейтрализатор меди");
    assert.equal(lengthName(500, true), "500 мкм");
    assert.equal(lengthName(500, false), "0,5 мм");
    assert.equal(lengthName(5, false), "0,005 мм");
    assert.equal(acidityName(7.64, true), "pH 7,6");
  });

  it("the reagent rack covers every substance of the old pipette", () => {
    const rack = new Set(REAGENTS.flatMap((r) => (r.kind.type === "substance" ? [r.kind.substance] : [])));
    for (const s of pipetteSubstances()) assert.ok(rack.has(s.id), s.id);
  });

  it("says the most urgent thing about a cell first", () => {
    const cell = (p: object) => cellStatus({ infection: null, physio: "active", readyToDivide: false, physiology: { damage: 0 }, ...p }, false);
    assert.equal(cell({}).text, "В порядке");
    assert.equal(cell({ readyToDivide: true }).text, "Готова делиться");
    assert.equal(cell({ physiology: { damage: 1.4 }, readyToDivide: true }).text, "Сильно повреждена");
    assert.equal(cell({ physio: "persister", physiology: { damage: 1.4 } }).text, "В спячке (защита)");
    assert.equal(cell({ infection: { lysogenic: false, latent: true, elapsed: 0 }, physio: "dormant" }).text, "Заражена вирусом");
    assert.deepEqual([0, 1, 2, 9].map(healthShare), [1, 0.5, 0, 0]);
    assert.deepEqual([-3, 0, 45, 90, 200].map(energyShare), [0, 0, 0.5, 1, 1]);
  });

  it("remembers the switch, starts plain and survives a closed storage", () => {
    const map = new Map<string, string>();
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    assert.equal(loadScience(storage), false);
    saveScience(storage, true);
    assert.equal(loadScience(storage), true);
    const closed = { getItem: () => { throw new Error("closed"); }, setItem: () => { throw new Error("closed"); } };
    assert.equal(loadScience(closed), false);
    saveScience(closed, true);
  });

  it("touches neither the world nor its random numbers and makes no banned claim", () => {
    const src = readFileSync(new URL("./plain-language.ts", import.meta.url), "utf8");
    assert.doesNotMatch(src, /simRandom|Math\.random|ensureLazy|ensureGenes/);
    assert.equal(BANNED_CLAIMS_RE.test(src), false);
  });
});
