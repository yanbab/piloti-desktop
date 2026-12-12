import { describe, expect, test } from "bun:test";
import { addDays, addMonths, dayAt, firstWeekday, formatDay, monthWeeks, moveDay } from "@/core/system/calendar";
import { formatClock, untilNextTick } from "@/core/system/clock";
import { dateLocale } from "@/core/system/date-locale";
import { parseSystemTimeLocale } from "@/core/util/system-language";

const day = (year: number, month: number, d: number) => ({ year, month, day: d });

describe("calendar", () => {
  test("a week starts as the locale does", () => {
    expect(["fr-FR", "es-ES", "en-GB", "en-US"].map(firstWeekday)).toEqual([1, 1, 1, 7]);
  });

  test("a month is six whole weeks around it", () => {
    const monday = monthWeeks(day(2026, 12, 12), 1);
    expect(monday).toHaveLength(6);
    expect(monday[0]![0]).toEqual(day(2026, 11, 30));
    expect(monday[5]![6]).toEqual(day(2027, 1, 10));
    expect(monthWeeks(day(2026, 12, 12), 7)[0]![0]).toEqual(day(2026, 11, 29));
  });

  test("months keep the day, or take their last one", () => {
    expect(addMonths(day(2026, 12, 12), 1)).toEqual(day(2027, 1, 12));
    expect(addMonths(day(2027, 1, 31), 1)).toEqual(day(2027, 2, 28));
    expect(addMonths(day(2028, 2, 29), -12)).toEqual(day(2027, 2, 28));
    expect(addDays(day(2026, 12, 31), 1)).toEqual(day(2027, 1, 1));
  });

  test("keys move the day", () => {
    const from = day(2026, 12, 12);
    expect(moveDay(from, { key: "ArrowDown" }, 1)).toEqual(day(2026, 12, 19));
    expect(moveDay(from, { key: "PageUp", shiftKey: true }, 1)).toEqual(day(2025, 12, 12));
    expect(moveDay(from, { key: "Home" }, 1)).toEqual(day(2026, 12, 7));
    expect(moveDay(from, { key: "End" }, 7)).toEqual(day(2026, 12, 12));
    expect(moveDay(from, { key: "a" }, 1)).toBeNull();
  });

  test("today depends on the time zone", () => {
    const at = new Date("2026-12-12T23:30:00Z");
    expect(dayAt(at, "Europe/Paris")).toEqual(day(2026, 12, 13));
    expect(dayAt(at, "America/New_York")).toEqual(day(2026, 12, 12));
  });

  test("days and the clock are written as the language does", () => {
    expect(formatDay(day(2026, 12, 12), "fr-FR", { weekday: "long", day: "numeric", month: "long" })).toBe("samedi 12 décembre");
    const at = new Date("2026-12-12T13:05:09Z");
    const zone = { timeZone: "UTC" };
    expect(formatClock(at, "fr-FR", { ...zone, hour24: true })).toBe("13:05");
    expect(formatClock(at, "fr-FR", { ...zone, hour24: true, weekday: true, date: true })).toBe("sam. 12 déc.  13:05");
    expect(formatClock(at, "en-US", { ...zone, hour24: false, seconds: true })).toMatch(/^1:05:09\sPM$/);
    expect(untilNextTick(new Date(2026, 0, 1, 10, 0, 59, 900), false)).toBe(150);
  });

  test("dates take the system's region when it is of the desktop's language", () => {
    expect(dateLocale("en", ["en_GB.UTF-8", "en-US"])).toBe("en-GB");
    expect(dateLocale("fr", ["en_GB", "fr-CA"])).toBe("fr-CA");
    expect(dateLocale("es", [undefined, "fr"])).toBe("es-ES");
    expect(parseSystemTimeLocale('LANG=fr_FR.UTF-8\nLC_TIME="en_GB.UTF-8"')).toBe("en_GB");
    expect(parseSystemTimeLocale("LANG=C.UTF-8")).toBeUndefined();
  });
});
