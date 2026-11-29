import path from "node:path";
// @ts-expect-error -- a plain script
import { buildInfo, buildVersion } from "./scripts/version.mjs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

import { darkFirstPaint } from "./vite.plugins";

const cssInTheModule = (): Plugin => ({
  name: "css-in-the-module",
  enforce: "post",
  generateBundle(_options, bundle) {
    const cssFiles = Object.keys(bundle).filter((name) => name.endsWith(".css"));
    const entry = Object.values(bundle).find(
      (output) => output.type === "chunk" && output.isEntry
    );
    if (entry?.type !== "chunk") return;
    for (const name of cssFiles) {
      const asset = bundle[name];
      if (asset?.type === "asset") {
        entry.code = `document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(
          String(asset.source)
        )} }));\n${entry.code}`;
        delete bundle[name];
      }
    }
  },
});

export default defineConfig({
  define: {
    __PILOTI_VERSION__: JSON.stringify(buildVersion()),
    __PILOTI_BUILD__: JSON.stringify(buildInfo()),
  },
  base: "./",
  plugins: [react(), tailwindcss(), cssInTheModule(), darkFirstPaint()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "xdg-basedir": path.resolve(import.meta.dirname, "src/core/xdg/xdg-basedir.ts"),
      "xdg-desktop-entry": path.resolve(
        import.meta.dirname,
        "src/core/xdg/xdg-desktop-entry.ts"
      ),
      "xdg-icon-theme": path.resolve(
        import.meta.dirname,
        "src/core/xdg/xdg-icon-theme.ts"
      ),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    rollupOptions: {
      input: "src/piloti-greeter.tsx",
      output: {
        entryFileNames: "greeter.js",
        inlineDynamicImports: true,
      },
      preserveEntrySignatures: "exports-only",
    },
  },
});
