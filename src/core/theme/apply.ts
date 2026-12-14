import { FONTCONFIG_USER_CONF, fontconfigRenderingConf, GTK2_RC, GTK_DIRS, gtk2Rc, QT_CONF, gsettingsEntries, gtkAccentCss, gtkSettingsIni, qtctConf, compositorThemeConfig, qtPalette, qtLaunchEnv, qtPalettePath, type QtVersion } from "./targets";
import { USER_COMPOSITOR_CONFIG } from "@/core/keyboard/keymaps";
import { themeSpecKey, type ThemeSpec } from "./spec";

/** What the theme writers need from the system; paths are relative to `$HOME`. */
export interface ThemeHost {
  /** Text of a file; `null` when it doesn't exist. */
  readText(path: string): Promise<string | null>;
  /** Creates the folder if needed; false when the write failed. */
  writeText(path: string, text: string): Promise<boolean>;
  /** Current value of a GNOME key, unquoted; `null` when the key doesn't exist. */
  gsettingsGet(schema: string, key: string): Promise<string | null>;
  gsettingsSet(schema: string, key: string, value: string): Promise<boolean>;
  /** Absolute `$HOME`, empty when unknown: Qt wants a full palette path. */
  homeDir(): Promise<string>;
  /** Whether the Adwaita-Qt style plugin is installed for that Qt version. */
  adwaitaQtAvailable(version: QtVersion): Promise<boolean>;
  /** Whether the qt5ct or qt6ct platform theme plugin is installed. */
  qtPlatformThemeInstalled(): Promise<boolean>;
}

export interface ThemeApplyResult {
  /** What changed: file paths and `schema key` names. Empty when everything was current. */
  changed: string[];
  warnings: string[];
}

/**
 * The one entry point for how light/dark, accent, fonts, icons and cursor reach
 * toolkits that read their own config. Applying is idempotent: a spec equal to
 * the last one is skipped, files and GNOME keys already holding the value are
 * not written.
 */
export function createThemeApplier(host: ThemeHost) {
  let lastKey: string | null = null;
  let running: Promise<ThemeApplyResult> | null = null;
  let queued: ThemeSpec | null = null;
  /** Keys GNOME doesn't have (accent-color before GNOME 47): not retried. */
  const unsupported = new Set<string>();
  const qtAvailable = new Map<QtVersion, boolean>();
  let launchEnv: Record<string, string> = {};
  let platformTheme: boolean | undefined;

  async function writeIfChanged(path: string, build: (current: string) => string, changed: string[]) {
    let current: string;
    try {
      current = (await host.readText(path)) ?? "";
    } catch (error) {
      // There but unreadable: writing would drop what the user put in it.
      console.warn("[theme] left alone", error);
      return;
    }
    const next = build(current);
    if (next === current || (!current && !next)) return;
    if (await host.writeText(path, next)) changed.push(path);
  }

  async function run(spec: ThemeSpec): Promise<ThemeApplyResult> {
    const changed: string[] = [];
    const warnings: string[] = [];

    for (const dir of GTK_DIRS) {
      await writeIfChanged(`${dir}/settings.ini`, (text) => gtkSettingsIni(text, spec, dir), changed);
      await writeIfChanged(`${dir}/gtk.css`, (text) => gtkAccentCss(text, spec), changed);
    }

    await writeIfChanged(GTK2_RC, (text) => gtk2Rc(text, spec), changed);

    // Apps opened afterwards follow it. Running GTK and Qt apps notice it within
    // fontconfig's 30 s rescan; Chromium (the shell, Electron) never rescans.
    await writeIfChanged(FONTCONFIG_USER_CONF, (text) => fontconfigRenderingConf(spec) ?? text, changed);

    for (const { schema, key, value } of gsettingsEntries(spec)) {
      const id = `${schema} ${key}`;
      if (unsupported.has(id)) continue;
      const current = await host.gsettingsGet(schema, key);
      if (current === null) {
        // Without the key (or without gsettings) there is nothing to set.
        unsupported.add(id);
        continue;
      }
      if (current === value) continue;
      if (await host.gsettingsSet(schema, key, value)) changed.push(id);
    }

    await writeIfChanged(USER_COMPOSITOR_CONFIG, (text) => compositorThemeConfig(text, spec), changed);

    const home = await host.homeDir();
    for (const version of [5, 6] as const) {
      if (!qtAvailable.has(version)) qtAvailable.set(version, await host.adwaitaQtAvailable(version));
      const available = qtAvailable.get(version)!;
      const { dir, file } = QT_CONF[version];
      // The palette first: qtXct.conf points at it.
      const palette = qtPalettePath(spec, version);
      if (palette) await writeIfChanged(palette, () => qtPalette(spec, version), changed);
      await writeIfChanged(`${dir}/${file}`, (text) => qtctConf(text, spec, available, version, home), changed);
      if (!available) warnings.push(`Adwaita-Qt for Qt ${version} is not installed: Qt ${version} apps use Fusion.`);
    }
    platformTheme ??= await host.qtPlatformThemeInstalled();
    launchEnv = qtLaunchEnv(spec, {
      adwaitaAvailable: Boolean(qtAvailable.get(6) || qtAvailable.get(5)),
      platformThemeInstalled: platformTheme,
    });
    return { changed, warnings };
  }

  /** Applies `spec`; calls during a run collapse into one more run with the latest spec. */
  async function apply(spec: ThemeSpec): Promise<ThemeApplyResult> {
    const key = themeSpecKey(spec);
    if (running) {
      queued = spec;
      return running;
    }
    if (key === lastKey) return { changed: [], warnings: [] };
    lastKey = key;
    running = run(spec).finally(() => {
      running = null;
      const next = queued;
      queued = null;
      if (next) void apply(next);
    });
    return running;
  }

  /** The environment the shell gives the programs it starts, as of the last apply. */
  const getLaunchEnv = () => launchEnv;

  return { apply, getLaunchEnv };
}

export type ThemeApplier = ReturnType<typeof createThemeApplier>;
