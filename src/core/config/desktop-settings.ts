/** The desktop's settings as one object (`org.piloti.desktop.*`). */
import { type AccentColorId, APP_CATALOG } from "@/core/data/catalog";
import type { InstalledWebApp } from "@/core/data/web-apps";
import type { DesktopIconAlign } from "@/core/files/desktop-icons";
import {
  WAVES_BACKGROUND,
  type GnomeBackgroundSettings,
  type WallpaperColorMode,
} from "@/core/system/gnome-background";
import type { SavedWindowBounds } from "@/core/windows/spatial-window-bounds";

export type GtkFontAntialiasing = "none" | "grayscale" | "rgba";
export type GtkFontHinting = "none" | "slight" | "medium" | "full";
export type GtkFontRgbaOrder = "rgb" | "bgr" | "vrgb" | "vbgr";
export type WindowDecorationMode = "auto" | "csd" | "ssd";
export type CssFontSmoothing = "antialiased" | "subpixel-antialiased" | "auto";
export type CssTextRendering =
  | "auto"
  | "optimizeLegibility"
  | "optimizeSpeed"
  | "geometricPrecision";
export type CssFontOpticalSizing = "auto" | "none";
export type CssFontKerning = "auto" | "normal" | "none";
export type CssFontSynthesis = "auto" | "none";
export type CssFontStyle = "regular" | "light" | "medium" | "semibold" | "italic";

export type InterfaceThemeId = "piloti" | "adwaita" | "cupertino" | (string & {});

export interface DesktopSettings {
  interfaceTheme: InterfaceThemeId;
  themeMode: "dark" | "light" | "system";
  accentColor: AccentColorId;
  wallpaperId: string;
  customWallpaperUrl: string;
  customWallpaperColors?: string[];
  wallpaperColorMode?: WallpaperColorMode;
  gnomeBackground: GnomeBackgroundSettings;
  dockSize: number;
  dockPosition: "bottom" | "left" | "right";
  dockMagnification: boolean;
  dockMagnificationSize: number;
  dockAutoHide: boolean;
  dockTooltips: boolean;
  clock24Hour: boolean;
  clockShowSeconds: boolean;
  clockShowDay: boolean;
  clockShowDate: boolean;
  showBatteryPercentage: boolean;
  /** Sources of `core/system/launcher-sources.ts` switched off. */
  launcherHiddenSources: string[];
  reduceMotion: boolean;
  /** Orca reads the desktop aloud (from the next login). */
  screenReader: boolean;
  /** Folders, the Trash and other animated icons move. */
  animatedIcons: boolean;
  /** Icons that can, take the accent color. */
  coloredIcons: boolean;
  /** Animation speed: 2 plays every effect twice as fast, 0.5 twice as slow. */
  animationSpeed: number;
  moreTransparency: boolean;
  customAccentHex?: string;
  highContrast: boolean;
  windowDecorationMode: WindowDecorationMode;
  windowButtonLayout: string;
  showWindowMenu: boolean;
  iconTheme: string;
  /** GTK 3/4 theme name; empty keeps the system's. */
  gtkTheme: string;
  /** Qt style (Fusion, Breeze…); empty keeps the system's. */
  qtStyle: string;
  /** Mouse cursor theme; empty keeps the system's. */
  cursorTheme: string;
  /** Alternating row shading in lists (Folders, System Monitor). */
  alternateListRows: boolean;
  syncGnomeSettings: boolean;
  fontSansFamily: string;
  fontMonoFamily: string;
  fontScale: number;
  fontSansStyle: CssFontStyle;
  cssFontSmoothing: CssFontSmoothing;
  cssTextRendering: CssTextRendering;
  cssFontOpticalSizing: CssFontOpticalSizing;
  cssFontKerning: CssFontKerning;
  cssFontSynthesis: CssFontSynthesis;
  cssLetterSpacingEm: number;
  cssTextStrokePx: number;
  gtkFontName: string;
  gtkDocumentFontName: string;
  gtkMonospaceFontName: string;
  gtkTextScalingFactor: number;
  gtkFontAntialiasing: GtkFontAntialiasing;
  gtkFontHinting: GtkFontHinting;
  gtkFontRgbaOrder: GtkFontRgbaOrder;
  volume: number;
  muted: boolean;
  /** XDG sound theme of the event sounds. */
  /** Apps start in a systemd scope of their own (`app-scope.ts`). */
  appScopes: boolean;
  soundTheme: string;
  eventSounds: boolean;
  /** 0 to 100, of the output volume. */
  soundEffectsVolume: number;
  /** The output volume may go above 100%. */
  soundOverAmplification: boolean;
  brightness: number;
  nightLight: boolean;
  wifiEnabled: boolean;
  connectedWifi: string;
  bluetoothEnabled: boolean;
  doNotDisturb: boolean;
  notificationsEnabled: boolean;
  notificationBannersEnabled: boolean;
  notificationShowOnLockScreen: boolean;
  notificationShowPreviews: boolean;
  notificationAllowCriticalInDnd: boolean;
  notificationBannerTimeoutMs: number;
  notificationHistoryLimit: number;
  powerMode: "balanced" | "performance" | "power-saver";
  activeWorkspace: number;
  workspaceCount: number;
  restoreWindowsOnLogin: boolean;
  /** What was copied can be found again (`shell/clipboard/`); off, the compositor is asked to forget it. */
  clipboardHistory: boolean;
  desktopIconsEnabled: boolean;
  desktopIconAlign: DesktopIconAlign;
  fileActivationMode: "single" | "double";
  showFileExtensionBadges: boolean;
  demoExtensionEnabled: boolean;
  /** Extension ids pinned to the browser toolbar. */
  pinnedExtensionIds: string[];
  darkReaderWebEnabled: boolean;
  /** Show the desktop as it loads (no ready gates or entrances), to profile startup. */
  debugMode: boolean;
  /** Expose Chrome DevTools on localhost:9222 on next login. */
  remoteDevtools: boolean;
  enabledPluginIds: string[];
  computerModel: "mac" | "pc";
  /** Keymap name chosen in Settings; empty leaves the compositor's. */
  keyboardLayout: string;
  desktopIconPositions: Record<string, { col: number; row: number }>;
  pinnedAppIds: string[];
  /** Folders docked next to Trash; `undefined` = default (Downloads). */
  dockFolders?: string[];
  installedWebApps: InstalledWebApp[];
  webAppsSeeded?: boolean;
  webDefaultsVersion?: number;
  savedWindowBounds: Record<string, SavedWindowBounds>;
}

export const DEFAULT_SETTINGS: DesktopSettings = {
  interfaceTheme: "adwaita",
  themeMode: "light",
  accentColor: "teal",
  customAccentHex: "",
  highContrast: false,
  wallpaperId: "gnome",
  customWallpaperUrl: "",
  customWallpaperColors: [],
  wallpaperColorMode: "solid",
  gnomeBackground: { ...WAVES_BACKGROUND },
  dockSize: 52,
  dockPosition: "bottom",
  dockMagnification: false,
  dockMagnificationSize: 76,
  dockAutoHide: false,
  dockTooltips: true,
  clock24Hour: true,
  clockShowSeconds: false,
  clockShowDay: false,
  clockShowDate: false,
  showBatteryPercentage: false,
  launcherHiddenSources: [],
  reduceMotion: false,
  screenReader: false,
  animatedIcons: true,
  coloredIcons: true,
  animationSpeed: 1,
  moreTransparency: true,
  windowDecorationMode: "auto",
  windowButtonLayout: ":close",
  showWindowMenu: true,
  iconTheme: "Adwaita",
  gtkTheme: "",
  qtStyle: "",
  cursorTheme: "",
  alternateListRows: false,
  syncGnomeSettings: true,
  fontSansFamily: "Adwaita Sans",
  fontMonoFamily: "Adwaita Mono",
  fontScale: 1,
  fontSansStyle: "regular",
  cssFontSmoothing: "antialiased",
  cssTextRendering: "auto",
  cssFontOpticalSizing: "auto",
  cssFontKerning: "auto",
  cssFontSynthesis: "auto",
  cssLetterSpacingEm: 0,
  cssTextStrokePx: 0,
  gtkFontName: "Adwaita Sans 10",
  gtkDocumentFontName: "Sans 11",
  gtkMonospaceFontName: "Adwaita Mono 11",
  gtkTextScalingFactor: 1,
  gtkFontAntialiasing: "grayscale",
  gtkFontHinting: "slight",
  gtkFontRgbaOrder: "rgb",
  volume: 78,
  muted: false,
  appScopes: true,
  soundTheme: "freedesktop",
  eventSounds: true,
  soundEffectsVolume: 100,
  soundOverAmplification: false,
  brightness: 95,
  nightLight: false,
  wifiEnabled: true,
  connectedWifi: "Piloti-5G-Ultra",
  bluetoothEnabled: true,
  doNotDisturb: false,
  notificationsEnabled: true,
  notificationBannersEnabled: true,
  notificationShowOnLockScreen: true,
  notificationShowPreviews: true,
  notificationAllowCriticalInDnd: true,
  notificationBannerTimeoutMs: 5000,
  notificationHistoryLimit: 50,
  powerMode: "balanced",
  activeWorkspace: 1,
  workspaceCount: 2,
  restoreWindowsOnLogin: true,
  clipboardHistory: true,
  desktopIconsEnabled: true,
  desktopIconAlign: "left",
  fileActivationMode: "double",
  showFileExtensionBadges: true,
  demoExtensionEnabled: true,
  pinnedExtensionIds: [],
  darkReaderWebEnabled: false,
  debugMode: false,
  remoteDevtools: false,
  enabledPluginIds: ["app-indicator", "picture-in-picture", "app-dark-mode"],
  keyboardLayout: "",
  computerModel:
    typeof navigator !== "undefined" &&
      /mac/i.test(navigator.platform || navigator.userAgent || "")
      ? "mac"
      : "pc",
  desktopIconPositions: {},
  // A getter: the catalog is read from files before the shell starts.
  get pinnedAppIds() {
    // Settings closes the row.
    return [...APP_CATALOG.filter((a) => a.pinnedByDefault && a.id !== "settings").map((a) => a.id), "settings"];
  },
  installedWebApps: [],
  savedWindowBounds: {},
};
