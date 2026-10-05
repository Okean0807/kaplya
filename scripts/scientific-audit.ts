import { baselineDrift, formatReport, runAudit } from "../src/sim/validate/audit.ts";

const report = runAudit();
process.stdout.write(`${formatReport(report)}\n`);
const drift = baselineDrift(report);
if (drift) {
  process.stderr.write(`${drift}\n`);
  process.exit(1);
}
if (report.failed > 0) process.exit(1);
