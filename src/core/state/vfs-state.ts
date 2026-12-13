import { VFS_HOME } from "@/core/state/vfs-home";
import type { StateFile, StateSource } from "@/core/ports/state-source";
import { normalizeVfsPath } from "@/core/files/vfs-paths";

export const VFS_STATE_PATHS = {
  settings: `${VFS_HOME}/.config/piloti/settings.ini`,
  locale: `${VFS_HOME}/.config/piloti/locale.ini`,
  welcomeShown: `${VFS_HOME}/.local/state/piloti/welcome-shown.json`,
  windowBounds: `${VFS_HOME}/.local/state/piloti/window-bounds.json`,
  desktopIcons: `${VFS_HOME}/.local/state/piloti/desktop-icons.json`,
  notificationsHistory: `${VFS_HOME}/.local/state/piloti/notifications.json`,
  notificationsReadIds: `${VFS_HOME}/.local/state/piloti/notifications-read.json`,
  session: `${VFS_HOME}/.local/state/piloti/session.json`,
  launcher: `${VFS_HOME}/.local/state/piloti/launcher.json`,
  calculator: `${VFS_HOME}/.local/state/piloti/calculator.json`,
  settingsPane: `${VFS_HOME}/.local/state/piloti/settings-pane.json`,
  devtoolsModule: `${VFS_HOME}/.local/state/piloti/devtools-module.json`,
  terminalHistory: `${VFS_HOME}/.piloti_history`,
  workspaceSnapshots: `${VFS_HOME}/.cache/piloti/workspace-snapshots.json`,
  consoleLog: `${VFS_HOME}/.local/state/piloti/piloti.log`,
  appStoreMeta: `${VFS_HOME}/.cache/piloti/app-store-meta.json`,
  appStoreSources: `${VFS_HOME}/.config/piloti/app-store-sources.json`,
  userDirsCache: `${VFS_HOME}/.cache/piloti/user-dirs.json`,
  closedTabs: `${VFS_HOME}/.local/state/piloti/closed-tabs.json`,
  favorites: `${VFS_HOME}/.local/state/piloti/favorites.json`,
  appPermissions: `${VFS_HOME}/.config/piloti/app-permissions.json`,
  browserBookmarks: `${VFS_HOME}/.config/piloti/browser/bookmarks.json`,
  iconIndexCache: `${VFS_HOME}/.cache/piloti/icon-index.json`,
  iconIndexStamp: `${VFS_HOME}/.cache/piloti/icon-index-stamp.json`,
  symbolicIconsCache: `${VFS_HOME}/.cache/piloti/symbolic-icons.json`,
  dockIconsCache: `${VFS_HOME}/.cache/piloti/dock-icons.json`,
  xdgAppsCache: `${VFS_HOME}/.cache/piloti/xdg-apps.json`,
  cacheDir: `${VFS_HOME}/.cache/piloti`,
} as const;

/** Until an engine sets one: nothing outlives the page. */
function memoryStateSource(): StateSource {
  const files = new Map<string, string>();
  return {
    files: () => [...files].map(([path, content]) => ({ path, name: path.slice(path.lastIndexOf("/") + 1), content })),
    read: (path) => files.get(path) ?? null,
    write: (path, content) => void files.set(path, content),
    remove: (path) => void files.delete(path),
    subscribe: () => () => undefined,
    subscribeDir: () => () => undefined,
  };
}

let fallback: StateSource = memoryStateSource();
let source: StateSource = fallback;

/** The demo's storage, set once by its entry point; `setStateSource(null)` returns to it. */
export function setDefaultStateSource(next: StateSource): void {
  if (source === fallback) source = next;
  fallback = next;
}

/** The Linux entry points set their disk-backed store here before the shell loads. */
export function setStateSource(next: StateSource | null): void {
  source = next ?? fallback;
}

/**
 * Maps a cache storage key name into a deterministic `/home/user/.cache/piloti/<name>.json` path.
 */
export function getVfsCacheFilePath(cacheKey: string): string {
  const safe = cacheKey
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${VFS_STATE_PATHS.cacheDir}/${safe || "cache"}.json`;
}

/**
 * Reads UTF-8 text from VFS at `vfsPath`.
 */
export function readVfsStateText(vfsPath: string): string | null {
  return source.read(normalizeVfsPath(vfsPath));
}

/**
 * Writes UTF-8 text to VFS only when the file content actually changed,
 * preventing redundant VFS change notifications and write loops.
 */
export function writeVfsStateText(vfsPath: string, content: string): boolean {
  const norm = normalizeVfsPath(vfsPath);
  if (source.read(norm) === content) return false;
  source.write(norm, content);
  return true;
}

/**
 * Reads and parses a JSON file from VFS.
 */
export function readVfsStateJson<T>(
  vfsPath: string,
  isValid?: (val: unknown) => val is T,
): T | null {
  const raw = readVfsStateText(vfsPath);
  if (!raw || !raw.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isValid && !isValid(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

/**
 * Serializes `value` as JSON and writes it to VFS if changed.
 */
export function writeVfsStateJson(
  vfsPath: string,
  value: unknown,
  pretty = true,
): boolean {
  const serialized = pretty
    ? `${JSON.stringify(value, null, 2)}\n`
    : JSON.stringify(value);
  return writeVfsStateText(vfsPath, serialized);
}

/**
 * Removes a state/config file.
 */
export function removeVfsStateFile(vfsPath: string): void {
  const norm = normalizeVfsPath(vfsPath);
  if (source.read(norm) !== null) source.remove(norm);
}

/**
 * Subscribes to live content changes on a single VFS file path (e.g. edited in Files / Editor).
 * Invokes `onChange` only when the file's content string changes.
 */
export function subscribeVfsPath(
  vfsPath: string,
  onChange: (content: string | null) => void,
): () => void {
  const norm = normalizeVfsPath(vfsPath);
  const from = source;
  let lastContent = from.read(norm);
  return from.subscribe(norm, () => {
    const nextContent = from.read(norm);
    if (nextContent === lastContent) return;
    lastContent = nextContent;
    onChange(nextContent);
  });
}

/** Wait before reading a large cache that may still be loading. */
export function whenStateReady(vfsPath: string): Promise<void> {
  return source.ready?.(normalizeVfsPath(vfsPath)) ?? Promise.resolve();
}

/** The files behind the shell's state (the whole VFS in the browser demo). */
export function listVfsStateFiles(): StateFile[] {
  return source.files();
}

/** Subscribes to changes of the files directly inside a config folder. */
export function subscribeVfsStateDir(dir: string, onChange: () => void): () => void {
  return source.subscribeDir(normalizeVfsPath(dir), onChange);
}

/**
 * Reads a JSON string value (e.g. `"appearance"`) from VFS.
 */
export function readVfsStateString(vfsPath: string): string | null {
  const raw = readVfsStateText(vfsPath);
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === "string" ? parsed : null;
  } catch {
    return trimmed;
  }
}

/** Writes a JSON string value to VFS when changed. */
export function writeVfsStateString(vfsPath: string, value: string): boolean {
  return writeVfsStateJson(vfsPath, value);
}

/** Parses a JSON-string (or bare) VFS file content as emitted by `subscribeVfsPath`. */
export function parseVfsStateString(raw: string | null): string | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return typeof parsed === "string" ? parsed : null;
  } catch {
    return trimmed;
  }
}
