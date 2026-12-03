import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { nativeEngine, setEngine, webEngine } from "@/core/ports/engine";
import {
  copyFsEntry,
  detectFsConflicts,
  moveFsEntry,
} from "@/platform/shared/fs-bridge";
import {
  clearFileUndoHistory,
  moveWithUndo,
  redoFileOperation,
  undoFileOperation,
} from "@/platform/shared/fs-undo";
import type { Piloti } from "@/platform/shared/piloti";
import { createNativeVfs } from "@/platform/native/vfs";
import { createFakeDomicile } from "../helpers/fake-domicile";

const D = "/home/user/conflicts";

let piloti: Piloti;

beforeEach(async () => {
  setEngine(nativeEngine);
  const { domicile } = createFakeDomicile();
  piloti = { ...domicile, vfs: createNativeVfs(domicile as never) } as unknown as Piloti;
  await piloti.vfs.createDir(`${D}/src`);
  await piloti.vfs.createDir(`${D}/dest`);
  clearFileUndoHistory();
});

afterEach(() => {
  clearFileUndoHistory();
  setEngine(webEngine);
});

describe("fs conflict policies and undo error recovery", () => {
  test("detectFsConflicts reports colliding basenames only", async () => {
    await piloti.vfs.write(`${D}/src/dup.txt`, "new");
    await piloti.vfs.write(`${D}/src/fresh.txt`, "fresh");
    await piloti.vfs.write(`${D}/dest/dup.txt`, "old");

    const conflicts = await detectFsConflicts(
      piloti,
      [`${D}/src/dup.txt`, `${D}/src/fresh.txt`, `${D}/dest/dup.txt`],
      `${D}/dest`,
    );
    expect(conflicts).toEqual(["dup.txt"]);
  });

  test("copyFsEntry supports skip, replace, and rename conflict policies", async () => {
    await piloti.vfs.write(`${D}/src/item.txt`, "source-data");
    await piloti.vfs.write(`${D}/dest/item.txt`, "existing-data");

    const skipped = await copyFsEntry(piloti, `${D}/src/item.txt`, `${D}/dest`, {
      conflict: "skip",
    });
    expect(skipped).toBeNull();
    expect(await piloti.vfs.readText(`${D}/dest/item.txt`)).toBe("existing-data");

    const renamed = await copyFsEntry(piloti, `${D}/src/item.txt`, `${D}/dest`, {
      conflict: "rename",
    });
    expect(renamed).toBe(`${D}/dest/item (2).txt`);
    expect(await piloti.vfs.readText(`${D}/dest/item (2).txt`)).toBe("source-data");

    const replaced = await copyFsEntry(piloti, `${D}/src/item.txt`, `${D}/dest`, {
      conflict: "replace",
    });
    expect(replaced).toBe(`${D}/dest/item.txt`);
    expect(await piloti.vfs.readText(`${D}/dest/item.txt`)).toBe("source-data");
  });

  test("moveFsEntry supports skip and replace conflict policies", async () => {
    await piloti.vfs.write(`${D}/src/doc.txt`, "fresh");
    await piloti.vfs.write(`${D}/dest/doc.txt`, "old");

    const skipped = await moveFsEntry(piloti, `${D}/src/doc.txt`, `${D}/dest`, {
      conflict: "skip",
    });
    expect(skipped).toBeNull();
    expect(await piloti.vfs.readText(`${D}/src/doc.txt`)).toBe("fresh");
    expect(await piloti.vfs.readText(`${D}/dest/doc.txt`)).toBe("old");

    const replaced = await moveFsEntry(piloti, `${D}/src/doc.txt`, `${D}/dest`, {
      conflict: "replace",
    });
    expect(replaced?.path).toBe(`${D}/dest/doc.txt`);
    expect(await piloti.vfs.readText(`${D}/dest/doc.txt`)).toBe("fresh");
    expect(await piloti.vfs.stat(`${D}/src/doc.txt`)).toBeNull();
  });

  test("moveWithUndo with replace works and supports undo/redo", async () => {
    await piloti.vfs.write(`${D}/src/note.txt`, "v2");
    await piloti.vfs.write(`${D}/dest/note.txt`, "v1");

    const moved = await moveWithUndo({ piloti }, [`${D}/src/note.txt`], `${D}/dest`, {
      conflict: "replace",
    });
    expect(moved).toEqual([`${D}/dest/note.txt`]);
    expect(await piloti.vfs.readText(`${D}/dest/note.txt`)).toBe("v2");

    expect(await undoFileOperation()).toBe(true);
    expect(await piloti.vfs.readText(`${D}/src/note.txt`)).toBe("v2");
    expect(await piloti.vfs.stat(`${D}/dest/note.txt`)).toBeNull();

    expect(await redoFileOperation()).toBe(true);
    expect(await piloti.vfs.readText(`${D}/dest/note.txt`)).toBe("v2");
  });
});
