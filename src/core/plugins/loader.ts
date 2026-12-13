import { must, readHostText } from "@/core/files/host-result";
import type { Files as HostFiles } from "@domicile-desktop/sdk/desktop/files";

/** What plugin discovery reads: no search. */
type Files = Omit<HostFiles, "search">;
import type {
  DiscoveredPlugin,
  PilotiPluginContext,
  PluginCommandManifest,
  PluginManifest,
  PluginWallpaperManifest,
} from "./types";

export const PLUGINS_REL_DIR = ".config/piloti/plugins";
export const SYSTEM_PLUGINS_DIR = "/usr/share/piloti/plugins";

async function readOptionalText(
  files: Files,
  relPath: string
): Promise<string | null> {
  try {
    const res = await files.readText(relPath);
    return res.match({
      Ok: (text) => text,
      Err: () => null,
    });
  } catch {
    return null;
  }
}

async function fileExists(files: Files, relPath: string): Promise<boolean> {
  try {
    const res = await files.stat(relPath);
    return res.match({
      Ok: (stat) => stat.fileType !== 1,
      Err: () => false,
    });
  } catch {
    return false;
  }
}

function stripExt(name: string): string {
  return name.replace(/\.(css|mjs|js)$/i, "");
}

function normalizeRelativeChild(dir: string, child: string): string {
  const clean = child.replace(/^\.?\//, "");
  return `${dir}/${clean}`;
}

export async function discoverPlugins(
  files: Files,
  enabledIds: readonly string[]
): Promise<DiscoveredPlugin[]> {
  const enabledSet = new Set(enabledIds);
  const roots: Array<{ dir: string; scope: "user" | "system" }> = [
    { dir: PLUGINS_REL_DIR, scope: "user" },
    { dir: SYSTEM_PLUGINS_DIR, scope: "system" },
  ];

  /** The plugin an entry of a plugins folder is, or `null`. */
  const describeEntry = async (
    entry: { name: string; fileType: number },
    rootDir: string,
    scope: "user" | "system",
  ): Promise<DiscoveredPlugin | null> => {
    if (!entry.name || entry.name === "." || entry.name === "..") return null;
    const entryPath = `${rootDir}/${entry.name}`;

    // Single-file plugin: foo.css or foo.js / foo.mjs (no manifest required)
    if (entry.fileType !== 1) {
      const lower = entry.name.toLowerCase();
      if (lower.endsWith(".css")) {
        const id = stripExt(entry.name);
        return {
          id,
          name: id,
          scope,
          sourceType: "css",
          entryPath,
          stylePath: entryPath,
          hasManifest: false,
          commands: [],
          enabled: enabledSet.has(id),
        };
      } else if (lower.endsWith(".js") || lower.endsWith(".mjs")) {
        const id = stripExt(entry.name);
        return {
          id,
          name: id,
          scope,
          sourceType: "js",
          entryPath,
          scriptPath: entryPath,
          hasManifest: false,
          commands: [],
          enabled: enabledSet.has(id),
        };
      }
      return null;
    }

    // Folder plugin: one readDir instead of probing 7+ paths sequentially.
    let childEntries: Array<{ name: string; fileType: number }> = [];
    try {
      const dirRes = await files.readDir(entryPath);
      childEntries = dirRes.match({ Ok: (list) => list, Err: () => [] });
    } catch {
      childEntries = [];
    }
    const fileNames = new Set(childEntries.filter((c) => c.fileType !== 1).map((c) => c.name));
    const dirNames = new Set(childEntries.filter((c) => c.fileType === 1).map((c) => c.name));
    const hasChild = async (rel: string): Promise<boolean> => {
      const clean = rel.replace(/^\.?\//, "");
      return clean.includes("/") ? fileExists(files, `${entryPath}/${clean}`) : fileNames.has(clean);
    };

    const manifestPath = `${entryPath}/manifest.json`;
    const manifestText = fileNames.has("manifest.json") ? await readOptionalText(files, manifestPath) : null;
    let manifest: PluginManifest | null = null;
    let parseError: string | undefined;

    if (manifestText !== null) {
      try {
        manifest = JSON.parse(manifestText) as PluginManifest;
      } catch (err) {
        parseError = `Invalid manifest.json: ${
          err instanceof Error ? err.message : String(err)
        }`;
      }
    }

    const id = manifest?.id?.trim() || entry.name;

    let stylePath: string | undefined;
    if (manifest?.style) {
      if (await hasChild(manifest.style)) stylePath = normalizeRelativeChild(entryPath, manifest.style);
    } else if (fileNames.has("style.css")) {
      stylePath = `${entryPath}/style.css`;
    }

    let gtk4StylePath: string | undefined;
    if (manifest?.gtk4Style) {
      if (await hasChild(manifest.gtk4Style)) gtk4StylePath = normalizeRelativeChild(entryPath, manifest.gtk4Style);
    } else if (fileNames.has("gtk4.css")) {
      gtk4StylePath = `${entryPath}/gtk4.css`;
    } else if (dirNames.has("gtk-4.0") && (await fileExists(files, `${entryPath}/gtk-4.0/gtk.css`))) {
      gtk4StylePath = `${entryPath}/gtk-4.0/gtk.css`;
    }

    let gtk3StylePath: string | undefined;
    if (manifest?.gtk3Style) {
      if (await hasChild(manifest.gtk3Style)) gtk3StylePath = normalizeRelativeChild(entryPath, manifest.gtk3Style);
    } else if (fileNames.has("gtk3.css")) {
      gtk3StylePath = `${entryPath}/gtk3.css`;
    } else if (dirNames.has("gtk-3.0") && (await fileExists(files, `${entryPath}/gtk-3.0/gtk.css`))) {
      gtk3StylePath = `${entryPath}/gtk-3.0/gtk.css`;
    }

    let scriptPath: string | undefined;
    const declaredScript = manifest?.script || manifest?.main;
    if (declaredScript) {
      if (await hasChild(declaredScript)) scriptPath = normalizeRelativeChild(entryPath, declaredScript);
    } else if (fileNames.has("index.js")) {
      scriptPath = `${entryPath}/index.js`;
    } else if (fileNames.has("index.mjs")) {
      scriptPath = `${entryPath}/index.mjs`;
    }

    const commands: PluginCommandManifest[] = Array.isArray(manifest?.commands)
      ? manifest.commands.filter(
          (c): c is PluginCommandManifest =>
            Boolean(c && typeof c.id === "string" && typeof c.title === "string")
        )
      : [];

    const wallpapers: PluginWallpaperManifest[] = Array.isArray(
      manifest?.wallpapers
    )
      ? manifest.wallpapers
          .filter(
            (w): w is PluginWallpaperManifest =>
              Boolean(
                w && typeof w.id === "string" && typeof w.name === "string"
              )
          )
          .map((w) => ({
            ...w,
            ...(w.image
              ? { image: normalizeRelativeChild(entryPath, w.image) }
              : {}),
            ...(w.darkImage
              ? { darkImage: normalizeRelativeChild(entryPath, w.darkImage) }
              : {}),
          }))
      : [];

    if (
      !manifest &&
      !stylePath &&
      !gtk4StylePath &&
      !gtk3StylePath &&
      !scriptPath &&
      wallpapers.length === 0 &&
      !parseError
    ) {
      return null;
    }

    return {
      id,
      name: manifest?.name?.trim() || id,
      kind: manifest?.type === "theme" ? "theme" : "plugin",
      scope,
      version: manifest?.version,
      description: manifest?.description,
      sourceType: "folder",
      entryPath,
      stylePath,
      gtk4StylePath,
      gtk3StylePath,
      scriptPath,
      hasManifest: manifest !== null,
      commands,
      ...(wallpapers.length > 0 ? { wallpapers } : {}),
      enabled: enabledSet.has(id),
      error: parseError,
    };
  };

  // Every entry at once: each one costs several reads.
  const found = await Promise.all(
    roots.map(async ({ dir: rootDir, scope }) => {
      let entries: Array<{ name: string; fileType: number }> = [];
      try {
        const res = await files.readDir(rootDir);
        entries = res.match({
          Ok: (list) => list,
          Err: () => [],
        });
      } catch {
        return [];
      }
      return Promise.all(entries.map((entry) => describeEntry(entry, rootDir, scope)));
    }),
  );
  // The first of a name wins: the user's before the system's.
  const discovered: DiscoveredPlugin[] = [];
  const seenIds = new Set<string>();
  for (const plugin of found.flat()) {
    if (!plugin || seenIds.has(plugin.id)) continue;
    seenIds.add(plugin.id);
    discovered.push(plugin);
  }

  return discovered.sort((a, b) => a.name.localeCompare(b.name));
}

/** Plugin stylesheets written before the `--adw-*` names became `--ui-*`:
 *  rewritten so both reading and overriding a token still work. */
export function upgradeLegacyCssNames(cssText: string): string {
  return cssText
    .replace(/(--|\.|data-slot="?)adw-/g, "$1ui-")
    .replace(/--ui-(content|titlebar)(?![\w-])/g, "--ui-window")
    .replace(/--ui-card(?![\w-])/g, "--ui-group")
    .replace(/--ui-material-(menu|popover|hud|tooltip)(?![\w-])/g, "--ui-overlay")
    .replace(/--ui-radius-(item)(?![\w-])/g, "--ui-radius-control")
    .replace(/--ui-radius-(group|menu|popover)(?![\w-])/g, "--ui-radius-box")
}

export function injectPluginCss(pluginId: string, cssText: string): void {
  if (typeof document === "undefined") return;
  let el = document.head.querySelector<HTMLStyleElement>(
    `style[data-piloti-plugin="${CSS.escape(pluginId)}"]`
  );
  if (!el) {
    el = document.createElement("style");
    el.setAttribute("data-piloti-plugin", pluginId);
    document.head.appendChild(el);
  }
  el.textContent = upgradeLegacyCssNames(cssText);
}

export function removePluginCss(pluginId: string): void {
  if (typeof document === "undefined") return;
  const el = document.head.querySelector<HTMLStyleElement>(
    `style[data-piloti-plugin="${CSS.escape(pluginId)}"]`
  );
  el?.remove();
}

const MANAGED_GTK_CSS_START = "/* BEGIN PILOTI MANAGED GTK CSS */";
const MANAGED_GTK_CSS_END = "/* END PILOTI MANAGED GTK CSS */";

export function mergeManagedGtkCss(
  existingText: string,
  blocks: ReadonlyArray<{ id: string; css: string }>
): string {
  const startIdx = existingText.indexOf(MANAGED_GTK_CSS_START);
  const endIdx = existingText.indexOf(MANAGED_GTK_CSS_END);
  const preserved =
    startIdx !== -1 && endIdx !== -1 && endIdx >= startIdx
      ? (
          existingText.slice(0, startIdx) +
          existingText.slice(endIdx + MANAGED_GTK_CSS_END.length)
        ).trimEnd()
      : existingText.trimEnd();

  const nonEmptyBlocks = blocks
    .map((b) => ({ id: b.id, css: b.css.trim() }))
    .filter((b) => b.css.length > 0);
  if (nonEmptyBlocks.length === 0) {
    return preserved ? `${preserved}\n` : "";
  }

  const managedBody = nonEmptyBlocks
    .map((b) => `/* Theme/Plugin: ${b.id} */\n${b.css}`)
    .join("\n\n");
  const managedSection = `${MANAGED_GTK_CSS_START}\n${managedBody}\n${MANAGED_GTK_CSS_END}\n`;
  return preserved ? `${preserved}\n\n${managedSection}` : managedSection;
}

export async function syncManagedGtkCssFile(
  files: Files,
  relDir: string,
  blocks: ReadonlyArray<{ id: string; css: string }>
): Promise<void> {
  const filePath = `${relDir}/gtk.css`;
  // Rejects on a file it cannot read: the user's own rules would be lost.
  const existing = (await readHostText(files, filePath)) ?? "";
  const next = mergeManagedGtkCss(existing, blocks);
  if (next === existing) return;
  if (!next && !existing) return;
  if (next) {
    await files.createDir(".config").catch(() => undefined);
    await files.createDir(relDir).catch(() => undefined);
  }
  await must(files.write(filePath, next), filePath);
}

export interface PluginModule {
  activate?: (ctx: PilotiPluginContext) => unknown | Promise<unknown>;
  deactivate?: () => unknown;
}

export async function activatePluginModule(
  mod: PluginModule,
  ctx: PilotiPluginContext,
  disposables: Array<() => void>
): Promise<void> {
  if (typeof mod.deactivate === "function") {
    const deactivate = mod.deactivate;
    disposables.push(() => {
      try {
        deactivate();
      } catch (err) {
        console.error(`[Plugin:${ctx.pluginId}] deactivate error:`, err);
      }
    });
  }
  if (typeof mod.activate === "function") {
    await mod.activate(ctx);
  }
}

export async function loadPluginScript(
  scriptText: string,
  ctx: PilotiPluginContext,
  disposables: Array<() => void>
): Promise<void> {
  const blob = new Blob([scriptText], { type: "text/javascript" });
  const url = URL.createObjectURL(blob);
  try {
    const mod = (await import(/* @vite-ignore */ url)) as PluginModule;
    await activatePluginModule(mod, ctx, disposables);
  } finally {
    URL.revokeObjectURL(url);
  }
}

