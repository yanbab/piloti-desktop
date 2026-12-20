import { describe, expect, test } from "bun:test";
import {
  closedTabsFrom,
  mergeableWindows,
  tabToShow,
  detachedTabPlacement,
  mruAfterTabMove,
  placementsAfterTabMove,
  rememberClosedTab,
  takeClosedTab,
} from "@/core/windows/browser-tabs";
import type { WindowPlacement } from "@/core/windows/types";

const placement = (over: Partial<WindowPlacement> = {}): WindowPlacement =>
  ({
    position: { x: 100, y: 80 },
    size: { width: 800, height: 500 },
    minSize: { width: 420, height: 300 },
    minimized: false,
    maximized: false,
    workspace: 1,
    zIndex: 1,
    ...over,
  }) as WindowPlacement;

describe("closed Browser tabs", () => {
  test("reads only addresses from the saved list", () => {
    expect(closedTabsFrom(["a", 2, null, "b"])).toEqual(["a", "b"]);
    expect(closedTabsFrom({ a: 1 })).toEqual([]);
  });

  test("keeps the 20 latest and gives back the last one first", () => {
    let urls: string[] = [];
    for (let i = 1; i <= 25; i++) urls = rememberClosedTab(urls, `u${i}`);
    expect(urls).toHaveLength(20);
    expect(urls[0]).toBe("u6");
    expect(takeClosedTab(urls)).toEqual({ url: "u25", rest: urls.slice(0, -1) });
    expect(takeClosedTab([])).toBeNull();
  });
});

describe("a detached tab", () => {
  const screen = { width: 1280, height: 800 };

  test("opens a normal window a step away from its source", () => {
    const source = placement({ maximized: true, minimized: true, tiled: "left" });
    const next = detachedTabPlacement(source, undefined, screen, 9);
    expect(next.position).toEqual({ x: 136, y: 116 });
    expect(next.size).toEqual(source.size);
    expect(next).toMatchObject({ maximized: false, minimized: false, fullscreen: false, tiled: null, zIndex: 9 });
  });

  test("opens where it was dropped, on screen", () => {
    const next = detachedTabPlacement(placement(), { x: 5000, y: 5000 }, screen, 2);
    expect(next.position.x + next.size.width).toBeLessThanOrEqual(screen.width);
    expect(next.position.y + next.size.height).toBeLessThanOrEqual(screen.height);
  });
});

describe("a tab moved to another window", () => {
  const windows = { a: placement(), b: placement({ minimized: true }) };

  test("raises the target and drops an emptied source", () => {
    const next = placementsAfterTabMove(windows, { from: "a", to: "b", fromEmptied: true }, 7);
    expect(Object.keys(next)).toEqual(["b"]);
    expect(next.b).toMatchObject({ minimized: false, zIndex: 7 });
  });

  test("keeps a source that still has tabs", () => {
    const next = placementsAfterTabMove(windows, { from: "a", to: "b", fromEmptied: false }, 7);
    expect(next.a).toBe(windows.a);
  });

  test("puts the target first in the window order", () => {
    const move = { fromWindowId: "x", toWindowId: "y" };
    expect(mruAfterTabMove(["x", "z", "y"], { ...move, fromEmptied: true })).toEqual(["y", "z"]);
    expect(mruAfterTabMove(["x", "z", "y"], { ...move, fromEmptied: false })).toEqual(["y", "x", "z"]);
  });
});

describe("Window menu tab entries", () => {
  test("next and previous wrap, a place past the end stays", () => {
    const ids = ["a", "b", "c"];
    expect(tabToShow(ids, "c", "next")).toBe("a");
    expect(tabToShow(ids, "a", "previous")).toBe("c");
    expect(tabToShow(ids, "a", 1)).toBe("b");
    expect(tabToShow(ids, "a", -1)).toBe("c");
    expect(tabToShow(ids, "a", 5)).toBeNull();
    expect(tabToShow(ids, "b", 1)).toBeNull();
    expect(tabToShow(["a"], "a", "next")).toBeNull();
  });

  test("Merge All Windows takes the app's other tabbed windows on the same workspace", () => {
    const w = (id: string, appId: string, workspace = 0, pinned = false) => ({ id, appId, workspace, pinned });
    const into = w("browser:1", "browser");
    const all = [into, w("browser:2", "browser"), w("browser:3", "texts"), w("browser:4", "browser", 1), w("shell:x", "browser"), w("browser:5", "browser", 1, true)];
    expect(mergeableWindows(all, into).map((x) => x.id)).toEqual(["browser:2", "browser:5"]);
    expect(mergeableWindows(all, w("shell:x", "browser"))).toEqual([]);
  });
});
