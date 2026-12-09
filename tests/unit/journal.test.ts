import { describe, expect, test } from "bun:test";
import { parseBlame, parseBootTime, parseDuration, parseFailedUnits, parseJournal } from "@/core/system/journal";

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
