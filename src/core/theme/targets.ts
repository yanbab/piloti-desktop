/**
 * Small writers, one per target. Each is pure: it turns a `ThemeSpec` (and the
 * file as it is now) into what the target should hold. `apply.ts` does the I/O.
 */
import { adwaitaQtStyle, followsScheme } from "@/core/config/color-scheme";
import { gnomeColorScheme, gtkPreferDark } from "@/core/config/color-scheme";
import { replaceManagedBlock, upsertIniKeys } from "./ini-edit";
import type { FontRendering, ThemeSpec } from "./spec";

// ---- Font rendering (every toolkit) ---------------------------------------

const ANTIALIASING = new Set(["none", "grayscale", "rgba"]);
const HINTING = new Set(["none", "slight", "medium", "full"]);
const RGBA_ORDER = new Set(["rgb", "bgr", "vrgb", "vbgr"]);

/** The rendering with unknown values (a hand-edited settings.ini) replaced by the defaults. */
export function cleanFontRendering(rendering: FontRendering): FontRendering {
  return {
    antialiasing: ANTIALIASING.has(rendering.antialiasing) ? rendering.antialiasing : "grayscale",
    hinting: HINTING.has(rendering.hinting) ? rendering.hinting : "slight",
    rgbaOrder: RGBA_ORDER.has(rendering.rgbaOrder) ? rendering.rgbaOrder : "rgb",
  };
}

/** fontconfig's and GTK's `rgba`: `none` unless subpixel antialiasing is on. */
const subpixelOrder = (r: FontRendering): string => (r.antialiasing === "rgba" ? r.rgbaOrder : "none");

/**
 * Where Piloti writes the user's rendering, relative to `$HOME`. fontconfig's
 * 50-user.conf reads this folder after the system's 10-* files (so it wins
 * over them and over /etc/fonts/conf.d/11-piloti-rendering.conf) and before
 * the per-font fixes packages ship later.
 */
export const FONTCONFIG_USER_CONF = ".config/fontconfig/conf.d/20-piloti-rendering.conf";

/**
 * The user's fontconfig file. Chromium (the shell, Electron apps), Qt, GTK 3,
 * Firefox and Xft programs take antialiasing, hinting and subpixel order from
 * fontconfig, font by font: this file is what makes them agree. Null leaves
 * the file as it is.
 */
export function fontconfigRenderingConf(spec: ThemeSpec): string | null {
  if (!spec.fontRendering) return null;
  const r = cleanFontRendering(spec.fontRendering);
  const antialias = r.antialiasing !== "none";
  const hinting = r.hinting !== "none";
  const edit = (name: string, value: string) => `    <edit name="${name}" mode="assign">${value}</edit>`;
  return [
    '<?xml version="1.0"?>',
    '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
    "<!-- Written by Piloti from Settings > Fonts (org.piloti.desktop.fonts gtk-font-*).",
    "     Changing a font setting there rewrites this file. -->",
    "<fontconfig>",
    '  <match target="pattern">',
    edit("antialias", `<bool>${antialias}</bool>`),
    edit("hinting", `<bool>${hinting}</bool>`),
    edit("hintstyle", `<const>hint${r.hinting}</const>`),
    edit("rgba", `<const>${subpixelOrder(r)}</const>`),
    edit("lcdfilter", "<const>lcddefault</const>"),
    "  </match>",
    "</fontconfig>",
    "",
  ].join("\n");
}

/** GTK's `gtk-xft-*` keys (settings.ini and gtkrc). */
function gtkXftEntries(spec: ThemeSpec): [string, string][] {
  if (!spec.fontRendering) return [];
  const r = cleanFontRendering(spec.fontRendering);
  return [
    ["gtk-xft-antialias", r.antialiasing === "none" ? "0" : "1"],
    ["gtk-xft-hinting", r.hinting === "none" ? "0" : "1"],
    ["gtk-xft-hintstyle", `hint${r.hinting}`],
    ["gtk-xft-rgba", subpixelOrder(r)],
  ];
}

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
    ["text-scaling-factor", spec.textScale],
    ...fontRenderingGsettings(spec),
    ["enable-animations", spec.animations],
  ];
  return entries.filter(([, value]) => value).map(([key, value]) => ({ schema: IFACE, key, value }));
}

function fontRenderingGsettings(spec: ThemeSpec): [string, string][] {
  if (!spec.fontRendering) return [];
  const r = cleanFontRendering(spec.fontRendering);
  return [
    ["font-antialiasing", r.antialiasing],
    ["font-hinting", r.hinting],
    ["font-rgba-order", r.rgbaOrder],
  ];
}

// ---- GTK 3 / 4 ------------------------------------------------------------

export const GTK_DIRS = [".config/gtk-4.0", ".config/gtk-3.0"] as const;

/**
 * `[Settings]` keys of GTK's `settings.ini`. GTK 3 reads `prefer-dark` only at
 * startup, so with `Adwaita-dark` it stays off: a running app can then go back
 * to light.
 */
export function gtkSettingsEntries(spec: ThemeSpec, dir: (typeof GTK_DIRS)[number]): [string, string][] {
  const namedDark = dir === ".config/gtk-3.0" && spec.gtkTheme === "Adwaita-dark";
  const entries: [string, string][] = [
    ["gtk-application-prefer-dark-theme", namedDark ? "0" : gtkPreferDark(spec.scheme)],
    ["gtk-shell-shows-menubar", "1"],
    ["gtk-theme-name", spec.gtkTheme],
    ["gtk-icon-theme-name", spec.iconTheme],
    ["gtk-cursor-theme-name", spec.cursorTheme],
    ["gtk-font-name", spec.uiFont],
    ...gtkXftEntries(spec),
  ];
  // GTK 4.16+ picks its own rendering by default (no hinting, whatever
  // fontconfig says): "manual" makes it follow the gtk-xft-* keys above like
  // everyone else. GTK 4 draws grayscale only, so gtk-xft-rgba is ignored there.
  if (dir === ".config/gtk-4.0" && spec.fontRendering) entries.push(["gtk-font-rendering", "manual"]);
  return entries.filter(([, value]) => value);
}

export const gtkSettingsIni = (existing: string, spec: ThemeSpec, dir: (typeof GTK_DIRS)[number]): string =>
  upsertIniKeys(existing, gtkSettingsEntries(spec, dir), "Settings");

// ---- GTK 2 ----------------------------------------------------------------

export const GTK2_RC = ".gtkrc-2.0";
const RC_BEGIN = "# piloti-theme:begin (managed by Piloti, edits inside are overwritten)";
const RC_END = "# piloti-theme:end";

/** `~/.gtkrc-2.0`: GTK 2 has no dark preference, so dark Adwaita is the `Adwaita-dark` theme. */
export function gtk2Rc(existing: string, spec: ThemeSpec): string {
  const lines: string[] = [];
  const add = (key: string, value: string) => value && lines.push(`${key}="${value}"`);
  add("gtk-theme-name", spec.gtkTheme);
  add("gtk-icon-theme-name", spec.iconTheme);
  add("gtk-cursor-theme-name", spec.cursorTheme);
  add("gtk-font-name", spec.uiFont);
  // gtkrc writes numbers bare, strings quoted.
  for (const [key, value] of gtkXftEntries(spec)) lines.push(/^\d+$/.test(value) ? `${key}=${value}` : `${key}="${value}"`);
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
 * What a program started by the shell gets so its Qt follows the theme without the
 * qt5ct/qt6ct platform theme: the style, by light/dark (or the user's own). An empty
 * object when that plugin is installed (it reads qtXct.conf, which also has the
 * accent palette and fonts, and a style forced here would override its choice).
 */
export function qtLaunchEnv(
  spec: ThemeSpec,
  options: { adwaitaAvailable: boolean; platformThemeInstalled: boolean },
): Record<string, string> {
  if (options.platformThemeInstalled) return {};
  return { QT_STYLE_OVERRIDE: qtStyleFor(spec, options.adwaitaAvailable) };
}

/**
 * `Adwaita Sans 11` (GNOME) → `Adwaita Sans,11,...` (Qt's font string). Qt 5
 * rejects the longer Qt 6 form (and its regular weight is 50, not 400).
 */
export function qtFontString(gnomeFont: string, version: QtVersion, textScale = 1): string {
  const match = /^(.*\S)\s+(\d+(?:\.\d+)?)$/.exec(gnomeFont.trim());
  const family = match ? match[1] : gnomeFont.trim();
  const points = Number(match ? match[2] : "11");
  // GTK multiplies its sizes by GNOME's text-scaling-factor; Qt doesn't read
  // it, so the factor goes into the size (one decimal: Qt takes point sizes).
  const scale = Number.isFinite(textScale) && textScale > 0 ? textScale : 1;
  const size = String(Math.round(points * scale * 10) / 10);
  const rest = version === 5 ? "50,0,0,0,0,0" : "400,0,0,0,0,0,0,0,0,0,0,1";
  return `"${family},${size},-1,5,${rest}"`;
}

const PALETTE_PREFIX = "piloti-";

/**
 * Where the palette of the current accent goes, relative to `$HOME`; null when
 * Qt keeps the style's own colours (default accent, high contrast, own style).
 * The name changes with the colours, so running apps see a new `qtXct.conf`.
 */
export function qtPalettePath(spec: ThemeSpec, version: QtVersion): string | null {
  if (!spec.accentHex || spec.highContrast || !followsScheme(spec.qtStyle)) return null;
  return `${QT_CONF[version].dir}/colors/${PALETTE_PREFIX}${spec.accentHex.slice(1)}-${spec.scheme}.conf`;
}

/**
 * Adwaita-Qt's colours with the accent as highlight and link. Order of
 * `QPalette::ColorRole`: WindowText, Button, Light, Midlight, Dark, Mid, Text,
 * BrightText, ButtonText, Base, Window, Shadow, Highlight, HighlightedText,
 * Link, LinkVisited, AlternateBase, NoRole, ToolTipBase, ToolTipText,
 * PlaceholderText, and Accent in Qt 6.
 */
export function qtPalette(spec: ThemeSpec, version: QtVersion): string {
  const accent = spec.accentHex ?? "#3584e4";
  const [fg, window, light, midlight, dark, mid, text, base, alternate, disabled] =
    spec.scheme === "dark"
      ? ["#eeeeec", "#353535", "#5a5a5a", "#464646", "#1b1b1b", "#272727", "#ffffff", "#2d2d2d", "#303030", "#919190"]
      : ["#2e3436", "#f6f5f4", "#ffffff", "#fbfafa", "#cdc7c2", "#e1dedb", "#000000", "#ffffff", "#f6f5f4", "#929595"];
  const roles = (foreground: string, textColor: string, highlight: string) =>
    [
      foreground, window, light, midlight, dark, mid, textColor, "#ffffff", foreground, base, window, "#000000",
      highlight, "#ffffff", accent, accent, alternate, "#000000", "#262626", "#ffffff", "#8c8c8c",
      ...(version === 6 ? [highlight] : []),
    ].join(", ");
  return [
    "[ColorScheme]",
    `active_colors=${roles(fg, text, accent)}`,
    `disabled_colors=${roles(disabled, disabled, midlight)}`,
    `inactive_colors=${roles(fg, text, accent)}`,
    "",
  ].join("\n");
}

/** Sets the accent palette, or takes back Piloti's; a palette the user chose stays. */
function qtPaletteKeys(existing: string, spec: ThemeSpec, version: QtVersion, home: string): [string, string][] {
  const current = /^color_scheme_path=(.*)$/m.exec(existing)?.[1] ?? "";
  const ours = current.includes(`/colors/${PALETTE_PREFIX}`);
  const custom = /^custom_palette=true$/m.test(existing);
  if (custom && !ours) return [];
  const path = qtPalettePath(spec, version);
  if (path && home) return [["custom_palette", "true"], ["color_scheme_path", `${home}/${path}`]];
  return custom ? [["custom_palette", "false"]] : [];
}

/** `qtXct.conf`: `[Appearance]` style, icon theme and accent palette, `[Fonts]` when GNOME's are followed. */
export function qtctConf(
  existing: string,
  spec: ThemeSpec,
  adwaitaAvailable: boolean,
  version: QtVersion,
  home = "",
): string {
  let text = upsertIniKeys(existing, [["style", qtStyleFor(spec, adwaitaAvailable)]], "Appearance");
  const palette = qtPaletteKeys(existing, spec, version, home);
  if (palette.length) text = upsertIniKeys(text, palette, "Appearance");
  if (spec.iconTheme) text = upsertIniKeys(text, [["icon_theme", spec.iconTheme]], "Appearance");
  const fonts: [string, string][] = [];
  const scale = Number(spec.textScale) || 1;
  if (spec.uiFont) fonts.push(["general", qtFontString(spec.uiFont, version, scale)]);
  if (spec.monoFont) fonts.push(["fixed", qtFontString(spec.monoFont, version, scale)]);
  return fonts.length ? upsertIniKeys(text, fonts, "Fonts") : text;
}

// ---- Compositor (domicile.json) -------------------------------------------

/**
 * `theme.accent_color` and `theme.cursor_theme` of the compositor's config:
 * its settings portal hands the accent to libadwaita and Chromium, and it
 * draws the pointer. The rest of the file is kept; text that is not a JSON
 * object (or no file) is left alone, since a bad config stops the session.
 */
export function compositorThemeConfig(existing: string, spec: ThemeSpec): string {
  if (!spec.syncSystem) return existing;
  let root: unknown;
  try {
    root = JSON.parse(existing);
  } catch {
    return existing;
  }
  if (!root || typeof root !== "object" || Array.isArray(root)) return existing;
  const config = root as Record<string, unknown>;
  const theme: Record<string, unknown> = { ...(config.theme as Record<string, unknown> | undefined) };
  if (spec.accentHex && /^#[0-9a-f]{6}$/i.test(spec.accentHex)) theme.accent_color = spec.accentHex;
  else delete theme.accent_color;
  // An object is the user's own theme per mode.
  if (/^[\w .+-]+$/.test(spec.cursorTheme) && typeof theme.cursor_theme !== "object") theme.cursor_theme = spec.cursorTheme;
  if (JSON.stringify(theme) === JSON.stringify(config.theme ?? {})) return existing;
  return `${JSON.stringify({ ...config, theme }, null, 2)}\n`;
}
