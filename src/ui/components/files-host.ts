/**
 * What Folders and the views it shares with the Desktop (icon grid, folder
 * layout, item menu) take from whoever runs them: the shell, or Folders' own
 * process as a Domicile app module (or the demo's iframe). Hooks, so the
 * shell's can read its contexts and a module's its own sources; nothing under
 * it imports the shell.
 */
import * as React from "react";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";
import type { MimeAppOption } from "@/core/xdg/xdg-mimeapps";
import type { XdgUserDir } from "@/core/xdg/xdg-user-dirs";
import type { OpenPathOptions } from "@/ui/hooks/use-open-path";

/** A notification from Folders (a failed copy, an ejected drive…). */
export type FilesNotify = (n: { appName: string; summary: string; body: string }) => void;

export interface FilesApps {
  installedXdgApps: XdgDesktopEntry[];
  /** An icon already loaded; asking for one loads it, and the hook draws again. */
  getAppIconUrl: (appIdOrName: string | undefined) => string | undefined;
  /** Loads the icons of these apps, if not yet. */
  ensureWaylandIcons: (ids: readonly string[]) => void;
  /** Whether the icon named `id` may still come (not asked for, or loading). */
  iconLoading?: (id: string) => boolean;
  xdgUserDirs: XdgUserDir[];
}

export interface FilesActions {
  launchApp: (appId: string, options?: { payload?: string; forceNew?: boolean }) => void;
  launchXdgApp: (entry: XdgDesktopEntry) => void;
  openWebUrl: (url: string) => void;
  updateSettings: (patch: Partial<DesktopSettings>) => void;
  notify: FilesNotify;
}

export interface FilesOpenPath {
  openPath(path: string, options?: OpenPathOptions): Promise<void>;
  openPathWith(path: string, app: MimeAppOption, options?: OpenPathOptions): Promise<void>;
}

export interface FilesHost {
  /** These settings; draws again only when one of them changes. */
  useDesktopSettings<K extends keyof DesktopSettings>(keys: readonly K[]): Pick<DesktopSettings, K>;
  useApps(): FilesApps;
  /** Stable functions. */
  useActions(): FilesActions;
  useOpenPath(): FilesOpenPath;
  /** This window now shows this folder: the shell reopens it there. Unset in the shell. */
  showsFolder?(path: string): void;
  /** The desktop's windows (to mark open folders and files), and the focused one. */
  useWindows(): { windows: readonly { appId: string; payload?: string }[]; focusedWindowId: string | null };
  /**
   * Folders on its own (a module, the demo's frame): its items drag natively
   * (HTML5), across every window of the engine (`ui/dnd/native-items.ts`).
   * Unset in the shell.
   */
  nativeDrag?: true;
}

const FilesHostContext = React.createContext<FilesHost | null>(null);
export const FilesHostProvider = FilesHostContext.Provider;

export function useFilesHost(): FilesHost {
  const host = React.useContext(FilesHostContext);
  if (!host) throw new Error("Folders needs a FilesHostProvider");
  return host;
}
