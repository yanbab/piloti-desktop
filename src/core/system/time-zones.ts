/** The system's date and time settings, and the time zones as people look for them. */

export interface DateTimeState {
  timeZone: string;
  /** Set from the network. */
  automatic: boolean;
  /** A time service is installed; without one, only by hand. */
  canBeAutomatic: boolean;
  synchronized: boolean;
}

/** Reads `timedatectl show`; `null` when it said nothing usable. */
export function parseDateTimeState(text: string): DateTimeState | null {
  const values = new Map(
    text.split("\n").map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1).trim()] as const;
    }),
  );
  const timeZone = values.get("Timezone");
  if (!timeZone) return null;
  return {
    timeZone,
    automatic: values.get("NTP") === "yes",
    canBeAutomatic: values.get("CanNTP") === "yes",
    synchronized: values.get("NTPSynchronized") === "yes",
  };
}

/** The date and time fields as `timedatectl set-time` takes them; `null` if one is wrong. */
export function systemTimeArgument(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const at = new Date(`${date}T${time}:00Z`);
  // `2027-02-31` is read as a day in March.
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 16) !== `${date}T${time}`) return null;
  return `${date} ${time}:00`;
}

/** `at` as the date and time fields show it in a zone. */
export function dateTimeFields(at: Date, timeZone?: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${read("year").padStart(4, "0")}-${read("month")}-${read("day")}`, time: `${read("hour")}:${read("minute")}` };
}

export interface TimeZoneInfo {
  id: string;
  city: string;
  /** Empty when it belongs to none (`UTC`). */
  country: string;
  /** "UTC+1", now: it follows daylight saving. */
  offset: string;
  offsetMinutes: number;
  /** Everything it is found by. */
  words: string;
}

export const isTimeZone = (id: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: id });
    return true;
  } catch {
    return false;
  }
};

/** The engine's name for a zone, the same for its aliases (`Asia/Calcutta`, `Asia/Kolkata`). */
const canonical = (id: string) => new Intl.DateTimeFormat("en", { timeZone: id }).resolvedOptions().timeZone;

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** The country code of each zone. The engine knows it; no file to read. */
function countryCodes(): Map<string, string> {
  const codes = new Map<string, string>();
  for (const first of LETTERS) {
    for (const second of LETTERS) {
      const code = first + second;
      const region = new Intl.Locale(`und-${code}`) as Intl.Locale & { getTimeZones?: () => string[] | undefined };
      for (const zone of region.getTimeZones?.() ?? []) {
        const id = canonical(zone);
        if (!codes.has(id)) codes.set(id, code);
      }
    }
  }
  return codes;
}

let codes: Map<string, string> | undefined;

const zoneName = (id: string, locale: string, style: "longOffset" | "long", at: Date) =>
  new Intl.DateTimeFormat(locale, { timeZone: id, timeZoneName: style })
    .formatToParts(at)
    .find((part) => part.type === "timeZoneName")?.value ?? "";

export function describeTimeZone(id: string, locale: string, at: Date): TimeZoneInfo {
  codes ??= countryCodes();
  const city = (id.split("/").pop() ?? id).replace(/_/g, " ");
  const code = codes.get(canonical(id));
  const country = code ? (new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? "") : "";
  const [, sign, hours, minutes] = /([+-])(\d{2}):(\d{2})/.exec(zoneName(id, "en-US", "longOffset", at)) ?? [];
  const offsetMinutes = sign ? (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) : 0;
  const offset = offsetMinutes ? `UTC${sign}${Number(hours)}${minutes === "00" ? "" : `:${minutes}`}` : "UTC";
  return {
    id,
    city,
    country,
    offset,
    offsetMinutes,
    words: fold(`${city} ${country} ${id.replace(/[/_]/g, " ")} ${offset} ${zoneName(id, locale, "long", at)}`),
  };
}

/** The zones by city, those the engine cannot show left out. */
export function describeTimeZones(ids: readonly string[], locale: string, at: Date): TimeZoneInfo[] {
  return ids
    .filter(isTimeZone)
    .map((id) => describeTimeZone(id, locale, at))
    .sort((a, b) => a.city.localeCompare(b.city, locale));
}

/** The zones holding every word typed, those whose city or country starts with it first. */
export function searchTimeZones(zones: readonly TimeZoneInfo[], query: string): readonly TimeZoneInfo[] {
  const typed = fold(query).trim();
  if (!typed) return zones;
  const words = typed.split(/\s+/);
  const rank = (zone: TimeZoneInfo) =>
    fold(zone.city).startsWith(typed) ? 0 : fold(zone.country).startsWith(typed) ? 1 : 2;
  return zones
    .filter((zone) => words.every((word) => zone.words.includes(word)))
    .map((zone) => ({ zone, rank: rank(zone) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ zone }) => zone);
}
