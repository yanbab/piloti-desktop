import type { Piloti } from "@/platform/shared/piloti";
import { runText } from "./exec";
import {
  adwaitaQtStyle,
  gnomeColorScheme,
  gtkThemeName,
  gtkPreferDark,
  type ResolvedScheme,
} from "@/core/config/color-scheme";

export function parseGtk4HintFontMetrics(content: string): boolean {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const match = /^gtk-hint-font-metrics\s*=\s*(.+)$/i.exec(line);
    if (match) {
      const val = match[1].trim().toLowerCase();
      return val === "true" || val === "1" || val === "yes";
    }
  }
  return false;
}

export function upsertGtkSettingsIni(
  existing: string,
  key: string,
  value: string,
  section = "Settings"
): string {
  const lines = existing ? existing.split(/\r?\n/) : [];
  let inSettings = false;
  let settingsHeaderIdx = -1;
  let lastSettingsLineIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      inSettings = trimmed.toLowerCase() === `[${section.toLowerCase()}]`;
      if (inSettings) {
        settingsHeaderIdx = i;
        lastSettingsLineIdx = i;
      }
      continue;
    }
    if (!inSettings) continue;
    lastSettingsLineIdx = i;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0 && trimmed.slice(0, eqIdx).trim() === key) {
      lines[i] = `${key}=${value}`;
      return `${lines.join("\n").replace(/\n+$/, "")}\n`;
    }
  }

  if (settingsHeaderIdx === -1) {
    const prefix =
      lines.filter(Boolean).length > 0
        ? `${lines.join("\n").replace(/\n+$/, "")}\n\n`
        : "";
    return `${prefix}[${section}]\n${key}=${value}\n`;
  }

  lines.splice(lastSettingsLineIdx + 1, 0, `${key}=${value}`);
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

/** Sets one key of an ini file under `$HOME`, creating the folder and file. */
async function setIniKey(
  piloti: Piloti,
  dirs: readonly string[],
  file: string,
  section: string,
  key: string,
  value: string
): Promise<boolean> {
  try {
    let ok = true;
    for (const dir of dirs) {
      const iniPath = `${dir}/${file}`;
      await piloti.files.createDir(dir).catch(() => undefined);
      const readRes = await piloti.files.readText(iniPath);
      const current = readRes.match({ Ok: (t) => t, Err: () => "" });
      const updated = upsertGtkSettingsIni(current, key, value, section);
      if (updated === current) continue;
      const writeRes = await piloti.files.write(iniPath, updated);
      ok = ok && writeRes.match({ Ok: () => true, Err: () => false });
    }
    return ok;
  } catch {
    return false;
  }
}

const GTK_DIRS = [".config/gtk-4.0", ".config/gtk-3.0"] as const;

export async function syncGtkIconTheme(
  piloti: Piloti,
  iconTheme: string
): Promise<boolean> {
  const clean = iconTheme.trim();
  if (!clean) return false;
  return setIniKey(piloti, GTK_DIRS, "settings.ini", "Settings", "gtk-icon-theme-name", clean);
}

/** GTK 3/4 theme name in their `settings.ini`; empty leaves the files alone. */
export async function syncGtkTheme(piloti: Piloti, theme: string): Promise<boolean> {
  const clean = theme.trim();
  if (!clean) return false;
  return setIniKey(piloti, GTK_DIRS, "settings.ini", "Settings", "gtk-theme-name", clean);
}

export async function syncGtkCursorTheme(piloti: Piloti, theme: string): Promise<boolean> {
  const clean = theme.trim();
  if (!clean) return false;
  return setIniKey(piloti, GTK_DIRS, "settings.ini", "Settings", "gtk-cursor-theme-name", clean);
}

/** Qt style for qt5ct and qt6ct (`QT_QPA_PLATFORMTHEME=qt5ct`/`qt6ct`); empty leaves them alone. */
export async function syncQtStyle(piloti: Piloti, style: string): Promise<boolean> {
  const clean = style.trim();
  if (!clean) return false;
  const a = await setIniKey(piloti, [".config/qt5ct"], "qt5ct.conf", "Appearance", "style", clean);
  const b = await setIniKey(piloti, [".config/qt6ct"], "qt6ct.conf", "Appearance", "style", clean);
  return a && b;
}

/**
 * Light or dark for apps with their own toolkit: GTK 3/4 (`settings.ini`),
 * GNOME's `color-scheme` (GTK 4, libadwaita, Chromium "use GTK" through the
 * portal) and, when `qt` is set, the Adwaita-Qt style in qt5ct/qt6ct.
 */
export async function syncColorScheme(
  piloti: Piloti,
  scheme: ResolvedScheme,
  opts: { highContrast: boolean; qt: boolean; gtkTheme?: string; iconTheme?: string }
): Promise<void> {
  await setIniKey(piloti, GTK_DIRS, "settings.ini", "Settings", "gtk-application-prefer-dark-theme", gtkPreferDark(scheme));
  // Name the GTK and icon themes every time (not only when changed), so apps
  // started later never fall back to high contrast or a missing icon theme.
  const gtkTheme = gtkThemeName(scheme, opts.highContrast, opts.gtkTheme ?? "");
  await setIniKey(piloti, GTK_DIRS, "settings.ini", "Settings", "gtk-theme-name", gtkTheme);
  await runText(piloti, ["gsettings", "set", "org.gnome.desktop.interface", "gtk-theme", gtkTheme]);
  const iconTheme = opts.iconTheme?.trim();
  if (iconTheme) {
    await setIniKey(piloti, GTK_DIRS, "settings.ini", "Settings", "gtk-icon-theme-name", iconTheme);
    await runText(piloti, ["gsettings", "set", "org.gnome.desktop.interface", "icon-theme", iconTheme]);
  }
  await runText(piloti, [
    "gsettings", "set", "org.gnome.desktop.interface", "color-scheme", gnomeColorScheme(scheme),
  ]);
  if (opts.qt) await syncQtStyle(piloti, adwaitaQtStyle(scheme, opts.highContrast));
}

export async function listInstalledFontFamilies(
  piloti: Piloti
): Promise<string[]> {
  const out = await runText(piloti, ["fc-list", "--format=%{family[0]}\n"]);
  if (!out) return [];
  const unique = new Set<string>();
  for (const raw of out.split(/\r?\n/)) {
    const name = raw.split(",")[0]?.trim();
    if (name) unique.add(name);
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}
