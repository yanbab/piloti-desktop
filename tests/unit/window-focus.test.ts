import { describe, expect, test } from "bun:test";
import { focusAfterChange, focusOnWorkspace, mayTakeKeyboard, rootSurface, topWindow } from "@/core/windows/focus";
import { workspaceAt } from "@/core/windows/workspaces";

const win = (id: string, zIndex: number, more: { workspace?: number; minimized?: boolean; pinned?: boolean } = {}) => ({
  id,
  zIndex,
  workspace: 1,
  minimized: false,
  ...more,
});

describe("focus", () => {
  const windows = [win("a", 1), win("b", 2), win("hidden", 3, { minimized: true }), win("other", 4, { workspace: 2 })];

  test("the top window is the highest on screen", () => {
    expect(topWindow(windows, 1)?.id).toBe("b");
    expect(topWindow(windows, 3)).toBeUndefined();
  });

  test("a closed or minimized window hands the focus to the top one", () => {
    expect(focusAfterChange("a", windows, 1)).toBe("a");
    expect(focusAfterChange("closed", windows, 1)).toBe("b");
    expect(focusAfterChange("hidden", windows, 1)).toBe("b");
    expect(focusAfterChange("closed", windows, 3)).toBeNull();
    expect(focusAfterChange(null, windows, 1)).toBeNull();
  });

  test("a window pinned to every workspace can take it", () => {
    const pinned = [win("a", 1), win("pin", 9, { workspace: 2, pinned: true })];
    expect(focusAfterChange("closed", pinned, 1)).toBe("pin");
  });

  test("a workspace switch keeps, moves or drops it", () => {
    expect(focusOnWorkspace("other", windows, 2)).toEqual({ kind: "keep" });
    expect(focusOnWorkspace("b", windows, 2)).toEqual({ kind: "focus", id: "other" });
    expect(focusOnWorkspace("b", windows, 3)).toEqual({ kind: "clear" });
  });

  test("a popup belongs to its toplevel", () => {
    const surfaces = [{ appId: "top" }, { appId: "menu", parent: "top" }, { appId: "sub", parent: "menu" }];
    expect(rootSurface(surfaces, "sub")).toBe("top");
    expect(rootSurface(surfaces, "unknown")).toBe("unknown");
  });

  test("stepping stays among the workspaces there are", () => {
    expect([0, 2, 9].map((target) => workspaceAt(target, 3))).toEqual([1, 2, 3]);
  });
});

describe("a view that has just drawn", () => {
  const node = (...inside: string[]) => ({ name: "", contains: (n: { name: string }) => inside.includes(n.name) });
  const view = Object.assign(node("view"), { name: "view" });
  const body = Object.assign(node("view"), { name: "body" });

  test("takes the keyboard from itself, its window or nothing", () => {
    expect(mayTakeKeyboard(view, view, body)).toBe(true);
    expect(mayTakeKeyboard(Object.assign(node("view"), { name: "window" }), view, body)).toBe(true);
    expect(mayTakeKeyboard(body, view, body)).toBe(true);
    expect(mayTakeKeyboard(null, view, body)).toBe(true);
  });

  test("leaves it to a field or a menu elsewhere", () => {
    expect(mayTakeKeyboard(Object.assign(node(), { name: "launcher" }), view, body)).toBe(false);
  });
});
