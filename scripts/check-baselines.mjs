// Guards the science baseline literals. A test that compares a hash with the constant in
// baselines.ts cannot see both being edited together; this script can.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const EXPECTED = [
  { file: "src/sim/perf/baselines.ts", name: "SCIENCE_FINGERPRINT", value: "4aad15a1" },
  { file: "src/sim/validate/baselines.ts", name: "VERDICT_BASELINE", value: "0694e5b4" },
  { file: "src/sim/blood/baselines.ts", name: "BLOOD_FINGERPRINT", value: "1995203d" },
  { file: "src/sim/blood/baselines.ts", name: "BLOOD_DISEASE_FINGERPRINT", value: "815f8281" },
  { file: "src/sim/blood/baselines.ts", name: "BLOOD_ADAPTIVE_FINGERPRINT", value: "bfc68045" },
  { file: "src/sim/blood/baselines.ts", name: "BLOOD_LEUKEMIA_FINGERPRINT", value: "aa8c23ab" },
];

let failed = false;
for (const { file, name, value } of EXPECTED) {
  const src = readFileSync(join(root, file), "utf8");
  const m = src.match(new RegExp(`export const ${name}\\b[^=]*=\\s*"([^"]*)"`));
  const actual = m ? m[1] : null;
  if (actual === value) {
    console.log(`OK   ${name} = "${actual}" (${file})`);
  } else {
    failed = true;
    console.error(`FAIL ${name} in ${file}: expected "${value}", found ${actual === null ? "no literal" : `"${actual}"`}`);
  }
}
if (failed) {
  console.error(
    "научный отпечаток изменён; если это осознанная научная фаза — обнови значения в этом скрипте в том же коммите и опиши причину (docs/05-dev-rules.md)",
  );
  process.exit(1);
}
