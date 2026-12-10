import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";
import { createThemeApplier, type ThemeApplier, type ThemeHost, type ThemeSpec } from "@/core/theme";
import { setRootColorScheme } from "@/platform/shared/system-commands";
import { runText } from "./exec";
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

/** `gsettings get` prints GVariant text: `'Adwaita'`. */
function unquote(raw: string): string {
  const text = raw.trim();
  return text.length >= 2 && text.startsWith("'") && text.endsWith("'") ? text.slice(1, -1) : text;
}

function nativeThemeHost(piloti: Piloti): ThemeHost {
  return {
    async readText(path) {
      const res = await piloti.files.readText(path);
      return res.match({ Ok: (t) => t, Err: () => null });
    },
    async writeText(path, text) {
      await piloti.files.createDir(path.slice(0, path.lastIndexOf("/"))).catch(() => undefined);
      const res = await piloti.files.write(path, text);
      return res.match({ Ok: () => true, Err: () => false });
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

export const THEME_REQUIRED_PACKAGES: readonly string[] = [
  "qt5ct",
  "qt6ct",
  "adwaita-qt",
  "adwaita-qt6",
  "libqt5svg5",
  "qt6-svg-plugins",
  "adwaita-icon-theme-legacy",
  "xfonts-terminus",
];

/** Checks whether the Debian theme integration packages (Qt, Adwaita, X11 fonts) are installed. */
export async function probeThemeHealth(
  piloti: Pick<Piloti, "processes">,
): Promise<{ missing: string[] }> {
  if (!getEngine().capabilities.systemServices) return { missing: [] };
  const res = await piloti.processes.run([
    "dpkg-query",
    "-W",
    "-f=${Package}\\t${db:Status-Abbrev}\\n",
    ...THEME_REQUIRED_PACKAGES,
  ]);
  const installed = new Set<string>();
  res.match({
    Ok: (ran) => {
      for (const line of (ran.stdout ?? "").split("\n")) {
        const [pkg, status] = line.split("\t");
        if (pkg && status && status.trim().startsWith("ii")) {
          installed.add(pkg.trim());
        }
      }
    },
    Err: () => {},
  });
  return {
    missing: THEME_REQUIRED_PACKAGES.filter((pkg) => !installed.has(pkg)),
  };
}

/** Installs missing Debian theme integration packages via `pkexec apt-get`. */
export async function installMissingThemePackages(
  piloti: Pick<Piloti, "processes">,
  packages: readonly string[],
): Promise<string | null> {
  if (!getEngine().capabilities.systemServices || packages.length === 0) return null;
  const safe = packages.filter((p) => THEME_REQUIRED_PACKAGES.includes(p));
  if (safe.length === 0) return null;
  const res = await piloti.processes.run([
    "pkexec",
    "apt-get",
    "install",
    "-y",
    "--",
    ...safe,
  ]);
  return res.match({
    Ok: (ran) => (ran.code === 0 ? null : (ran.stderr || ran.stdout || `Exited with code ${ran.code}`).trim()),
    Err: (err) => err.message || "Could not install theme packages.",
  });
}
