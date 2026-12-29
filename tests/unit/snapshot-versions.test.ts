import { expect, test } from "bun:test";
import type { VfsListedEntry, VfsStat } from "@/core/ports/vfs";
import {
  infoValue, isVersionedPath, listHomeSnapshots, pathInSnapshot, versionCopyName, versionsOf,
} from "@/core/versions/snapshot-versions";

const tpl = (n: string, l: string) => `${n} (version ${l})`;

function fakeVfs(files: Record<string, { size: number; modifiedMs: number; kind?: "file" | "directory" } | string>) {
  const stat = async (path: string): Promise<VfsStat | null> => {
    const f = files[path];
    if (!f || typeof f === "string") return null;
    return { name: path.split("/").pop()!, path, kind: f.kind ?? "file", size: f.size, modifiedMs: f.modifiedMs, realPath: path };
  };
  return {
    stat,
    readText: async (path: string) => (typeof files[path] === "string" ? (files[path] as string) : null),
    list: async (dir: string): Promise<VfsListedEntry[] | null> => {
      const names = new Set<string>();
      for (const p of Object.keys(files)) if (p.startsWith(`${dir}/`)) names.add(p.slice(dir.length + 1).split("/")[0]!);
      return names.size ? [...names].map((name) => ({ name, path: `${dir}/${name}`, kind: "directory" as const })) : null;
    },
  };
}

test("info files are read by key", () => {
  expect(infoValue("kind=timeline\ntime=100\n", "time")).toBe("100");
  expect(infoValue("kind=timeline\n", "time")).toBeUndefined();
});

test("only paths under /home outside the snapshots have versions", () => {
  expect(isVersionedPath("/home/eve/a.txt")).toBe(true);
  expect(isVersionedPath("/home")).toBe(false);
  expect(isVersionedPath("/etc/fstab")).toBe(false);
  expect(isVersionedPath("/home/.snapshots/1/snapshot/eve/a.txt")).toBe(false);
  expect(pathInSnapshot("/home/eve/a.txt", 3)).toBe("/home/.snapshots/3/snapshot/eve/a.txt");
});

test("snapshots are listed newest first, bad ones skipped", async () => {
  const vfs = fakeVfs({
    "/home/.snapshots/1/info": "time=100\n",
    "/home/.snapshots/2/info": "time=200\n",
    "/home/.snapshots/3/info": "kind=x\n",
  });
  expect(await listHomeSnapshots(vfs)).toEqual([{ id: 2, timeMs: 200000 }, { id: 1, timeMs: 100000 }]);
  expect(await listHomeSnapshots(fakeVfs({}))).toEqual([]);
});

test("each different state is one version, unchanged ones are left out", async () => {
  const snap = (id: number) => `/home/.snapshots/${id}/snapshot/eve/a.txt`;
  const vfs = fakeVfs({
    "/home/eve/a.txt": { size: 30, modifiedMs: 9000 },
    [snap(4)]: { size: 30, modifiedMs: 9000 }, // same as now
    [snap(3)]: { size: 20, modifiedMs: 5000 },
    [snap(2)]: { size: 20, modifiedMs: 5000 }, // same as 3
    [snap(1)]: { size: 10, modifiedMs: 1000 },
  });
  const snapshots = [4, 3, 2, 1].map((id) => ({ id, timeMs: id * 1000 }));
  const versions = await versionsOf(vfs, "/home/eve/a.txt", snapshots);
  expect(versions.map((v) => [v.snapshotId, v.size])).toEqual([[3, 20], [1, 10]]);
  expect(versions[0]!.path).toBe(snap(3));
});

test("a deleted file keeps its versions", async () => {
  const vfs = fakeVfs({ "/home/.snapshots/1/snapshot/eve/gone.txt": { size: 5, modifiedMs: 1000 } });
  const versions = await versionsOf(vfs, "/home/eve/gone.txt", [{ id: 1, timeMs: 1000 }]);
  expect(versions).toHaveLength(1);
});

test("the copy keeps the extension", () => {
  expect(versionCopyName("report.txt", "28 Dec", tpl)).toBe("report (version 28 Dec).txt");
  expect(versionCopyName("notes", "28 Dec", tpl)).toBe("notes (version 28 Dec)");
  expect(versionCopyName(".bashrc", "28 Dec", tpl)).toBe(".bashrc (version 28 Dec)");
  expect(versionCopyName("a.tar.gz", "d", tpl)).toBe("a.tar (version d).gz");
});
