import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { clockNow, clockShift, refreshClocks } from "@/core/system/clock";
import {
  dateTimeFields,
  describeTimeZone,
  describeTimeZones,
  parseDateTimeState,
  searchTimeZones,
  systemTimeArgument,
} from "@/core/system/time-zones";
import { nativeEngine, setEngine, webEngine } from "@/core/ports/engine";
import type { Piloti } from "@/core/ports/piloti";
import {
  listTimeZones,
  readDateTimeState,
  setAutomaticTime,
  setSystemTime,
  setTimeZone,
} from "@/platform/native/date-time";

const SHOW = `Timezone=Europe/Paris
LocalRTC=no
CanNTP=yes
NTP=yes
NTPSynchronized=no
TimeUSec=Sat 2026-12-12 14:05:00 CET
`;

/** A system whose `timedatectl` answers `answer`, and what it was asked. */
function system(answer: { code?: number; stdout?: string; stderr?: string } | "missing") {
  const asked: string[] = [];
  const host = {
    processes: {
      run: async (argv: readonly string[]) => {
        asked.push(argv.join(" "));
        return answer === "missing"
          ? Err({ kind: "not_found", message: "no timedatectl" })
          : Ok({ code: 0, stdout: "", stderr: "", ...answer });
      },
    },
  } as unknown as Piloti;
  return { host, asked };
}

const winter = new Date("2026-12-12T13:05:00Z");

beforeEach(() => setEngine(nativeEngine));
afterEach(() => {
  refreshClocks({ offsetMs: 0 });
  setEngine(webEngine); // the rest of the suite runs as the browser demo
});

describe("date and time", () => {
  test("reads timedatectl show", async () => {
    const state = { timeZone: "Europe/Paris", automatic: true, canBeAutomatic: true, synchronized: false };
    expect(parseDateTimeState(SHOW)).toEqual(state);
    expect(parseDateTimeState("")).toBeNull();
    expect(await readDateTimeState(system({ stdout: SHOW }).host)).toEqual(state);
    expect(await readDateTimeState(system("missing").host)).toBeNull();
  });

  test("changes go through timedatectl, and say why they failed", async () => {
    const { host, asked } = system({});
    expect(await setTimeZone(host, "America/New_York")).toBeNull();
    expect(await setAutomaticTime(host, false)).toBeNull();
    expect(await setSystemTime(host, "2026-12-12 14:05:00", "2026-12-12 14:00:00")).toBeNull();
    expect(asked).toEqual([
      "timedatectl set-timezone America/New_York",
      "timedatectl set-ntp false",
      "timedatectl set-time 2026-12-12 14:05:00",
    ]);
    // The clocks do not wait for the engine to notice.
    expect(clockShift().timeZone).toBe("America/New_York");
    expect(clockShift().offsetMs).toBe(0);

    refreshClocks({ offsetMs: 0 });
    const refused = system({ code: 1, stderr: "Failed to set time zone: Access denied\n" }).host;
    expect(await setTimeZone(refused, "Asia/Tokyo")).toBe("Failed to set time zone: Access denied");
    expect(clockShift().timeZone).toBeUndefined();
    expect(await setAutomaticTime(system("missing").host, true)).toBe("no timedatectl");
  });

  test("the demo shifts its own clock", async () => {
    setEngine(webEngine);
    const { host, asked } = system("missing");
    expect((await listTimeZones(host)).length).toBeGreaterThan(300);
    await setTimeZone(host, "Asia/Tokyo");
    expect((await readDateTimeState(host))?.timeZone).toBe("Asia/Tokyo");
    await setAutomaticTime(host, false);
    const shown = dateTimeFields(clockNow(), "Asia/Tokyo");
    await setSystemTime(host, "2030-01-02 08:30:00", `${shown.date} ${shown.time}:00`);
    expect(dateTimeFields(clockNow(), "Asia/Tokyo")).toEqual({ date: "2030-01-02", time: "08:30" });
    await setAutomaticTime(host, true);
    expect(Math.abs(clockNow().getTime() - Date.now())).toBeLessThan(1000);
    expect(asked).toEqual([]);
  });

  test("a date or time that does not exist is refused", () => {
    expect(systemTimeArgument("2026-12-12", "14:05")).toBe("2026-12-12 14:05:00");
    expect(systemTimeArgument("2027-02-31", "14:05")).toBeNull();
    expect(systemTimeArgument("2026-12-12", "25:00")).toBeNull();
    expect(systemTimeArgument("", "14:05")).toBeNull();
  });

  test("a zone is told by its city, country and offset", () => {
    expect(describeTimeZone("Europe/Paris", "fr-FR", winter)).toMatchObject({ city: "Paris", offset: "UTC+1", offsetMinutes: 60 });
    expect(describeTimeZone("Europe/Paris", "fr-FR", new Date("2026-07-12T13:05:00Z")).offset).toBe("UTC+2");
    expect(describeTimeZone("America/Argentina/Buenos_Aires", "en-US", winter)).toMatchObject({ city: "Buenos Aires", offset: "UTC-3" });
    expect(describeTimeZone("Asia/Kolkata", "en-US", winter).offset).toBe("UTC+5:30");
    expect(describeTimeZone("UTC", "en-US", winter)).toMatchObject({ city: "UTC", offset: "UTC", country: "" });
  });

  test("no offset is plain UTC", () => {
    expect(describeTimeZone("Europe/London", "en-US", winter).offset).toBe("UTC");
  });

  test("zones are found by city, zone name or offset", () => {
    const zones = describeTimeZones(
      ["Europe/Paris", "America/Sao_Paulo", "Asia/Tokyo", "Europe/Paris_Nowhere", "America/New_York"],
      "en-US",
      winter,
    );
    expect(zones.map((z) => z.city)).toEqual(["New York", "Paris", "Sao Paulo", "Tokyo"]);
    const found = (query: string) => searchTimeZones(zones, query).map((z) => z.city);
    expect(found("são")).toEqual(["Sao Paulo"]);
    expect(found("new york")).toEqual(["New York"]);
    expect(found("utc+9")).toEqual(["Tokyo"]);
    expect(found("zzz")).toEqual([]);
  });
});
