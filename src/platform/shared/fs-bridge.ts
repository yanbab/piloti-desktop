import type { Piloti } from "@/platform/shared/piloti";
import { liftEmblems, listFavoritePaths, syncEmblemsFromHost } from "@/platform/shared/emblems";
import { parseDotHiddenFile } from "@/core/files/file-types";
import { demoFiles } from "@/core/ports/demo-files";
import {
  normalizeVfsPath,
  WEB_VFS_HOME,
  WEB_VFS_TEMPLATES,
  WEB_VFS_TRASH,
  type WebVfsEntry,
} from "@/core/files/vfs-paths";
import { parseTrashInfo } from "@/core/xdg/xdg-trash";
import {
  parseRecentlyUsedXbel,
  serializeRecentlyUsedXbel,
  upsertRecentXbelItem,
} from "@/core/xdg/xdg-recents";
import { getEngine } from "@/core/ports/engine";
import { inferMimeType } from "@/core/xdg/xdg-mimeapps";
import { compressNative, extractNative } from "@/platform/native/archive";
import { _ } from "@/core/util/i18n";
import { LOCATION_ICONS_KEY, locationIcons, locationKind } from "@/core/files/location-icons";
import type { GvfsCredentials } from "@/core/files/gvfs-locations";
import { listComputer, listEmblems, listGioLocation, listNetwork, mountGioComputerEntry, mountGioUri, type GioMountResult } from "@/platform/native/gio";
import { announceRename } from "@/platform/shared/renames";
import { toDomicilePath } from "@/platform/native/paths";
import { baseName, joinPath, parentPath, uniqueName, type VfsEntryDetails } from "@/core/ports/vfs";
import { queryClient } from "@/platform/shared/query-client";
import { vfsCache } from "@/platform/shared/vfs-cache";
import { vfsKeys } from "@/platform/shared/vfs-query";

export { toDomicilePath };

export const RECENTLY_USED_XBEL_PATH = `${WEB_VFS_HOME}/.local/share/recently-used.xbel`;

/** Files live on a real disk, as opposed to the browser VFS being the only copy. */
const hasRealFilesystem = (): boolean => getEngine().capabilities.realFilesystem;

const entryFor = (path: string, kind: WebVfsEntry["kind"], more: Partial<WebVfsEntry> = {}): WebVfsEntry => ({
  id: path,
  name: baseName(path),
  kind,
  path,
  parentPath: parentPath(path),
  updatedAt: Date.now(),
  ...more,
});

/** Conflict policy when copying or moving to an existing name. */
export type FsConflictPolicy = "rename" | "replace" | "skip";

/** Lists names colliding in `targetDirPath` for `paths` (skips same-folder or invalid self moves). */
export async function detectFsConflicts(
  piloti: Piloti,
  paths: readonly string[],
  targetDirPath: string,
): Promise<string[]> {
  const dir = normalizeVfsPath(targetDirPath);
  const existing = new Set(((await piloti.vfs.list(dir).catch(() => null)) ?? []).map((e) => e.name));
  const conflicts: string[] = [];
  const seen = new Set<string>();
  for (const raw of paths) {
    const src = normalizeVfsPath(raw);
    if (parentPath(src) === dir || dir === src || dir.startsWith(`${src}/`)) continue;
    const name = baseName(src);
    if (!name || seen.has(name)) continue;
    if (existing.has(name)) {
      seen.add(name);
      conflicts.push(name);
    }
  }
  return conflicts;
}

async function resolveConflictDest(
  piloti: Piloti,
  dir: string,
  desired: string,
  conflict: FsConflictPolicy = "rename",
): Promise<string | null> {
  const listed = (await piloti.vfs.list(dir)) ?? [];
  const collides = listed.some((e) => e.name === desired);
  if (collides && conflict === "skip") return null;
  if (conflict === "replace") {
    const target = joinPath(dir, desired);
    if (collides) await piloti.vfs.remove(target);
    return target;
  }
  return joinPath(dir, uniqueName(new Set(listed.map((e) => e.name.toLowerCase())), desired));
}

/** The names in use in a folder, lower case. */
async function namesIn(piloti: Piloti, dir: string): Promise<Set<string>> {
  return new Set(((await piloti.vfs.list(dir)) ?? []).map((e) => e.name.toLowerCase()));
}

export interface FsErrorEvent {
  action: string;
  path: string;
  message: string;
}

const fsErrorListeners = new Set<(event: FsErrorEvent) => void>();

/** Subscribes to failed filesystem operations in `fs-bridge` / folder ops. */
export function subscribeFsErrors(
  listener: (event: FsErrorEvent) => void,
): () => void {
  fsErrorListeners.add(listener);
  return () => {
    fsErrorListeners.delete(listener);
  };
}

/** Reports a failed filesystem operation to subscribers without throwing. */
export function reportFsError(what: string, path: string, error: unknown): null {
  console.warn(`[piloti] cannot ${what}`, path, error);
  const message = error instanceof Error ? error.message : String(error);
  for (const listener of fsErrorListeners) {
    try {
      listener({ action: what, path, message });
    } catch {
      // ignore listener errors
    }
  }
  return null;
}

const logFailure = (what: string, path: string) => (error: unknown) =>
  reportFsError(what, path, error);

/** Reads the `metadata::emblems` of a folder's entries into the emblem list. */
async function syncEmblems(
  piloti: Piloti,
  dir: string,
  listed: readonly { name: string; path: string }[],
): Promise<void> {
  const onDisk = await listEmblems(piloti.processes, dir);
  if (!onDisk) return;
  for (const item of listed) syncEmblemsFromHost(item.path, onDisk[item.name] ?? []);
}

/** Whether a thumbnail is worth looking up: each lookup costs several disk reads. */
export function mayHaveThumbnail(name: string): boolean {
  return /^(image|video)\/|^application\/pdf$/.test(inferMimeType(name, "file"));
}

/** One entry as the disk has it, or `null`. */
async function statEntry(piloti: Piloti, path: string): Promise<WebVfsEntry | null> {
  const norm = normalizeVfsPath(path);
  const st = await piloti.vfs.stat(norm).catch(() => null);
  if (!st) return null;
  return entryFor(norm, st.kind, { size: st.size, updatedAt: st.modifiedMs ?? Date.now() });
}

/** From here on, a folder's dates and sizes are read in one call. */
const MANY_ENTRIES = 50;

/**
 * Lists a folder through `piloti.vfs` (disk on Linux, browser VFS + shipped
 * system folders in the demo). `onNames` gets the entries as soon as names and
 * sizes are known, before the slower emblems.
 */
export async function listFsDir(
  piloti: Piloti,
  dirPath: string,
  options?: { includeHidden?: boolean; onNames?: (entries: WebVfsEntry[]) => void },
): Promise<WebVfsEntry[]> {
  const dir = normalizeVfsPath(dirPath);
  const listed = await piloti.vfs.list(dir);
  if (!listed) return [];
  const isTrashDir = dir === WEB_VFS_TRASH;
  // Thousands of `stat` calls would hold back everything else the app asks for.
  const details: Record<string, VfsEntryDetails> =
    listed.length > MANY_ENTRIES ? await piloti.vfs.entryDetails(dir).catch(() => ({})) : {};
  const items = await Promise.all(
    listed.map(async (item) => {
      const needsStat = item.kind === "file" || item.isSymlink;
      const known = item.isSymlink ? undefined : details[item.name];
      const st = !needsStat
        ? null
        : known
          ? { ...known, realPath: item.path }
          : await piloti.vfs.stat(item.path).catch(() => null);
      const hidden =
        item.kind === "file" && item.name === ".hidden"
          ? await piloti.vfs.readText(item.path).catch(() => null)
          : null;
      const trashInfoRaw = isTrashDir
        ? await piloti.vfs.readText(`${TRASH_INFO}/${item.name}.trashinfo`).catch(() => null)
        : null;
      const trashedFromPath = trashInfoRaw ? parseTrashInfo(trashInfoRaw)?.originalPath : undefined;
      return { item, st, hidden, trashedFromPath };
    }),
  );
  const toEntry = ({ item, st, hidden, trashedFromPath }: (typeof items)[number]) =>
    entryFor(item.path, item.kind, {
      size: st?.size,
      updatedAt: st?.modifiedMs ?? Date.now(),
      ...(hidden !== null ? { content: hidden } : {}),
      ...(trashedFromPath ? { trashedFromPath } : {}),
      ...(item.isSymlink
        ? { isSymlink: true, symlinkTarget: st?.realPath, isBrokenSymlink: !st }
        : {}),
    });
  options?.onNames?.(items.map((one) => toEntry(one)));
  // Thumbnails are not read here: the views ask for those of the items they show.
  if (hasRealFilesystem()) await syncEmblems(piloti, dir, listed).catch(() => undefined);
  // New objects, so views also pick up the emblems.
  return items.map((one) => toEntry(one));
}

/** A file's text, or "" if there is none. */
export async function readFsTextFile(
  piloti: Piloti,
  filePath: string,
): Promise<string> {
  return (await piloti.vfs.readText(normalizeVfsPath(filePath)).catch(() => null)) ?? "";
}

/** Writes a file, making its folder; `null` if it could not. */
export async function writeFsTextFile(
  piloti: Piloti,
  filePath: string,
  content: string,
): Promise<WebVfsEntry | null> {
  const path = normalizeVfsPath(filePath);
  return piloti.vfs
    .createDir(parentPath(path))
    .then(() => piloti.vfs.write(path, content))
    .then(() => entryFor(path, "file", { content }))
    .catch(logFailure("save", path));
}

/** Creates a new folder in `dirPath`, numbering the name if it is taken. */
export async function createFsFolder(
  piloti: Piloti,
  dirPath: string,
  baseName = "New Folder",
): Promise<WebVfsEntry> {
  const dir = normalizeVfsPath(dirPath);
  const path = joinPath(dir, uniqueName(await namesIn(piloti, dir), baseName));
  await piloti.vfs.createDir(path);
  const entry = entryFor(path, "directory");
  vfsCache.added(entry);
  return entry;
}

/** Creates a new text file in `dirPath`; never one that exists. */
export async function createFsTextFile(
  piloti: Piloti,
  dirPath: string,
  baseName = "Untitled",
  content = "",
): Promise<WebVfsEntry> {
  const dir = normalizeVfsPath(dirPath);
  const named = /\.[a-z0-9]+$/i.test(baseName) ? baseName : `${baseName}.txt`;
  const path = joinPath(dir, uniqueName(await namesIn(piloti, dir), named));
  await piloti.vfs.write(path, content);
  const entry = entryFor(path, "file", { content });
  vfsCache.added(entry);
  return entry;
}

/**
 * Lists document templates from `$XDG_TEMPLATES_DIR` (`~/Templates`) and one level of
 * folders in it (`core/files/templates.ts` groups them for the menus).
 */
export async function listFsTemplates(
  piloti: Piloti,
  templatesDirPath?: string,
): Promise<WebVfsEntry[]> {
  if (!hasRealFilesystem()) {
    return demoFiles().templates();
  }
  const dir = normalizeVfsPath(templatesDirPath || WEB_VFS_TEMPLATES);
  const visible = async (folder: string) => {
    const entries = await listFsDir(piloti, folder).catch(() => [] as WebVfsEntry[]);
    const hiddenNames = parseDotHiddenFile(entries.find((e) => e.name === ".hidden")?.content);
    return entries.filter((e) => !e.name.startsWith(".") && !hiddenNames.has(e.name));
  };
  const entries = await visible(dir);
  const inFolders = await Promise.all(
    entries.filter((e) => e.kind === "directory").map(async (folder) => (await visible(folder.path)).filter((e) => e.kind === "file")),
  );
  return [...entries.filter((e) => e.kind === "file"), ...inFolders.flat()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

/**
 * Creates a new file in `dirPath` cloned from an XDG template entry.
 */
export async function createFsFileFromTemplate(
  piloti: Piloti,
  dirPath: string,
  template: { name: string; path: string; content?: string },
): Promise<WebVfsEntry> {
  if (!hasRealFilesystem()) {
    const entry = demoFiles().createFromTemplate(dirPath, template);
    vfsCache.added(entry);
    return entry;
  }
  // A copy, so binary templates stay intact.
  const path = await copyFsEntry(piloti, template.path, dirPath, { name: template.name });
  if (!path) throw new Error(`Could not copy ${template.path}`);
  return entryFor(path, "file");
}

/**
 * Copies files dragged in from outside the shell into a folder, never over one.
 * Returns the created paths (for undo).
 */
export async function importFsFiles(
  piloti: Piloti,
  dirPath: string,
  files: FileList | readonly File[],
): Promise<string[]> {
  const dir = normalizeVfsPath(dirPath);
  // Taken before any await: a drop's FileList is emptied after the event.
  const dropped = Array.from(files);
  if (!hasRealFilesystem()) {
    return (await demoFiles().importFiles(dir, dropped)).map((e) => e.path);
  }
  const names = await namesIn(piloti, dir);
  const created: string[] = [];
  for (const file of dropped) {
    const name = uniqueName(names, file.name.replace(/[/\\]/g, "_") || "Imported");
    names.add(name.toLowerCase());
    const path = joinPath(dir, name);
    await file
      .arrayBuffer()
      .then((buffer) => piloti.vfs.write(path, new Uint8Array(buffer)))
      .then(() => void created.push(path))
      .catch(logFailure("import", path));
  }
  vfsCache.changedIn(dir);
  return created;
}

// The demo's storage announces its own renames, but not its moves: a second
// announcement finds nothing left at `from`.
export { announceRename };

/** Moves `from` to exactly `to`, its emblems with it. */
export async function moveKeepingEmblems(
  piloti: { vfs: Pick<Piloti["vfs"], "move"> },
  from: string,
  to: string,
): Promise<void> {
  const putEmblems = await liftEmblems(from);
  await piloti.vfs.move(from, to).catch(async (error: unknown) => {
    await putEmblems(from);
    throw error;
  });
  await putEmblems(to);
}

/** Renames in place; `null` if nothing was renamed (the name may be taken). */
export async function renameFsEntry(
  piloti: Piloti,
  path: string,
  newName: string,
): Promise<WebVfsEntry | null> {
  const from = normalizeVfsPath(path);
  const name = newName.trim().replace(/[/\\]/g, "");
  if (!name || name === baseName(from)) return null;
  const to = joinPath(parentPath(from), name);
  const kind = (await piloti.vfs.stat(from).catch(() => null))?.kind ?? "file";
  return moveKeepingEmblems(piloti, from, to)
    .then(() => {
      announceRename(from, to);
      const entry = entryFor(to, kind);
      vfsCache.moved(from, entry);
      return entry;
    })
    .catch(logFailure("rename", from));
}

/**
 * Moves into `targetDirPath` under its own name, or `options.name`, numbered if
 * taken; `null` if nothing moved.
 */
export async function moveFsEntry(
  piloti: Piloti,
  path: string,
  targetDirPath: string,
  options: { name?: string; conflict?: FsConflictPolicy } = {},
): Promise<WebVfsEntry | null> {
  const from = normalizeVfsPath(path);
  const dir = normalizeVfsPath(targetDirPath);
  if (dir === WEB_VFS_TRASH) {
    await trashFsEntry(piloti, from);
    return null;
  }
  if (parentPath(from) === dir || dir === from || dir.startsWith(`${from}/`)) return null;
  try {
    const kind = (await piloti.vfs.stat(from))?.kind ?? "file";
    const to = await resolveConflictDest(
      piloti,
      dir,
      options.name ?? baseName(from),
      options.conflict ?? "rename",
    );
    if (!to) return null;
    await moveKeepingEmblems(piloti, from, to);
    announceRename(from, to);
    const entry = entryFor(to, kind);
    vfsCache.moved(from, entry);
    return entry;
  } catch (error) {
    return logFailure("move", from)(error);
  }
}

/**
 * Copies `srcPath` into `targetDirPath`, or with `symlink` links it there.
 * Returns the created path (null when nothing was created).
 */
export async function copyFsEntry(
  piloti: Piloti,
  srcPath: string,
  targetDirPath: string,
  options: { symlink?: boolean; name?: string; conflict?: FsConflictPolicy } = {},
): Promise<string | null> {
  const src = normalizeVfsPath(srcPath);
  const dir = normalizeVfsPath(targetDirPath);
  if (!options.symlink && (dir === src || dir.startsWith(`${src}/`))) return null;
  try {
    const dest = await resolveConflictDest(
      piloti,
      dir,
      options.name ?? (baseName(src) || "item"),
      options.conflict ?? "rename",
    );
    if (!dest) return null;
    if (options.symlink) {
      await piloti.vfs.symlink((await piloti.vfs.stat(src))?.realPath ?? src, dest);
    } else {
      await piloti.vfs.copy(src, dest);
    }
    vfsCache.changedIn(dir);
    return dest;
  } catch (error) {
    return logFailure("copy", src)(error);
  }
}

const TRASH_INFO = `${parentPath(WEB_VFS_TRASH)}/info`;
const trashInfoNames = async (piloti: Piloti) =>
  new Set(((await piloti.vfs.list(TRASH_INFO).catch(() => null)) ?? []).map((e) => e.name));

/**
 * Moves to the Trash and returns where it went there (`null` if unknown).
 * Trashing what is already in the Trash deletes it for good.
 */
export async function trashFsEntry(piloti: Piloti, path: string): Promise<string | null> {
  const from = normalizeVfsPath(path);
  const putEmblems = await liftEmblems(from);
  try {
    const where = await trashFsEntryNow(piloti, from).catch(async (error: unknown) => {
      await putEmblems(from);
      throw error;
    });
    // They wait in the Trash for a restore.
    await putEmblems(where);
    vfsCache.removed(from);
    return where;
  } catch (error) {
    return logFailure("trash", from)(error);
  } finally {
    trashChanged();
  }
}

/** The Trash's listing and the dock's full/empty icon. */
function trashChanged(): void {
  vfsCache.changedIn(WEB_VFS_TRASH);
  void queryClient.invalidateQueries({ queryKey: vfsKeys.trashEmpty(WEB_VFS_TRASH) });
}

async function trashFsEntryNow(piloti: Piloti, from: string): Promise<string | null> {
  if (from.startsWith(`${WEB_VFS_TRASH}/`)) {
    await piloti.vfs.remove(from);
    if (parentPath(from) === WEB_VFS_TRASH) {
      await piloti.vfs.remove(`${TRASH_INFO}/${baseName(from)}.trashinfo`);
    }
    return null;
  }
  if (!hasRealFilesystem()) {
    await piloti.vfs.trash(from);
    return demoFiles().trashedPath(from);
  }
  // `gio` picks the name in the Trash: it is the one that was not there before.
  const before = await trashInfoNames(piloti);
  await piloti.vfs.trash(from);
  const added = [...(await trashInfoNames(piloti))].find((name) => !before.has(name));
  return added ? `${WEB_VFS_TRASH}/${added.replace(/\.trashinfo$/, "")}` : null;
}

/** Restores an entry from Trash to its original location. */
export async function restoreFsEntry(
  piloti: Piloti,
  trashPath: string,
): Promise<WebVfsEntry | null> {
  const from = normalizeVfsPath(trashPath);
  const kind = (await piloti.vfs.stat(from).catch(() => null))?.kind ?? "file";
  const putEmblems = await liftEmblems(from);
  return piloti.vfs
    .restore(from)
    .catch(async (error: unknown) => {
      await putEmblems(from);
      throw error;
    })
    .then(async (path) => {
      await putEmblems(path);
      const entry = entryFor(path, kind);
      vfsCache.moved(from, entry);
      trashChanged();
      return entry;
    })
    .catch(logFailure("restore", from));
}

/** Empties Trash. */
export async function emptyFsTrash(piloti: Piloti): Promise<void> {
  await piloti.vfs.emptyTrash().catch(logFailure("empty", WEB_VFS_TRASH));
  trashChanged();
}

/** Permanently removes a file or folder. */
export async function removeFsFile(
  piloti: Piloti,
  filePath: string,
): Promise<void> {
  const path = normalizeVfsPath(filePath);
  const putEmblems = await liftEmblems(path);
  await piloti.vfs.remove(path).catch(async (error: unknown) => {
    await putEmblems(path);
    throw error;
  });
  await putEmblems(null);
  vfsCache.removed(path);
}

/** The favorite (starred) entries, looked up on disk on Linux. */
export async function listFsFavoriteEntries(
  piloti: Piloti,
): Promise<WebVfsEntry[]> {
  if (!hasRealFilesystem()) return demoFiles().favorites();
  // Another app may have (un)starred files: read the folders' metadata first.
  const dirs = new Set(listFavoritePaths().map((p) => p.slice(0, p.lastIndexOf("/")) || "/"));
  await Promise.all(
    [...dirs].map(async (dir) =>
      syncEmblems(piloti, dir, (await piloti.vfs.list(dir).catch(() => null)) ?? []),
    ),
  );
  const found = await Promise.all(listFavoritePaths().map((path) => statEntry(piloti, path)));
  return found.filter((e): e is WebVfsEntry => e !== null);
}

/**
 * What GVfs lists in `computer://`: the file system and the volumes that are
 * mounted. Without gvfs (and in the demo) only the file system and Home.
 */
export async function listFsComputerEntries(piloti: Piloti): Promise<WebVfsEntry[]> {
  const withIcons = (kind: Parameters<typeof locationIcons>[0]) => ({ [LOCATION_ICONS_KEY]: locationIcons(kind) });
  const fallback = [
    entryFor("/", "directory", { name: _("File System"), metadata: withIcons("root") }),
    entryFor(WEB_VFS_HOME, "directory", { name: _("Home"), metadata: withIcons("home") }),
  ];
  if (!hasRealFilesystem()) return fallback;
  const listed = await listComputer(piloti.processes).catch(() => null);
  if (!listed?.length) return fallback;
  // Not mounted (a disc, a disk): its `computer:///` address stands for the path until it is.
  // A mounted network location opens by its address, a disc or disk not mounted by its entry.
  return listed.map((e) =>
    entryFor(e.path ?? e.uri ?? `computer:///${e.id}`, "directory", { name: e.name, metadata: withIcons(locationKind(e)) }),
  );
}

/** Mounts a `computer:///` entry and returns the folder to browse, or why it can't be. */
export async function mountFsComputerEntry(
  piloti: Piloti,
  address: string,
): Promise<{ path: string } | { error: string }> {
  return mountGioComputerEntry(piloti.processes, address.slice("computer:///".length)).catch((error: unknown) => ({
    error: error instanceof Error ? error.message : String(error),
  }));
}

/**
 * What GVfs finds in `network://`, or lists in a remote location (the shares of
 * an smb server); each entry's `path` is its address, which `mountFsLocation` opens.
 */
export async function listFsNetworkEntries(
  piloti: Piloti,
  location = "network://",
  /** Called when gvfs can't list it (not installed, server unreachable, login needed). */
  onUnavailable?: () => void,
): Promise<WebVfsEntry[]> {
  if (!hasRealFilesystem()) return [];
  const found =
    location === "network://"
      ? await listNetwork(piloti.processes)
      : await listGioLocation(piloti.processes, location).catch(() => null);
  if (found === null) onUnavailable?.();
  const listed = found ?? [];
  return listed
    .filter((e): e is typeof e & { uri: string } => e.uri !== null)
    .map((e) => ({
      ...entryFor(e.uri, "directory", {
        name: e.name,
        metadata: { [LOCATION_ICONS_KEY]: locationIcons(locationKind(e)) },
      }),
      parentPath: location,
    }));
}

/** Mounts a network location (`smb://`, `sftp://`…); `auth` when the server asks for a login. */
export async function mountFsLocation(
  piloti: Piloti,
  uri: string,
  credentials?: GvfsCredentials,
): Promise<GioMountResult> {
  if (!hasRealFilesystem()) return { status: "failed", message: _("Network locations need a Linux desktop") };
  return mountGioUri(piloti.processes, uri, credentials).catch((error: unknown) => ({
    status: "failed" as const,
    message: error instanceof Error ? error.message : String(error),
  }));
}

/** The files of `recently-used.xbel`, newest first; `[]` if it can't be read. */
async function readRecentItems(piloti: Piloti): Promise<{ path: string; time: number; mimeType: string }[]> {
  const xml = await readFsTextFile(piloti, RECENTLY_USED_XBEL_PATH);
  if (!xml) return [];
  try {
    return parseRecentlyUsedXbel(xml)
      .filter((item) => item.path && item.path !== "/")
      .map((item) => ({
        path: item.path.replace(/\/+$/, ""),
        time: Date.parse(item.visited || item.modified || item.added),
        mimeType: item.mimeType,
      }))
      .sort((a, b) => (b.time || 0) - (a.time || 0));
  } catch {
    return [];
  }
}

/**
 * Recent files from FreeDesktop `~/.local/share/recently-used.xbel`: on Linux
 * those still on disk, in the demo merged with its own access history.
 */
export async function listFsRecentEntries(
  piloti: Piloti,
): Promise<WebVfsEntry[]> {
  const items = await readRecentItems(piloti);
  const seen = new Set<string>();
  const entries = await Promise.all(
    items
      .filter((item) => !seen.has(item.path) && seen.add(item.path))
      .map(async ({ path, time, mimeType }) => {
        const found = await statEntry(piloti, path);
        if (!found && hasRealFilesystem()) return null;
        const thumbnail =
          found?.kind === "file"
            ? await piloti.vfs.thumbnail(path).catch(() => undefined)
            : undefined;
        return {
          ...(found ?? entryFor(path, "file")),
          updatedAt: Number.isFinite(time) ? time : (found?.updatedAt ?? Date.now()),
          metadata: {
            ...(found?.metadata ?? {}),
            "standard::content-type": mimeType,
            ...(thumbnail ? { "metadata::thumbnail": thumbnail } : {}),
          },
        } as WebVfsEntry;
      }),
  );
  const byPath = new Map(entries.filter((e): e is WebVfsEntry => e !== null).map((e) => [e.path, e]));
  if (!hasRealFilesystem()) {
    for (const entry of demoFiles().recents()) if (!byPath.has(entry.path)) byPath.set(entry.path, entry);
  }
  return Array.from(byPath.values()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

/**
 * Records an opened file into FreeDesktop `~/.local/share/recently-used.xbel`.
 */
export async function recordFsRecentFile(
  piloti: Piloti,
  filePath: string,
  mimeType = "application/octet-stream",
): Promise<void> {
  if (!filePath || !filePath.startsWith("/")) return;
  try {
    const xml = await readFsTextFile(piloti, RECENTLY_USED_XBEL_PATH,
    );
    const current = xml ? parseRecentlyUsedXbel(xml) : [];
    const next = upsertRecentXbelItem(current, filePath, mimeType);
    const serialized = serializeRecentlyUsedXbel(next);
    await writeFsTextFile(piloti, RECENTLY_USED_XBEL_PATH, serialized);
  } catch {
    // non-fatal recents write failure
  }
}

/** Archives "Extract Here" can open: zip everywhere, more with bsdtar on Linux. */
export function isExtractableArchive(name: string): boolean {
  return hasRealFilesystem()
    ? /\.(zip|tar|tar\.(gz|xz|bz2|zst)|tgz|txz|tbz2?|7z|rar)$/i.test(name)
    : /\.zip$/i.test(name);
}

/** Zips sibling entries next to them; returns the new archive's path, or null. */
export async function compressFsEntries(
  piloti: Piloti,
  paths: readonly string[],
): Promise<string | null> {
  if (hasRealFilesystem()) return compressNative(piloti, paths);
  return demoFiles().compress(paths);
}

/** Extracts an archive into a new folder next to it; returns its path, or null. */
export async function extractFsArchive(
  piloti: Piloti,
  path: string,
): Promise<string | null> {
  if (hasRealFilesystem()) return extractNative(piloti, path);
  return (await demoFiles().extract(path))?.path ?? null;
}

