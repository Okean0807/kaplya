/** Set by the `define` of vite.itch.config.ts and nowhere else. */
declare const __ITCH__: boolean | undefined;

/** The static build for itch.io: it lives in a subfolder inside a frame, without a server and without pages of its own. */
export const ITCH = typeof __ITCH__ === "boolean" && __ITCH__;
