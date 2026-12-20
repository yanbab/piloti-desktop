/**
 * Mirrors the browser VFS into a real folder (File System Access API), both
 * ways. The handle and the manifest live in IndexedDB; the algorithm is
 * `core/files/folder-sync.ts`.
 */
import { syncTrees, type SyncManifest, type SyncSide } from "@/core/files/folder-sync";
import type { DemoFolderSync, FolderSyncStatus } from "@/core/ports/demo-folder-sync";
import { createFolderSyncSide } from "./folder-sync-fs";
import { createVfsSyncSide, SYNCED_ROOTS } from "./folder-sync-vfs";
import { subscribeWebVfs } from "./web-vfs";

const DB_NAME = "piloti.web.folder-sync.v1";
const STORE = "link";
const KEY = "link";
const AFTER_CHANGE_MS = 2000;
const POLL_MS = 15000;

interface Link {
  handle: FileSystemDirectoryHandle;
  manifest: SyncManifest;
}

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission(d: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(d: { mode: "readwrite" }): Promise<PermissionState>;
};
type Picker = (options?: { id?: string; mode?: "readwrite" }) => Promise<FileSystemDirectoryHandle>;

const picker = (): Picker | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = run(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const loadLink = () => idb<Link | undefined>("readonly", (s) => s.get(KEY));
const saveLink = (link: Link) => idb("readwrite", (s) => s.put(link, KEY));

/** The folder may hold anything: only what the VFS mirrors is looked at. */
function onlyRoots(side: SyncSide): SyncSide {
  const roots = SYNCED_ROOTS.map((r) => r.slice(1));
  const wanted = (path: string) =>
    roots.some((r) => path === r || path.startsWith(`${r}/`) || r.startsWith(`${path}/`));
  return {
    ...side,
    async list() {
      return new Map([...(await side.list())].filter(([path]) => wanted(path)));
    },
  };
}

export function createFolderSync(): DemoFolderSync {
  let status: FolderSyncStatus = { supported: Boolean(picker()), state: "off" };
  let link: Link | undefined;
  let running: Promise<void> | null = null;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<FolderSyncStatus>) => {
    status = { ...status, ...patch };
    for (const l of listeners) l();
  };

  const granted = async (ask: boolean) => {
    const handle = link?.handle as PermissionHandle | undefined;
    if (!handle) return false;
    if ((await handle.queryPermission({ mode: "readwrite" })) === "granted") return true;
    return ask && (await handle.requestPermission({ mode: "readwrite" })) === "granted";
  };

  const run = async (): Promise<void> => {
    if (!link || !(await granted(false))) {
      if (link) set({ state: "needs-permission" });
      return;
    }
    set({ state: "syncing", error: undefined });
    try {
      const result = await syncTrees(createVfsSyncSide(), onlyRoots(createFolderSyncSide(link.handle)), link.manifest);
      link.manifest = result.manifest;
      await saveLink(link);
      set({
        state: "idle",
        lastSyncMs: Date.now(),
        report: result.report,
        error: result.report.errors[0],
      });
    } catch (error) {
      set({ state: "error", error: error instanceof Error ? error.message : String(error) });
    }
  };

  const syncNow = (): Promise<void> => {
    if (!link) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = run().finally(() => {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    });
    return running;
  };

  const schedule = () => {
    if (!link) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), AFTER_CHANGE_MS);
  };

  let started = false;
  const start = () => {
    if (started || typeof window === "undefined") return;
    started = true;
    subscribeWebVfs(schedule);
    // What was done in the file manager is picked up on coming back, and now and then.
    window.addEventListener("focus", () => void syncNow());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void syncNow();
    });
    setInterval(() => {
      if (document.visibilityState === "visible" && status.state === "idle") void syncNow();
    }, POLL_MS);
  };

  const adopt = (next: Link) => {
    link = next;
    set({ state: "idle", folderName: next.handle.name });
    start();
  };

  // Picks up a link from an earlier visit.
  const isFrame = typeof location !== "undefined" && new URLSearchParams(location.search).has("piloti_app");
  if (!isFrame && picker() && typeof indexedDB !== "undefined") {
    void loadLink()
      .then(async (saved) => {
        if (!saved) return;
        adopt(saved);
        await syncNow();
      })
      .catch(() => undefined);
  }

  return {
    status: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async connect() {
      const pick = picker();
      if (!pick) return;
      let handle: FileSystemDirectoryHandle;
      try {
        handle = await pick({ id: "piloti-sync", mode: "readwrite" });
      } catch {
        return; // cancelled
      }
      const same = link ? await link.handle.isSameEntry(handle) : false;
      const next: Link = { handle, manifest: same && link ? link.manifest : {} };
      await saveLink(next);
      adopt(next);
      await syncNow();
    },
    async reconnect() {
      if (!link) return;
      if (await granted(true)) await syncNow();
    },
    syncNow,
    async disconnect() {
      link = undefined;
      if (timer !== null) clearTimeout(timer);
      await idb("readwrite", (s) => s.delete(KEY)).catch(() => undefined);
      set({ state: "off", folderName: undefined, lastSyncMs: undefined, report: undefined, error: undefined });
    },
  };
}
