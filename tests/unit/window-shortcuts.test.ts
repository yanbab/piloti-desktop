import { expect, test } from "bun:test";
import { windowShortcutAction, windowShortcutLabel } from "@/core/windows/window-shortcuts";

test("Ctrl chords of a multi-window app", () => {
  expect(windowShortcutAction("n", false)).toBe("new-window");
  expect(windowShortcutAction("t", false)).toBe("new-tab");
  expect(windowShortcutAction("T", true)).toBe("reopen-tab");
  expect(windowShortcutAction("w", false)).toBe("close-tab");
  expect(windowShortcutAction("q", false)).toBe("quit");
  expect(windowShortcutAction("Q", true)).toBe("force-quit");
  expect(windowShortcutAction("Tab", true)).toBeNull();
});

test("a terminal keeps the plain chords for its shell", () => {
  expect(windowShortcutAction("w", false, true)).toBeNull();
  expect(windowShortcutAction("W", true, true)).toBe("close-tab");
  expect(windowShortcutLabel("quit", true)).toBe("Ctrl+Shift+Q");
  expect(windowShortcutLabel("quit")).toBe("Ctrl+Q");
});
