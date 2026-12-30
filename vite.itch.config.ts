import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

/** The licence of the font travels with the font. */
const fontLicence: Plugin = {
  name: "kaplya:font-licence",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "assets/Outfit-OFL.txt", source: readFileSync(at("./src/assets/fonts/Outfit-OFL.txt")) });
  },
};

/** The static build for itch.io (`npm run build:itch`). The site on Vercel is built by vite.config.ts and does not use this file. */
export default defineConfig({
  root: at("./itch"),
  // itch.io serves the game from a subfolder, so every address is relative
  base: "./",
  publicDir: false,
  // nothing of the environment of the builder gets into the archive
  envDir: false,
  envPrefix: "KAPLYA_ITCH_PUBLIC_",
  resolve: {
    alias: [
      { find: /^@\/i18n\/(jsx(?:-dev)?-runtime)$/, replacement: at("./src/i18n/") + "$1.ts" },
      { find: /^@\//, replacement: at("./src/") },
    ],
  },
  define: { __APP_VERSION__: JSON.stringify(version), __ITCH__: "true" },
  build: { outDir: at("./dist-itch"), emptyOutDir: true, chunkSizeWarningLimit: 3000 },
  plugins: [tailwindcss(), viteReact({ jsxImportSource: "@/i18n" }), fontLicence],
});
