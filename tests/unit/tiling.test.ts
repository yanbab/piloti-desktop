import { describe, expect, test } from "bun:test";
import { canResize, createUntiledSizes, linkedResize, tileBounds, tiled, toggledMaximize } from "@/core/windows/tiling";
import type { WindowPlacement } from "@/core/windows/types";

const desktop = { screen: { width: 1000, height: 800 }, dock: { size: 52, autoHide: false } };

describe("tiling", () => {
  test("halves what the menu bar and Dock leave free", () => {
    expect(tileBounds("left", desktop)).toEqual({ position: { x: 0, y: 0 }, size: { width: 500, height: 703 } });
    expect(tileBounds("right", desktop).position.x).toBe(500);
  });

  test("gives a side Dock its room, none to a hidden one", () => {
    const side = { ...desktop, dock: { position: "left" as const, size: 52, autoHide: false } };
    expect(tileBounds("left", side).position.x).toBe(67);
    expect(tileBounds("left", { ...desktop, dock: { size: 52, autoHide: true } }).size.height).toBe(770);
  });

  test("tiling and maximizing show the window", () => {
    expect(tiled("left", desktop)).toMatchObject({ tiled: "left", maximized: false, minimized: false });
    expect(toggledMaximize({ maximized: true } as WindowPlacement)).toEqual({ maximized: false, fullscreen: false, minimized: false });
    expect(canResize("calculator")).toBe(false);
    expect(canResize("texts")).toBe(true);
  });

  test("dragging the shared border resizes the neighbor", () => {
    const left = { position: { x: 0, y: 0 }, size: { width: 500, height: 700 } };
    const right = { position: { x: 500, y: 0 }, size: { width: 500, height: 700 } };
    expect(linkedResize("left", left, { size: { width: 600, height: 700 } }, right)).toEqual({ position: { x: 600, y: 0 }, size: { width: 400, height: 700 } });
    expect(linkedResize("right", right, { position: { x: 400, y: 0 }, size: { width: 600, height: 700 } }, left)?.size.width).toBe(400);
    // The other edge, or the height: the neighbor stays.
    expect(linkedResize("left", left, { size: { width: 500, height: 600 } }, right)).toBeNull();
  });

  test("moving a tiled window gives back its first size, once", () => {
    const sizes = createUntiledSizes();
    sizes.keep("w", { size: { width: 300, height: 200 } });
    sizes.keep("w", { size: { width: 488, height: 682 }, tiled: "left" });
    const move = { position: { x: 1, y: 1 } };
    expect(sizes.takeOnMove("w", { tiled: "left" }, { ...move, size: {} })).toBeUndefined();
    expect(sizes.takeOnMove("w", { tiled: null }, move)).toBeUndefined();
    expect(sizes.takeOnMove("w", { tiled: "left" }, move)).toEqual({ width: 300, height: 200 });
    expect(sizes.takeOnMove("w", { tiled: "left" }, move)).toBeUndefined();
  });
});
