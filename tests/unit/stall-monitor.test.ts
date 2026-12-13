import { expect, test } from "bun:test";
import { busyTime } from "@/core/util/stall-monitor";

test("a stall counts only the main-thread work inside it", () => {
  const frame = { at: 100, duration: 300 };
  expect(busyTime(frame, [])).toBe(0);
  // Before, across the start, inside, across the end, after.
  expect(busyTime(frame, [
    { at: 0, duration: 60 },
    { at: 50, duration: 100 },
    { at: 200, duration: 60 },
    { at: 380, duration: 100 },
    { at: 500, duration: 90 },
  ])).toBe(50 + 60 + 20);
});
