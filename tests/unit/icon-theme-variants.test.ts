import { expect, test } from "bun:test";
import { iconThemeFamilies, iconThemeVariant } from "@/core/xdg/icon-theme-variants";

const installed = ["Adwaita", "Adwaita-green", "Papirus", "Papirus-Dark", "Papirus-Light",
  "Yaru", "Yaru-dark", "Yaru-olive", "Yaru-olive-dark", "Yaru-blue", "breeze-dark"];

test("lists one entry per family, keeping a variant whose base is missing", () => {
  expect(iconThemeFamilies(installed)).toEqual(["Adwaita", "Papirus", "Yaru", "breeze-dark"]);
});

test("follows the mode and the accent", () => {
  expect(iconThemeVariant("Yaru", installed, true, "green")).toBe("Yaru-olive-dark");
  expect(iconThemeVariant("Yaru", installed, false, "green")).toBe("Yaru-olive");
  expect(iconThemeVariant("Yaru", installed, true, "orange")).toBe("Yaru-dark");
  expect(iconThemeVariant("Papirus", installed, true, "teal")).toBe("Papirus-Dark");
  expect(iconThemeVariant("Adwaita", installed, true, "green")).toBe("Adwaita-green");
});

test("a stored variant is read as its family", () => {
  expect(iconThemeVariant("Yaru-olive-dark", installed, false, "blue")).toBe("Yaru-blue");
});

test("an unknown theme is left as it is", () => {
  expect(iconThemeVariant("Piloti", installed, true, "red")).toBe("Piloti");
});
