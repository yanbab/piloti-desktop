/** The browser demo: the browser VFS is the storage, and is read directly. */
import type { StateSource } from "@/core/ports/state-source";
import {
  getVfsEntry,
  getVfsSnapshotEntries,
  removeVfsEntry,
  subscribeWebVfs,
  writeVfsTextFile,
} from "./web-vfs";

export const browserStateSource: StateSource = {
  files: () =>
    getVfsSnapshotEntries()
      .filter((e) => e.kind === "file")
      .map((e) => ({ path: e.path, name: e.name, content: e.content ?? "", updatedAt: e.updatedAt })),
  read(path) {
    const entry = getVfsEntry(path);
    return entry?.kind === "file" ? (entry.content ?? "") : null;
  },
  write: (path, content) => void writeVfsTextFile(path, content),
  remove: (path) => void removeVfsEntry(path),
  subscribe: (path, listener) => subscribeWebVfs(listener, { path, mode: "exact" }),
  subscribeDir: (path, listener) => subscribeWebVfs(listener, { path, mode: "children" }),
};
