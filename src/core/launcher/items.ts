/** What the Launcher lists, and what its results ask of the desktop. Plain data: the shell draws it. */
import type { WorkspaceSnapshot, WorkspaceSnapshotWindow } from "@/core/launcher/workspace-snapshots";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { XdgUserDir } from "@/core/xdg/xdg-user-dirs";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

export type LauncherSymbol =
  | "appearance-dark"
  | "appearance-light"
  | "bell"
  | "calculator"
  | "camera"
  | "clipboard"
  | "columns"
  | "file"
  | "folder"
  | "globe"
  | "layers"
  | "layout"
  | "lock"
  | "maximize"
  | "palette"
  | "puzzle"
  /** The calculator, in the accent color. */
  | "result"
  | "settings"
  | "terminal"
  | "video"
  | "volume"
  | "volume-off";

export type LauncherIcon =
  | { symbol: LauncherSymbol }
  /** `shape`: how the picture is cut. A web page's favicon sits in a tile. */
  | { shape: "app" | "window" | "web-app" | "web-window"; url?: string; fallbackUrl?: string };

export interface LauncherItem {
  /** Unique in the list. */
  value: string;
  icon: LauncherIcon;
  label: string;
  hint?: string;
  /** The key "Recent" remembers it by. */
  launchKey?: string;
  run: () => void;
}

export interface LauncherSection {
  /** In English: translated when it is drawn. */
  heading: string;
  items: LauncherItem[];
}

/** What the desktop does for a result. */
export interface LauncherHost {
  launchApp(appId: string, options?: { payload?: string; forceNew?: boolean }): void;
  launchXdgApp(entry: XdgDesktopEntry): void;
  openWebUrl(url: string, options?: { asApp?: boolean; title?: string }): void;
  openPath(path: string, kind: "file" | "directory"): void;
  openXdgFolder(folder: XdgUserDir): void;
  copyText(text: string): void;

  focusWindow(windowId: string): void;
  closeWindow(windowId: string): void;
  tileWindow(windowId: string, side: "left" | "right"): void;
  toggleMaximizeWindow(windowId: string): void;
  toggleMinimizeWindow(windowId: string): void;
  toggleFullscreenWindow(windowId: string): void;
  openAltTab(): void;
  toggleOverview(): void;

  updateSettings(patch: Partial<DesktopSettings>): void;
  takeScreenshot(): void;
  startScreenRecording(): void;
  lockSession(): void;
  openClipboardHistory(): void;
  notify(summary: string, body: string): void;
  saveLayout(name: string, windows: WorkspaceSnapshotWindow[]): void;
}

/** What the Launcher reads of a window. */
export interface LauncherWindow {
  id: string;
  appId: string;
  title: string;
  minimized: boolean;
  payload?: string;
  browserUrl?: string;
  browserWindowId?: string;
  iconUrl?: string;
}

export type LauncherLayout = Pick<WorkspaceSnapshot, "id" | "name" | "windows">;
