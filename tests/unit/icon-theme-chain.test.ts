import { expect, test } from "bun:test";
import { buildXdgIconThemeIndex, iconThemeChain, lookupOwnAppIconPath, lookupXdgIconPath } from "@/core/xdg/xdg-icon-theme";
import { diskIconReader } from "../helpers/disk-icon-reader";

test("Adwaita still falls back to Papirus before hicolor; Piloti is last, for its own app icons", () => {
  expect(iconThemeChain("Adwaita")).toEqual(["Adwaita", "Papirus", "hicolor", "Piloti"]);
});

test("another theme comes first, without duplicates", () => {
  // "Piloti" is no theme any more: an old setting reads as Adwaita.
  expect(iconThemeChain("Piloti")).toEqual(["Adwaita", "Papirus", "hicolor", "Piloti"]);
  expect(iconThemeChain("Papirus")).toEqual(["Papirus", "Adwaita", "hicolor", "Piloti"]);
});

test("Piloti's own app and animated icons show in any theme, its static ones do not", async () => {
  const index = await buildXdgIconThemeIndex(diskIconReader as never, iconThemeChain("Adwaita"));
  expect(lookupOwnAppIconPath(index, ["piloti-browser"])).toContain("/hicolor/scalable/apps/piloti-browser.svg");
  expect(lookupOwnAppIconPath(index, ["piloti-applications"])).toContain("/hicolor/scalable/apps/piloti-applications.svg")
  expect(lookupOwnAppIconPath(index, ["piloti-files"])).toContain("/hicolor/scalable/apps/piloti-files.svg");
  expect(lookupOwnAppIconPath(index, ["folder"])).toBeUndefined();
  expect(lookupXdgIconPath(index, ["folder"], 64, 1)).toBe("/usr/share/icons/Piloti/animated/places/folder.json");
  expect(lookupXdgIconPath(index, ["text-x-script"], 64, 1)).not.toContain("/Piloti/");
});
