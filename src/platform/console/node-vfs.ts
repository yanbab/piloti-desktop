/**
 * `Vfs` on Node's `fs`, for Piloti Shell in a text console (no desktop, no Domicile).
 * Trash follows the XDG layout; thumbnails, metadata and watches do not exist here.
 */
import fs from "node:fs/promises";
import os from "node:os";
import { basename, dirname } from "node:path";
import { baseName, joinPath, uniqueName, VfsError, type Vfs, type VfsFileInfo, type VfsStat } from "@/core/ports/vfs";

const wrap = (error: unknown, path: string): never => {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "ENOENT") throw new VfsError("not-found", `${path}: no such file or folder`);
  if (code === "EEXIST") throw new VfsError("exists", `${path}: already exists`);
  throw new VfsError("failed", `${path}: ${(error as Error).message}`);
};

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT" || (error as NodeJS.ErrnoException).code === "ENOTDIR";

export function createNodeVfs(home = os.homedir()): Vfs {
  const trashRoot = `${process.env.XDG_DATA_HOME || `${home}/.local/share`}/Trash`;

  const stat = async (path: string): Promise<VfsStat | null> => {
    try {
      const info = await fs.stat(path);
      return {
        name: baseName(path),
        path,
        kind: info.isDirectory() ? "directory" : "file",
        size: info.size,
        modifiedMs: info.mtimeMs,
        realPath: await fs.realpath(path),
      };
    } catch (error) {
      if (!missing(error)) wrap(error, path);
      // A dangling link is a file.
      const link = await fs.lstat(path).catch(() => null);
      return link ? { name: baseName(path), path, kind: "file", size: link.size, modifiedMs: link.mtimeMs, realPath: path } : null;
    }
  };

  const remove = async (path: string) => {
    await fs.rm(path, { recursive: true, force: true }).catch((error) => wrap(error, path));
  };

  const vfs: Vfs = {
    async readText(path) {
      return fs.readFile(path, "utf8").catch((error) => (missing(error) ? null : wrap(error, path)));
    },
    async read(path) {
      const data = await fs.readFile(path).catch((error) => (missing(error) ? null : wrap(error, path)));
      return data ? new Uint8Array(data) : null;
    },
    async write(path, data) {
      await fs.writeFile(path, data).catch((error) => wrap(error, path));
    },
    stat,
    async list(dir) {
      const names = await fs.readdir(dir, { withFileTypes: true }).catch((error) => (missing(error) ? null : wrap(error, dir)));
      if (!names) return null;
      return Promise.all(
        names.map(async (entry) => {
          const path = joinPath(dir, entry.name);
          const isSymlink = entry.isSymbolicLink();
          const kind = isSymlink ? ((await fs.stat(path).catch(() => null))?.isDirectory() ? "directory" : "file") : entry.isDirectory() ? "directory" : "file";
          return { name: entry.name, path, kind, ...(isSymlink ? { isSymlink } : {}) };
        }),
      );
    },
    watch: (_path, onChange) => {
      onChange();
      return () => undefined;
    },
    async createDir(path) {
      await fs.mkdir(path, { recursive: true }).catch((error) => wrap(error, path));
    },
    async move(from, to, options) {
      if (!options?.overwrite && (await fs.lstat(to).catch(() => null))) throw new VfsError("exists", `${to}: already exists`);
      await fs.rename(from, to).catch(async (error) => {
        if ((error as NodeJS.ErrnoException).code !== "EXDEV") return wrap(error, from);
        await fs.cp(from, to, { recursive: true, verbatimSymlinks: true });
        await fs.rm(from, { recursive: true, force: true });
      });
    },
    async copy(from, to) {
      await fs.cp(from, to, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true }).catch((error) => wrap(error, from));
    },
    async symlink(target, linkPath) {
      await fs.symlink(target, linkPath).catch((error) => wrap(error, linkPath));
    },
    async trash(path) {
      await fs.mkdir(`${trashRoot}/files`, { recursive: true });
      await fs.mkdir(`${trashRoot}/info`, { recursive: true });
      const taken = new Set((await fs.readdir(`${trashRoot}/files`)).map((n) => n.toLowerCase()));
      const name = uniqueName(taken, basename(path));
      await fs.writeFile(`${trashRoot}/info/${name}.trashinfo`, `[Trash Info]\nPath=${encodeURI(path)}\nDeletionDate=${new Date().toISOString().slice(0, 19)}\n`);
      await vfs.move(path, `${trashRoot}/files/${name}`);
    },
    async restore(trashPath) {
      const name = basename(trashPath);
      const info = await fs.readFile(`${trashRoot}/info/${name}.trashinfo`, "utf8").catch(() => null);
      const original = /^Path=(.*)$/m.exec(info ?? "")?.[1];
      if (!original) throw new VfsError("failed", `${trashPath}: not in the Trash`);
      const target = decodeURI(original);
      const siblings = new Set(((await fs.readdir(dirname(target)).catch(() => [])) as string[]).map((n) => n.toLowerCase()));
      const to = joinPath(dirname(target), uniqueName(siblings, basename(target)));
      await vfs.move(trashPath, to);
      await fs.rm(`${trashRoot}/info/${name}.trashinfo`, { force: true });
      return to;
    },
    remove,
    async emptyTrash() {
      await remove(`${trashRoot}/files`);
      await remove(`${trashRoot}/info`);
    },
    metadata: async () => ({}),
    setMetadata: async () => undefined,
    thumbnail: async () => undefined,
    async fileInfo(path): Promise<VfsFileInfo | null> {
      const info = await fs.stat(path).catch(() => null);
      if (!info) return null;
      return {
        mode: info.mode & 0o777,
        owner: String(info.uid),
        group: String(info.gid),
        ownedByUser: info.uid === process.getuid?.(),
        accessedMs: info.atimeMs,
        modifiedMs: info.mtimeMs,
        createdMs: info.birthtimeMs || undefined,
      };
    },
    async entryDetails(dir) {
      const out: Record<string, { accessedMs?: number; createdMs?: number; modifiedMs?: number; size?: number }> = {};
      for (const name of await fs.readdir(dir).catch(() => [] as string[])) {
        const info = await fs.lstat(joinPath(dir, name)).catch(() => null);
        if (info) out[name] = { accessedMs: info.atimeMs, createdMs: info.birthtimeMs || undefined, modifiedMs: info.mtimeMs, size: info.size };
      }
      return out;
    },
    async chmod(path, mode, options) {
      await fs.chmod(path, mode).catch((error) => wrap(error, path));
      if (options?.recursive && (await fs.stat(path)).isDirectory())
        for (const name of await fs.readdir(path)) await vfs.chmod(joinPath(path, name), mode, options);
    },
  };
  return vfs;
}
