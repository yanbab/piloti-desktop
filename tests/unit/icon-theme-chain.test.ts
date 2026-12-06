import { expect, test } from "bun:test";
import { iconThemeChain } from "@/core/xdg/xdg-icon-theme";

test("Adwaita still falls back to Papirus before hicolor", () => {
  expect(iconThemeChain("Adwaita")).toEqual(["Adwaita", "Papirus", "hicolor"]);
});

test("another theme comes first, without duplicates", () => {
  expect(iconThemeChain("Piloti")).toEqual(["Piloti", "Adwaita", "Papirus", "hicolor"]);
  expect(iconThemeChain("Papirus")).toEqual(["Papirus", "Adwaita", "hicolor"]);
});
