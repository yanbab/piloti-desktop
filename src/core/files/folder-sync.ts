/**
 * Two-way sync of two file trees (the browser demo's VFS and a real folder
 * picked on the computer): plain TypeScript, each side behind `SyncSide`.
 *
 * A manifest remembers, for each path, how both sides looked after the last
 * sync (a stamp: modification time and size). A side whose stamp moved was
 * changed there, and the change goes to the other side. The folder is never
 * overwritten or emptied of something it did not get from the sync: when both
 * sides changed, the folder's file stays and the other one becomes a
 * "(conflict)" copy next to it; a file changed on one side and deleted on the
 * other comes back.
 */

export interface SyncEntry {
  kind: "file" | "directory";
  /** Changes whenever the content may have changed (mtime and size). */
  stamp: string;
}

export interface SyncSide {
  /** Every file and folder below the synced roots, by relative path (`home/user/a.txt`). */
  list(): Promise<Map<string, SyncEntry>>;
  read(path: string): Promise<Uint8Array>;
  /** Writes (parents exist) and returns the new stamp. */
  write(path: string, data: Uint8Array): Promise<string>;
  createDir(path: string): Promise<void>;
  /** A folder is only removed empty. */
  remove(path: string, kind: SyncEntry["kind"]): Promise<void>;
}

export interface ManifestEntry {
  kind: SyncEntry["kind"];
  /** Stamps after the last sync: `a` the VFS, `b` the folder. */
  a: string;
  b: string;
}

export type SyncManifest = Record<string, ManifestEntry>;

export interface SyncReport {
  toFolder: number;
  fromFolder: number;
  deleted: number;
  conflicts: string[];
  errors: string[];
}

const sameBytes = (x: Uint8Array, y: Uint8Array) =>
  x.length === y.length && x.every((byte, i) => byte === y[i]);

const depth = (path: string) => path.split("/").length;
const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** `notes.txt` → `notes (conflict).txt`, `notes (conflict 2).txt`… */
export function conflictPath(path: string, taken: (path: string) => boolean): string {
  const slash = path.lastIndexOf("/");
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; ; n += 1) {
    const candidate = `${path.slice(0, slash + 1)}${stem} (conflict${n > 1 ? ` ${n}` : ""})${ext}`;
    if (!taken(candidate)) return candidate;
  }
}

/**
 * One sync pass. `a` is the VFS, `b` the folder. Returns the new manifest.
 * Without a manifest entry, a file on both sides that differs counts as a
 * conflict too: nothing is lost on either side.
 */
export async function syncTrees(
  a: SyncSide,
  b: SyncSide,
  manifest: SyncManifest,
): Promise<{ manifest: SyncManifest; report: SyncReport }> {
  const [la, lb] = await Promise.all([a.list(), b.list()]);
  const next: SyncManifest = {};
  const report: SyncReport = { toFolder: 0, fromFolder: 0, deleted: 0, conflicts: [], errors: [] };
  const paths = [...new Set([...la.keys(), ...lb.keys(), ...Object.keys(manifest)])].sort(
    (x, y) => depth(x) - depth(y) || x.localeCompare(y),
  );

  const ensureParents = async (side: SyncSide, list: Map<string, SyncEntry>, path: string) => {
    const missing: string[] = [];
    for (let dir = parentOf(path); dir && !list.has(dir); dir = parentOf(dir)) missing.unshift(dir);
    for (const dir of missing) {
      await side.createDir(dir);
      list.set(dir, { kind: "directory", stamp: "" });
    }
  };
  const copy = async (from: SyncSide, to: SyncSide, toList: Map<string, SyncEntry>, path: string) => {
    await ensureParents(to, toList, path);
    const stamp = await to.write(path, await from.read(path));
    toList.set(path, { kind: "file", stamp });
    return stamp;
  };

  const folderRemovals: Array<{ side: SyncSide; path: string }> = [];

  for (const path of paths) {
    const ea = la.get(path);
    const eb = lb.get(path);
    const m = manifest[path];
    try {
      if (ea && eb && ea.kind !== eb.kind) {
        report.conflicts.push(path);
        continue;
      }
      const kind = (ea ?? eb ?? m)!.kind;
      if (kind === "directory") {
        if (ea && eb) next[path] = { kind, a: "", b: "" };
        else if (ea && !eb) {
          if (m) folderRemovals.push({ side: a, path });
          else {
            await ensureParents(b, lb, path);
            await b.createDir(path);
            lb.set(path, { kind, stamp: "" });
            next[path] = { kind, a: "", b: "" };
          }
        } else if (eb && !ea) {
          if (m) folderRemovals.push({ side: b, path });
          else {
            await ensureParents(a, la, path);
            await a.createDir(path);
            la.set(path, { kind, stamp: "" });
            next[path] = { kind, a: "", b: "" };
          }
        }
        continue;
      }

      const aChanged = ea ? !m || m.a !== ea.stamp : Boolean(m);
      const bChanged = eb ? !m || m.b !== eb.stamp : Boolean(m);

      if (ea && eb) {
        if (m && !aChanged && !bChanged) {
          next[path] = m;
        } else if (m && aChanged && !bChanged) {
          next[path] = { kind, a: ea.stamp, b: await copy(a, b, lb, path) };
          report.toFolder += 1;
        } else if (m && bChanged && !aChanged) {
          next[path] = { kind, a: await copy(b, a, la, path), b: eb.stamp };
          report.fromFolder += 1;
        } else {
          const [da, db] = await Promise.all([a.read(path), b.read(path)]);
          if (sameBytes(da, db)) {
            next[path] = { kind, a: ea.stamp, b: eb.stamp };
          } else {
            {
              // Both changed (or first sync): the folder's file wins, the VFS's is kept beside it.
              const other = conflictPath(path, (p) => la.has(p) || lb.has(p));
              await ensureParents(b, lb, other);
              const sb = await b.write(other, da);
              const sa = await a.write(other, da);
              la.set(other, { kind, stamp: sa });
              lb.set(other, { kind, stamp: sb });
              next[other] = { kind, a: sa, b: sb };
              report.conflicts.push(path);
            }
            next[path] = { kind, a: await a.write(path, db), b: eb.stamp };
            report.fromFolder += 1;
          }
        }
      } else if (ea) {
        if (m && !aChanged) {
          await a.remove(path, kind);
          report.deleted += 1;
        } else {
          next[path] = { kind, a: ea.stamp, b: await copy(a, b, lb, path) };
          report.toFolder += 1;
        }
      } else if (eb) {
        if (m && !bChanged) {
          await b.remove(path, kind);
          report.deleted += 1;
        } else {
          next[path] = { kind, a: await copy(b, a, la, path), b: eb.stamp };
          report.fromFolder += 1;
        }
      }
    } catch (error) {
      report.errors.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
      if (m) next[path] = m;
    }
  }

  // A folder deleted on one side goes on the other only once it is empty there.
  for (const { side, path } of folderRemovals.reverse()) {
    const list = side === a ? la : lb;
    const prefix = `${path}/`;
    const stillUsed = [...list.keys()].some((p) => p.startsWith(prefix) && (next[p] || !manifest[p]));
    if (stillUsed) {
      next[path] = { kind: "directory", a: "", b: "" };
      const other = side === a ? b : a;
      await other.createDir(path).catch(() => undefined);
      continue;
    }
    try {
      await side.remove(path, "directory");
      for (const p of [...list.keys()]) if (p === path || p.startsWith(prefix)) list.delete(p);
      report.deleted += 1;
    } catch (error) {
      report.errors.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return { manifest: next, report };
}
