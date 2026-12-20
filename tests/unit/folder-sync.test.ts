import { describe, expect, test } from "bun:test";
import { syncTrees, type SyncEntry, type SyncManifest, type SyncSide } from "@/core/files/folder-sync";

function memorySide() {
  const files = new Map<string, string>();
  const dirs = new Set<string>();
  let clock = 1;
  const stamps = new Map<string, string>();
  const put = (path: string, text: string) => {
    files.set(path, text);
    stamps.set(path, `${clock++}:${text.length}`);
  };
  const side: SyncSide = {
    async list() {
      const out = new Map<string, SyncEntry>();
      for (const d of dirs) out.set(d, { kind: "directory", stamp: "" });
      for (const f of files.keys()) out.set(f, { kind: "file", stamp: stamps.get(f)! });
      return out;
    },
    async read(path) {
      return new TextEncoder().encode(files.get(path)!);
    },
    async write(path, data) {
      put(path, new TextDecoder().decode(data));
      return stamps.get(path)!;
    },
    async createDir(path) {
      dirs.add(path);
    },
    async remove(path, kind) {
      if (kind === "directory") dirs.delete(path);
      else {
        files.delete(path);
        stamps.delete(path);
      }
    },
  };
  return { side, files, dirs, put };
}

async function run(a: ReturnType<typeof memorySide>, b: ReturnType<typeof memorySide>, m: SyncManifest) {
  return syncTrees(a.side, b.side, m);
}

describe("folder sync", () => {
  test("first sync copies both ways and creates parents", async () => {
    const a = memorySide();
    const b = memorySide();
    a.put("usr/bin/ls", "A");
    b.put("home/user/note.txt", "B");
    const { report } = await run(a, b, {});
    expect(b.files.get("usr/bin/ls")).toBe("A");
    expect(a.files.get("home/user/note.txt")).toBe("B");
    expect(b.dirs.has("usr/bin")).toBe(true);
    expect(report.toFolder).toBe(1);
    expect(report.fromFolder).toBe(1);
  });

  test("a change goes to the other side, a second pass does nothing", async () => {
    const a = memorySide();
    const b = memorySide();
    a.put("f", "1");
    let { manifest } = await run(a, b, {});
    b.put("f", "22");
    ({ manifest } = await run(a, b, manifest));
    expect(a.files.get("f")).toBe("22");
    const again = await run(a, b, manifest);
    expect(again.report.toFolder + again.report.fromFolder + again.report.deleted).toBe(0);
  });

  test("a deletion follows only if the other side did not change", async () => {
    const a = memorySide();
    const b = memorySide();
    a.put("x", "1");
    a.put("y", "1");
    let { manifest } = await run(a, b, {});
    a.files.delete("x");
    a.files.delete("y");
    b.put("y", "edited");
    ({ manifest } = await run(a, b, manifest));
    expect(b.files.has("x")).toBe(false);
    expect(b.files.get("y")).toBe("edited");
    expect(a.files.get("y")).toBe("edited");
    expect(manifest.y).toBeDefined();
  });

  test("both changed: the folder's file wins and the other is kept as a conflict copy", async () => {
    const a = memorySide();
    const b = memorySide();
    a.put("d/f.txt", "1");
    let { manifest } = await run(a, b, {});
    a.put("d/f.txt", "mine");
    b.put("d/f.txt", "theirs");
    const result = await run(a, b, manifest);
    manifest = result.manifest;
    expect(b.files.get("d/f.txt")).toBe("theirs");
    expect(a.files.get("d/f.txt")).toBe("theirs");
    expect(b.files.get("d/f (conflict).txt")).toBe("mine");
    expect(result.report.conflicts).toEqual(["d/f.txt"]);
  });

  test("never deletes what the sync did not bring", async () => {
    const a = memorySide();
    const b = memorySide();
    b.put("precious", "keep");
    const { report } = await run(a, b, {});
    expect(b.files.get("precious")).toBe("keep");
    expect(a.files.get("precious")).toBe("keep");
    expect(report.deleted).toBe(0);
  });

  test("an empty folder deleted on one side goes, a non-empty one stays", async () => {
    const a = memorySide();
    const b = memorySide();
    a.dirs.add("e");
    a.dirs.add("n");
    a.put("n/k", "1");
    let { manifest } = await run(a, b, {});
    b.dirs.delete("e");
    b.dirs.delete("n");
    b.files.delete("n/k");
    b.put("n/new", "2");
    ({ manifest } = await run(a, b, manifest));
    expect(a.dirs.has("e")).toBe(false);
    expect(a.dirs.has("n")).toBe(true);
    expect(a.files.get("n/new")).toBe("2");
    void manifest;
  });
});
