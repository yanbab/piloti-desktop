import { expect, test } from "bun:test";
import { isGrabbedChord } from "@/core/windows/global-shortcut-list";

const press = (key: string, ...mods: ("meta" | "alt" | "shift" | "ctrl")[]) =>
  isGrabbedChord({
    key,
    metaKey: mods.includes("meta"),
    altKey: mods.includes("alt"),
    shiftKey: mods.includes("shift"),
    ctrlKey: mods.includes("ctrl"),
  });

test("chords the compositor runs are known from the page's key events", () => {
  expect(press("ArrowUp", "meta")).toBe(true);
  expect(press("ArrowRight", "meta", "shift")).toBe(true);
  expect(press("Enter", "meta")).toBe(true);
  expect(press("F11")).toBe(true);
  expect(press("M", "alt")).toBe(true);
  expect(press("ArrowLeft", "meta", "alt")).toBe(true);
});

test("other keys stay with the page", () => {
  expect(press("m")).toBe(false);
  expect(press(",", "alt")).toBe(false);
  // `[` needs AltGr on a French keyboard, and the arrow alone is the browser's Back.
  expect(press("[", "alt")).toBe(false);
  expect(press("ArrowLeft", "alt")).toBe(false);
  expect(press("k", "ctrl")).toBe(false);
  expect(press("F11", "ctrl")).toBe(false);
});
