import { expect, test } from "bun:test";
import { windowShortcutAction, windowShortcutLabel } from "@/core/windows/window-shortcuts";

const ctrl = (key: string, shiftKey = false, terminal = false) =>
  windowShortcutAction({ key, ctrlKey: true, shiftKey }, terminal);
const alt = (key: string, code?: string, terminal = false) =>
  windowShortcutAction({ key, code, altKey: true }, terminal);

test("Ctrl chords of a multi-window app", () => {
  expect(ctrl("n")).toBe("new-window");
  expect(ctrl("t")).toBe("new-tab");
  expect(ctrl("T", true)).toBe("reopen-tab");
  expect(ctrl("w")).toBe("close-tab");
  expect(ctrl("q")).toBe("quit");
  expect(ctrl("Q", true)).toBe("force-quit");
  expect(ctrl("x", true)).toBeNull();
  expect(windowShortcutAction({ key: "n" })).toBeNull();
});

test("tabs: next, previous, by place", () => {
  expect(ctrl("Tab")).toBe("next-tab");
  expect(ctrl("Tab", true)).toBe("previous-tab");
  expect(ctrl("PageDown")).toBe("next-tab");
  expect(ctrl("PageUp")).toBe("previous-tab");
  expect(alt("1")).toBe("tab-1");
  // AZERTY: the 1 key types "&".
  expect(alt("&", "Digit1")).toBe("tab-1");
  expect(alt("9")).toBe("last-tab");
  // Folders' views stay on Ctrl+1 and Ctrl+2.
  expect(ctrl("1")).toBeNull();
  expect(windowShortcutLabel("next-tab")).toBe("Ctrl+Tab");
});

test("a terminal keeps the plain chords for its shell", () => {
  expect(ctrl("w", false, true)).toBeNull();
  expect(ctrl("W", true, true)).toBe("close-tab");
  expect(windowShortcutLabel("quit", true)).toBe("Ctrl+Shift+Q");
  expect(windowShortcutLabel("quit")).toBe("Ctrl+Q");
  expect(ctrl("Tab", false, true)).toBeNull();
  expect(ctrl("PageDown", false, true)).toBe("next-tab");
  expect(alt("2", "Digit2", true)).toBe("tab-2");
  expect(windowShortcutLabel("next-tab", true)).toBe("Ctrl+PageDown");
});
