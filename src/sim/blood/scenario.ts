import { PRESETS, World } from "../world.ts";
import { capture } from "../world/persistence.ts";
import { fnv1a } from "../lab/hash.ts";
import { addBloodCell, enableBlood } from "./blood.ts";
import { BLOOD_FINGERPRINT_DT, BLOOD_FINGERPRINT_SEED, BLOOD_FINGERPRINT_STEPS } from "./baselines.ts";

/** The fixed plasma scenario the blood fingerprint hashes: 10 erythrocytes, 2 macrophages, 2 neutrophils, 4 bacteria beside the phagocytes. */
export function bloodScenario(steps: number = BLOOD_FINGERPRINT_STEPS): World {
  const w = new World(BLOOD_FINGERPRINT_SEED);
  enableBlood(w);
  for (let i = 0; i < 10; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < 2; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < 2; i++) addBloodCell(w, "neutrophil");
  const hosts = w.orgs.filter((o) => o.form === "macrophage" || o.form === "neutrophil");
  for (let i = 0; i < 4; i++) w.sow(PRESETS.scavenger!, hosts[i]!.x + 14, hosts[i]!.y + 4);
  w.markBooks();
  for (let i = 0; i < steps; i++) w.step(BLOOD_FINGERPRINT_DT);
  return w;
}

export function bloodFingerprint(steps?: number): string {
  return fnv1a(JSON.stringify(capture(bloodScenario(steps))));
}
