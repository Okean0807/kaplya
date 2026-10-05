export type SimulationCommand =
  | { type: "reset"; seed: number; laboratory: boolean }
  | { type: "step"; dt: number; count: number }
  | { type: "pause" }
  | { type: "snapshot" }
  | { type: "resume"; checkpoint: string; steps: number; dt: number }
  | { type: "stop" }
  | { type: "explode" };

export type SimulationSnapshot = {
  type: "snapshot";
  time: number;
  cells: number;
  rng: number;
  hash: string;
  checkpoint: string;
  engine: string;
};

export type SimulationMessage =
  | { type: "ready"; engine: string }
  | SimulationSnapshot
  | { type: "paused"; time: number }
  | { type: "stopped" }
  | { type: "error"; message: string; time: number; engine: string; checkpoint: string | null };
