import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { publishWindows, shellApi } from "@/platform/shared/shell-api";
import { withVfs } from "@/platform/shared/with-vfs";

const ROOT = path.resolve(import.meta.dir, "../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

const window = {
  id: "w1",
  appId: "texts",
  title: "Notes",
  workspace: 1,
  position: { x: 0, y: 0 },
  size: { width: 400, height: 300 },
  minimized: false,
  maximized: false,
};

describe("shell API", () => {
  it("changes the window list only when its content does", () => {
    let changes = 0;
    const stop = shellApi.desktop.windows.on("change", () => changes++);
    publishWindows([window]);
    const list = shellApi.desktop.windows.list;
    publishWindows([{ ...window }]);
    expect(shellApi.desktop.windows.list).toBe(list);
    expect(shellApi.desktop.windows.get("w1")?.title).toBe("Notes");
    publishWindows([]);
    stop();
    publishWindows([window]);
    expect(changes).toBe(2);
    publishWindows([]);
  });

  it("adds to piloti without touching Domicile's namespaces", () => {
    const notifications = { list: [] };
    const piloti = withVfs({ notifications } as never, {} as never);
    expect(piloti.desktop).toBe(shellApi.desktop);
    expect(piloti.settings).toBe(shellApi.settings);
    expect(piloti.plugins).toBe(shellApi.plugins);
    expect(piloti.notifications).toBe(notifications as never);
  });

  it("is described in docs/API.md, member by member", () => {
    const doc = read("docs/API.md");
    const source = read("src/core/ports/shell-api.ts");
    const members = [...source.matchAll(/^  (?:readonly )?(\w+)\??[(:]/gm)].map((m) => m[1]);
    expect(members.length).toBeGreaterThan(20);
    expect(members.filter((name) => !new RegExp(`\\b${name}\\b`).test(doc))).toEqual([]);
  });
});

describe("window kinds", () => {
  const base = { id: "w", appId: "a", title: "t", workspace: 0, position: { x: 0, y: 0 }, size: { width: 1, height: 1 }, minimized: false, maximized: false };
  it("a window is a native (Linux) client, a module, a web page or a built-in app", async () => {
    const { toPilotiWindow } = await import("@/ui/context/use-shell-api");
    const kind = (extra: object) => toPilotiWindow({ ...base, ...extra } as never).kind;
    expect(kind({ pid: 42 })).toBe("native");
    expect(kind({ browserUrl: "https://example.org" })).toBe("web");
    expect(kind({ browserUrl: "x://m#app&i=files-1" })).toBe("module");
    expect(kind({ isolated: true })).toBe("module");
    expect(kind({ waylandAppId: "org.gnome.Nautilus" })).toBe("native");
    expect(kind({})).toBe("shell");
  });
});
