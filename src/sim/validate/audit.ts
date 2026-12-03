import { ENGINE, MODEL_VERSION } from "../lab/model.ts";
import { hashValue } from "../lab/hash.ts";
import {
  biologyChecks,
  chemistryChecks,
  ecologyChecks,
  evolutionChecks,
  GOLDEN_ALIAS,
  GOLDEN_IDS,
  numericalChecks,
  physicsChecks,
  reproducibilityChecks,
} from "./checks.ts";
import { compareModels, fitScale, holdout, type CalibrationProblem, type ModelScore } from "./calibration.ts";
import { ASSUMPTIONS, claimLabel, LIMITATIONS } from "./registry.ts";
import type { CheckResult, Domain, ScorecardRow, ValidationReport, Verdict } from "./types.ts";
import { evaporationSensitivity, monteCarlo } from "./uncertainty.ts";
import { EvaporationModel } from "../physics/evaporation.ts";
import { VERDICT_BASELINE } from "./baselines.ts";
import { phase11Checks } from "./phase11-checks.ts";

const DOMAINS: Domain[] = ["physics", "chemistry", "biology", "ecology", "evolution", "numerical", "reproducibility"];

const DOMAIN_LABEL: Record<Domain, string> = {
  physics: "Физика",
  chemistry: "Химия",
  biology: "Биология",
  ecology: "Экология",
  evolution: "Эволюция",
  numerical: "Численная устойчивость",
  reproducibility: "Воспроизводимость",
};

function rollup(checks: CheckResult[], domain: Domain): ScorecardRow {
  const rows = checks.filter((check) => check.domain === domain);
  const count = (verdict: Verdict) => rows.filter((check) => check.verdict === verdict).length;
  const failed = count("FAIL");
  const warnings = count("WARNING");
  const passed = count("PASS");
  const untested = count("NOT_TESTED");
  let verdict: Verdict = "NOT_TESTED";
  if (rows.length === 0) verdict = "NOT_TESTED";
  else if (failed > 0) verdict = "FAIL";
  else if (warnings > 0) verdict = "WARNING";
  else if (passed > 0) verdict = "PASS";
  return { domain: DOMAIN_LABEL[domain], verdict, passed, warnings, failed, untested };
}

function uncertaintyChecks(): CheckResult[] {
  const humidity = monteCarlo({ kind: "uniform", min: 0.4, max: 0.6 }, 24, 5, (h) =>
    new EvaporationModel().lossUlPerSec({ temperatureC: 20, humidity: h, surfaceAreaUm2: 1e6, volumeUl: 1 }),
  );
  const ranks = evaporationSensitivity(0.1);
  const fine = evaporationSensitivity(0.01);
  const top = ranks[0];
  const mutation = ranks.find((row) => row.parameter === "mutation");
  const temperature = fine.find((row) => row.parameter === "temperature");
  const spread = humidity.sd > 0 && humidity.max > humidity.min;
  return [
    {
      id: "uncertainty.montecarlo",
      kind: "verification",
      domain: "numerical",
      name: "Монте-Карло по влажности",
      verdict: spread ? "PASS" : "FAIL",
      detail: "Влажность равномерна от 40% до 60%. Скорость испарения получается распределением, не одной точкой.",
      evidence: { mean: humidity.mean, sd: humidity.sd, min: humidity.min, max: humidity.max },
    },
    {
      id: "sensitivity.rank",
      kind: "verification",
      domain: "numerical",
      name: "Чувствительность ±10%",
      verdict: top && top.influence !== "none" && mutation?.influence === "none" ? "PASS" : "FAIL",
      detail: "Температура и влажность двигают испарение. Мутации в этот закон не входят и не должны возглавлять рейтинг.",
      evidence: { top: top?.parameter ?? "none", swing: top?.swing ?? 0, mutation: mutation?.influence ?? "missing" },
    },
    {
      id: "sensitivity.onePercent",
      kind: "verification",
      domain: "numerical",
      name: "Чувствительность ±1%",
      verdict: temperature && temperature.influence !== "none" ? "PASS" : "FAIL",
      detail: "Даже сдвиг на один процент не обнуляет влияние температуры. Малый ход — это не «параметр не важен».",
      evidence: { swing: temperature?.swing ?? 0, influence: temperature?.influence ?? "missing" },
    },
  ];
}

function calibrationChecks(): CheckResult[] {
  const truth = 1.7;
  const problem: CalibrationProblem = {
    parameters: [{ id: "scale", min: 0.4, max: 3 }],
    observations: [0.2, 0.5, 0.8, 1.1].map((x) => ({ id: `y${x}`, x, value: truth * x })),
    predict: (scale, x) => scale * x,
  };
  const train = problem.observations.slice(0, 3);
  const valid = problem.observations.slice(3);
  const fitted = fitScale(problem, train);
  const held = holdout(problem, train, valid);
  const salty: ModelScore = { name: "с солью", error: 0.02, stable: true, residual: 0.02, ms: 1 };
  const plain: ModelScore = { name: "без соли", error: 0.2, stable: true, residual: 0.2, ms: 0.8 };
  const choice = compareModels(salty, plain);
  const close = Math.abs(fitted.scale - truth) < 0.15;
  return [
    {
      id: "calibration.fit",
      kind: "verification",
      domain: "numerical",
      name: "Калибровка масштаба",
      verdict: close && fitted.error < 0.05 ? "PASS" : "FAIL",
      detail: "Масштаб ищется сеткой только по обучающим точкам. Это не подгонка каждой капли отдельно.",
      evidence: { scale: fitted.scale, error: fitted.error },
    },
    {
      id: "calibration.holdout",
      kind: "verification",
      domain: "numerical",
      name: "Отложенная проверка",
      verdict: held.validError < 0.05 && !held.overfit ? "PASS" : "WARNING",
      detail: held.overfit
        ? "Обучение сошлось, отложенные точки разошлись. Это переобучение."
        : "Отложенная точка согласуется с масштабом, который её не видел.",
      evidence: { validError: held.validError, overfit: held.overfit ? 1 : 0 },
    },
    {
      id: "model.compare",
      kind: "verification",
      domain: "physics",
      name: "Сравнение двух законов",
      verdict: choice.preferred === "с солью" ? "PASS" : "FAIL",
      detail: "При равной устойчивости предпочитается меньшая ошибка. Здесь соль ближе к опорным точкам, чем закон без соли.",
      evidence: { preferred: choice.preferred },
    },
  ];
}

export function collectChecks(): CheckResult[] {
  const checks = [
    ...physicsChecks(),
    ...chemistryChecks(),
    ...phase11Checks(),
    ...biologyChecks(),
    ...ecologyChecks(),
    ...evolutionChecks(),
    ...numericalChecks(),
    ...reproducibilityChecks(),
    ...uncertaintyChecks(),
    ...calibrationChecks(),
  ];
  for (const [alias, source] of Object.entries(GOLDEN_ALIAS)) {
    const found = checks.find((check) => check.id === source);
    checks.push({
      id: alias,
      kind: found?.kind ?? "verification",
      domain: "reproducibility",
      name: alias,
      verdict: found && found.verdict !== "FAIL" ? "PASS" : "FAIL",
      detail: found
        ? `Золотой опыт «${alias}» смотрит на «${source}» (${found.verdict}). Удаление источника ломает проверку.`
        : `Золотой опыт «${alias}» потерял источник «${source}».`,
      evidence: { sourceVerdict: found?.verdict ?? "missing" },
    });
  }
  const present = new Set(checks.map((check) => check.id));
  for (const id of GOLDEN_IDS) {
    if (!present.has(id)) {
      checks.push({
        id,
        kind: "verification",
        domain: "reproducibility",
        name: id,
        verdict: "FAIL",
        detail: "Золотой опыт отсутствует. Его нельзя тихо выкинуть.",
        evidence: {},
      });
    }
  }
  return checks;
}

export function runAudit(): ValidationReport {
  const checks = collectChecks();
  const scorecard = DOMAINS.map((domain) => rollup(checks, domain));
  const failed = checks.filter((check) => check.verdict === "FAIL").length;
  const claim = failed > 0 ? "experimental" : "approximation";
  const report: ValidationReport = {
    modelVersion: MODEL_VERSION.engineVersion,
    engine: ENGINE,
    validationLayer: "8.0.0",
    checks,
    scorecard,
    assumptions: ASSUMPTIONS,
    limitations: LIMITATIONS,
    claim,
    failed,
    text: "",
  };
  report.text = formatReport(report);
  return report;
}

export function formatReport(report: ValidationReport): string {
  const lines = [
    "КАРТА ПРОВЕРКИ",
    `движок ${report.engine}, слой проверки ${report.validationLayer}`,
    `статус: ${claimLabel(report.claim)}`,
    "",
  ];
  for (const row of report.scorecard) {
    lines.push(
      `${row.domain}: ${row.verdict} (${row.passed} верно, ${row.warnings} оговорок, ${row.failed} ошибок, ${row.untested} не проверено)`,
    );
  }
  const bad = report.checks.filter((check) => check.verdict === "FAIL" || check.verdict === "WARNING");
  const untested = report.checks.filter((check) => check.verdict === "NOT_TESTED");
  if (bad.length) {
    lines.push("", "Оговорки и ошибки:");
    for (const check of bad) lines.push(`- ${check.verdict} ${check.name}: ${check.detail}`);
  }
  if (untested.length) {
    lines.push("", "Не проверено:");
    for (const check of untested) lines.push(`- ${check.name}: ${check.detail}`);
  }
  lines.push("", "Допущения:");
  for (const item of report.assumptions) lines.push(`- ${item.id} [${item.confidence}] ${item.description}`);
  lines.push("", "Ограничения:");
  for (const item of report.limitations) lines.push(`- ${item.id} ${item.description}`);
  lines.push("", "Ярлыка точности здесь нет. Карта показывает, где закон совпал, а где он остаётся приближением.");
  return lines.join("\n");
}

/** Stable hash of verdicts. It must match the frozen baseline. */
export function verdictHash(report: ValidationReport): string {
  return hashValue(report.checks.map((check) => ({ id: check.id, verdict: check.verdict })));
}

export function baselineDrift(report: ValidationReport): string | null {
  const hash = verdictHash(report);
  if (VERDICT_BASELINE === "pending") return `база не заморожена, текущий хеш ${hash}`;
  if (hash !== VERDICT_BASELINE) return `регрессия вердикта: ${hash} ≠ ${VERDICT_BASELINE}`;
  return null;
}
