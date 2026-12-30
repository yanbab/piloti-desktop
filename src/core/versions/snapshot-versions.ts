/**
 * Earlier versions of a file or folder under /home, read from the read-only Btrfs
 * snapshots `piloti-snapshot` keeps in /home/.snapshots (`<N>/snapshot` and `<N>/info`).
 * Plain files: any user reads their own through the usual permissions, no root.
 * `docs/ARCHITECTURE.md` ("Disk, restore points and versions").
 */
import type { Vfs, VfsStat } from "@/core/ports/vfs";

export const HOME_ROOT = "/home";
export const HOME_SNAPSHOTS = "/home/.snapshots";

export interface HomeSnapshot {
  id: number;
  /** When the snapshot was made, in ms. */
  timeMs: number;
}

export interface FileVersion {
  snapshotId: number;
  /** Where this version can be read (read-only). */
  path: string;
  kind: "file" | "directory";
  size?: number;
  /** When the file itself was last changed: what the person remembers. */
  modifiedMs: number;
  /** The snapshot that holds the newest copy of this version. */
  snapshotTimeMs: number;
}

type ReadVfs = Pick<Vfs, "list" | "readText" | "stat">;

/** The value of a `key=value` line of a snapshot's `info` file. */
export function infoValue(text: string, key: string): string | undefined {
  for (const line of text.split("\n")) {
    if (line.startsWith(`${key}=`)) return line.slice(key.length + 1).trim();
  }
  return undefined;
}

/** The /home snapshots, newest first. Empty where there are none (a non-Btrfs disk, the demo, a live system). */
export async function listHomeSnapshots(vfs: ReadVfs): Promise<HomeSnapshot[]> {
  const entries = await vfs.list(HOME_SNAPSHOTS).catch(() => null);
  if (!entries) return [];
  const out: HomeSnapshot[] = [];
  for (const entry of entries) {
    if (!/^[0-9]+$/.test(entry.name)) continue;
    const info = await vfs.readText(`${entry.path}/info`).catch(() => null);
    const seconds = Number(info ? infoValue(info, "time") : NaN);
    if (!Number.isFinite(seconds)) continue;
    out.push({ id: Number(entry.name), timeMs: seconds * 1000 });
  }
  return out.sort((a, b) => b.id - a.id);
}

/** Whether `path` is somewhere versions exist for: under /home, and not a snapshot itself. */
export function isVersionedPath(path: string): boolean {
  return path.startsWith(`${HOME_ROOT}/`) && !path.startsWith(`${HOME_SNAPSHOTS}/`) && path.length > HOME_ROOT.length + 1;
}

/** `path` as seen inside snapshot `id`. */
export function pathInSnapshot(path: string, id: number): string {
  return `${HOME_SNAPSHOTS}/${id}/snapshot/${path.slice(HOME_ROOT.length + 1)}`;
}

const sameVersion = (a: VfsStat, b: VfsStat): boolean =>
  a.kind === b.kind && (a.size ?? 0) === (b.size ?? 0) && Math.floor((a.modifiedMs ?? 0) / 1000) === Math.floor((b.modifiedMs ?? 0) / 1000);

/**
 * The versions of `path` that differ from what is there now, newest first, each different
 * state once (the same file in ten snapshots is one version).
 */
export async function versionsOf(vfs: ReadVfs, path: string, snapshots: readonly HomeSnapshot[]): Promise<FileVersion[]> {
  if (!isVersionedPath(path)) return [];
  const current = await vfs.stat(path).catch(() => null);
  const versions: FileVersion[] = [];
  let previous: VfsStat | null = current;
  for (const snapshot of snapshots) {
    const inside = pathInSnapshot(path, snapshot.id);
    const stat = await vfs.stat(inside).catch(() => null);
    if (!stat) continue;
    // Every snapshot is compared with the one just before (newer): equal means no new version.
    if (previous && sameVersion(previous, stat)) continue;
    previous = stat;
    versions.push({
      snapshotId: snapshot.id,
      path: inside,
      kind: stat.kind,
      size: stat.size,
      modifiedMs: stat.modifiedMs ?? snapshot.timeMs,
      snapshotTimeMs: snapshot.timeMs,
    });
  }
  return versions;
}

/** "report.txt" + a date → "report (version of 28 Dec 14:02).txt". `label` is the date as the person reads it. */
export function versionCopyName(name: string, label: string, template: (name: string, label: string) => string): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return template(name, label);
  return `${template(name.slice(0, dot), label)}${name.slice(dot)}`;
}
