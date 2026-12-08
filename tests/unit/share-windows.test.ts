import { describe, expect, test } from "bun:test";
import { shareWindows } from "../../src/core/windows/share-windows";

const win = (id: string, zIndex: number) => ({ id, zIndex, position: { x: 1, y: 2 } });

describe("shareWindows", () => {
  test("keeps the list when nothing changed", () => {
    const prev = [win("a", 1), win("b", 2)];
    expect(shareWindows(prev, [win("a", 1), win("b", 2)])).toBe(prev);
  });

  test("renews only the windows that changed", () => {
    const prev = [win("a", 1), win("b", 2)];
    const next = shareWindows(prev, [win("a", 3), win("b", 2)]);
    expect(next).not.toBe(prev);
    expect(next[0]).not.toBe(prev[0]);
    expect(next[1]).toBe(prev[1]);
  });

  test("follows additions and removals", () => {
    const prev = [win("a", 1), win("b", 2)];
    const next = shareWindows(prev, [win("b", 2)]);
    expect(next).toEqual([prev[1]!]);
    expect(next[0]).toBe(prev[1]!);
  });
});
