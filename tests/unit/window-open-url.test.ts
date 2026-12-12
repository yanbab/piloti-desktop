import { describe, expect, test } from "bun:test";
import { closedWindow } from "@/core/windows/closed-windows";
import { planOpenUrl } from "@/core/windows/open-url";
import { tiledNeighbor } from "@/core/windows/tiling";
import type { DesktopWindowInstance } from "@/core/windows/types";

const browser = {
  id: "browser:1",
  appId: "browser",
  browserWindowId: "1",
  browserUrl: "https://example.org/",
} as DesktopWindowInstance;
const webApps = [{ id: "chess", title: "Chess", url: "https://chess.example/" }];

describe("opening an address", () => {
  test("goes to the window already showing it", () => {
    expect(planOpenUrl("https://example.org/", {}, { windows: [browser], webApps })).toEqual({
      kind: "focus",
      windowId: "browser:1",
    });
  });

  test("is a tab of the open Browser, else a window", () => {
    expect(planOpenUrl("https://other.example/", {}, { windows: [browser], webApps })).toMatchObject({
      kind: "tab",
      windowId: "browser:1",
      notify: "browser",
    });
    expect(planOpenUrl("https://other.example/", {}, { windows: [], webApps })).toMatchObject({ kind: "window" });
  });

  test("an installed web app has its own window, id and title", () => {
    const plan = planOpenUrl("https://chess.example/", {}, { windows: [browser], webApps });
    expect(plan).toMatchObject({ kind: "window", appId: "chess", title: "Chess", notify: "chess" });
    expect(planOpenUrl("https://chess.example/", { asApp: true }, { windows: [], webApps })).toMatchObject({ kind: "app" });
  });
});

describe("a closed Browser window", () => {
  test("keeps its other tabs, the shown one apart", () => {
    const tabs = ["https://a.example/", "https://b.example/", "https://c.example/"].map((url, i) => ({
      id: String(i),
      url,
      title: url,
    }));
    expect(closedWindow({ appId: "browser", browserUrl: tabs[1]!.url, browserTabs: tabs })).toMatchObject({
      browserUrl: "https://b.example/",
      otherTabs: ["https://a.example/", "https://c.example/"],
    });
  });
});

describe("the other half of the screen", () => {
  const half = (id: string, tiled: "left" | "right", zIndex: number, minimized = false) => ({
    id,
    tiled,
    zIndex,
    minimized,
    maximized: false,
    workspace: 1,
  });
  test("is the top window tiled there", () => {
    const windows = [half("a", "left", 1), half("b", "right", 2), half("c", "right", 3), half("d", "right", 4, true)];
    expect(tiledNeighbor("left", 1, windows)?.id).toBe("c");
    expect(tiledNeighbor("left", 2, windows)).toBeUndefined();
  });
});
