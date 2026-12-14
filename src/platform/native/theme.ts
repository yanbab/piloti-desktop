import { readHostText, warnIfFailed } from "@/core/files/host-result";
import type { Piloti } from "@/platform/shared/piloti";
import { createThemeApplier, type ThemeApplier, type ThemeHost, type ThemeSpec } from "@/core/theme";
import { setRootColorScheme } from "@/platform/shared/system-commands";
import { runText, setLaunchEnv } from "./exec";
import { refreshXresources } from "./xwayland";

const STYLE_DIRS = {
  5: "/usr/lib/*/qt5/plugins/styles /usr/lib/qt5/plugins/styles /usr/lib64/qt5/plugins/styles",
  6: "/usr/lib/*/qt6/plugins/styles /usr/lib/qt6/plugins/styles /usr/lib64/qt6/plugins/styles",
} as const;

/**
 * Lists the style plugins of one Qt version. Most of the folders don't exist on
 * a given system, which makes `ls` fail: `; true` keeps the listing of the ones
 * that do (without it `runText` returned nothing, so Qt always got Fusion).
 */
export const qtStylePluginProbe = (dirs: string): string[] => ["sh", "-c", `ls ${dirs} 2>/dev/null; true`];

/** The qt5ct and qt6ct platform theme plugins (`libqt5ct.so`, `libqt6ct.so`). */
export const qtPlatformThemeProbe = (): string[] => [
  "sh",
  "-c",
  "ls /usr/lib/*/qt5/plugins/platformthemes /usr/lib/*/qt6/plugins/platformthemes /usr/lib/qt5/plugins/platformthemes /usr/lib/qt6/plugins/platformthemes /usr/lib64/qt5/plugins/platformthemes /usr/lib64/qt6/plugins/platformthemes 2>/dev/null; true",
];

/** `gsettings get` prints GVariant text: `'Adwaita'`. */
function unquote(raw: string): string {
  const text = raw.trim();
  return text.length >= 2 && text.startsWith("'") && text.endsWith("'") ? text.slice(1, -1) : text;
}

function nativeThemeHost(piloti: Piloti): ThemeHost {
  return {
    readText: (path) => readHostText(piloti.files, path),
    async writeText(path, text) {
      await piloti.files.createDir(path.slice(0, path.lastIndexOf("/"))).catch(() => undefined);
      return warnIfFailed(piloti.files.write(path, text), `${path} not written`);
    },
    async gsettingsGet(schema, key) {
      const out = await runText(piloti, ["gsettings", "get", schema, key]);
      return out === null ? null : unquote(out);
    },
    async gsettingsSet(schema, key, value) {
      return (await runText(piloti, ["gsettings", "set", schema, key, value])) !== null;
    },
    async homeDir() {
      return (await runText(piloti, ["sh", "-c", 'printf %s "$HOME"'])) ?? "";
    },
    async adwaitaQtAvailable(version) {
      // adwaita-qt installs one plugin (`adwaita.so`; some builds `libadwaita.so`) that registers Adwaita, Adwaita-Dark, ...
      // Matching only `libadwaita.so` wrote style=Fusion on Debian, where the file has no `lib` prefix.
      const out = await runText(piloti, qtStylePluginProbe(STYLE_DIRS[version]));
      return Boolean(out && /(?:lib)?adwaita\.so/.test(out));
    },
    async qtPlatformThemeInstalled() {
      const out = await runText(piloti, qtPlatformThemeProbe());
      return Boolean(out && /libqt[56]ct\.so/.test(out));
    },
  };
}

const appliers = new WeakMap<object, ThemeApplier>();
const warned = new Set<string>();
/** What root's programs were last told, per shell. */
const rootSchemes = new WeakMap<object, string>();

/**
 * Applies the theme to GTK 3/4, GNOME settings and Qt 5/6 (qt5ct/qt6ct), skipping
 * whatever is already current. The only way the shell writes those configs.
 */
export async function applyTheme(piloti: Piloti, spec: ThemeSpec): Promise<void> {
  let applier = appliers.get(piloti);
  if (!applier) {
    applier = createThemeApplier(nativeThemeHost(piloti));
    appliers.set(piloti, applier);
  }
  const { changed, warnings } = await applier.apply(spec);
  // Programs started from now on get the Qt style of this theme.
  setLaunchEnv(applier.getLaunchEnv());
  // X11 programs started after a light/dark switch read the matching resources.
  if (changed.includes("org.gnome.desktop.interface color-scheme")) await refreshXresources(piloti);
  if (spec.syncSystem && rootSchemes.get(piloti) !== spec.scheme) {
    rootSchemes.set(piloti, spec.scheme);
    void setRootColorScheme(piloti, spec.scheme);
  }
  for (const warning of warnings) {
    if (warned.has(warning)) continue;
    warned.add(warning);
    console.warn(`[theme] ${warning}`);
  }
}
