import { ABX_HALF_LIFE_S, ABX_IC50 } from "../chemistry/phase11.ts";
import { PIPETTE_MAX_MEAN } from "../chemistry/substances.ts";
import { fitHill, isMonotoneDecreasing, relativeTo } from "../lab/dose-response.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import type { CheckResult } from "./types.ts";

/**
 * Phase 11 audit checks: dose-response of the antibiotic, copper conservation, drug decay, glucose carbon,
 * and the invisibility of the lazy substances. Each runs a short, seeded world.
 */

const DT = 1 / 30;

function emptyLab(seed: number) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  for (const o of w.orgs) o.dead = true;
  w.recount();
  return w;
}

function ring(w: World, preset: (typeof PRESETS)[keyof typeof PRESETS], n: number, radius: number) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    w.sow(preset, CX + Math.cos(a) * radius, CY + Math.sin(a) * radius);
  }
}

function synthesis(dose: number, seed: number): number {
  const w = emptyLab(seed);
  w.chemicals.doc.values.fill(0.7);
  w.chemicals.ammonium.values.fill(0.9);
  w.chemicals.phosphate.values.fill(0.9);
  w.chemicals.oxygen.values.fill(0.9);
  ring(w, PRESETS.scavenger, 12, 100);
  for (const o of w.orgs) {
    if (o.dead) continue;
    o.energy = 88;
    o.reduced = 0;
    o.reducedN = 0;
    o.reducedP = 0;
  }
  w.markBooks();
  if (dose > 0) w.chemicals.ensureLazy("antibiotic").addUniform(dose);
  const startC = w.orgs.reduce((s, o) => s + (o.dead ? 0 : o.structuralC + o.reduced), 0);
  for (let i = 0; i < 30 * 14; i++) w.step(DT);
  const endC = w.orgs.reduce((s, o) => s + (o.dead ? 0 : o.structuralC + o.reduced), 0);
  return Math.max(0, endC - startC);
}

export function phase11Checks(): CheckResult[] {
  const out: CheckResult[] = [];

  const doses = [0, 0.01, 0.025, 0.05, 0.1, 0.2];
  const counts = doses.map((d) => synthesis(d, 1) + synthesis(d, 2));
  const rel = relativeTo(counts);
  const fit = fitHill(doses, rel);
  out.push({
    id: "abx.doseResponse",
    kind: "validation",
    domain: "biology",
    name: "Антибиотик: доза–эффект",
    verdict:
      isMonotoneDecreasing(rel, 0.05) && rel[rel.length - 1]! < 0.1 && fit.ic50 > ABX_IC50 / 2 && fit.ic50 < ABX_IC50 * 2 ? "PASS" : "FAIL",
    detail: "Синтез биомассы прокариот не растёт с дозой, на высокой дозе подавляется (< 10%), а IC50 из серии лежит в пределах двух раз от заданного.",
    evidence: { control: counts[0]!, top: counts[counts.length - 1]!, ic50: fit.ic50, modelIc50: ABX_IC50 },
  });

  const decayWorld = emptyLab(2);
  decayWorld.markBooks();
  const lazy = decayWorld.chemicals.ensureLazy("antibiotic");
  lazy.addUniform(0.04);
  decayWorld.chemicals.lazy!.books.antibioticIn += 0.04 * decayWorld.geometry.volumeUl;
  const c0 = lazy.mean();
  for (let i = 0; i < 30 * ABX_HALF_LIFE_S; i++) decayWorld.step(DT);
  const half = lazy.mean() / c0;
  const drugGap = decayWorld.lazyBalance()!.antibiotic;
  out.push({
    id: "abx.decay",
    kind: "verification",
    domain: "chemistry",
    name: "Антибиотик: распад",
    verdict: Math.abs(half - 0.5) < 0.01 && Math.abs(drugGap) < 1e-12 ? "PASS" : "FAIL",
    detail: "За период полураспада остаётся половина, и книга препарата (внесено = в растворе + распалось + связано) сходится.",
    evidence: { remaining: half, halfLifeS: ABX_HALF_LIFE_S, gap: drugGap },
  });

  const gaps: number[] = [];
  for (const eps of [0, 0.1]) {
    const w = emptyLab(3);
    ring(w, PRESETS.scavenger, 16, 60);
    if (eps > 0) w.chemicals.eps.addUniform(eps);
    w.markBooks();
    for (let left = 0.08; left > 1e-12; left -= PIPETTE_MAX_MEAN) w.addSubstance("copper", Math.min(PIPETTE_MAX_MEAN, left) * w.geometry.volumeUl, CX, CY);
    for (let i = 0; i < 30 * 40; i++) w.step(DT);
    gaps.push(Math.abs(w.lazyBalance()!.copper));
  }
  out.push({
    id: "copper.conservation",
    kind: "verification",
    domain: "chemistry",
    name: "Медь: сохранение",
    verdict: Math.max(...gaps) < 1e-12 ? "PASS" : "FAIL",
    detail: "Внесённая медь равна свободной, связанной слизью, осевшей на детрите и накопленной клетками, без слизи и со слизью.",
    evidence: { gapBare: gaps[0]!, gapSlime: gaps[1]! },
  });

  const g = emptyLab(3);
  ring(g, PRESETS.scavenger, 16, 50);
  g.markBooks();
  g.chemicals.ensureLazy("glucose").addUniform(0.2);
  g.chemicals.books.carbonIn += 0.2 * g.geometry.volumeUl;
  for (let i = 0; i < 30 * 20; i++) g.step(DT);
  const carbonGap = g.conservation().carbon.residual;
  out.push({
    id: "glucose.carbon",
    kind: "verification",
    domain: "chemistry",
    name: "Глюкоза: углерод",
    verdict: Math.abs(carbonGap) < 1e-9 ? "PASS" : "FAIL",
    detail: "Глюкоза идёт по пути DOC. Углерод закрытой капли сходится с глюкозой в растворе и в клетках.",
    evidence: { carbonGap },
  });

  const plain = emptyLab(7);
  ring(plain, PRESETS.scavenger, 6, 60);
  plain.addSubstance("doc", 0.03 * plain.geometry.volumeUl, CX, CY);
  for (let i = 0; i < 90; i++) plain.step(DT);
  out.push({
    id: "lazy.invisible",
    kind: "verification",
    domain: "reproducibility",
    name: "Новые вещества не видны, пока их нет",
    verdict: plain.chemicals.lazy === null && !JSON.stringify(plain.capture()).includes('"lazy"') ? "PASS" : "FAIL",
    detail: "Мир, куда не вносили глюкозу, антибиотик или медь, не создаёт их полей и не пишет их в сохранение.",
    evidence: { lazy: plain.chemicals.lazy === null ? "none" : "created" },
  });

  return out;
}
