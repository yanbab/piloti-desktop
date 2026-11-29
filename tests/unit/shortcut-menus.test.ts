import { describe, expect, test } from "bun:test";
import { findShortcutMenus, genericEditItems, toKeyChord } from "@/core/windows/shortcut-menus";

describe("shortcut menus", () => {
  test("writes shortcuts as domicile key chords", () => {
    expect(toKeyChord("Ctrl+Shift+T")).toBe("ctrl+shift+t");
    expect(toKeyChord("Ctrl++")).toBe("ctrl+plus");
    expect(toKeyChord("Ctrl+-")).toBe("ctrl+minus");
    expect(toKeyChord("Alt+Left")).toBe("alt+Left");
    expect(toKeyChord("F11")).toBe("F11");
  });

  test("finds an app by desktop id or app id", () => {
    expect(findShortcutMenus(["firefox.desktop"])?.map((s) => s.title)).toContain("Bookmarks");
    expect(findShortcutMenus([undefined, "Geany"])?.map((s) => s.title)).toContain("Search");
    expect(findShortcutMenus(["org.gnome.TextEditor"])).toBeUndefined();
  });

  test("keeps the generic Edit entries where the shell looks for them", () => {
    expect(genericEditItems().map((i) => i?.[1])).toEqual([
      "Ctrl+Z", "Ctrl+Shift+Z", undefined, "Ctrl+X", "Ctrl+C", "Ctrl+V", undefined, "Ctrl+A",
    ]);
  });
});
