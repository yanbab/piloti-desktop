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
