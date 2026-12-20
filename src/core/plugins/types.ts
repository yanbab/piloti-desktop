import type { Piloti } from "@/core/ports/piloti";
import type {
  WindowMenuItem,
  WindowPresentation,
  WorkArea,
} from "@/core/windows/window-presentation";
import type { PilotiNotification } from "@/core/ports/shell-api";
import type { BackScreenContent } from "@/core/screens/back-screen";

export type { WindowMenuItem, WindowPresentation, WorkArea };

export interface PluginCommandManifest {
  id: string;
  title: string;
  keywords?: string;
  exec?: string[];
  url?: string;
  appId?: string;
}

export interface PluginWallpaperManifest {
  id: string;
  name: string;
  subtitle?: string;
  type?: "image";
  image?: string;
  darkImage?: string;
  backgroundCss?: string;
}

export interface PluginManifest {
  id?: string;
  name?: string;
  type?: "plugin" | "theme";
  version?: string;
  description?: string;
  style?: string;
  gtk4Style?: string;
  gtk3Style?: string;
  script?: string;
  main?: string;
  commands?: PluginCommandManifest[];
  wallpapers?: PluginWallpaperManifest[];
}

export interface DiscoveredPlugin {
  id: string;
  name: string;
  kind?: "plugin" | "theme";
  scope?: "system" | "user";
  version?: string;
  description?: string;
  sourceType: "css" | "js" | "folder";
  entryPath: string;
  stylePath?: string;
  gtk4StylePath?: string;
  gtk3StylePath?: string;
  scriptPath?: string;
  hasManifest: boolean;
  commands: PluginCommandManifest[];
  wallpapers?: PluginWallpaperManifest[];
  enabled: boolean;
  error?: string;
}

export interface PluginWallpaperInput {
  id: string;
  name: string;
  subtitle?: string;
  backgroundCss?: string;
  backgroundCssDark?: string;
  imageUrl?: string;
  imageUrlDark?: string;
}

export interface PluginWallpaperEntry extends PluginWallpaperInput {
  pluginId: string;
  fullId: string;
}

export interface MenuBarStatusItemInput {
  id: string;
  label: string;
  tooltip?: string;
  onClick?: () => void;
}

export interface MenuBarStatusItem extends MenuBarStatusItemInput {
  pluginId: string;
  fullId: string;
}

export interface MenuBarStatusItemHandle {
  update: (patch: Partial<MenuBarStatusItemInput>) => void;
  remove: () => void;
}

export interface PluginCommandEntry {
  pluginId: string;
  id: string;
  title: string;
  keywords?: string;
  run: () => void;
}

export interface LauncherProviderResult {
  id: string;
  title: string;
  subtitle?: string;
  keywords?: string;
}

export interface LauncherProvider {
  pluginId: string;
  id: string;
  search: (query: string) => LauncherProviderResult[] | Promise<LauncherProviderResult[]>;
  onSelect: (item: LauncherProviderResult) => void;
}

export interface BackScreenInput {
  id: string;
  /** What it shows: `terminal`, a terminal filling the screen. */
  content: BackScreenContent;
}

export interface BackScreenHandle {
  open: () => void;
  close: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  remove: () => void;
}

export interface PilotiPluginContext {
  pluginId: string;
  menubar: {
    addStatusItem: (item: MenuBarStatusItemInput) => MenuBarStatusItemHandle;
  };
  launcher: {
    registerProvider: (provider: Omit<LauncherProvider, "pluginId">) => () => void;
  };
  commands: {
    register: (cmd: Omit<PluginCommandEntry, "pluginId">) => () => void;
  };
  wallpapers: {
    register: (wallpaper: PluginWallpaperInput) => () => void;
  };
  /** What is undone when the plugin stops; the rest is on `piloti.apps`, `.desktop`, `.openUrl` and `.notify`. */
  windows: {
    /** Show a window scaled and moved, without changing its geometry. */
    setPresentation: (windowId: string, presentation: WindowPresentation | null) => void;
    getPresentation: (windowId: string) => WindowPresentation | undefined;
    /** Add an entry to the window menus (⋮ button and titlebar right-click). */
    addMenuItem: (item: WindowMenuItem) => () => void;
  };
  /**
   * A screen above the desktop: pulling the menu bar down slides the whole
   * desktop down and shows it (one at a time, the last one set wins).
   */
  screens: {
    setBackScreen: (screen: BackScreenInput) => BackScreenHandle;
  };
  /** A notification in the plugin's name. */
  notify: (notification: Omit<PilotiNotification, "appName">) => void;
  storage: {
    get: <T = unknown>(key: string) => T | undefined;
    set: (key: string, value: unknown) => void;
  };
  piloti: Piloti;
  onCleanup: (fn: () => void) => void;
}
