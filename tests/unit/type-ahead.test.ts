import { describe, expect, test } from "bun:test";
import { appendTypeAhead, isTypeAheadKey, matchTypeAhead, rowsInBand } from "@/core/files/type-ahead";

const names = ["Documents", "Downloads", "Music", "Pictures", "Projects"];

describe("type-ahead", () => {
  test("keys in quick succession build a prefix, then it starts over", () => {
    const a = appendTypeAhead(null, "P", 1000);
    const b = appendTypeAhead(a, "r", 1300);
    expect(b.buffer).toBe("pr");
    expect(appendTypeAhead(b, "m", 2500).buffer).toBe("m");
  });

  test("a longer prefix keeps the current name while it matches", () => {
    expect(matchTypeAhead(names, 3, "pi")).toBe(3);
    expect(matchTypeAhead(names, 3, "pro")).toBe(4);
    expect(matchTypeAhead(names, 0, "zz")).toBe(-1);
  });

  test("one letter cycles after the current name and wraps", () => {
    expect(matchTypeAhead(names, -1, "d")).toBe(0);
    expect(matchTypeAhead(names, 0, "d")).toBe(1);
    expect(matchTypeAhead(names, 1, "d")).toBe(0);
    expect(matchTypeAhead(names, 0, "dd")).toBe(1);
  });

  test("Space and shortcuts are not find keys", () => {
    const k = { ctrlKey: false, metaKey: false, altKey: false };
    expect(isTypeAheadKey({ key: "a", ...k })).toBe(true);
    expect(isTypeAheadKey({ key: " ", ...k })).toBe(false);
    expect(isTypeAheadKey({ key: "a", ...k, ctrlKey: true })).toBe(false);
    expect(isTypeAheadKey({ key: "Enter", ...k })).toBe(false);
  });

  test("rowsInBand picks the rows a band crosses", () => {
    expect(rowsInBand(28, 90, 28, 30, 10)).toEqual({ from: 0, to: 2 });
    expect(rowsInBand(90, 28, 28, 30, 10)).toEqual({ from: 0, to: 2 });
    expect(rowsInBand(200, 900, 28, 30, 10)).toEqual({ from: 5, to: 9 });
    expect(rowsInBand(0, 20, 28, 30, 10)).toBeNull();
    expect(rowsInBand(0, 100, 28, 30, 0)).toBeNull();
  });
});
