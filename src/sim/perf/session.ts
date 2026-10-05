import { hashValue } from "../lab/hash.ts";
import { ENGINE } from "../lab/model.ts";
import { World } from "../world.ts";
import type { SimulationCommand, SimulationMessage } from "./protocol.ts";

/** One world per session. Reset replaces it; it does not start a second pond. */
export function attachSession(post: (message: SimulationMessage) => void) {
  let world: World | null = null;
  let paused = false;
  let checkpoint: string | null = null;

  const remember = () => {
    if (!world) return null;
    checkpoint = JSON.stringify(world.capture());
    return checkpoint;
  };

  const snap = () => {
    if (!world) {
      post({ type: "error", message: "Капля ещё не запущена.", time: 0, engine: ENGINE, checkpoint });
      return;
    }
    const saved = remember() ?? "";
    const view = world.snapshot();
    post({
      type: "snapshot",
      time: world.time,
      cells: view.counts.total,
      rng: world.rng.state,
      hash: hashValue({ rng: world.rng.state, cells: view.counts.total, oxygen: view.medium.oxygen, time: world.time }),
      checkpoint: saved,
      engine: ENGINE,
    });
  };

  const handle = (command: SimulationCommand) => {
    try {
      if (command.type === "explode") throw new Error("проверка сбоя");
      if (command.type === "reset") {
        world = new World(command.seed);
        paused = false;
        if (command.laboratory) {
          world.setMode("laboratory");
          world.setProtocolLock(true);
        }
        remember();
        post({ type: "ready", engine: ENGINE });
        return;
      }
      if (command.type === "stop") {
        world = null;
        paused = false;
        post({ type: "stopped" });
        return;
      }
      if (command.type === "pause") {
        paused = true;
        post({ type: "paused", time: world?.time ?? 0 });
        return;
      }
      if (command.type === "snapshot") {
        snap();
        return;
      }
      if (command.type === "resume") {
        world = new World(1);
        const ok = world.applyCapture(command.checkpoint);
        if (!ok) throw new Error("Контрольная точка не читается.");
        paused = false;
        for (let i = 0; i < command.steps; i++) world.step(command.dt);
        remember();
        snap();
        return;
      }
      if (!world) throw new Error("Капля ещё не запущена.");
      if (paused) {
        post({ type: "paused", time: world.time });
        return;
      }
      for (let i = 0; i < command.count; i++) world.step(command.dt);
      snap();
    } catch (err) {
      post({
        type: "error",
        message: err instanceof Error ? err.message : "Сбой прогона.",
        time: world?.time ?? 0,
        engine: ENGINE,
        checkpoint,
      });
    }
  };

  return { handle };
}
