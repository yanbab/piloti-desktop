import fs from "node:fs";
// @ts-expect-error -- a plain script
import { buildInfo, buildVersion } from "./scripts/version.mjs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
// @ts-expect-error -- a plain script, shared with the icon generator
import { DATA_FILES_DIR, indexDataFiles } from "./scripts/data-files.mjs";

/**
 * Serves `data/files` as `__fs/` (with `__fs/index.json`, as HTTP has no
 * folder listing): live from the dev server, copied into the web build. The
 * demo reads its files there, and the landing page links to its icons.
 */
function dataFilesPlugin(): Plugin {
  const indexJson = () => JSON.stringify(indexDataFiles());
  return {
    name: "data-files",
    configureServer(server) {
      server.middlewares.use("/__fs", (req, res, next) => {
        try {
          const rel = decodeURIComponent((req.url ?? "/").split("?")[0]!).replace(/^\/+/, "");
          if (rel === "index.json") {
            res.setHeader("content-type", "application/json; charset=utf-8");
            res.end(indexJson());
            return;
          }
          const file = path.resolve(DATA_FILES_DIR, rel);
          if (!file.startsWith(`${DATA_FILES_DIR}${path.sep}`) || !fs.statSync(file).isFile()) {
            next();
            return;
          }
          const type = file.endsWith(".svg") ? "image/svg+xml" : "text/plain";
          res.setHeader("content-type", `${type}; charset=utf-8`);
          res.end(fs.readFileSync(file));
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const file of indexDataFiles().files) {
        this.emitFile({
          type: "asset",
          fileName: `__fs${file}`,
          source: fs.readFileSync(path.join(DATA_FILES_DIR, file)),
        });
      }
      this.emitFile({ type: "asset", fileName: "__fs/index.json", source: indexJson() });
    },
  };
}

function webMetaProxyPlugin(): Plugin {
  return {
    name: "web-meta-proxy",
    configureServer(server) {
      server.middlewares.use("/__web_meta", async (req, res) => {
        try {
          const reqUrl = new URL(req.url ?? "", "http://localhost");
          const targetRaw = reqUrl.searchParams.get("url") ?? "";
          const prefersDark = reqUrl.searchParams.get("dark") === "1";
          const target = new URL(targetRaw);
          if (
            (target.protocol !== "https:" && target.protocol !== "http:") ||
            target.hostname === "localhost" ||
            target.hostname === "127.0.0.1"
          ) {
            res.statusCode = 400;
            res.end(
              JSON.stringify({ title: null, themeColor: null, description: null })
            );
            return;
          }
          const upstream = await fetch(target.href, {
            signal: AbortSignal.timeout(4500),
            headers: { "user-agent": "ResidenceDesktop/1.0" },
          });
          const ct = upstream.headers.get("content-type")?.toLowerCase() ?? "";
          if (!upstream.ok || (ct && !ct.includes("html"))) {
            res.setHeader("content-type", "application/json");
            res.end(
              JSON.stringify({ title: null, themeColor: null, description: null })
            );
            return;
          }
          const html = (await upstream.text()).slice(0, 65536);
          const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
          const title = titleMatch?.[1]
            ? titleMatch[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()
            : null;
          const descMatch =
            html.match(
              /<meta\b[^>]*\bname\s*=\s*["']description["'][^>]*\bcontent\s*=\s*["']([^"']+)["'][^>]*>/i
            ) ??
            html.match(
              /<meta\b[^>]*\bcontent\s*=\s*["']([^"']+)["'][^>]*\bname\s*=\s*["']description["'][^>]*>/i
            ) ??
            html.match(
              /<meta\b[^>]*\bproperty\s*=\s*["']og:description["'][^>]*\bcontent\s*=\s*["']([^"']+)["'][^>]*>/i
            ) ??
            html.match(
              /<meta\b[^>]*\bcontent\s*=\s*["']([^"']+)["'][^>]*\bproperty\s*=\s*["']og:description["'][^>]*>/i
            );
          const description = descMatch?.[1]
            ? descMatch[1].replace(/\s+/g, " ").trim() || null
            : null;
          const metas: Array<{ content: string; media: string }> = [];
          const metaRegex =
            /<meta\b([^>]*\bname\s*=\s*["']theme-color["'][^>]*)>/gi;
          let m: RegExpExecArray | null;
          while ((m = metaRegex.exec(html)) !== null) {
            const c = m[1].match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
            if (!c) continue;
            const media =
              m[1].match(/\bmedia\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase() ??
              "";
            metas.push({ content: c, media });
          }
          let themeColor: string | null = null;
          for (const entry of metas) {
            if (!entry.media) {
              themeColor = entry.content;
              break;
            }
            if (
              (entry.media.includes("prefers-color-scheme: dark") &&
                prefersDark) ||
              (entry.media.includes("prefers-color-scheme: light") &&
                !prefersDark)
            ) {
              themeColor = entry.content;
              break;
            }
          }
          if (!themeColor && metas.length > 0) themeColor = metas[0].content;
          let iconUrl: string | null = null;
          let startUrl: string | null = null;
          let manifestTitle: string | null = null;
          const mLink =
            html.match(
              /<link\b[^>]*\brel\s*=\s*["']manifest["'][^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/i
            ) ??
            html.match(
              /<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*\brel\s*=\s*["']manifest["'][^>]*>/i
            );
          if (mLink?.[1]) {
            try {
              const mUrl = new URL(mLink[1].trim(), target.href).href;
              const mRes = await fetch(mUrl, {
                signal: AbortSignal.timeout(2500),
                headers: { "user-agent": "ResidenceDesktop/1.0" },
              });
              if (mRes.ok) {
                const mJson = (await mRes.json()) as {
                  short_name?: string;
                  name?: string;
                  start_url?: string;
                  icons?: Array<{ src?: string; sizes?: string }>;
                };
                manifestTitle =
                  mJson.short_name?.trim() || mJson.name?.trim() || null;
                if (mJson.start_url) {
                  startUrl = new URL(mJson.start_url, mUrl).href;
                }
                if (Array.isArray(mJson.icons)) {
                  let best = -1;
                  for (const ic of mJson.icons) {
                    if (!ic?.src) continue;
                    const resolved = new URL(ic.src, mUrl).href;
                    const dim = (ic.sizes ?? "")
                      .split(/\s+/)
                      .map((s) => Number.parseInt(s.split("x")[0] ?? "0", 10))
                      .reduce((a, b) => (Number.isFinite(b) ? Math.max(a, b) : a), 0);
                    const score = Math.max(dim, resolved.endsWith(".svg") ? 512 : 0);
                    if (score > best) {
                      best = score;
                      iconUrl = resolved;
                    }
                  }
                }
              }
            } catch {
              // ignore manifest fetch errors
            }
          }
          res.setHeader("content-type", "application/json");
          res.end(
            JSON.stringify({
              title: manifestTitle ?? title,
              themeColor,
              description,
              iconUrl,
              startUrl,
            })
          );
        } catch {
          res.setHeader("content-type", "application/json");
          res.end(
            JSON.stringify({ title: null, themeColor: null, description: null })
          );
        }
      });

      server.middlewares.use("/__flathub", async (req, res) => {
        try {
          const reqPath = req.url ?? "/";
          const targetUrl = `https://flathub.org/api/v2${reqPath}`;
          const chunks: Buffer[] = [];
          if (req.method === "POST") {
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
          }
          const upstream = await fetch(targetUrl, {
            method: req.method ?? "GET",
            headers:
              req.method === "POST"
                ? { "content-type": "application/json" }
                : undefined,
            body:
              req.method === "POST" ? Buffer.concat(chunks) : undefined,
            signal: AbortSignal.timeout(6000),
          });
          res.statusCode = upstream.status;
          res.setHeader("content-type", "application/json");
          res.end(await upstream.text());
        } catch {
          res.statusCode = 502;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ hits: [] }));
        }
      });
    },
  };
}

export default defineConfig({
  define: {
    __PILOTI_VERSION__: JSON.stringify(buildVersion()),
    __PILOTI_BUILD__: JSON.stringify(buildInfo()),
  },
  base: "./",
  plugins: [react(), tailwindcss(), webMetaProxyPlugin(), dataFilesPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "xdg-basedir": path.resolve(__dirname, "src/core/xdg/xdg-basedir.ts"),
      "xdg-desktop-entry": path.resolve(__dirname, "src/core/xdg/xdg-desktop-entry.ts"),
      "xdg-icon-theme": path.resolve(__dirname, "src/core/xdg/xdg-icon-theme.ts"),
    },
  },
  // @domicile-desktop/* track "next" directly; skip Vite pre-bundling so
  // SDK/React updates in node_modules never serve stale `.vite/deps` caches.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "zod",
      "@cprussin/option-result",
    ],
    exclude: ["@domicile-desktop/sdk", "@domicile-desktop/react"],
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: "docs/demo",
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-codemirror",
              test: /node_modules\/(@codemirror|@lezer)\//,
              priority: 30,
            },
            {
              name: "vendor-baseui",
              test: /node_modules\/@base-ui\/react\//,
              priority: 30,
            },
            {
              name: "vendor-jszip",
              test: /node_modules\/jszip\//,
              priority: 30,
            },
            {
              name: "vendor-objview",
              test: /node_modules\/react-obj-view\//,
              priority: 30,
            },
            {
              name: "vendor-react",
              test: /node_modules\/(react|react-dom|scheduler|@tanstack\/react-query)\//,
              priority: 25,
            },
            {
              name: "shell-shared",
              test: (id: string) =>
                /\/src\/(core|platform|ui\/components|ui\/hooks|ui\/fx|ui\/dnd)\//.test(id) &&
                !id.includes("/src/core/locales/"),
              priority: 10,
              minShareCount: 2,
              entriesAware: true,
              entriesAwareMergeThreshold: 20_000,
            },
            {
              name: "vendor-shared",
              test: /node_modules\//,
              priority: 5,
              minShareCount: 2,
              entriesAware: true,
              entriesAwareMergeThreshold: 20_000,
            },
          ],
        },
      },
    },
  },
});

