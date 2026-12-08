import { describe, expect, test } from "bun:test";
import { APP_MODULES } from "@/core/data/app-modules";
import { planLaunch, type LaunchContext } from "@/core/windows/launch-plan";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { showsTabBarFor } from "@/core/windows/tab-bar";
import type { DesktopWindowInstance } from "@/core/windows/types";

const win = (appId: string): DesktopWindowInstance => ({
  id: `shell:${appId}-1`,
  appId,
  title: appId,
  iconName: "file-text",
  workspace: 1,
  position: { x: 0, y: 0 },
  size: { width: 400, height: 300 },
  minSize: { width: 200, height: 200 },
  minimized: false,
  maximized: false,
  zIndex: 1,
});

const context = (windows: DesktopWindowInstance[]): LaunchContext => ({
  windows,
  programs: [],
  runIn: () => "shell",
  systemServices: true,
  browserUrl: "https://example.org/",
});

describe("single-window apps", () => {
  test("are the utilities, not the document apps", () => {
    for (const id of ["calculator", "applications", "selfies", "monitor"]) expect(isSingleWindowApp(id)).toBe(true);
    for (const id of ["images", "texts", "nautilus", "terminal", "browser", undefined]) {
      expect(isSingleWindowApp(id)).toBe(false);
    }
  });

  test("have no tab bar", () => {
    expect(showsTabBarFor(1, "calculator")).toBe(false);
    expect(showsTabBarFor(1, "texts")).toBe(false);
    expect(showsTabBarFor(2, "texts")).toBe(true);
    expect(showsTabBarFor(1, "browser")).toBe(true);
    expect(showsTabBarFor(1)).toBe(true);
  });

  test("a new window asked for goes to the open one", () => {
    const plan = planLaunch("calculator", { forceNew: true }, context([win("calculator")]));
    expect(plan).toMatchObject({ kind: "focus", windowId: "shell:calculator-1" });
  });

  test("a document app still opens a second window", () => {
    const plan = planLaunch("texts", { forceNew: true }, context([win("texts")]));
    expect(plan.kind).not.toBe("focus");
  });

  test("every module that takes a tab is a known app", () => {
    const tabbed = APP_MODULES.filter((m) => !isSingleWindowApp(m.appId ?? m.id)).map((m) => m.id);
    expect(tabbed).toEqual(["images", "files", "terminal", "texts"]);
  });
});
