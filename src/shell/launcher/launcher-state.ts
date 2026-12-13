/** What the Launcher remembers: its place and size, past searches and launches. */
import { rememberLatest } from "@/core/launcher/search";
import { readVfsStateJson, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";

const MAX_RECENT_LAUNCHES = 6;
const MAX_QUERY_HISTORY = 20;

export interface LauncherPersistedState {
  width?: number;
  queryHistory?: string[];
  recentLaunches?: string[];
  height?: number;
  offset?: { x: number; y: number };
}

export function readLauncherState(): LauncherPersistedState {
  const fromVfs = readVfsStateJson<LauncherPersistedState>(VFS_STATE_PATHS.launcher);
  return fromVfs && typeof fromVfs === "object" ? fromVfs : {};
}

export function writeLauncherStatePatch(patch: Partial<LauncherPersistedState>): void {
  try {
    writeVfsStateJson(VFS_STATE_PATHS.launcher, { ...readLauncherState(), ...patch });
  } catch {
    // ignore storage errors
  }
}

export function loadQueryHistory(): string[] {
  const list = readLauncherState().queryHistory;
  return Array.isArray(list)
    ? list.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [];
}

export function saveQueryHistory(query: string, prev: readonly string[]): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [...prev];
  const next = rememberLatest(prev, trimmed, MAX_QUERY_HISTORY);
  writeLauncherStatePatch({ queryHistory: next });
  return next;
}

export function loadRecentLaunches(): string[] {
  const list = readLauncherState().recentLaunches;
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
}

export function saveRecentLaunch(key: string, prev: readonly string[]): string[] {
  const next = rememberLatest(prev, key, MAX_RECENT_LAUNCHES);
  writeLauncherStatePatch({ recentLaunches: next });
  return next;
}
