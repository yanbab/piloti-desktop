/**
 * Typed shell window events (`piloti:*` CustomEvents on `window`).
 *
 * Use `onShellEvent` (returns a disposer — call it in effect cleanup) and
 * `emitShellEvent` instead of raw `addEventListener` / `dispatchEvent` so names
 * and payloads are checked and listeners can't silently drift apart.
 * Iframe ↔ shell postMessage types (`piloti:fs-read`, `piloti:app-action`…) live
 * in `app-bridge.ts`, not here.
 */
import type { IconGridItem } from "@/core/files/desktop-icons";
import type { FileDropWindowDetail, ModuleDropDetail } from "@/core/files/dropped-paths";
import type { WebVfsEntry } from "@/core/files/vfs-paths";

export interface ShellEventMap {
  /** Ask the shell to close a window with its close animation. */
  "piloti:request-animated-close": { windowId: string };
  /**
   * Fired before a window closes; cancelable. An app calls `preventDefault()`
   * to keep the window open (e.g. to show its own confirmation).
   */
  "piloti:before-close-window": { windowId: string };
  /** Give the keyboard to the focused window, even if it was focused already (a click in the Dock). */
  "piloti:keyboard-to-window": undefined;
  /** Print the focused window (or `windowId`). */
  "piloti:print-focused": { windowId?: string } | undefined;
  /**
   * Select every item of the window's view (`windowId` null: the desktop).
   * Cancelable: the view that handles it calls `preventDefault()`.
   */
  "piloti:select-all": { windowId: string | null };
  /** Close every transient popup (menus, launcher, popovers). */
  "piloti:dismiss-popups": undefined;
  /** Open Help ▸ Search menus with the field focused (Shift+Cmd+K). */
  "piloti:open-command-hud": undefined;
  /** Open the clipboard history. */
  "piloti:open-clipboard-history": undefined;
  /** Paste into the focused window, as Edit ▸ Paste does. */
  "piloti:paste-into-window": undefined;
  /** A menu command or shortcut for the app of a window. */
  "piloti:app-action": { windowId: string | null; actionId: string };
  /** The desktop's own commands, from its menus. */
  "piloti:desktop-new-folder": undefined;
  "piloti:desktop-new-file": undefined;
  "piloti:desktop-new-from-template": WebVfsEntry;
  "piloti:desktop-align-icons": undefined;
  "piloti:desktop-copy": undefined;
  "piloti:desktop-cut": undefined;
  "piloti:desktop-paste": undefined;
  "piloti:desktop-open-terminal": undefined;
  /** Folders' own commands, from the menu bar. */
  "piloti:files-new-folder": undefined;
  "piloti:files-new-file": undefined;
  "piloti:open-launcher": undefined;
  "piloti:open-path": { path: string };
  /** Where the items being dragged are; `active: false` when the drag ends. */
  "piloti:file-drag": {
    active: boolean;
    item?: IconGridItem;
    items?: readonly IconGridItem[];
    clientX?: number;
    clientY?: number;
  };
  /** Items dropped on a Dock entry. */
  "piloti:file-drop-dock": {
    appId: string;
    item: IconGridItem;
    items: readonly IconGridItem[];
    clientX: number;
    clientY: number;
  };
  /** Items dropped on a window. */
  "piloti:file-drop-window": FileDropWindowDetail;
  /** Items dropped on an app module's view. */
  "piloti:file-drop-module": ModuleDropDetail;
  /** Where items landed in a folder, so a spatial view places them there. */
  "piloti:desktop-drop-position": { destPath: string; names: string[]; clientX: number; clientY: number };
  /** Folders dropped on Folders' sidebar, to bookmark. */
  "piloti:sidebar-bookmark-drop": { paths: string[]; clientX: number; clientY: number };
  /** Something landed in this folder: its icon plays. */
  "piloti:folder-drop-anim": { path: string };
  /** An app module asks to be moved, or for a window action. */
  "piloti:module-drag-window": { instance: string; on: boolean; x?: number; y?: number };
  "piloti:module-window-action": { instance: string; action: string };
  /** Asks to confirm force quitting an app (`ForceQuitConfirm`). */
  "piloti:confirm-force-quit": { appId: string; name: string };
  /** A workspace was chosen in the Overview: zoom from its thumbnail. */
  "piloti:workspace-zoom-from-thumb": { left: number; top: number; width: number; height: number };
}

export type ShellEventName = keyof ShellEventMap;

/**
 * Dispatches a shell event. Returns `false` when a listener called
 * `preventDefault()` (only meaningful with `cancelable: true`).
 */
export function emitShellEvent<K extends ShellEventName>(
  name: K,
  ...args: undefined extends ShellEventMap[K]
    ? [detail?: ShellEventMap[K], options?: { cancelable?: boolean }]
    : [detail: ShellEventMap[K], options?: { cancelable?: boolean }]
): boolean {
  if (typeof window === "undefined") return true;
  const [detail, options] = args;
  return window.dispatchEvent(
    new CustomEvent(name, { detail, cancelable: Boolean(options?.cancelable) }),
  );
}

/** Subscribes to a shell event; returns the disposer. */
export function onShellEvent<K extends ShellEventName>(
  name: K,
  handler: (detail: ShellEventMap[K], event: CustomEvent<ShellEventMap[K]>) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (e: Event) => {
    const ce = e as CustomEvent<ShellEventMap[K]>;
    handler(ce.detail, ce);
  };
  window.addEventListener(name, listener);
  return () => window.removeEventListener(name, listener);
}
