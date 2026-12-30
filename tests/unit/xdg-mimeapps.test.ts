import { describe, expect, test } from "bun:test";
import {
  DEFAULT_MIMEAPPS_INI,
  inferMimeType,
  parseMimeAppsList,
  resolveAppsForMime,
} from "@/core/xdg/xdg-mimeapps";

describe("xdg-mimeapps", () => {
  test("infers specific and generic MIME types", () => {
    expect(inferMimeType("Docs", "directory")).toBe("inode/directory");
    expect(inferMimeType("notes.md", "file")).toBe("text/markdown");
    expect(inferMimeType("config.json", "file")).toBe("application/json");
    expect(inferMimeType("photo.png", "file")).toBe("image/png");
    expect(inferMimeType("readme.txt", "file")).toBe("text/plain");
    expect(inferMimeType("paper.pdf", "file")).toBe("application/pdf");
    expect(inferMimeType("song.mp3", "file")).toBe("audio/mpeg");
    expect(inferMimeType("clip.mkv", "file")).toBe("video/x-matroska");
    expect(inferMimeType("pkg_1.0_amd64.deb", "file")).toBe("application/vnd.debian.binary-package");
    expect(inferMimeType("site.url", "file")).toBe("application/x-mswinurl");
    expect(inferMimeType("Makefile", "file")).toBe("text/plain");
    expect(inferMimeType("archive.bin", "file")).toBe("application/octet-stream");
  });

  test("falls back to built-in defaults and installed apps", () => {
    const config = parseMimeAppsList("");
    expect(resolveAppsForMime("application/pdf", config).map((o) => o.appId)).toEqual(["browser", "images"]);
    expect(resolveAppsForMime("application/vnd.debian.binary-package", config)[0]?.builtinAppId).toBe(
      "applications",
    );
    const installed = [
      { desktopId: "org.example.Player.desktop", appId: "org.example.Player", name: "Player", mimeTypes: ["video/*"], hidden: false, noDisplay: false },
      { desktopId: "org.example.Hidden.desktop", appId: "org.example.Hidden", name: "Hidden", mimeTypes: ["video/mp4"], hidden: false, noDisplay: true },
    ] as never[];
    const video = resolveAppsForMime("video/mp4", config, installed);
    // Installed apps that declare the type rank above the built-in browser fallback.
    expect(video.map((a) => a.label)).toEqual(["Player", "Piloti Browser"]);
    expect(video[0]?.entry?.desktopId).toBe("org.example.Player.desktop");
  });

  test("parses mimeapps.list and resolves exact + generic MIME associations", () => {
    const config = parseMimeAppsList(DEFAULT_MIMEAPPS_INI);
    const jsonApps = resolveAppsForMime("application/json", config);
    // JSON is a sub-class of text/plain, so it also inherits the text associations.
    expect(jsonApps.map((a) => a.appId)).toEqual(["texts", "console", "terminal"]);

    const customTextApps = resolveAppsForMime("text/x-python", config);
    expect(customTextApps.map((a) => a.appId)).toEqual([
      "texts",
      "terminal",
    ]);
  });
});


describe("Open With list", () => {
  const app = (desktopId: string, mimeTypes: string[]) =>
    ({ desktopId, appId: desktopId, name: desktopId, mimeTypes, hidden: false, noDisplay: false }) as never;
  const installed = [
    app("png-only.desktop", ["image/png"]),
    app("jpeg-viewer.desktop", ["image/jpeg", "image/jpg"]),
    app("any-image.desktop", ["image/*"]),
    app("pdf.desktop", ["application/pdf"]),
  ];

  test("our own entries do not change our order; another app's comes first", () => {
    const none = parseMimeAppsList("");
    const viewer = app("piloti-images.desktop", ["application/pdf"]);
    const ids = (list: never[]) => resolveAppsForMime("application/pdf", none, list).map((o) => o.appId);
    expect(ids([viewer])).toEqual(["browser", "images"]);
    expect(ids([viewer, app("pdf.desktop", ["application/pdf"])]).slice(1)).toEqual(["browser", "images"]);
  });

  test("offers only apps that declare the type, the default first and marked", () => {
    const config = { defaults: { "image/jpeg": ["any-image.desktop"] }, added: {} };
    const opts = resolveAppsForMime("image/jpeg", config, installed);
    const ids = opts.map((o) => o.desktopId);
    expect(ids[0]).toBe("any-image.desktop");
    expect(opts[0]?.isDefault).toBe(true);
    expect(opts.slice(1).some((o) => o.isDefault)).toBe(false);
    expect(ids).toContain("jpeg-viewer.desktop");
    expect(ids).not.toContain("png-only.desktop");
    expect(ids).not.toContain("pdf.desktop");
  });
});
