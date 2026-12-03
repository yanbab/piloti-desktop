import { describe, expect, test } from "bun:test";
import {
  ALWAYS_ON_TOP_Z_OFFSET,
  PRESENTATION_ABOVE_Z_OFFSET,
  resolveEffectiveZIndices,
  tiled,
  toggledFullscreen,
  toggledMaximize,
} from "@/core/windows/tiling";

describe("window fullscreen and stacking helpers", () => {
  test("toggledFullscreen toggles fullscreen and unminimizes; maximize/tile exit fullscreen", () => {
    const base = {
      position: { x: 10, y: 10 },
      size: { width: 800, height: 600 },
      minimized: true,
      maximized: false,
      fullscreen: false,
      zIndex: 1,
      workspace: 1,
    };

    const entered = { ...base, ...toggledFullscreen(base) };
    expect(entered.fullscreen).toBe(true);
    expect(entered.minimized).toBe(false);

    const exitedViaMax = { ...entered, ...toggledMaximize(entered) };
    expect(exitedViaMax.maximized).toBe(true);
    expect(exitedViaMax.fullscreen).toBe(false);

    const exitedViaTile = {
      ...entered,
      ...tiled("left", { screen: { width: 1280, height: 800 }, dock: { size: 48, autoHide: false } }),
    };
    expect(exitedViaTile.tiled).toBe("left");
    expect(exitedViaTile.fullscreen).toBe(false);
    expect(exitedViaTile.maximized).toBe(false);
  });

  test("resolveEffectiveZIndices keeps alwaysOnTop, transientFor modals, and presentation above in order", () => {
    const windows = [
      { id: "normal-high", zIndex: 500 },
      { id: "pinned-top", zIndex: 10, alwaysOnTop: true },
      { id: "modal", zIndex: 1, transientFor: "pinned-top" },
      { id: "nested-modal", zIndex: 1, transientFor: "modal" },
      { id: "presented", zIndex: 2 },
    ];

    const zMap = resolveEffectiveZIndices(windows, new Set(["presented"]));

    expect(zMap.get("pinned-top")).toBe(10 + ALWAYS_ON_TOP_Z_OFFSET);
    expect(zMap.get("pinned-top")!).toBeGreaterThan(zMap.get("normal-high")!);
    expect(zMap.get("modal")!).toBeGreaterThan(zMap.get("pinned-top")!);
    expect(zMap.get("nested-modal")!).toBeGreaterThan(zMap.get("modal")!);
    expect(zMap.get("presented")).toBe(2 + PRESENTATION_ABOVE_Z_OFFSET);
    expect(zMap.get("presented")!).toBeGreaterThan(zMap.get("nested-modal")!);
  });
});

