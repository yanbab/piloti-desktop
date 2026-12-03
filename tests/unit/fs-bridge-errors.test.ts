import { afterEach, describe, expect, test } from "bun:test";
import { nativeEngine, setEngine, webEngine } from "@/core/ports/engine";
import { listFsDir, reportFsError, subscribeFsErrors } from "@/platform/shared/fs-bridge";
import type { Piloti } from "@/platform/shared/piloti";

describe("fs-bridge error propagation", () => {
  afterEach(() => {
    setEngine(webEngine);
  });

  test("listFsDir rejects when piloti.vfs.list fails instead of returning []", async () => {
    setEngine(nativeEngine);
    const fakePiloti = {
      vfs: {
        list: async () => {
          throw new Error("Permission denied");
        },
      },
    } as unknown as Piloti;

    await expect(listFsDir(fakePiloti, "/root")).rejects.toThrow("Permission denied");
  });

  test("subscribeFsErrors notifies subscribers when an operation fails", () => {
    const events: Array<{ action: string; path: string; message: string }> = [];
    const unsub = subscribeFsErrors((event) => events.push(event));

    reportFsError("delete", "/home/user/locked", new Error("EROFS: read-only file system"));
    unsub();
    reportFsError("delete", "/home/user/ignored", new Error("should not arrive"));

    expect(events).toEqual([
      {
        action: "delete",
        path: "/home/user/locked",
        message: "EROFS: read-only file system",
      },
    ]);
  });
});

