import { describe, expect, test } from "bun:test";
import { clearPlainBackground } from "../../src/ui/dnd/app-drag";

/** A w×h picture of `bg` with `fill` at pixel (1,1). */
const picture = (w: number, h: number, bg: number[], fill: number[]) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([...bg, 255], i * 4);
  px.set([...fill, 255], (w + 1) * 4);
  return px;
};

describe("a drag ghost cut out of its window", () => {
  test("the window's plain background goes, the icon stays", () => {
    const px = picture(3, 3, [255, 255, 255], [0, 0, 0]);
    expect(clearPlainBackground(px, 3, 3)).toBe(true);
    expect(px[3]).toBe(0);
    expect([...px.slice(16, 20)]).toEqual([0, 0, 0, 255]);
  });

  test("an edge blended into the background keeps its colour, half seen", () => {
    // 50% black over white.
    const px = picture(3, 3, [255, 255, 255], [128, 128, 128]);
    clearPlainBackground(px, 3, 3);
    expect(px[16]).toBeLessThan(3);
    expect(px[19]).toBeGreaterThan(120);
    expect(px[19]).toBeLessThan(135);
  });

  test("no plain background: left as it is", () => {
    const px = picture(2, 2, [255, 255, 255], [0, 0, 0]);
    px.set([10, 200, 30, 255], 4);
    px.set([90, 20, 30, 255], 8);
    expect(clearPlainBackground(px, 2, 2)).toBe(false);
  });
});

describe("a white sheet inside an icon", () => {
  test("stays opaque: only the background reached from the edge goes", () => {
    // 5×5 white, a grey ring around the white centre pixel.
    const w = 5;
    const px = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) px.set([255, 255, 255, 255], i * 4);
    for (const [x, y] of [[1, 1], [2, 1], [3, 1], [1, 2], [3, 2], [1, 3], [2, 3], [3, 3]]) px.set([100, 100, 100, 255], (y! * w + x!) * 4);
    clearPlainBackground(px, w, w);
    expect(px[3]).toBe(0);
    expect([...px.slice(12 * 4, 12 * 4 + 4)]).toEqual([255, 255, 255, 255]);
  });
});
