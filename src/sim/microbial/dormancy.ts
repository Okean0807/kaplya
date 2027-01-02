import type { PhysioState } from "./types.ts";

export type RestBody = {
  spore: number;
  life: number;
  photo: number;
  form?: string;
  energy: number;
  dormant: boolean;
  physio: PhysioState;
  revivalLeft: number;
  nutrientStress: number;
  hypoxia: number;
  toxinStress: number;
  osmoticHurt: number;
  heatHurt: number;
  phHurt: number;
  ros?: number;
  phys?: { ros?: number };
  /** Phase 11: a drug is acting on the cell; it does not wake up. A083: also a grazer that waits for food. Absent = neither. */
  drugHold?: boolean;
};

export function stressLevel(o: RestBody): number {
  return Math.max(o.nutrientStress, o.hypoxia, o.toxinStress, o.osmoticHurt, o.heatHurt, o.phHurt);
}

export function canRest(o: RestBody): boolean {
  // A085: in fresh water the salt lover cannot fall asleep
  if (o.form === "halo") return false;
  return o.spore > 0.32 || o.life > 0.52 || (o.photo > 0.5 && o.life > 0.4);
}

/** Persister-like: toxin or hunger, not a new species. */
export function restPressure(o: RestBody, harsh: boolean): number {
  const stress = stressLevel(o);
  if (!canRest(o)) return o.spore > 0.18 && stress > 0.9 ? 0.35 : 0;
  if (harsh) return 0.85;
  if (o.toxinStress > 0.55) return 0.7;
  if (stress > 0.82) return 0.55;
  return 0;
}

/** Dormant is slow, not frozen. Reviving is still paying to wake. */
export function metabolismScale(physio: PhysioState): number {
  if (physio === "persister") return 0.12;
  if (physio === "dormant") return 0.2;
  if (physio === "reviving") return 0.42;
  if (physio === "stressed") return 0.86;
  return 1;
}

export function stepPhysio(o: RestBody, harsh: boolean, dt: number, rng: () => number): "slept" | "woke" | "failed" | "none" {
  const stress = stressLevel(o);
  const ros = o.ros ?? o.phys?.ros ?? 0;
  if (o.physio === "persister") {
    o.dormant = false;
    o.energy = Math.max(0, o.energy - dt * 0.05);
    if (ros < 0.25 && stress < 0.35 && o.energy > 10 && !harsh && !o.drugHold) {
      o.physio = "active";
      return "woke";
    }
    return "none";
  }
  if (!o.dormant && ros > 0.62 && o.energy > 6 && o.energy < 26 && rng() < Math.min(0.85, ros) * dt) {
    o.physio = "persister";
    o.dormant = false;
    return "slept";
  }
  if (o.physio === "active" && stress > 0.45) o.physio = "stressed";
  if (o.physio === "stressed" && stress < 0.3 && !o.dormant) o.physio = "active";

  const pressure = restPressure(o, harsh);
  if (!o.dormant && pressure > 0 && rng() < pressure * dt * 0.85) {
    o.dormant = true;
    o.physio = "dormant";
    o.revivalLeft = 0;
    return "slept";
  }
  if (o.dormant && o.physio !== "reviving" && pressure < 0.2 && !harsh && !o.drugHold) {
    o.physio = "reviving";
    o.revivalLeft = 1.6 + (1 - Math.min(1, o.life)) * 2.2;
    return "none";
  }
  if (o.physio === "reviving") {
    o.dormant = true;
    o.revivalLeft -= dt;
    o.energy = Math.max(0, o.energy - dt * 0.85);
    if (o.energy < 3.5) {
      o.physio = "dormant";
      o.revivalLeft = 2.5;
      return "failed";
    }
    if (o.revivalLeft <= 0) {
      if (rng() < 0.62 + o.life * 0.3) {
        o.physio = "active";
        o.dormant = false;
        o.revivalLeft = 0;
        return "woke";
      }
      o.physio = "dormant";
      o.revivalLeft = 3;
      return "failed";
    }
  }
  if (o.dormant && o.physio === "active") o.physio = "dormant";
  return "none";
}
