/** Version of the build, taken from package.json by the `define` of vite.config.ts. Outside of Vite (tests) it is unknown. */
declare const __APP_VERSION__: string | undefined;

export const versionLabel = (version: string | undefined): string => (version ? `v${version}` : "");
export const VERSION = versionLabel(typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : undefined);
