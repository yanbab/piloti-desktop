import { describe, expect, test } from "bun:test";
import { parseBlame, parseBootTime, parseDuration, parseFailedUnits, parseJournal, parseKernelGaps } from "@/core/system/journal";

describe("journal", () => {
  test("reads warnings and errors, skipping bytes and cut lines", () => {
    const out = [
      '{"__REALTIME_TIMESTAMP":"1000000","PRIORITY":"3","SYSLOG_IDENTIFIER":"gdm","MESSAGE":"failed"}',
      '{"__REALTIME_TIMESTAMP":"2000000","PRIORITY":"4","MESSAGE":"careful"}',
      '{"MESSAGE":[1,2]}',
      '{"MESS',
    ].join("\n");
    expect(parseJournal(out).map((l) => [l.level, l.source, l.ts])).toEqual([
      ["error", "gdm", 1000],
      ["warn", "kernel", 2000],
    ]);
  });
  test("reads durations", () => {
    expect(parseDuration("1min 2.5s")).toBe(62.5);
    expect(parseDuration("812ms")).toBeCloseTo(0.812);
  });
  test("reads the boot phases and slowest units", () => {
    expect(parseBootTime("Startup finished in 2.1s (firmware) + 500ms (loader) + 3s (kernel) + 1min 1s (userspace) = 1min 6s").map((p) => p.seconds)).toEqual([2.1, 0.5, 3, 61]);
    expect(parseBlame(" 1min 2s apt-daily.service\n  300ms ssh.service\n")).toEqual([
      { unit: "apt-daily.service", seconds: 62 },
      { unit: "ssh.service", seconds: 0.3 },
    ]);
    expect(parseFailedUnits("foo.service loaded failed failed Foo\n")).toEqual(["foo.service"]);
  });
});

test("kernel gaps, longest first", () => {
  const line = (us: number, MESSAGE: string) => JSON.stringify({ __MONOTONIC_TIMESTAMP: String(us), MESSAGE });
  const out = [line(0, "a"), line(100_000, "b"), line(2_100_000, "c"), line(2_110_000, "d"), line(90_000_000, "late")].join("\n");
  expect(parseKernelGaps(out)).toEqual([
    { at: 0.1, seconds: 2, before: "b", after: "c" },
    { at: 0, seconds: 0.1, before: "a", after: "b" },
  ]);
});
