import * as React from "react";
import { type QueryClient, type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Piloti, usePiloti } from "@/platform/shared/piloti";
import { listFsDir } from "@/platform/shared/fs-bridge";
import { retainVfsWatch, vfsKeys } from "@/platform/shared/vfs-query";
import type { WebVfsEntry } from "@/core/files/vfs-paths";
import type { VfsEntryDetails, VfsFileInfo, VfsStat } from "@/core/ports/vfs";

/**
 * VFS reads as live data: cached and shared by every view of a path, refreshed
 * when the path changes (on disk or in the shell). Components read files with
 * these hooks and don't call `vfs.watch` themselves. Writes go through
 * `fs-undo` / `piloti.vfs`; the watch brings their result here.
 */
export function useVfsQuery<T>(key: QueryKey, watchPath: string | null, load: () => Promise<T>) {
  const piloti = usePiloti();
  const client = useQueryClient();
  const query = useQuery({ queryKey: key, queryFn: load, enabled: watchPath !== null, retry: false });

  const keyHash = JSON.stringify(key);
  React.useEffect(() => {
    if (watchPath === null) return;
    return retainVfsWatch(piloti.vfs, watchPath, (initial) => {
      // The first call means "in place": the query is already loading, unless
      // it shows cached data, which may be old (another view's watch on the
      // same path only refreshes that view's key).
      const state = client.getQueryState(key);
      // A load under way may already show partial data: don't restart it.
      if (initial && (state?.status !== "success" || state.fetchStatus === "fetching")) return;
      void client.invalidateQueries({ queryKey: key, exact: true });
    });
    // `key` is described by `keyHash`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, keyHash, piloti, watchPath]);

  return query;
}

/**
 * A folder's entries (Folders' naming and metadata), `undefined` while loading.
 * Hidden ones included, as on disk: callers filter (`hiddenNamesOf`, dot files).
 */
export function useVfsList(dir: string | null) {
  const piloti = usePiloti();
  const client = useQueryClient();
  return useVfsQuery<WebVfsEntry[]>(vfsKeys.list(dir ?? ""), dir, () => loadVfsList(client, piloti, dir!));
}

function loadVfsList(client: QueryClient, piloti: Piloti, dir: string, onNames?: () => void) {
  const key = vfsKeys.list(dir);
  return listFsDir(piloti, dir, {
    includeHidden: true,
    // A first load shows names at once; a refresh keeps what it has.
    onNames: (entries) => {
      if (client.getQueryData(key) === undefined) client.setQueryData(key, entries);
      onNames?.();
    },
  });
}

/**
 * Starts reading a folder before the view that shows it (`useVfsList`) is
 * drawn. Resolves once its names are in, or it could not be read.
 */
export function prefetchVfsList(client: QueryClient, piloti: Piloti, dir: string): Promise<void> {
  return new Promise((resolve) => {
    const queryFn = () => loadVfsList(client, piloti, dir, resolve);
    void client.prefetchQuery({ queryKey: vfsKeys.list(dir), queryFn }).then(() => resolve());
  });
}

/** Refreshes `key` (a `vfsKeys` entry) now, e.g. after the shell's own change. */
export function useVfsRefresh() {
  const client = useQueryClient();
  return React.useCallback(
    (key: QueryKey) => void client.invalidateQueries({ queryKey: key, exact: true }),
    [client],
  );
}

/**
 * Calls `onChange` when `path` changes, sharing the watch with every other view
 * of it. For data that isn't cached (images, an open document); the first call
 * the watch makes once in place is passed on too.
 */
export function useVfsWatch(path: string | null, onChange: () => void) {
  const piloti = usePiloti();
  const ref = React.useRef(onChange);
  ref.current = onChange;
  React.useEffect(() => {
    if (path === null) return;
    return retainVfsWatch(piloti.vfs, path, () => ref.current());
  }, [path, piloti]);
}

/** A small text file's content; `null` when it doesn't exist. */
export function useVfsText(path: string | null) {
  const piloti = usePiloti();
  return useVfsQuery<string | null>(vfsKeys.text(path ?? ""), path, () =>
    piloti.vfs.readText(path!),
  );
}

/** A path's kind, size and dates; `null` when it doesn't exist. */
export function useVfsStat(path: string | null) {
  const piloti = usePiloti();
  return useVfsQuery<VfsStat | null>(vfsKeys.stat(path ?? ""), path, () =>
    piloti.vfs.stat(path!),
  );
}

/** A path's owner, permissions and dates; `null` when it doesn't exist. */
export function useVfsFileInfo(path: string | null) {
  const piloti = usePiloti();
  return useVfsQuery<VfsFileInfo | null>(vfsKeys.info(path ?? ""), path, () =>
    piloti.vfs.fileInfo(path!),
  );
}

/** The opened and created dates of a folder's entries by name; read only while `dir` is set. */
export function useVfsEntryDates(dir: string | null) {
  const piloti = usePiloti();
  return useVfsQuery<Record<string, VfsEntryDetails>>(vfsKeys.dates(dir ?? ""), dir, () =>
    piloti.vfs.entryDetails(dir!),
  );
}
