import { attachSession } from "./session.ts";
import type { SimulationCommand, SimulationMessage } from "./protocol.ts";

const session = attachSession((message: SimulationMessage) => {
  postMessage(message);
});

self.onmessage = (event: MessageEvent<SimulationCommand>) => {
  session.handle(event.data);
};
