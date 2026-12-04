// node --experimental-strip-types scripts/diag-lifecycle.ts <mode> [out.json]
// Phase 12, part 0: diagnosis of the life cycle. Reads the world, never changes the model.
// modes: presets | sandbox | algaeP | persister
import { writeFileSync } from "node:fs";
import { World, PRESETS, CX, CY } from "../src/sim/world.ts";
import { reserveReadiness } from "../src/sim/physiology/model.ts";
import type { Organism } from "../src/sim/world/shared.ts";

const mode = process.argv[2] ?? "presets";
const outPath = process.argv[3];
const DT = 0.1;

function emptyLab(seed: number, c: { organic?: number; nitrogen?: number; phosphorus?: number } = {}) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  for (const o of w.orgs) o.dead = true;
  w.recount();
  w.applyLabControls({ ...c, book: true });
  return w;
}

function ring(w: World, preset: keyof typeof PRESETS, n: number, r = 60) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    w.sow(PRESETS[preset], CX + Math.cos(a) * r, CY + Math.sin(a) * r);
  }
}

const live = (w: World) => w.orgs.filter((o) => !o.dead);
const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

/** Which gate of reproduce() stops this cell right now (first failing, in the order the code reads them). */
function blocker(w: World, o: Organism): string {
  if (o.dormant || o.physio === "persister" || (o.phys?.damage ?? 0) > 1 || o.nutrientStress > 0.85) return "state";
  const neighbors = w.countNear(o, 42);
  const rare = w.producers < 48 && o.photo >= 0.5 ? 0.55 : 1;
  const latchTax = o.latch > 0.55 ? 1.12 : 1;
  const threshold = (24 + o.size * 12 + neighbors * 4.5) * rare * latchTax;
  const room = Math.max(4, o.latch > 0.55 ? 12 : 7) + (w.producers < 48 && o.photo >= 0.5 ? 5 : 0);
  const ready = reserveReadiness(o.reduced, o.reducedN, o.reducedP, Math.max(1e-12, o.structuralC));
  const need = o.genes?.mode === "fission" ? 0.46 : 0.34;
  if (o.energy < threshold) return "energy";
  if (ready + 1e-12 < need) return "reserve";
  if (o.age < (o.latch > 0.55 ? 6.5 : 5.5)) return "age";
  if (neighbors > room) return "crowd";
  return "free";
}

type Series = { t: number; n: number; energy: number; readiness: number; red: number; redN: number; redP: number; limC: number; limN: number; limP: number; limO2: number; limL: number };

function runPreset(seed: number, preset: keyof typeof PRESETS, cond: { organic: number; nitrogen: number; phosphorus: number }, seconds: number) {
  const w = emptyLab(seed, cond);
  const deaths: Record<string, number> = {};
  const note = w.note.bind(w);
  w.note = ((kind: string, detail: string) => {
    if (kind === "death") deaths[detail] = (deaths[detail] ?? 0) + 1;
    return note(kind as never, detail as never);
  }) as typeof w.note;
  const N0 = 16;
  ring(w, preset, N0);
  const seen = new Map<number, { born: number; died: number | null }>();
  for (const o of live(w)) seen.set(o.id, { born: 0, died: null });
  const blocked: Record<string, number> = {};
  let firstBirth: number | null = null;
  let doubling: number | null = null;
  let births = 0;
  const series: Series[] = [];
  const steps = Math.round(seconds / DT);
  for (let i = 1; i <= steps; i++) {
    w.step(DT);
    const t = i * DT;
    const l = live(w);
    for (const o of l) if (!seen.has(o.id)) { seen.set(o.id, { born: t, died: null }); births++; if (firstBirth === null) firstBirth = t; }
    const alive = new Set(l.map((o) => o.id));
    for (const [id, rec] of seen) if (rec.died === null && !alive.has(id)) rec.died = t;
    if (doubling === null && l.length >= 2 * N0) doubling = t;
    if (i % 5 === 0) for (const o of l) { const b = blocker(w, o); blocked[b] = (blocked[b] ?? 0) + 1; }
    if (i % 100 === 0) {
      const p = l.map((o) => o.phys).filter((x) => x);
      series.push({
        t, n: l.length, energy: mean(l.map((o) => o.energy)),
        readiness: mean(l.map((o) => reserveReadiness(o.reduced, o.reducedN, o.reducedP, Math.max(1e-12, o.structuralC)))),
        red: mean(l.map((o) => o.reduced / Math.max(1e-12, o.structuralC))),
        redN: mean(l.map((o) => o.reducedN / Math.max(1e-12, o.structuralC))),
        redP: mean(l.map((o) => o.reducedP / Math.max(1e-12, o.structuralC))),
        limC: mean(p.map((x) => x!.limitC)), limN: mean(p.map((x) => x!.limitN)), limP: mean(p.map((x) => x!.limitP)),
        limO2: mean(p.map((x) => x!.limitO2)), limL: mean(p.map((x) => x!.limitLight)),
      });
    }
  }
  const lifetimes = [...seen.values()].filter((r) => r.died !== null && r.born === 0).map((r) => r.died!);
  return { firstBirth, doubling, births, final: live(w).length, lifetime: lifetimes.length ? mean(lifetimes) : null, deaths, blocked, series };
}

const COND = {
  std: { organic: 0.24, nitrogen: 0.2, phosphorus: 0.12 },
  rich: { organic: 0.72, nitrogen: 0.6, phosphorus: 0.36 },
  poor: { organic: 0.072, nitrogen: 0.06, phosphorus: 0.036 },
};

const result: Record<string, unknown> = {};

if (mode === "presets") {
  const names = Object.keys(PRESETS) as (keyof typeof PRESETS)[];
  const seeds = [1, 2, 3, 4, 5];
  const only = process.argv[4];
  for (const name of names) {
    if (only && name !== only) continue;
    for (const [cn, cond] of Object.entries(COND)) {
      const runs = seeds.map((s) => runPreset(s, name, cond, 300));
      const fb = runs.map((r) => r.firstBirth).filter((x): x is number => x !== null);
      const db = runs.map((r) => r.doubling).filter((x): x is number => x !== null);
      const lt = runs.map((r) => r.lifetime).filter((x): x is number => x !== null);
      const deaths: Record<string, number> = {};
      const blocked: Record<string, number> = {};
      for (const r of runs) {
        for (const [k, v] of Object.entries(r.deaths)) deaths[k] = (deaths[k] ?? 0) + v;
        for (const [k, v] of Object.entries(r.blocked)) blocked[k] = (blocked[k] ?? 0) + v;
      }
      const bt = Object.values(blocked).reduce((s, x) => s + x, 0) || 1;
      const row = {
        firstBirthMean: fb.length ? mean(fb) : null, firstBirthRuns: fb.length,
        doublingMean: db.length ? mean(db) : null, doublingRuns: db.length,
        birthsMean: mean(runs.map((r) => r.births)), finalMean: mean(runs.map((r) => r.final)),
        lifetimeMean: lt.length ? mean(lt) : null, deaths,
        blockedShare: Object.fromEntries(Object.entries(blocked).map(([k, v]) => [k, +(v / bt).toFixed(3)])),
        series: runs[0]!.series,
      };
      result[`${name}/${cn}`] = row;
      console.log(name.padEnd(9), cn.padEnd(5), "1st", row.firstBirthMean?.toFixed(1) ?? "-", `(${fb.length}/5)`, "dbl", row.doublingMean?.toFixed(0) ?? "-", "births", row.birthsMean.toFixed(1), "final", row.finalMean.toFixed(1), "life", row.lifetimeMean?.toFixed(0) ?? "-", JSON.stringify(deaths), JSON.stringify(row.blockedShare));
    }
  }
}

if (mode === "sandbox") {
  for (const seed of [1, 3, 7, 42, 99]) {
    const w = new World(seed);
    const deaths: Record<string, number> = {};
    const note = w.note.bind(w);
    w.note = ((kind: string, detail: string) => {
      if (kind === "death") deaths[detail] = (deaths[detail] ?? 0) + 1;
      return note(kind as never, detail as never);
    }) as typeof w.note;
    const rows: unknown[] = [];
    let births = 0;
    const ids = new Set(live(w).map((o) => o.id));
    for (let i = 1; i <= 3000; i++) {
      w.step(1 / 30);
      for (const o of live(w)) if (!ids.has(o.id)) { ids.add(o.id); births++; }
      if (i % 150 === 0) {
        const l = live(w);
        const roles: Record<string, number> = {};
        for (const o of l) { const r = o.photo > 0.45 ? "photo" : o.hunt > 0.4 ? "hunt" : "hetero"; roles[r] = (roles[r] ?? 0) + 1; }
        rows.push({ step: i, n: l.length, roles, weather: w.weather, volumeUl: +w.geometry.volumeUl.toFixed(3), temp: +w.temperatureC.toFixed(1), o2: +w.chemicals.oxygen.mean().toFixed(3), doc: +w.chemicals.doc.mean().toFixed(3), P: +w.chemicals.phosphate.mean().toFixed(3), N: +(w.chemicals.ammonium.mean() + w.chemicals.nitrate.mean()).toFixed(3), energy: +mean(l.map((o) => o.energy)).toFixed(1), births, deaths: { ...deaths } });
      }
    }
    result[`sandbox-${seed}`] = rows;
    const last = rows[rows.length - 1] as { n: number };
    const min = Math.min(...(rows as { n: number }[]).map((r) => r.n));
    console.log("seed", seed, "final", last.n, "min", min, "births", births, JSON.stringify(deaths));
  }
}

if (mode === "algaeP") {
  for (const P of [0.005, 0.01, 0.02, 0.03, 0.06, 0.12, 0.3, 0.6]) {
    const runs = [1, 2, 3].map((s) => runPreset(s, "algae", { organic: 0.24, nitrogen: 0.2, phosphorus: P }, 120));
    const fb = runs.map((r) => r.firstBirth).filter((x): x is number => x !== null);
    const last = runs[0]!.series[runs[0]!.series.length - 1]!;
    const bt = Object.values(runs[0]!.blocked).reduce((s, x) => s + x, 0) || 1;
    result[`P=${P}`] = { firstBirth: fb, births: runs.map((r) => r.births), series: runs[0]!.series, blocked: runs[0]!.blocked };
    console.log("P", String(P).padEnd(6), "first", fb.map((x) => x.toFixed(0)).join(",") || "-", "births", runs.map((r) => r.births).join(","), "limP", last.limP.toFixed(2), "limN", last.limN.toFixed(2), "limL", last.limL.toFixed(2), "ready", last.readiness.toFixed(2), "redP/C", last.redP.toFixed(4), JSON.stringify(Object.fromEntries(Object.entries(runs[0]!.blocked).map(([k, v]) => [k, +(v / bt).toFixed(2)]))));
  }
}

if (mode === "persister") {
  const dose = (w: World) => { for (let k = 0; k < 4; k++) w.addSubstance("antibiotic", 0.05 * w.geometry.volumeUl, CX, CY); };
  for (const state of ["active", "persister", "dormant"] as const) {
    const w = emptyLab(4);
    ring(w, "scavenger", 16);
    for (const o of live(w)) {
      o.energy = 60;
      if (state === "persister") o.physio = "persister";
      if (state === "dormant") { o.dormant = true; o.physio = "dormant"; }
    }
    w.markBooks();
    dose(w);
    const rows: unknown[] = [];
    for (let i = 1; i <= 900; i++) {
      w.step(DT);
      if (i % 50 === 0) {
        const l = live(w);
        rows.push({ t: +(i * DT).toFixed(0), n: l.length, energy: +mean(l.map((o) => o.energy)).toFixed(1), persisters: l.filter((o) => o.physio === "persister").length, drug: +(w.chemicals.lazy?.fields.antibiotic?.mean() ?? 0).toFixed(4), upkeep: +mean(l.map((o) => o.upkeep)).toFixed(2), hetero: +mean(l.map((o) => (o as unknown as { lastHetero?: number }).lastHetero ?? 0)).toFixed(2) });
      }
    }
    result[state] = rows;
    console.log(state, JSON.stringify(rows.filter((_, i) => i % 3 === 0)));
  }
}

if (outPath) writeFileSync(outPath, JSON.stringify(result));
