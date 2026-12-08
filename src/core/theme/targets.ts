/**
 * Small writers, one per target. Each is pure: it turns a `ThemeSpec` (and the
 * file as it is now) into what the target should hold. `apply.ts` does the I/O.
 */
import { adwaitaQtStyle, followsScheme } from "@/core/config/color-scheme";
import { gnomeColorScheme, gtkPreferDark } from "@/core/config/color-scheme";
import { replaceManagedBlock, upsertIniKeys } from "./ini-edit";
import type { ThemeSpec } from "./spec";

// ---- GNOME settings -------------------------------------------------------

export interface GSettingsEntry {
  schema: string;
  key: string;
  value: string;
}

const IFACE = "org.gnome.desktop.interface";

/** Keys set in `org.gnome.desktop.interface`; empty values are left out. */
export function gsettingsEntries(spec: ThemeSpec): GSettingsEntry[] {
  const entries: [string, string][] = [
    ["color-scheme", gnomeColorScheme(spec.scheme)],
    ["gtk-theme", spec.gtkTheme],
    ["icon-theme", spec.iconTheme],
    ["cursor-theme", spec.cursorTheme],
    ["accent-color", spec.gnomeAccent ?? ""],
    ["font-name", spec.uiFont],
    ["monospace-font-name", spec.monoFont],
  ];
  return entries.filter(([, value]) => value).map(([key, value]) => ({ schema: IFACE, key, value }));
}

// ---- GTK 3 / 4 ------------------------------------------------------------

export const GTK_DIRS = [".config/gtk-4.0", ".config/gtk-3.0"] as const;

/** `[Settings]` keys of GTK's `settings.ini`. */
export function gtkSettingsEntries(spec: ThemeSpec): [string, string][] {
  const entries: [string, string][] = [
    ["gtk-application-prefer-dark-theme", gtkPreferDark(spec.scheme)],
    ["gtk-theme-name", spec.gtkTheme],
    ["gtk-icon-theme-name", spec.iconTheme],
    ["gtk-cursor-theme-name", spec.cursorTheme],
    ["gtk-font-name", spec.uiFont],
  ];
  return entries.filter(([, value]) => value);
}

export const gtkSettingsIni = (existing: string, spec: ThemeSpec): string =>
  upsertIniKeys(existing, gtkSettingsEntries(spec), "Settings");

// ---- GTK 2 ----------------------------------------------------------------

export const GTK2_RC = ".gtkrc-2.0";
const RC_BEGIN = "# piloti-theme:begin (managed by Piloti, edits inside are overwritten)";
const RC_END = "# piloti-theme:end";

/** `~/.gtkrc-2.0`: GTK 2 has no dark preference, so dark Adwaita is the `Adwaita-dark` theme. */
export function gtk2Rc(existing: string, spec: ThemeSpec): string {
  const theme = spec.scheme === "dark" && spec.gtkTheme === "Adwaita" ? "Adwaita-dark" : spec.gtkTheme;
  const lines: string[] = [];
  const add = (key: string, value: string) => value && lines.push(`${key}="${value}"`);
  add("gtk-theme-name", theme);
  add("gtk-icon-theme-name", spec.iconTheme);
  add("gtk-cursor-theme-name", spec.cursorTheme);
  add("gtk-font-name", spec.uiFont);
  return replaceManagedBlock(existing, RC_BEGIN, RC_END, lines.length ? lines.join("\n") : null);
}

const CSS_BEGIN = "/* piloti-theme:begin (managed by Piloti, edits inside are overwritten) */";
const CSS_END = "/* piloti-theme:end */";

/** The accent colours of `gtk.css`: libadwaita and GTK 3 read them as named colours. */
export function gtkAccentCss(existing: string, spec: ThemeSpec): string {
  const body = spec.accentHex
    ? [
        `@define-color accent_bg_color ${spec.accentHex};`,
        `@define-color accent_color ${spec.accentHex};`,
        "@define-color accent_fg_color #ffffff;",
      ].join("\n")
    : null;
  return replaceManagedBlock(existing, CSS_BEGIN, CSS_END, body);
}

// ---- Qt (qt5ct, qt6ct) ----------------------------------------------------

export type QtVersion = 5 | 6;

export const QT_CONF = {
  5: { dir: ".config/qt5ct", file: "qt5ct.conf" },
  6: { dir: ".config/qt6ct", file: "qt6ct.conf" },
} as const;

/** Always present in Qt, so a missing Adwaita-Qt plugin never leaves an unknown style. */
export const QT_FALLBACK_STYLE = "Fusion";

/** The style qt5ct/qt6ct get: the user's own, else Adwaita for the scheme (or Fusion without the plugin). */
export function qtStyleFor(spec: ThemeSpec, adwaitaAvailable: boolean): string {
  if (!followsScheme(spec.qtStyle)) return spec.qtStyle;
  return adwaitaAvailable ? adwaitaQtStyle(spec.scheme, spec.highContrast) : QT_FALLBACK_STYLE;
}

/**
 * `Adwaita Sans 11` (GNOME) → `Adwaita Sans,11,...` (Qt's font string). Qt 5
 * rejects the longer Qt 6 form (and its regular weight is 50, not 400).
 */
export function qtFontString(gnomeFont: string, version: QtVersion): string {
  const match = /^(.*\S)\s+(\d+(?:\.\d+)?)$/.exec(gnomeFont.trim());
  const family = match ? match[1] : gnomeFont.trim();
  const size = match ? match[2] : "11";
  const rest = version === 5 ? "50,0,0,0,0,0" : "400,0,0,0,0,0,0,0,0,0,0,1";
  return `"${family},${size},-1,5,${rest}"`;
}

/** `qtXct.conf`: `[Appearance]` style and icon theme, `[Fonts]` when GNOME's are followed. */
export function qtctConf(existing: string, spec: ThemeSpec, adwaitaAvailable: boolean, version: QtVersion): string {
  let text = upsertIniKeys(existing, [["style", qtStyleFor(spec, adwaitaAvailable)]], "Appearance");
  if (spec.iconTheme) text = upsertIniKeys(text, [["icon_theme", spec.iconTheme]], "Appearance");
  const fonts: [string, string][] = [];
  if (spec.uiFont) fonts.push(["general", qtFontString(spec.uiFont, version)]);
  if (spec.monoFont) fonts.push(["fixed", qtFontString(spec.monoFont, version)]);
  return fonts.length ? upsertIniKeys(text, fonts, "Fonts") : text;
}
