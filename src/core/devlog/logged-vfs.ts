/**
 * `piloti.vfs` that tells DevTools what it does. Writes are `info`; reads,
 * listings and watches are `debug`, so they cost nothing until DevTools asks
 * for the verbose log.
 */
import type { Vfs } from "@/core/ports/vfs";
import { devlog, devlogWants, type DevlogLevel } from "@/core/devlog/devlog";

const LEVEL: Record<keyof Vfs, DevlogLevel> = {
  readText: "debug",
  read: "debug",
  stat: "debug",
  list: "debug",
  watch: "debug",
  metadata: "debug",
  thumbnail: "debug",
  fileInfo: "debug",
  entryDetails: "debug",
  write: "info",
  createDir: "info",
  move: "info",
  copy: "info",
  symlink: "info",
  trash: "info",
  restore: "info",
  remove: "info",
  emptyTrash: "info",
  setMetadata: "info",
  chmod: "info",
};

const describe = (name: string, args: readonly unknown[]): string => {
  const [a, b] = args;
  if (name === "write") {
    const size = typeof b === "string" ? b.length : (b as Uint8Array | undefined)?.byteLength;
    return `write ${String(a)}${size === undefined ? "" : ` (${size} B)`}`;
  }
  if (name === "move" || name === "copy") return `${name} ${String(a)} → ${String(b)}`;
  if (name === "symlink") return `symlink ${String(b)} → ${String(a)}`;
  return typeof a === "string" ? `${name} ${a}` : name;
};

/** Watches started and not stopped yet, through any logged VFS: a leak shows as a number that only grows. */
let activeWatchers = 0;
const watchedPaths = new Map<string, number>();
export const activeVfsWatchers = (): number => activeWatchers;

/** The count and the paths behind it (`path` or `path ×n`), for DevTools. */
export function vfsWatchInfo(): { watchers: number; watchedPaths: string[] } {
  return {
    watchers: activeWatchers,
    watchedPaths: [...watchedPaths].map(([path, n]) => (n > 1 ? `${path} ×${n}` : path)).sort(),
  };
}

/** Test helper. */
export const resetActiveVfsWatchers = (): void => {
  activeWatchers = 0;
  watchedPaths.clear();
};

export function loggedVfs(vfs: Vfs): Vfs {
  const wrapped: Record<string, unknown> = {};
  for (const name of Object.keys(vfs) as (keyof Vfs)[]) {
    const original = vfs[name] as unknown as (...args: unknown[]) => unknown;
    const level = LEVEL[name] ?? "debug";
    if (typeof original !== "function") continue;
    const watch = (args: unknown[]) => {
      // Counted even when not looking, so the number is right when someone does.
      activeWatchers += 1;
      const watched = String(args[0]);
      watchedPaths.set(watched, (watchedPaths.get(watched) ?? 0) + 1);
      devlog("vfs", "debug", () => `watch ${String(args[0])} (${activeWatchers} active)`);
      const stop = original.apply(vfs, args) as () => void;
      let stopped = false;
      return () => {
        if (!stopped) {
          stopped = true;
          activeWatchers -= 1;
          const left = (watchedPaths.get(watched) ?? 1) - 1;
          if (left > 0) watchedPaths.set(watched, left);
          else watchedPaths.delete(watched);
          devlog("vfs", "debug", () => `unwatch ${String(args[0])} (${activeWatchers} active)`);
        }
        stop();
      };
    };
    wrapped[name] = (...args: unknown[]) => {
      if (name === "watch") return watch(args);
      // Not looking: the call goes straight through.
      if (!devlogWants(level)) return original.apply(vfs, args);
      const start = performance.now();
      const result = original.apply(vfs, args);
      if (!(result instanceof Promise)) return result;
      return result.then(
        (value) => {
          devlog("vfs", level, () => describe(name, args), performance.now() - start);
          return value;
        },
        (error: unknown) => {
          devlog(
            "vfs",
            "warn",
            () => `${describe(name, args)} failed: ${error instanceof Error ? error.message : String(error)}`,
            performance.now() - start,
          );
          throw error;
        },
      );
    };
  }
  return wrapped as unknown as Vfs;
}
