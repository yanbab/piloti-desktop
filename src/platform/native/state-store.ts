/**
 * Piloti's config and state files on Linux, over `piloti.vfs`. They are loaded
 * before the desktop starts, because the shell reads them synchronously, and
 * kept current from the disk:
 * - config files (`~/.config/piloti`, `~/.config/piloti-texts`, `mimeapps.list`) are watched for the whole
 *   session, so editing one applies at once;
 * - state and cache files are the shell's own, rewritten often: they are watched
 *   only while something subscribes.
 * Large caches the first frame does not need are read meanwhile: ask `ready()`.
 * Only this store writes these files.
 */
import { parentPath, type Vfs } from "@/core/ports/vfs";
import type { StateSource } from "@/core/ports/state-source";

const MAX_DEPTH = 3;

/** Read after the others: big, and only needed once the desktop is up. */
const DEFERRED = [".cache/piloti/xdg-apps.json"];

/**
 * Never read here: big (1.2 MB on a VM, 40 % of the startup reading), and not shell state.
 * Whoever needs it reads it through `hostFiles` (the App Market, on demand).
 */
const NOT_LOADED = [".cache/piloti/flathub-catalog.json"];

/** Text the shell reads back: not logs (only written), images or plugin code. */
const isStateFile = (name: string) => /\.(ini|json|list)$/.test(name) || !/.\.[^.]+$/.test(name);

export interface NativeStateStoreOptions {
  /** Delay before accepting an empty file on disk as genuinely emptied (default 250ms). */
  emptyConfirmMs?: number;
  /** Called whenever a disk write or removal fails. */
  onWriteError?: (path: string, error: unknown) => void;
}

export interface NativeStateStore extends StateSource {
  /** Resolves once the writes asked so far are on disk. */
  settled(): Promise<void>;
  lastError(): { path: string; error: unknown } | null;
  onWriteError(listener: (path: string, error: unknown) => void): () => void;
  dispose(): void;
}

export async function createNativeStateStore(
  vfs: Vfs,
  home: string,
  options?: NativeStateStoreOptions,
): Promise<NativeStateStore> {
  const emptyConfirmMs = options?.emptyConfirmMs ?? 250;
  const configRoot = `${home}/.config/piloti`;
  /** Editor has its own folder, read by the shell too. */
  const textsRoot = `${home}/.config/piloti-texts`;
  const values = new Map<string, string>();
  const listeners = new Map<string, Set<() => void>>();
  const dirListeners = new Map<string, Set<() => void>>();
  /** Writes asked and not yet on disk, per path: until then the disk is older. */
  const pending = new Map<string, number>();
  let tail: Promise<void> = Promise.resolve();
  const sessionWatches = new Map<string, () => void>();
  const subscriberWatches = new Map<string, { count: number; stop: () => void }>();
  const createdDirs = new Set<string>();
  const emptyTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const errorListeners = new Set<(path: string, error: unknown) => void>();
  let lastWriteError: { path: string; error: unknown } | null = null;
  let disposed = false;

  const cancelEmptyTimer = (path: string) => {
    const timer = emptyTimers.get(path);
    if (timer !== undefined) {
      clearTimeout(timer);
      emptyTimers.delete(path);
    }
  };

  const emitWriteError = (path: string, error: unknown) => {
    lastWriteError = { path, error };
    console.warn("[piloti] cannot save", path, error);
    try {
      options?.onWriteError?.(path, error);
    } catch {
      // ignore error reporter failures
    }
    for (const listener of [...errorListeners]) {
      try {
        listener(path, error);
      } catch {
        // ignore listener errors
      }
    }
  };

  const notify = (path: string) => {
    for (const listener of [...(listeners.get(path) ?? [])]) listener();
    for (const listener of [...(dirListeners.get(parentPath(path)) ?? [])]) listener();
  };

  const refresh = async (path: string) => {
    if (disposed || pending.get(path)) return;
    const before = values.get(path);
    const text = await vfs.readText(path);
    // The shell wrote while we were reading: that is newer.
    if (disposed || pending.get(path) || values.get(path) !== before) return;
    if (text === null) {
      cancelEmptyTimer(path);
      if (!values.delete(path)) return;
    } else if (text === before) {
      cancelEmptyTimer(path);
      return;
    } else if (!text.trim() && before !== undefined && before.trim() !== "") {
      // Empty right after a write may mean an editor just truncated the file before rewriting it;
      // confirm after a short delay before clearing the cached value.
      if (!emptyTimers.has(path)) {
        emptyTimers.set(
          path,
          setTimeout(() => {
            emptyTimers.delete(path);
            if (disposed || pending.get(path) || values.get(path) !== before) return;
            void vfs
              .readText(path)
              .catch(() => undefined)
              .then((confirmed) => {
                if (disposed || pending.get(path) || values.get(path) !== before || confirmed === undefined) {
                  return;
                }
                if (confirmed === null) {
                  if (values.delete(path)) notify(path);
                } else if (confirmed !== before) {
                  values.set(path, confirmed);
                  notify(path);
                }
              });
          }, emptyConfirmMs),
        );
      }
      return;
    } else {
      cancelEmptyTimer(path);
      values.set(path, text);
    }
    notify(path);
  };
  const watchFile = (path: string) =>
    vfs.watch(path, () => {
      void refresh(path).catch((error) => console.warn("[piloti] cannot read", path, error));
    });

  const persist = (path: string, op: () => Promise<void>) => {
    cancelEmptyTimer(path);
    pending.set(path, (pending.get(path) ?? 0) + 1);
    // One after the other, so a removal never overtakes an earlier write.
    tail = tail
      .then(async () => {
        await op();
        if (lastWriteError?.path === path) lastWriteError = null;
      })
      .catch((error) => emitWriteError(path, error))
      .finally(() => pending.set(path, (pending.get(path) ?? 1) - 1));
  };

  // Startup profile: how many host calls the first load makes, and how long they wait (they overlap).
  const prof = { lists: 0, listMs: 0, reads: 0, readMs: 0, bytes: 0 };
  const load = async (path: string) => {
    const t0 = performance.now();
    const text = await vfs.readText(path).catch(() => null);
    prof.reads++;
    prof.readMs += performance.now() - t0;
    prof.bytes += text?.length ?? 0;
    // A write made while reading is newer.
    if (text !== null) {
      createdDirs.add(parentPath(path));
      if (!values.has(path) && !pending.get(path)) values.set(path, text);
    }
  };
  const notLoaded = new Set(NOT_LOADED.map((relative) => `${home}/${relative}`));
  const deferred = new Map<string, Promise<void>>();
  for (const relative of DEFERRED) deferred.set(`${home}/${relative}`, Promise.resolve());
  type DiscoveredTree = { dirs: Array<{ dir: string; depth: number }>; files: string[] };
  const loadTree = async (dir: string, depth: number, trackConfig?: DiscoveredTree): Promise<void> => {
    const t0 = performance.now();
    const entries = await vfs.list(dir).catch(() => null);
    prof.lists++;
    prof.listMs += performance.now() - t0;
    await Promise.all(
      (entries ?? []).map(async (entry) => {
        if (entry.kind === "directory") {
          if (depth < MAX_DEPTH) {
            trackConfig?.dirs.push({ dir: entry.path, depth: depth + 1 });
            await loadTree(entry.path, depth + 1, trackConfig);
          }
        } else if (!isStateFile(entry.name) || notLoaded.has(entry.path)) return;
        else {
          trackConfig?.files.push(entry.path);
          if (deferred.has(entry.path)) deferred.set(entry.path, load(entry.path));
          else await load(entry.path);
        }
      }),
    );
  };

  const keepWatched = (path: string) => {
    if (!sessionWatches.has(path)) sessionWatches.set(path, watchFile(path));
  };
  /** Watches the files of a config folder, those made later included. */
  const watchConfigDir = (dir: string, depth: number) => {
    const key = `${dir}/`;
    if (sessionWatches.has(key)) return;
    sessionWatches.set(
      key,
      vfs.watch(dir, () => {
        void vfs
          .list(dir)
          .then((entries) => {
            for (const entry of entries ?? []) {
              if (entry.kind === "directory") {
                if (depth < MAX_DEPTH) watchConfigDir(entry.path, depth + 1);
              } else if (isStateFile(entry.name)) keepWatched(entry.path);
            }
          })
          .catch((error) => console.warn("[piloti] cannot list", dir, error));
      }),
    );
  };

  const configTree: DiscoveredTree = { dirs: [], files: [] };
  const mimeapps = `${home}/.config/mimeapps.list`;
  await Promise.all([
    loadTree(configRoot, 0, configTree),
    loadTree(textsRoot, 0, configTree),
    loadTree(`${home}/.local/state/piloti`, 0),
    loadTree(`${home}/.cache/piloti`, 0),
    load(`${home}/.piloti_history`),
    load(mimeapps),
  ]);
  const watchStart = performance.now();
  watchConfigDir(configRoot, 0);
  watchConfigDir(textsRoot, 0);
  for (const sub of configTree.dirs) watchConfigDir(sub.dir, sub.depth);
  for (const file of configTree.files) keepWatched(file);
  keepWatched(mimeapps);
  console.info(
    `[piloti:boot] state store: ${prof.lists} listings (${Math.round(prof.listMs)} ms summed), ` +
      `${prof.reads} reads (${Math.round(prof.readMs)} ms summed, ${Math.round(prof.bytes / 1024)} KiB), ` +
      `${sessionWatches.size} watches set in ${Math.round(performance.now() - watchStart)} ms`,
  );

  const add = (map: Map<string, Set<() => void>>, key: string, listener: () => void) => {
    const set = map.get(key) ?? new Set();
    map.set(key, set.add(listener));
    return () => {
      set.delete(listener);
      if (set.size === 0 && map.get(key) === set) map.delete(key);
    };
  };

  return {
    files: () =>
      [...values].map(([path, content]) => ({ path, name: path.slice(path.lastIndexOf("/") + 1), content })),
    read: (path) => values.get(path) ?? null,
    write(path, content) {
      values.set(path, content);
      persist(path, async () => {
        const dir = parentPath(path);
        if (!createdDirs.has(dir)) {
          await vfs.createDir(dir);
          createdDirs.add(dir);
        }
        try {
          await vfs.write(path, content);
        } catch (err) {
          createdDirs.delete(dir);
          throw err;
        }
      });
      notify(path);
    },
    remove(path) {
      values.delete(path);
      persist(path, () => vfs.remove(path));
      notify(path);
    },
    subscribe(path, listener) {
      const remove = add(listeners, path, listener);
      const watched = subscriberWatches.get(path) ?? { count: 0, stop: () => {} };
      if (watched.count === 0 && !sessionWatches.has(path)) watched.stop = watchFile(path);
      watched.count += 1;
      subscriberWatches.set(path, watched);
      return () => {
        remove();
        watched.count -= 1;
        if (watched.count === 0) {
          watched.stop();
          subscriberWatches.delete(path);
        }
      };
    },
    // Config folders are watched already (`watchConfigDir`).
    subscribeDir: (dir, listener) => add(dirListeners, dir, listener),
    ready: (path) => deferred.get(path) ?? Promise.resolve(),
    settled: () => tail,
    lastError: () => lastWriteError,
    onWriteError(listener) {
      errorListeners.add(listener);
      return () => {
        errorListeners.delete(listener);
      };
    },
    dispose() {
      disposed = true;
      for (const timer of emptyTimers.values()) clearTimeout(timer);
      emptyTimers.clear();
      errorListeners.clear();
      for (const stop of sessionWatches.values()) stop();
      for (const { stop } of subscriberWatches.values()) stop();
      sessionWatches.clear();
      subscriberWatches.clear();
    },
  };
}
