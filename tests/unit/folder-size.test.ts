import { describe, expect, test } from "bun:test";
import { computeFolderSize } from "@/core/files/folder-size";
import type { Vfs, VfsListItem, VfsStat } from "@/core/ports/vfs";

function createFakeVfs(
  tree: Record<string, VfsListItem[]>,
  sizes: Record<string, number>,
): Pick<Vfs, "list" | "stat"> {
  return {
    list: async (dir: string) => tree[dir] ?? null,
    stat: async (path: string): Promise<VfsStat | null> =>
      path in sizes
        ? {
            name: path.split("/").pop() ?? "",
            path,
            kind: "file",
            size: sizes[path],
            modifiedMs: 1,
            realPath: path,
          }
        : null,
  };
}

describe("computeFolderSize", () => {
  test("sums file sizes recursively and skips symlinks", async () => {
    const vfs = createFakeVfs(
      {
        "/docs": [
          { name: "a.txt", path: "/docs/a.txt", kind: "file", isSymlink: false },
          { name: "sub", path: "/docs/sub", kind: "directory", isSymlink: false },
          { name: "link-sub", path: "/docs/link-sub", kind: "directory", isSymlink: true },
          { name: "link-file", path: "/docs/link-file", kind: "file", isSymlink: true },
        ],
        "/docs/sub": [
          { name: "b.bin", path: "/docs/sub/b.bin", kind: "file", isSymlink: false },
        ],
      },
      {
        "/docs/a.txt": 120,
        "/docs/sub/b.bin": 380,
        "/docs/link-file": 9999,
      },
    );

    const res = await computeFolderSize(vfs, "/docs");
    expect(res).toEqual({
      bytes: 500,
      files: 2,
      folders: 1,
      truncated: false,
    });
  });

  test("caps traversal at maxEntries and marks truncated", async () => {
    const vfs = createFakeVfs(
      {
        "/many": [
          { name: "1.txt", path: "/many/1.txt", kind: "file", isSymlink: false },
          { name: "2.txt", path: "/many/2.txt", kind: "file", isSymlink: false },
          { name: "3.txt", path: "/many/3.txt", kind: "file", isSymlink: false },
        ],
      },
      {
        "/many/1.txt": 10,
        "/many/2.txt": 20,
        "/many/3.txt": 30,
      },
    );

    const res = await computeFolderSize(vfs, "/many", { maxEntries: 2 });
    expect(res.truncated).toBe(true);
    expect(res.bytes).toBe(30);
    expect(res.files).toBe(2);
  });

  test("stops cleanly when aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const vfs = createFakeVfs(
      { "/docs": [{ name: "a.txt", path: "/docs/a.txt", kind: "file", isSymlink: false }] },
      { "/docs/a.txt": 100 },
    );

    const res = await computeFolderSize(vfs, "/docs", { signal: controller.signal });
    expect(res).toEqual({ bytes: 0, files: 0, folders: 0, truncated: false });
  });
});

