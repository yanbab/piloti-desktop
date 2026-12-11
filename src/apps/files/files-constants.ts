import { APP_CATALOG } from "@/core/data/catalog";
import { topmostItems } from "@/core/files/folder-tree";
import { ICON_SIZES } from "@/core/files/icon-sizes";
import type { WebVfsEntry } from "@/core/files/vfs-paths";

/** The address a folder under a mounted location is shown with (`smb://nas/share/dir`), if it is one. */
export function shownRemote(shown: { uri: string; path: string } | null, path: string): string | null {
  if (!shown || (path !== shown.path && !path.startsWith(`${shown.path}/`))) return null;
  return shown.uri.replace(/\/+$/, "") + path.slice(shown.path.length);
}

export const ICON_ZOOM_LEVELS = [
  { cellWidth: 148, cellHeight: 24, iconSize: 16 },
  { cellWidth: 158, cellHeight: 30, iconSize: 24 },
  // Icon views: tight like Finder (64px icons ≈ 112×112 cells).
  { cellWidth: 80, cellHeight: 84, iconSize: 32 },
  { cellWidth: 100, cellHeight: 100, iconSize: 48 },
  { cellWidth: 104, cellHeight: 104, iconSize: 56 },
  { cellWidth: 112, cellHeight: 112, iconSize: 64 },
  { cellWidth: 144, cellHeight: 150, iconSize: 96 },
  { cellWidth: 176, cellHeight: 184, iconSize: 128 },
  { cellWidth: 248, cellHeight: 260, iconSize: 192 },
  { cellWidth: 312, cellHeight: 324, iconSize: 256 },
  { cellWidth: 376, cellHeight: 388, iconSize: 320 },
  { cellWidth: 440, cellHeight: 452, iconSize: 384 },
] as const;

// List rows step through the shared icon size scale, with 24px between 16 and 32 as in the icon view.
export const LIST_ZOOM_LEVELS = [ICON_SIZES[0], 24, ...ICON_SIZES.slice(1)] as const;

/** A folder shows its opening this long before Folders navigates into it. */
export const FOLDER_OPEN_DELAY_MS = 180;

export const topmostPaths = (paths: readonly string[]) =>
  topmostItems(paths.map((path) => ({ path }))).map((i) => i.path);

export const NO_ENTRIES: WebVfsEntry[] = [];

/** The Folders View menu, shared with the menu bar (catalog). */
export const filesViewMenuItems = () =>
  APP_CATALOG.find((app) => app.id === "nautilus")?.menus.find(
    (section) => section.title === "View",
  )?.items ?? [];

export const FILES_SETTINGS = [
  "accentColor",
  "computerModel",
  "debugMode",
  "fileActivationMode",
  "installedWebApps",
] as const;

export const SOUND_SETTINGS = ["muted", "volume", "eventSounds", "soundTheme", "soundEffectsVolume"] as const;

