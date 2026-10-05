/** Verification asks whether the equations were implemented. Validation asks whether they match the world. */
export type Verdict = "PASS" | "WARNING" | "FAIL" | "NOT_TESTED";

export type CheckKind = "verification" | "validation";

export type Domain =
  | "physics"
  | "chemistry"
  | "biology"
  | "ecology"
  | "evolution"
  | "numerical"
  | "reproducibility";

export type CheckResult = {
  id: string;
  kind: CheckKind;
  domain: Domain;
  name: string;
  verdict: Verdict;
  detail: string;
  evidence: Record<string, number | string>;
};

export type ReferenceRange = {
  parameter: string;
  minimum?: number;
  maximum?: number;
  unit: string;
  source: string;
  conditions: string;
};

export type ModelAssumption = {
  id: string;
  category: "physics" | "chemistry" | "biology" | "ecology" | "evolution";
  description: string;
  approximation: string;
  confidence: "high" | "medium" | "low";
};

export type KnownLimitation = {
  id: string;
  description: string;
};

export type ClaimStatus = "model" | "approximation" | "validated-component" | "experimental" | "unvalidated";

export type ConvergenceResult = {
  timestep: number;
  result: Record<string, number>;
  errorEstimate?: number;
};

export type ScorecardRow = {
  domain: string;
  verdict: Verdict;
  passed: number;
  warnings: number;
  failed: number;
  untested: number;
};

export type ValidationReport = {
  modelVersion: string;
  engine: string;
  validationLayer: string;
  checks: CheckResult[];
  scorecard: ScorecardRow[];
  assumptions: ModelAssumption[];
  limitations: KnownLimitation[];
  claim: ClaimStatus;
  failed: number;
  text: string;
};
