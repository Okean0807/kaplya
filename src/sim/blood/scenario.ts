import { PRESETS, World } from "../world.ts";
import { capture } from "../world/persistence.ts";
import { fnv1a } from "../lab/hash.ts";
import { addBloodCell, enableBlood } from "./blood.ts";
import { infectBacteria, infectMalaria, setTreatment } from "./disease.ts";
import { BLOOD_DISEASE_STEPS, BLOOD_FINGERPRINT_DT, BLOOD_FINGERPRINT_SEED, BLOOD_FINGERPRINT_STEPS } from "./baselines.ts";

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

/** Phase 22B: 40 erythrocytes, 2 macrophages, 2 neutrophils, 3 bacteria, 2 parasites, a weak antibiotic. */
export function diseaseScenario(steps: number = BLOOD_DISEASE_STEPS): World {
  const w = new World(BLOOD_FINGERPRINT_SEED);
  enableBlood(w);
  for (let i = 0; i < 40; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < 2; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < 2; i++) addBloodCell(w, "neutrophil");
  infectBacteria(w, 3);
  infectMalaria(w, 2);
  setTreatment(w, "antibiotic", 1);
  w.markBooks();
  for (let i = 0; i < steps; i++) w.step(BLOOD_FINGERPRINT_DT);
  return w;
}

export function diseaseFingerprint(steps?: number): string {
  return fnv1a(JSON.stringify(capture(diseaseScenario(steps))));
}
