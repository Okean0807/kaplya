import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { CX, CY } from "../sim/world/shared.ts";
import { World } from "../sim/world.ts";
import { countForm } from "../sim/blood/blood.ts";
import { DISEASE_IDS, type DiseaseId } from "../sim/blood/clinic.ts";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { startBlood } from "./blood.ts";
import { Chronicle, EVENT_TEXT, readWatch, testStrip, type EventId, type Watch } from "./blood-chronicle.ts";
import { bloodSprites, FX_LIMIT, MAX_BLOOD_SPRITES, NET_GERMS } from "./blood-fx.ts";
import { beatsPerSecond, PICTURE_NOTE, rhythm, RHYTHM_SPRITES, rhythmSprites } from "./blood-rhythm.ts";
import { DISEASES } from "./clinic-tools.ts";
import { SANDBOX_NOTE, sowThreat, THREAT_LIMIT, THREAT_TEXT, threatRefusal } from "./blood-threats.ts";
import { DropFx, MAX_SPRITES, type Sprite } from "./drop-fx.ts";
import { buildCase, CASE_RULES, type CaseReading, type CaseState, type DutyCase, dutyCase, judge, readCase, RULE_TEXT, startCase, threatLeft } from "./duty-case.ts";
import { actWithTool } from "./easy-tools.ts";
import { FX_SHAPES } from "./fx-paint.ts";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const healthy = (seed = 7) => {
  const w = new World(seed);
  startBlood(w, "healthy");
  return w;
};
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 30); i++) w.step(1 / 30);
};
const saved = (w: World) => JSON.stringify(w.capture());
const sow = (w: World, id: DiseaseId, x = CX, y = CY) => actWithTool(w, { kind: "clinic", id }, { x, y }, false);

/** Runs `body` with the random source of the platform cut off. */
function withoutChance(body: () => void) {
  const random = Math.random;
  Math.random = () => assert.fail("a read drew a random number");
  try {
    body();
  } finally {
    Math.random = random;
  }
}

describe("sowing of threats", () => {
  it("puts several threats into one drop, each with its words for both modes", () => {
    const w = healthy();
    DISEASE_IDS.forEach((id, i) => assert.ok(sow(w, id, CX + Math.cos(i) * 150, CY + Math.sin(i) * 150), id));
    for (const id of DISEASE_IDS) assert.ok(threatLeft(w, id) > 0, id);
    run(w, 2);
    for (const id of DISEASE_IDS) assert.ok(THREAT_TEXT[id][0] && THREAT_TEXT[id][1] && THREAT_TEXT[id][0] !== THREAT_TEXT[id][1], id);
    assert.match(SANDBOX_NOTE, /песочницы/);
    // the line under the name on a card of the shelf: longer ones broke in two on a phone 375 px wide
    for (const { habit } of DISEASES) {
      assert.ok(habit.length <= 19, habit);
      for (const words of [EN, DE] as readonly Readonly<Record<string, string>>[]) assert.ok(words[habit]!.length <= 21, words[habit]);
    }
  });

  it("refuses one more portion at the limit and stays in order under spam", () => {
    const w = healthy();
    for (let i = 0; i < 80; i++) for (const id of DISEASE_IDS) sow(w, id);
    assert.ok(countForm(w, "bacterium") <= THREAT_LIMIT.bacterium);
    assert.ok(countForm(w, "candida") <= THREAT_LIMIT.candida);
    // the last touch under a limit still brings its whole portion
    assert.ok(w.living() < THREAT_LIMIT.living + 12, String(w.living()));
    assert.ok(w.blood!.adaptive.particles.length < THREAT_LIMIT.virus + 10);
    assert.ok(threatRefusal(w, "sepsis"));
    const before = saved(w);
    assert.equal(sow(w, "sepsis"), false);
    assert.equal(saved(w), before, "a refused touch changes nothing");
    run(w, 1);
  });

  it("does not refuse what brings no cells because the drop is crowded", () => {
    const w = healthy();
    for (let i = 0; w.living() < THREAT_LIMIT.living && i < 200; i++) actWithTool(w, { kind: "clinic", id: "transfusion" }, { x: CX, y: CY }, false);
    assert.ok(w.living() >= THREAT_LIMIT.living);
    for (const id of ["malaria", "spyVirus", "stormVirus", "autoimmune"] as const) assert.equal(threatRefusal(w, id), null, id);
    // a clot brings platelets, and the refusal says so
    assert.match(threatRefusal(w, "clot")!, /клетки-заплатки/);
  });

  it("sows from the panel of «Наука» through the same action, and leaves an untouched drop alone", () => {
    const w = healthy();
    assert.equal(w.blood!.clinic, undefined);
    assert.ok(sowThreat(w, "candida"));
    assert.ok(w.blood!.clinic, "the first sowing turns the drop to the rules of the sandbox");
    assert.match(source("../components/drawers/blood-panel.tsx"), /SANDBOX_NOTE/);
  });
});

// ---------------------------------------------------------------- the doctor on duty

/** Touches the matching remedy at the targets of a threat. */
function treat(w: World, id: DiseaseId): boolean {
  const b = w.blood!;
  const at = (i: number) => w.find(i) ?? { x: CX, y: CY };
  const form = (f: string) => w.orgs.filter((o) => !o.dead && o.form === f);
  const shots: [Parameters<World["treat"]>[0], { x: number; y: number }[]][] =
    id === "sepsis"
      ? [["antibiotic", form("bacterium")], ["phage", form("bacterium")]]
      : id === "malaria"
        ? [["antiparasite", [...[...b.disease.parasites.keys()].map(at), ...b.disease.free]]]
        : id === "spyVirus" || id === "stormVirus"
          ? [["antiviral", [...b.adaptive.particles, ...[...b.adaptive.infected.keys()].map(at)]]]
          : id === "blasts"
            ? [["chemo", form("blast")]]
            : id === "candida"
              ? [["antifungal", form("candida")]]
              : id === "clot"
                ? [["lytic", [...(b.clinic?.threads ?? []).map((t) => at(t.a)), ...[...(b.clinic?.sticky ?? [])].map(at)]]]
                : [["steroid", (b.clinic?.rage ?? 0) > 0 ? [{ x: CX, y: CY }] : []]];
  let done = false;
  for (const [tool, targets] of shots) {
    const picked: { x: number; y: number }[] = [];
    for (const p of targets) if (picked.length < 3 && picked.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 90)) picked.push({ x: p.x, y: p.y });
    for (const p of picked) done = w.treat(tool, p.x, p.y) || done;
  }
  return done;
}

function play(c: DutyCase, { remedy, from = 0 }: { remedy: boolean; from?: number }): { s: CaseState; reading: CaseReading } {
  const w = new World(1);
  assert.ok(w.applyCapture(buildCase(c)) !== false);
  w.paused = false;
  let s = startCase(readCase(w, c));
  let reading = readCase(w, c);
  for (let t = 0; t <= CASE_RULES.deadline + 40; t++) {
    if (remedy && t >= from && t % 3 === 0) for (const id of c.threats) if (threatLeft(w, id) > 0 && treat(w, id)) s = { ...s, acted: true };
    reading = readCase(w, c);
    s = judge(s, reading);
    if (s.verdict) break;
    run(w, 1);
  }
  return { s, reading };
}

const only = (id: DiseaseId, conditions: DutyCase["conditions"] = []): DutyCase => ({ seed: 7, threats: [id], conditions });

describe("doctor on duty", () => {
  it("builds the same case from the same number, one or two threats, without a draw outside the model", () => {
    const seen = new Set<string>();
    withoutChance(() => {
      for (let seed = 0; seed < 400; seed++) {
        const c = dutyCase(seed);
        assert.deepEqual(dutyCase(seed), c);
        assert.ok(c.threats.length === 1 || (c.threats.length === 2 && c.threats[0] !== c.threats[1]));
        const eating = c.threats.filter((d) => d === "sepsis" || d === "malaria" || d === "autoimmune");
        assert.ok(eating.length < 2);
        if (c.conditions.includes("anemia")) assert.equal(eating.length, 0);
        for (const d of c.threats) seen.add(d);
      }
    });
    assert.equal(seen.size, DISEASE_IDS.length);
    const c = dutyCase(1234);
    const first = buildCase(c);
    healthy(99);
    assert.equal(buildCase(c), first, "whatever has happened in between");
    const w = new World(1);
    w.applyCapture(first);
    assert.equal(w.paused, true);
    assert.equal(w.speed, 1);
    assert.ok(w.blood);
  });

  it("can take every one of the eight threats down to a full remission with the matching remedy", () => {
    for (const id of DISEASE_IDS) {
      const { s } = play(only(id), { remedy: true });
      assert.equal(s.verdict, "remission", `${id}: ${s.verdict} ${s.reason}`);
    }
  });

  it("never gives a remission to a player who does nothing", () => {
    // these go by themselves: a neutral outcome, not a win
    for (const id of ["stormVirus", "spyVirus", "autoimmune"] as const) assert.equal(play(only(id), { remedy: false }).s.verdict, "faded", id);
    assert.equal(play(only("malaria"), { remedy: false }).s.reason, "red");
    assert.equal(play(only("sepsis"), { remedy: false }).s.reason, "red");
    assert.equal(play(only("blasts"), { remedy: false }).s.reason, "acid");
    // and whatever the counters do, without a remedy the rules have no way to a win
    const start: CaseReading = { time: 0, red: 40, defenders: 12, ph: 7.4, left: 5 };
    const gone = [50, 80, 200].map((time) => ({ ...start, time, left: 0 }));
    assert.equal(gone.reduce(judge, startCase(start)).verdict, "faded");
  });

  it("keeps the shares of the red cells fair when the case starts short of them", () => {
    for (const id of ["stormVirus", "clot"] as const) {
      const { s } = play(only(id, ["anemia"]), { remedy: true });
      assert.equal(s.startRed, 26, id);
      assert.equal(s.verdict, "remission", `${id}: ${s.verdict} ${s.reason}`);
    }
  });

  it("judges all the outcomes from the counters", () => {
    const start: CaseReading = { time: 0, red: 40, defenders: 12, ph: 7.4, left: 5 };
    const acted = { ...startCase(start), acted: true };
    const read = (time: number, over: Partial<CaseReading> = {}): CaseReading => ({ ...start, time, left: 0, ...over });
    const after = (s: CaseState, ...readings: CaseReading[]) => readings.reduce(judge, s);
    assert.equal(after(acted, read(50)).verdict, null, "not beaten until it stays away");
    assert.equal(after(acted, read(50), read(80)).verdict, "remission");
    assert.equal(after(acted, read(50), read(80, { red: 27 })).verdict, "pyrrhic");
    assert.equal(after(acted, read(50), read(80, { defenders: 9 })).verdict, "pyrrhic");
    assert.equal(after(acted, read(50), read(80, { ph: 7.2 })).verdict, "pyrrhic");
    assert.equal(after(startCase(start), read(50), read(80)).verdict, "faded");
    // a remedy after the threat has already gone does not make it a win
    assert.equal(after({ ...after(startCase(start), read(50)), acted: true }, read(80)).verdict, "faded");
    assert.equal(after(acted, read(50), read(80), read(90, { left: 2 })).reason, "returned");
    assert.equal(after(acted, read(50, { red: 9 })).reason, "red");
    assert.equal(after(acted, read(50, { ph: 7.05 })).reason, "acid");
    assert.equal(after(acted, read(CASE_RULES.deadline, { left: 1 })).reason, "time");
    const closed = after(acted, read(50), read(80), read(CASE_RULES.deadline));
    assert.equal(judge(closed, read(900, { red: 0 })).verdict, "remission", "old age after the limit changes nothing");
  });

  it("tells the numbers of its rules as they are", () => {
    const text = RULE_TEXT.join(" ");
    for (const n of [CASE_RULES.clearSeconds, CASE_RULES.deadline, CASE_RULES.keepRed * 100, CASE_RULES.keepDefenders * 100, CASE_RULES.lostRed * 100]) assert.ok(text.includes(String(n)), String(n));
    for (const ph of [CASE_RULES.keepPh, CASE_RULES.lostPh]) assert.ok(text.includes(ph.toFixed(2).replace(".", ",")), String(ph));
  });

  it("keeps the diagnosis until it is revealed", () => {
    const hud = source("../components/blood/blood-hud.tsx");
    assert.match(hud, /\{revealed \? \([\s\S]*?data-diagnosis[\s\S]*?clinicEntry\(id\)\.name/);
    assert.match(hud, /Диагноз скрыт/);
    assert.match(hud, /\{blind\s*\? null/);
    assert.match(source("../components/easy/easy-dock.tsx"), /shelf\.id === "diseases" && noThreats \? \[\]/);
    assert.match(source("../components/drawers/blood-panel.tsx"), /\{blind \? \(/);
    for (const [id, line] of Object.entries(EVENT_TEXT)) assert.ok(!/бласт|паразит|вирус|бактери|лейк|малян|маляри|грибк|тромб/i.test(line.hidden), id);
  });
});

// ---------------------------------------------------------------- chronicle and test strip

describe("chronicle and test strip", () => {
  const calm: Watch = { time: 0, red: new Map(Array.from({ length: 10 }, (_, i) => [i, 5])), storm: 0, fever: 0, antibodies: 0, unmarked: 0, ph: 7.4, oxygen: 0.7, shock: 0, damped: false, sugar: false, fed: false, wounds: 0, clumped: 0, bursts: 0, histamine: 0, sickled: 0, links: 0, protein: 0, rage: false };
  const feed = (book: Chronicle, readings: Partial<Watch>[], step = 1) => readings.map((r, i) => book.feed({ ...calm, ...r, time: (i + 1) * step }, (i + 1) * 5000));

  it("says nothing in a healthy drop, also while its cells die of age", () => {
    const w = healthy();
    const book = new Chronicle();
    for (let t = 0; t < 130; t += 10) {
      assert.equal(book.feed(readWatch(w), t * 1000), null, String(t));
      run(w, 10);
    }
    const old = new Chronicle();
    const aged = { ...calm, red: new Map(Array.from({ length: 10 }, (_, i) => [i, 897])) };
    old.feed(aged, 0);
    assert.equal(old.feed({ ...aged, time: 4, red: new Map() }, 5000), null);
  });

  it("does not take the start of a case short of red cells for a loss", () => {
    const w = new World(1);
    w.applyCapture(buildCase({ seed: 7, threats: ["clot"], conditions: ["anemia", "lowOxygen"] }));
    const book = new Chronicle();
    assert.equal(book.feed(readWatch(w), 0), null);
    assert.equal(book.feed(readWatch(w), 5000), null);
  });

  it("tells each change once, keeps a pause between lines and the same line away", () => {
    const book = new Chronicle();
    assert.deepEqual(feed(book, [{}, { storm: 2 }, { storm: 2 }, { storm: 0 }, { storm: 2 }]), [null, "storm", null, null, null]);
    const two = new Chronicle();
    two.feed(calm, 0);
    assert.equal(two.feed({ ...calm, time: 1, ph: 7.2, unmarked: 1 }, 5000), "escape");
    assert.equal(two.feed({ ...calm, time: 2, ph: 7.2, unmarked: 1 }, 6000), null, "a pause between two lines");
    assert.equal(two.feed({ ...calm, time: 3, ph: 7.2, unmarked: 1 }, 10000), "acid", "what has waited is told");
    const lost = new Chronicle();
    lost.feed(calm, 0);
    assert.equal(lost.feed({ ...calm, time: 2, red: new Map([...calm.red].slice(0, 4)) }, 5000), "lysis");
    const all: EventId[] = ["lysis", "storm", "antibody", "escape", "acid", "oxygen", "fever", "shock", "damped", "fed", "sugar", "wound", "sealed", "clumps", "histamine", "calmed", "sickle", "microclot", "thick", "thinned", "misfire"];
    assert.deepEqual(Object.keys(EVENT_TEXT).sort(), all.sort());
  });

  it("tells the prices of stage B1: the sugar is the blasts' only where they are", () => {
    const told = (sown: boolean, tool: "drip" | "steroid") => {
      const w = healthy();
      if (sown) sow(w, "blasts");
      const book = new Chronicle();
      book.feed(readWatch(w), 0);
      actWithTool(w, { kind: "clinic", id: tool }, { x: CX, y: CY }, false);
      run(w, 0.5);
      return book.feed(readWatch(w), 5000);
    };
    assert.equal(told(true, "drip"), "fed");
    assert.equal(told(false, "drip"), "sugar");
    assert.equal(told(false, "steroid"), "damped");
    const book = new Chronicle();
    book.feed(calm, 0);
    assert.equal(book.feed({ ...calm, time: 1, shock: 3 }, 5000), "shock");
  });

  it("reads only", () => {
    const w = healthy();
    for (const id of DISEASE_IDS) sow(w, id);
    actWithTool(w, { kind: "clinic", id: "serum" }, { x: CX, y: CY }, false);
    run(w, 3);
    const before = saved(w);
    withoutChance(() => {
      new Chronicle().feed(readWatch(w), 0);
      testStrip(w);
      bloodSprites(w, 1000, []);
      rhythmSprites(w, 1000, false, 400, []);
      for (const id of DISEASE_IDS) threatRefusal(w, id);
      readCase(w, only("sepsis"));
    });
    assert.equal(saved(w), before);
    for (const file of ["./blood-chronicle.ts", "./blood-rhythm.ts", "./blood-threats.ts", "./duty-case.ts", "./blood-fx.ts", "../components/blood/blood-hud.tsx"]) {
      assert.ok(!/simRandom\s*\(|Math\.random\s*\(|ensureLazy\s*\(/.test(source(file)), file);
    }
  });

  it("shows three signals, green in a healthy drop", () => {
    const w = healthy();
    assert.deepEqual(testStrip(w).map((s) => [s.id, s.level]), [["acid", 0], ["storm", 0], ["hidden", 0]]);
    sow(w, "malaria");
    assert.equal(testStrip(w)[2]!.level, 1);
    sow(w, "sepsis");
    sow(w, "malaria", CX + 120);
    assert.equal(testStrip(w)[2]!.level, 2);
    w.blood!.clinic!.fever = 0.9;
    assert.equal(testStrip(w)[1]!.level, 2);
  });
});

// ---------------------------------------------------------------- pictures

describe("visual accents and the rhythm", () => {
  const sprites = (w: World) => {
    const out: Sprite[] = [];
    bloodSprites(w, 0, out);
    return out;
  };

  it("outlines a blast that has lost its marker", () => {
    const w = healthy();
    sow(w, "blasts");
    assert.equal(sprites(w).filter((s) => s.shape === "escape").length, 0);
    const [id] = [...w.blood!.leukemia.blasts.keys()];
    w.blood!.leukemia.blasts.get(id!)!.marker = 0;
    const marked = sprites(w).filter((s) => s.shape === "escape");
    assert.equal(marked.length, 1);
    const cell = w.find(id!)!;
    assert.deepEqual([marked[0]!.x, marked[0]!.y], [cell.x, cell.y]);
  });

  it("shows antibodies on the germs where there are many, without moving a cell", () => {
    const w = healthy();
    sow(w, "sepsis");
    const before = sprites(w).filter((s) => s.shape === "antibody").length;
    w.treat("serum", CX, CY);
    w.blood!.clinic!.tags.clear();
    const places = w.orgs.map((o) => `${o.x},${o.y}`).join();
    assert.ok(sprites(w).filter((s) => s.shape === "antibody").length > before);
    assert.equal(w.orgs.map((o) => `${o.x},${o.y}`).join(), places);
  });

  it("draws a net only among many bacteria, and only a few", () => {
    const w = healthy();
    sow(w, "sepsis");
    assert.equal(sprites(w).filter((s) => s.shape === "web").length, 0);
    for (let i = 0; i < 8; i++) sow(w, "sepsis");
    const germs = w.orgs.filter((o) => !o.dead && o.form === "bacterium");
    assert.ok(germs.length >= NET_GERMS.drop);
    // the neutrophils stand among them
    for (const o of w.orgs) if (o.form === "neutrophil") [o.x, o.y] = [germs[0]!.x, germs[0]!.y];
    const webs = sprites(w).filter((s) => s.shape === "web").length;
    assert.ok(webs > 0 && webs <= FX_LIMIT.nets, String(webs));
  });

  it("stays within the budget of one instanced mesh, and stands still with reduced motion", () => {
    const w = healthy();
    for (let i = 0; i < 40; i++) for (const id of DISEASE_IDS) sow(w, id);
    for (let i = 0; i < 12; i++) w.treat("serum", CX + Math.cos(i) * 180, CY + Math.sin(i) * 180);
    for (const [, st] of w.blood!.leukemia.blasts) st.marker = 0;
    const out = sprites(w);
    assert.ok(out.length <= MAX_BLOOD_SPRITES, String(out.length));
    for (const s of out) assert.ok(FX_SHAPES.includes(s.shape) && Number.isFinite(s.x + s.y + s.size + s.alpha + s.turn));
    const fx = new DropFx();
    fx.reduced = true;
    const amb = { warm: 0, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: true };
    const still = (now: number) => fx.sprites(amb, now, 400, w);
    assert.ok(still(1000).length <= MAX_SPRITES);
    assert.deepEqual(still(1000), still(9000));
  });

  it("beats faster with adrenaline and with fever, and is only a picture", () => {
    assert.ok(beatsPerSecond("adrenaline", 0) > beatsPerSecond("rest", 0));
    assert.ok(beatsPerSecond("stasis", 0) < beatsPerSecond("rest", 0));
    assert.ok(beatsPerSecond("rest", 1) > beatsPerSecond("rest", 0));
    const w = healthy();
    const before = saved(w);
    for (const id of ["rest", "adrenaline", "stasis"] as const) {
      rhythm.id = id;
      const out: Sprite[] = [];
      rhythmSprites(w, 1000, false, 400, out);
      rhythmSprites(w, 1400, false, 400, out);
      assert.equal(out.length, RHYTHM_SPRITES * 2);
    }
    rhythm.id = "rest";
    assert.equal(saved(w), before);
    assert.match(PICTURE_NOTE, /только рисунок/);
    for (const file of ["../components/blood/blood-hud.tsx", "../components/drawers/blood-panel.tsx"]) assert.match(source(file), /\{PICTURE_NOTE\}/, file);
    const water: Sprite[] = [];
    rhythmSprites(new World(3), 0, false, 400, water);
    assert.equal(water.length, 0);
  });
});
