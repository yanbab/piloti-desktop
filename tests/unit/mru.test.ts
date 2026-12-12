import { describe, expect, test } from "bun:test";
import { mruForget, mruRaise } from "@/core/windows/mru";

describe("window order", () => {
  test("a used window comes first, once", () => {
    expect(mruRaise(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
    expect(mruRaise(["a", "b"], "new")).toEqual(["new", "a", "b"]);
    expect(mruRaise(["a", "b", "c"], "c", "b")).toEqual(["c", "b", "a"]);
  });

  test("a closed one leaves", () => {
    expect(mruForget(["a", "b"], "a")).toEqual(["b"]);
    expect(mruForget(["a"], "z")).toEqual(["a"]);
  });
});
