import { describe, expect, test } from "bun:test";
import { parseHtmlTitle, getContrastForeground } from "@/core/data/web-apps";
import { changeKeymap } from "@/core/keyboard/keymaps";
import { evaluateLauncherMath } from "@/core/launcher/math";
import { parseCssRgb } from "@/core/util/css-rgb";

describe("colours declared by a web page", () => {
  test("reads the forms pages use", () => {
    expect(parseCssRgb(" #f80 ")).toEqual({ r: 255, g: 136, b: 0, alpha: 1 });
    expect(parseCssRgb("#1C71d8")).toEqual({ r: 28, g: 113, b: 216, alpha: 1 });
    expect(parseCssRgb("rgb(1, 2, 300)")).toEqual({ r: 1, g: 2, b: 255, alpha: 1 });
    expect(parseCssRgb("rgba(1,2,3,.5)")).toEqual({ r: 1, g: 2, b: 3, alpha: 0.5 });
    for (const other of ["", "red", "#12", "#12345", "var(--x)"]) expect(parseCssRgb(other)).toBeNull();
  });

  test("a transparent colour says nothing of the text over it", () => {
    expect(getContrastForeground("rgba(0,0,0,0.01)")).toBeNull();
    expect(getContrastForeground("#000")).toBe("#ffffff");
  });
});

describe("text from outside never breaks a reader", () => {
  test("a title with an impossible character code", () => {
    expect(parseHtmlTitle("<title>A &#x9999999; &#99999999; &constructor; B</title>")).toBe(
      "A &#x9999999; &#99999999; &constructor; B",
    );
  });

  test("a word every object knows is no function of the calculator", () => {
    expect(evaluateLauncherMath("1+constructor")).toBeNull();
    expect(evaluateLauncherMath("constructor")).toBeNull();
  });

  test("a keyboard that is no longer in the list", () => {
    expect(changeKeymap([], 0, { layout: "fr" })).toEqual([]);
  });
});
