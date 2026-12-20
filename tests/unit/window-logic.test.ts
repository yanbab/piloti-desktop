import { describe, expect, test } from "bun:test";
import { computeCenteredOrCascadedPosition } from "@/core/windows/cascade-position";
import { resolvePopupWindows, resolveSyncedParentFrames } from "@/core/windows/popups";
import type { DesktopWindowInstance } from "@/ui/context/windows/types";

describe("window placement", () => {
  test("cascades after the last window, else goes where it was, else centres", () => {
    const size = { width: 400, height: 300 };
    expect(computeCenteredOrCascadedPosition([{ x: 10, y: 20 }], size, 1000, 800)).toEqual({ x: 34, y: 44 });
    expect(computeCenteredOrCascadedPosition([], size, 1000, 800, { x: 5, y: 6 })).toEqual({ x: 5, y: 6 });
    expect(computeCenteredOrCascadedPosition([], size, 1000, 800)).toEqual({ x: 300, y: 235 });
  });

  test("the cascade starts again from the top above the Dock, and from the left at the edge", () => {
    const size = { width: 400, height: 300 };
    expect(computeCenteredOrCascadedPosition([{ x: 10, y: 390 }], size, 1000, 800, undefined, 70)).toEqual({ x: 34, y: 8 });
    expect(computeCenteredOrCascadedPosition([{ x: 590, y: 20 }], size, 1000, 800, undefined, 70)).toEqual({ x: 24, y: 44 });
    const corners = [{ x: 300, y: 200 }];
    for (let i = 0; i < 40; i++) corners.push(computeCenteredOrCascadedPosition(corners, size, 1000, 800, undefined, 70));
    expect(corners.every((p) => p.x + 400 <= 1000 && p.y + 300 <= 700)).toBe(true);
    expect(new Set(corners.map((p) => `${p.x},${p.y}`)).size).toBe(corners.length);
  });

  test("another app's window in the middle: the free place nearest the centre", () => {
    const size = { width: 400, height: 300 };
    const middle = { x: 520, y: 285, width: 400, height: 300 };
    const placed = computeCenteredOrCascadedPosition([], size, 1440, 900, undefined, 70, [middle]);
    const rect = { ...placed, ...size };
    expect(rect.x + rect.width <= middle.x || rect.x >= middle.x + middle.width || rect.y + rect.height <= middle.y || rect.y >= middle.y + middle.height).toBe(true);
    // Free in the middle: centred as before.
    expect(computeCenteredOrCascadedPosition([], size, 1000, 800, undefined, 70, [{ x: 0, y: 0, width: 100, height: 100 }])).toEqual({ x: 300, y: 235 });
    // No free place: the one covering least, still on screen.
    const full = computeCenteredOrCascadedPosition([], size, 1000, 800, undefined, 70, [{ x: 0, y: 0, width: 1000, height: 600 }]);
    expect(full.y + 300).toBeLessThanOrEqual(700);
  });
});

describe("popups", () => {
  const surfaces = [
    { appId: "top", frame: 7 },
    { appId: "menu", parent: "top", x: 10, y: 20, width: 100, height: 50, frame: 1 },
    { appId: "sub", parent: "menu", x: 5, y: 5, frame: 2 },
  ];
  const parent = {
    id: "wayland:top",
    waylandAppId: "top",
    minimized: false,
    maximized: false,
    workspace: 1,
    position: { x: 100, y: 200 },
    clientFrame: false,
    zIndex: 30,
  } as DesktopWindowInstance;

  test("offsets nested popups from the toplevel, under its titlebar", () => {
    const frames = resolveSyncedParentFrames(surfaces);
    const [menu, sub] = resolvePopupWindows(surfaces, [parent], frames, {
      activeWorkspace: 1,
      windowDecorationMode: "auto",
    });
    expect(menu).toMatchObject({ x: 110, y: 266, frame: 1, zIndex: 10030 });
    expect(sub).toMatchObject({ x: 115, y: 271, width: 220, height: 180 });
    expect(frames.get("top")).toBe(7);
  });

  test("hides them with their window", () => {
    const frames = resolveSyncedParentFrames(surfaces);
    expect(resolvePopupWindows(surfaces, [parent], frames, { activeWorkspace: 2, windowDecorationMode: "auto" })).toEqual([]);
  });
});
