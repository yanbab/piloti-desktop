import { describe, expect, it } from "bun:test";
import {
  computeLauncherListRoom,
  computeLauncherOffset,
  computeResizedListHeight,
  DEFAULT_LIST_HEIGHT,
  MIN_LIST_HEIGHT,
  normalizeSavedListHeight,
  normalizeSavedOffset,
  parseTranslateOffset,
} from "@/shell/launcher/launcher-layout";

describe("launcher layout", () => {
  it("normalizes saved list height and offset", () => {
    expect(normalizeSavedListHeight(undefined)).toBe(DEFAULT_LIST_HEIGHT);
    expect(normalizeSavedListHeight(96)).toBe(DEFAULT_LIST_HEIGHT);
    expect(normalizeSavedListHeight(420.4)).toBe(420);

    expect(normalizeSavedOffset(null)).toEqual({ x: 0, y: 0 });
    expect(normalizeSavedOffset({ x: -120.2, y: 48.7 })).toEqual({ x: -120, y: 49 });
  });

  it("parses CSS translate strings including none and single-axis values", () => {
    expect(parseTranslateOffset("")).toEqual({ x: 0, y: 0 });
    expect(parseTranslateOffset("none")).toEqual({ x: 0, y: 0 });
    expect(parseTranslateOffset("-40px")).toEqual({ x: -40, y: 0 });
    expect(parseTranslateOffset("-40px 24px")).toEqual({ x: -40, y: 24 });
  });

  it("never shrinks saved list height below MIN_LIST_HEIGHT even from a short result list", () => {
    expect(computeResizedListHeight(96, -20, 500)).toBe(MIN_LIST_HEIGHT);
    expect(computeResizedListHeight(96, 20, 500)).toBe(MIN_LIST_HEIGHT);
    expect(computeResizedListHeight(240, 100, 500)).toBe(340);
    expect(computeResizedListHeight(240, 400, 380)).toBe(380);
  });

  it("computes list room down to the bottom margin with a minimum floor", () => {
    expect(computeLauncherListRoom(90, 800)).toBe(686);
    expect(computeLauncherListRoom(700, 800)).toBe(MIN_LIST_HEIGHT);
  });

  it("keeps the moved launcher inside viewport bounds when settling and snaps near origin", () => {
    const baseRect = { left: 962, top: 36, width: 312, height: 420 };

    // Dragging past the bottom edge clamps back inside on settle.
    const settled = computeLauncherOffset({
      baseRect,
      desiredX: -200,
      desiredY: 600,
      viewportWidth: 1280,
      viewportHeight: 800,
      menuBarHeight: 30,
      phase: "settle",
    });
    expect(baseRect.top + settled.y + baseRect.height).toBeLessThanOrEqual(800 - 6);

    // Dropping within magnetic snap distance resets to { x: 0, y: 0 }.
    const snapped = computeLauncherOffset({
      baseRect,
      desiredX: -6,
      desiredY: 7,
      viewportWidth: 1280,
      viewportHeight: 800,
      menuBarHeight: 30,
      phase: "settle",
    });
    expect(snapped).toEqual({ x: 0, y: 0 });
  });
});

