// Runs test:sim and test:platform; sim always runs, exit is non-zero if either fails.
import { spawnSync } from "node:child_process";

let failed = false;
for (const name of ["test:sim", "test:platform"]) {
  console.log(`\n=== npm run ${name} ===`);
  const r = spawnSync("npm", ["run", name], { stdio: "inherit" });
  if (r.status !== 0) {
    failed = true;
    console.error(`\n!!! ${name} failed (status ${r.status ?? r.signal})`);
  }
}
process.exit(failed ? 1 : 0);
