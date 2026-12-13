import { describe, expect, test } from "bun:test";
import {
  isVirtualLocation,
  locationKind,
  openDocumentPaths,
  planItemOpening,
  planTypedLocation,
  shownRemote,
} from "@/core/files/folder-location";
import { WEB_VFS_TRASH } from "@/core/files/vfs-paths";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

const typed = (text: string) => planTypedLocation(text, "/home/me");

test("knows what a location lists, and where files can be put", () => {
  expect(["/home/me", WEB_VFS_TRASH, "apps://", "computer://", "network://", "smb://nas/"].map(locationKind)).toEqual([
    "folder", "trash", "apps", "computer", "network", "network",
  ]);
  expect((["folder", "trash", "recents", "network"] as const).map(isVirtualLocation)).toEqual([false, false, true, true]);
});

describe("a typed location", () => {
  test("a path is checked first, a suggestion is not", () => {
    expect(typed("~/Music")).toEqual({ kind: "go-if-folder", path: "/home/me/Music" });
    expect(
      planTypedLocation("~/Mu", "/home/me", { target: { kind: "path", path: "/home/me/Music" } } as never),
    ).toEqual({ kind: "go", path: "/home/me/Music" });
  });

  test("a server is mounted; without a name, what is around", () => {
    expect(typed("smb://nas/share")).toEqual({ kind: "mount", uri: "smb://nas/share" });
    expect(typed("ssh://me@host/")).toEqual({ kind: "mount", uri: "sftp://me@host/" });
    for (const text of ["smb://", "smb:", "davs://", "network:"]) expect(typed(text)).toEqual({ kind: "go", path: "network://" });
    expect(typed("computer:")).toEqual({ kind: "go", path: "computer://" });
  });

  test("an app, a web address, or text to filter by", () => {
    expect(typed("apps://org.gimp.GIMP")).toEqual({ kind: "apps", id: "org.gimp.GIMP" });
    expect(typed("https://example.org")).toMatchObject({ kind: "browse" });
    expect(typed("holiday photos")).toEqual({ kind: "filter", text: "holiday photos" });
    expect(typed("  ")).toEqual({ kind: "nothing" });
  });
});

test("opening an item depends on what it is", () => {
  const entry = { name: "GIMP" } as XdgDesktopEntry;
  const open = (id: string, kind: "directory" | "file" | "desktop-entry", path: string, desktopEntry?: XdgDesktopEntry) =>
    planItemOpening({ id, kind, path, desktopEntry });
  expect(open("app:xdg:gimp", "desktop-entry", "apps://gimp", entry)).toEqual({ kind: "entry", entry });
  expect(open("app:builtin:calculator", "desktop-entry", "apps://calculator")).toEqual({ kind: "builtin", appId: "calculator" });
  expect(open("app:web:mail", "desktop-entry", "https://mail.org/")).toEqual({ kind: "browse", url: "https://mail.org/" });
  expect(open("a", "directory", "/a")).toEqual({ kind: "go", path: "/a" });
  expect(open("n", "directory", "smb://nas/share")).toEqual({ kind: "mount", uri: "smb://nas/share" });
  expect(open("d", "directory", "computer:///disc.drive")).toEqual({ kind: "mount-drive", path: "computer:///disc.drive" });
  expect(open("f", "file", "/a.txt")).toEqual({ kind: "file", path: "/a.txt" });
});

test("a mounted folder is shown with the address it was opened with", () => {
  const shown = { uri: "smb://nas/share/", path: "/run/gvfs/share" };
  expect(shownRemote(shown, "/run/gvfs/share/dir")).toBe("smb://nas/share/dir");
  expect(shownRemote(shown, "/run/gvfs/share2")).toBeNull();
  expect(shownRemote(null, "/a")).toBeNull();
});

test("marks the files and folders windows are open on", () => {
  expect([
    ...openDocumentPaths([
      { appId: "texts", payload: "/a.txt" },
      { appId: "nautilus", payload: "/b/" },
      { appId: "terminal", payload: "exec:ls" },
      { appId: "file:/c" },
      { appId: "nautilus", payload: "/" },
    ]),
  ]).toEqual(["/a.txt", "/b", "/c", "/"]);
});
