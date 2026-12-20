/** A real folder, through the File System Access API, as one side of the folder sync. */
import type { SyncEntry, SyncSide } from "@/core/files/folder-sync";

/** What the computer's file manager adds on its own: never synced. */
const IGNORED = new Set([".DS_Store", "Thumbs.db", "desktop.ini", ".Spotlight-V100", ".Trashes", ".fseventsd"]);

// The DOM typings lack the async iterators of directory handles.
type DirHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
};

const stampOf = (file: File) => `${file.lastModified}:${file.size}`;

export function createFolderSyncSide(root: FileSystemDirectoryHandle): SyncSide {
  const dirs = new Map<string, DirHandle>([["", root as DirHandle]]);

  const dirAt = async (path: string, create: boolean): Promise<DirHandle> => {
    const known = dirs.get(path);
    if (known) return known;
    const slash = path.lastIndexOf("/");
    const parent = await dirAt(path.slice(0, Math.max(0, slash)), create);
    const handle = (await parent.getDirectoryHandle(path.slice(slash + 1), { create })) as DirHandle;
    dirs.set(path, handle);
    return handle;
  };
  const split = (path: string) => {
    const slash = path.lastIndexOf("/");
    return { dir: path.slice(0, Math.max(0, slash)), name: path.slice(slash + 1) };
  };

  return {
    async list() {
      const out = new Map<string, SyncEntry>();
      dirs.clear();
      dirs.set("", root as DirHandle);
      const walk = async (dir: DirHandle, prefix: string) => {
        for await (const handle of dir.values()) {
          if (IGNORED.has(handle.name)) continue;
          const path = prefix ? `${prefix}/${handle.name}` : handle.name;
          if (handle.kind === "directory") {
            out.set(path, { kind: "directory", stamp: "" });
            dirs.set(path, handle as DirHandle);
            await walk(handle as DirHandle, path);
          } else {
            out.set(path, { kind: "file", stamp: stampOf(await handle.getFile()) });
          }
        }
      };
      await walk(root as DirHandle, "");
      return out;
    },
    async read(path) {
      const { dir, name } = split(path);
      const file = await (await (await dirAt(dir, false)).getFileHandle(name)).getFile();
      return new Uint8Array(await file.arrayBuffer());
    },
    async write(path, data) {
      const { dir, name } = split(path);
      const handle = await (await dirAt(dir, true)).getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(data as Uint8Array<ArrayBuffer>);
      await writable.close();
      return stampOf(await handle.getFile());
    },
    async createDir(path) {
      await dirAt(path, true);
    },
    async remove(path, kind) {
      const { dir, name } = split(path);
      await (await dirAt(dir, false)).removeEntry(name, { recursive: false });
      if (kind === "directory") dirs.delete(path);
    },
  };
}
