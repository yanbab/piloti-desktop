import type { DesktopSettings, GtkFontAntialiasing, GtkFontHinting, GtkFontRgbaOrder } from "@/core/config/desktop-settings";
import { gtkThemeName, type ResolvedScheme } from "@/core/config/color-scheme";
import { ACCENT_COLORS, resolveUiAccentHex } from "@/core/data/catalog";

/** What the toolkits outside Piloti (GTK 3/4, libadwaita, Qt 5/6, portals) should look like. */
export interface ThemeSpec {
  scheme: ResolvedScheme;
  highContrast: boolean;
  /** GTK theme name; never empty (GTK falls back to high contrast on an empty one). */
  gtkTheme: string;
  /** Empty leaves the system's. */
  iconTheme: string;
  cursorTheme: string;
  /** The Qt style the user chose; empty or Adwaita follows light/dark. */
  qtStyle: string;
  /** Accent as GNOME names it (`slate`...), null for a custom colour. */
  gnomeAccent: string | null;
  /** Accent colour for libadwaita/GTK CSS; null leaves the toolkit's own. */
  accentHex: string | null;
  /** GNOME font strings (`Adwaita Sans 11`); empty leaves them alone. */
  uiFont: string;
  monoFont: string;
  /**
   * How every toolkit draws glyphs (fontconfig, GTK, GNOME, Qt and Chromium
   * read it); null leaves the system's.
   */
  fontRendering: FontRendering | null;
  /** Text size of other apps (`1.25`); empty leaves it alone. */
  textScale: string;
  /** `false` with Reduce Motion; empty leaves it alone. */
  animations: string;
  /** Whether Piloti's choices flow to GNOME (`sync-gnome-settings`). */
  syncSystem: boolean;
}

/** Settings > Fonts' rendering, GNOME's spelling (`org.gnome.desktop.interface`). */
export interface FontRendering {
  antialiasing: GtkFontAntialiasing;
  hinting: GtkFontHinting;
  /** Only used with `rgba` antialiasing: the panel's subpixel order. */
  rgbaOrder: GtkFontRgbaOrder;
}

const GNOME_ACCENT: Record<string, string> = { graphite: "slate" };
const GNOME_ACCENTS = new Set(["blue", "teal", "green", "yellow", "orange", "red", "pink", "purple", "slate"]);

/** The blue accent is the toolkits' default: nothing to write. */
function accentFor(settings: DesktopSettings): Pick<ThemeSpec, "gnomeAccent" | "accentHex"> {
  const custom = settings.customAccentHex?.trim() ?? "";
  if (/^#[0-9a-f]{6}$/i.test(custom)) return { gnomeAccent: null, accentHex: custom.toLowerCase() };
  const id = settings.accentColor;
  const gnome = GNOME_ACCENT[id] ?? id;
  const known = ACCENT_COLORS.some((a) => a.id === id);
  return {
    gnomeAccent: GNOME_ACCENTS.has(gnome) ? gnome : null,
    accentHex: known && id !== "blue" ? resolveUiAccentHex(id, "", "adwaita") : null,
  };
}

export function themeSpecFromSettings(settings: DesktopSettings, scheme: ResolvedScheme): ThemeSpec {
  const sync = settings.syncGnomeSettings;
  const accent = sync ? accentFor(settings) : { gnomeAccent: null, accentHex: null };
  return {
    scheme,
    highContrast: settings.highContrast,
    gtkTheme: gtkThemeName(scheme, settings.highContrast, sync ? settings.gtkTheme : ""),
    iconTheme: sync ? settings.iconTheme.trim() : "",
    cursorTheme: sync ? settings.cursorTheme.trim() : "",
    qtStyle: settings.qtStyle.trim(),
    ...accent,
    uiFont: sync ? settings.gtkFontName.trim() : "",
    monoFont: sync ? settings.gtkMonospaceFontName.trim() : "",
    fontRendering: sync
      ? { antialiasing: settings.gtkFontAntialiasing, hinting: settings.gtkFontHinting, rgbaOrder: settings.gtkFontRgbaOrder }
      : null,
    textScale: sync ? String(settings.gtkTextScalingFactor) : "",
    animations: sync ? String(!settings.reduceMotion) : "",
    syncSystem: sync,
  };
}

/** The spec's identity: equal strings mean nothing to apply. */
export const themeSpecKey = (spec: ThemeSpec): string => JSON.stringify(spec);

