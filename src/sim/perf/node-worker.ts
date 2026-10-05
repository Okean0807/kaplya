import { parentPort } from "node:worker_threads";
import { attachSession } from "./session.ts";
import type { SimulationCommand } from "./protocol.ts";

if (!parentPort) throw new Error("worker без канала");

const session = attachSession((message) => parentPort?.postMessage(message));
parentPort.on("message", (command: SimulationCommand) => session.handle(command));
