import { afterEach, describe, expect, test } from "bun:test";
import { nativeEngine, setEngine, webEngine } from "@/core/ports/engine";
import { WEB_VFS_HOME, WEB_VFS_TRASH } from "@/core/files/vfs-paths";
import { listFsDir, reportFsError, subscribeFsErrors } from "@/platform/shared/fs-bridge";
import type { Piloti } from "@/platform/shared/piloti";
import { DATA_DIRS, DATA_FILES, loadDataFiles, setDataFiles } from "@/platform/web/data-files";
import { createBrowserDomicile } from "@/platform/web/domicile";
import { createWebVfs } from "@/platform/web/vfs";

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

function withMockWindow<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as { window?: unknown };
  const hadWindow = "window" in g;
  const prevWindow = g.window;
  if (!hadWindow || g.window === undefined) {
    g.window = {
      innerWidth: 1440,
      innerHeight: 900,
      devicePixelRatio: 1,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
  }
  return fn().finally(() => {
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
  });
}

describe("web listFsDir via piloti.vfs", () => {
  afterEach(() => {
    setEngine(webEngine);
  });

  test("lists /, /usr/share/applications without fetching file contents, trashinfo, and symlinks", () =>
    withMockWindow(async () => {
      setEngine(webEngine);
      const domicile = createBrowserDomicile();
      const piloti = { ...domicile, vfs: createWebVfs(domicile) } as unknown as Piloti;

      const rootEntries = await listFsDir(piloti, "/");
      expect(rootEntries.map((e) => e.name)).toEqual(
        expect.arrayContaining(["home", "usr", "etc", "proc"]),
      );

      const appsEntries = await listFsDir(piloti, "/usr/share/applications");
      expect(appsEntries.some((e) => e.name === "piloti-files.desktop")).toBe(true);

      // Ensure stat during listFsDir does not trigger HTTP fetches for uncached /usr files.
      const before = { dirs: [...DATA_DIRS], files: { ...DATA_FILES } };
      const realFetch = globalThis.fetch;
      const fetched: string[] = [];
      globalThis.fetch = (async (url: URL) => {
        const p = url.pathname.replace("/__fs", "");
        fetched.push(p);
        return p === "/index.json"
          ? Response.json({
              dirs: ["/usr", "/usr/share"],
              files: ["/usr/share/demo-only.txt"],
              sizes: { "/usr/share/demo-only.txt": 123 },
            })
          : new Response("unexpected");
      }) as unknown as typeof fetch;
      try {
        await loadDataFiles("http://demo/");
        fetched.length = 0;
        const usrShare = await listFsDir(piloti, "/usr/share");
        expect(usrShare).toEqual([
          expect.objectContaining({ name: "demo-only.txt", kind: "file", size: 123 }),
        ]);
        expect(fetched).toEqual([]);
      } finally {
        globalThis.fetch = realFetch;
        setDataFiles(before.dirs, before.files);
      }

      // Trash items include original location via synthesized .trashinfo.
      const trashedSource = `${WEB_VFS_HOME}/Documents/trash-check.txt`;
      await piloti.vfs.write(trashedSource, "bye");
      await piloti.vfs.trash(trashedSource);
      const trashEntries = await listFsDir(piloti, WEB_VFS_TRASH);
      const trashed = trashEntries.find((e) => e.name.startsWith("trash-check"));
      expect(trashed?.trashedFromPath).toBe(trashedSource);

      // Symlinks: valid vs broken.
      const symDir = `${WEB_VFS_HOME}/sym-test`;
      await piloti.vfs.createDir(symDir);
      await piloti.vfs.write(`${symDir}/real.txt`, "ok");
      await piloti.vfs.write(`${symDir}/will-vanish.txt`, "temp");
      await piloti.vfs.symlink(`${symDir}/real.txt`, `${symDir}/good-link`);
      await piloti.vfs.symlink(`${symDir}/will-vanish.txt`, `${symDir}/broken-link`);
      await piloti.vfs.remove(`${symDir}/will-vanish.txt`);
      const symEntries = await listFsDir(piloti, symDir);
      const good = symEntries.find((e) => e.name === "good-link");
      const broken = symEntries.find((e) => e.name === "broken-link");
      expect(good).toMatchObject({ isSymlink: true, isBrokenSymlink: false, symlinkTarget: `${symDir}/real.txt` });
      expect(broken).toMatchObject({ isSymlink: true, isBrokenSymlink: true });

      await piloti.vfs.emptyTrash();
      await piloti.vfs.remove(symDir);
    }));
});

