import type { EasyTool } from "./easy-tools.ts";

/** So long the plate «Капля на паузе» stays after a touch that needs the time to run. */
export const PAUSE_CUE_MS = 5000;

/** The beam and the bubble show their whole effect at once; everything else lives on in the running time. */
export const needsTime = (tool: EasyTool): boolean => !(tool.kind === "toy" && (tool.id === "laser" || tool.id === "bubble"));
