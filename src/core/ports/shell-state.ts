/**
 * What the shell knows that an app cannot work out alone: its notifications,
 * and what its plugins are doing. The shell serves it from its contexts; an
 * app module gets it over its channel (`core/apps/module-shell-state.ts`),
 * the demo's iframe from the page around it.
 */
import type { PluginWallpaperEntry } from "@/core/plugins/types";
import type { ShellNotification } from "@/core/system/notifications";

/** The plugins' side that lives in the shell: they are loaded and run there. */
export interface PluginsRuntime {
  /** Wallpapers that enabled plugins registered. */
  wallpapers: PluginWallpaperEntry[];
  safeMode: boolean;
  loading: boolean;
  /** The enabled plugins were discovered and activated at least once. */
  ready: boolean;
}

export interface ShellStateMap {
  notifications: ShellNotification[];
  plugins: PluginsRuntime;
}

export type ShellStateKey = keyof ShellStateMap;

export const SHELL_STATE_KEYS: readonly ShellStateKey[] = ["notifications", "plugins"];

export interface ShellStateHost {
  /**
   * The state of `key`, then again each time it changes. A host that already
   * knows it calls at once. Returns stop.
   */
  watchState<K extends ShellStateKey>(key: K, listener: (value: ShellStateMap[K]) => void): () => void;
}

/** Reads a state value back; `undefined` if it is not one of that key. */
export function parseShellState<K extends ShellStateKey>(key: K, value: unknown): ShellStateMap[K] | undefined {
  if (key === "notifications") return (Array.isArray(value) ? value : undefined) as ShellStateMap[K] | undefined;
  const v = value as Partial<PluginsRuntime> | null;
  if (!v || typeof v !== "object" || !Array.isArray(v.wallpapers)) return undefined;
  return {
    wallpapers: v.wallpapers,
    safeMode: v.safeMode === true,
    loading: v.loading === true,
    ready: v.ready === true,
  } as ShellStateMap[K];
}
