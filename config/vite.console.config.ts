import path from "node:path";
// @ts-expect-error -- a plain script
import { buildInfo, buildVersion } from "../scripts/version.mjs";
import { defineConfig } from "vite";

const ROOT = path.resolve(__dirname, "..");

// Piloti Shell for a text console: a program for Bun (and Node) -> dist/piloti-shell.mjs.
export default defineConfig({
  define: {
    __PILOTI_VERSION__: JSON.stringify(buildVersion()),
    __PILOTI_BUILD__: JSON.stringify(buildInfo()),
  },
  resolve: { alias: { "@": path.resolve(ROOT, "src") } },
  build: {
    ssr: "src/apps/terminal/console.ts",
    outDir: "dist",
    emptyOutDir: false,
    target: "node20",
    minify: false,
    rollupOptions: { output: { format: "es", entryFileNames: "piloti-shell.mjs", inlineDynamicImports: true } },
  },
  ssr: { noExternal: true },
});
