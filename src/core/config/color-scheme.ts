/** How the light/dark choice reaches toolkits that read their own config. */

export type ResolvedScheme = "dark" | "light";

/** GNOME `org.gnome.desktop.interface color-scheme` value (read by libadwaita, GTK 4, portals and Chromium). */
export function gnomeColorScheme(scheme: ResolvedScheme): "prefer-dark" | "prefer-light" {
  return scheme === "dark" ? "prefer-dark" : "prefer-light";
}

/** `gtk-application-prefer-dark-theme` in GTK 3/4 `settings.ini`. */
export function gtkPreferDark(scheme: ResolvedScheme): "1" | "0" {
  return scheme === "dark" ? "1" : "0";
}

/**
 * Adwaita-Qt style for the scheme: Adwaita, Adwaita-Dark, and the
 * high-contrast variants (Adwaita-Highcontrast is light, ...inverse is dark).
 */
export function adwaitaQtStyle(scheme: ResolvedScheme, highContrast: boolean): string {
  if (highContrast) return scheme === "dark" ? "Adwaita-Highcontrastinverse" : "Adwaita-Highcontrast";
  return scheme === "dark" ? "Adwaita-Dark" : "Adwaita";
}

/** The user's own Qt style wins; only an empty choice or an Adwaita one follows light/dark. */
export function followsScheme(qtStyle: string): boolean {
  const s = qtStyle.trim().toLowerCase();
  return s === "" || s.startsWith("adwaita");
}

/**
 * GTK theme name for the scheme. GTK 3/4 apps fall back to a high-contrast
 * theme when nothing names one, so a name is always given: the user's choice
 * (never a high-contrast one unless High Contrast is on), else Adwaita. In
 * dark, Adwaita is named `Adwaita-dark`: running GTK 3 apps switch when the
 * theme name changes, not when `prefer-dark` does.
 */
export function gtkThemeName(scheme: ResolvedScheme, highContrast: boolean, chosen: string): string {
  if (highContrast) return scheme === "dark" ? "HighContrastInverse" : "HighContrast";
  const name = chosen.trim();
  if (name && !/^highcontrast/i.test(name) && !/^adwaita(-dark)?$/i.test(name)) return name;
  return scheme === "dark" ? "Adwaita-dark" : "Adwaita";
}

/** An app's own `color-scheme` (`apps/<app-id>.ini`); `undefined` follows the desktop. */
export function forcedScheme(value: string | undefined): ResolvedScheme | undefined {
  return value === "dark" || value === "light" ? value : undefined;
}
