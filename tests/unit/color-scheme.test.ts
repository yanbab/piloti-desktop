import { expect, test } from "bun:test";
import { adwaitaQtStyle, followsScheme, gnomeColorScheme, gtkPreferDark } from "@/core/config/color-scheme";

test("scheme maps to GNOME, GTK and Qt values", () => {
  expect(gnomeColorScheme("dark")).toBe("prefer-dark");
  expect(gnomeColorScheme("light")).toBe("prefer-light");
  expect(gtkPreferDark("dark")).toBe("1");
  expect(gtkPreferDark("light")).toBe("0");
  expect(adwaitaQtStyle("dark", false)).toBe("Adwaita-Dark");
  expect(adwaitaQtStyle("light", false)).toBe("Adwaita");
  expect(adwaitaQtStyle("dark", true)).toBe("Adwaita-Highcontrastinverse");
  expect(adwaitaQtStyle("light", true)).toBe("Adwaita-Highcontrast");
});

test("a custom Qt style is left alone", () => {
  expect(followsScheme("")).toBe(true);
  expect(followsScheme("Adwaita-Dark")).toBe(true);
  expect(followsScheme("Kvantum")).toBe(false);
});
