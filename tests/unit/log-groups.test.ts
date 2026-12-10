import { expect, test } from "bun:test";
import { groupLogRows } from "@/apps/logs/groups";

test("messages differing only by numbers are one row, the latest", () => {
  const row = (key: string, ts: number, message: string) => ({ key, ts, message, level: "warn" as const, source: "udev" });
  const groups = groupLogRows([row("1", 1, "worker 12 failed"), row("2", 2, "other"), row("3", 3, "worker 99 failed")]);
  expect(groups.map((g) => [g.message, g.count, g.ts])).toEqual([["worker 99 failed", 2, 3], ["other", 1, 2]]);
});
