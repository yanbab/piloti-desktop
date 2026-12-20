/** The browser VFS as one side of the folder sync (`core/files/folder-sync.ts`). */
import type { SyncEntry, SyncSide } from "@/core/files/folder-sync";
import { VFS_HOME } from "@/core/state/vfs-home";
import { BIN_DIR } from "@/platform/web/webos";
import {
  ensureVfsDir,
  getVfsEntry,
  getVfsSnapshotEntries,
  removeVfsEntry,
  writeVfsTextFile,
} from "./web-vfs";
import { toBytes, toContent } from "./vfs";

/** What is mirrored: the home folder, the commands and the settings; `/proc`, USB sticks and the like are not files. */
export const SYNCED_ROOTS = [VFS_HOME, BIN_DIR, "/etc"] as const;

const inRoots = (path: string) => SYNCED_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
const abs = (rel: string) => `/${rel}`;

export function createVfsSyncSide(): SyncSide {
  return {
    async list() {
      const out = new Map<string, SyncEntry>();
      for (const entry of getVfsSnapshotEntries()) {
        if (entry.isSymlink || !inRoots(entry.path)) continue;
        const stamp = `${entry.updatedAt}:${entry.content?.length ?? entry.size ?? 0}`;
        out.set(entry.path.slice(1), { kind: entry.kind, stamp: entry.kind === "file" ? stamp : "" });
      }
      // Parents of the roots (`home`, `usr`) are folders too.
      for (const root of SYNCED_ROOTS) {
        const parts = root.slice(1).split("/");
        for (let i = 1; i <= parts.length; i += 1) {
          const dir = parts.slice(0, i).join("/");
          if (!out.has(dir)) out.set(dir, { kind: "directory", stamp: "" });
        }
      }
      return out;
    },
    async read(path) {
      const entry = getVfsEntry(abs(path));
      if (entry?.content === undefined) throw new Error("still loading");
      return toBytes(entry.content);
    },
    async write(path, data) {
      const entry = writeVfsTextFile(abs(path), toContent(data));
      return `${entry.updatedAt}:${entry.content?.length ?? 0}`;
    },
    async createDir(path) {
      ensureVfsDir(abs(path));
    },
    async remove(path) {
      // The roots and what leads to them stay, whatever the folder lost.
      if (SYNCED_ROOTS.some((root) => root === abs(path) || root.startsWith(`${abs(path)}/`))) return;
      removeVfsEntry(abs(path));
    },
  };
}
