import { expect, test } from "bun:test";
import { buildXdgIconThemeIndex, iconThemeChain, lookupOwnAppIconPath, lookupXdgIconPath } from "@/core/xdg/xdg-icon-theme";
import { diskIconReader } from "../helpers/disk-icon-reader";

test("Adwaita still falls back to Papirus before hicolor; Piloti is last, for its own app icons", () => {
  expect(iconThemeChain("Adwaita")).toEqual(["Adwaita", "Papirus", "hicolor", "Piloti"]);
});

test("another theme comes first, without duplicates", () => {
  expect(iconThemeChain("Piloti")).toEqual(["Piloti", "Adwaita", "Papirus", "hicolor"]);
  expect(iconThemeChain("Papirus")).toEqual(["Papirus", "Adwaita", "hicolor", "Piloti"]);
});

test("Piloti's own app icons show in any theme, its other icons do not", async () => {
  const index = await buildXdgIconThemeIndex(diskIconReader as never, iconThemeChain("Adwaita"));
  expect(lookupOwnAppIconPath(index, ["internet-web-browser", "web-browser"])).toContain("/Piloti/scalable/apps/");
  expect(lookupOwnAppIconPath(index, ["system-software-install"])).toContain("/Piloti/scalable/apps/");
  expect(lookupOwnAppIconPath(index, ["folder"])).toBeUndefined();
  expect(lookupXdgIconPath(index, ["folder"], 64, 1)).not.toContain("/Piloti/");
});
