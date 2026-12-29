import { expect, test } from "bun:test";
import { parseProtectionStatus, parseRestorePoints } from "@/core/versions/restore-points";

test("restore points come newest first, odd ones are skipped", () => {
  const json = JSON.stringify([
    { id: 1, kind: "pre-update", status: "ok", time: 100, desc: "" },
    { id: 3, kind: "pre-update", status: "pending", time: 300, desc: "" },
    { id: 2, kind: "timeline", status: "ok", time: 200, desc: "" },
    { id: "x", kind: "manual", status: "ok", time: 1, desc: "" },
  ]);
  expect(parseRestorePoints(json).map((p) => [p.id, p.status, p.timeMs])).toEqual([[3, "pending", 300000], [1, "ok", 100000]]);
  expect(parseRestorePoints("not json")).toEqual([]);
  expect(parseRestorePoints(null)).toEqual([]);
});

test("the status is off when unreadable", () => {
  expect(parseProtectionStatus('{"enabled":true,"availBytes":5,"sizeBytes":10}')).toEqual({ enabled: true, availBytes: 5, sizeBytes: 10 });
  expect(parseProtectionStatus(null).enabled).toBe(false);
});
