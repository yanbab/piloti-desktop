import { describe, expect, test } from "bun:test";
import { encodeSixel, fitImage } from "@/core/terminal/sixel";

describe("sixel", () => {
  test("encodes a 2x2 image: header, palette, bands", () => {
    // red, green / blue, white
    const px = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
    const out = encodeSixel(px, 2, 2);
    expect(out.startsWith('\x1bP0;1;0q"1;1;2;2')).toBe(true);
    expect(out.endsWith("-\x1b\\")).toBe(true);
    expect(out).toContain(";2;100;0;0");
    expect(out).toContain(";2;0;0;100");
  });

  test("a transparent pixel takes the background", () => {
    const out = encodeSixel(new Uint8Array([0, 0, 0, 0]), 1, 1);
    expect(out).toContain(";2;100;100;100");
  });

  test("long runs are compressed and bands are 6 rows", () => {
    const w = 20;
    const h = 13;
    const out = encodeSixel(new Uint8Array(w * h * 4).fill(0), w, h, { background: [0, 0, 0] });
    expect(out).toContain("!20");
    expect(out.split("-").length - 1).toBe(3);
  });

  test("rejects a bad size", () => {
    expect(() => encodeSixel(new Uint8Array(3), 1, 1)).toThrow();
  });

  test("fitImage keeps the ratio and never enlarges", () => {
    expect(fitImage(400, 200, 100)).toEqual({ width: 100, height: 50 });
    expect(fitImage(40, 20, 100)).toEqual({ width: 40, height: 20 });
  });
});
