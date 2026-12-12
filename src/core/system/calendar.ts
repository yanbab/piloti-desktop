/** A month as a calendar shows it. Days are plain dates: no time, no time zone. */

export interface CalendarDay {
  readonly year: number;
  /** 1 to 12. */
  readonly month: number;
  readonly day: number;
}

/** Noon UTC, so a day is the same one however it is read. */
const toUtc = ({ year, month, day }: CalendarDay) => {
  const date = new Date(Date.UTC(2000, month - 1, day, 12));
  // `Date.UTC` takes the years 0 to 99 for 19xx.
  date.setUTCFullYear(year, month - 1, day);
  return date;
};
const fromUtc = (date: Date): CalendarDay => ({
  year: date.getUTCFullYear(),
  month: date.getUTCMonth() + 1,
  day: date.getUTCDate(),
});

export const sameDay = (a: CalendarDay, b: CalendarDay) =>
  a.year === b.year && a.month === b.month && a.day === b.day;

export const sameMonth = (a: CalendarDay, b: CalendarDay) => a.year === b.year && a.month === b.month;

export function addDays(from: CalendarDay, days: number): CalendarDay {
  return fromUtc(toUtc({ ...from, day: from.day + days }));
}

/** The same day some months away, or the last of the month when it is shorter. */
export function addMonths(from: CalendarDay, months: number): CalendarDay {
  const first = fromUtc(toUtc({ year: from.year, month: from.month + months, day: 1 }));
  const last = fromUtc(toUtc({ ...first, month: first.month + 1, day: 0 })).day;
  return { ...first, day: Math.min(from.day, last) };
}

/** 1 is Monday, 7 is Sunday. */
const weekday = (day: CalendarDay) => toUtc(day).getUTCDay() || 7;

/** The day a week starts on for a locale: 1 is Monday, 7 is Sunday. */
export function firstWeekday(locale: string): number {
  const info = new Intl.Locale(locale) as Intl.Locale & {
    getWeekInfo?: () => { firstDay: number };
    weekInfo?: { firstDay: number };
  };
  return (
    info.getWeekInfo?.().firstDay ??
    info.weekInfo?.firstDay ??
    (/^(US|CA|MX|BR|JP|IL|IN)$/.test(info.region ?? "") ? 7 : 1)
  );
}

const startOfWeek = (day: CalendarDay, firstDay: number) => addDays(day, -((weekday(day) - firstDay + 7) % 7));

/** The six weeks around a month: always six, so the calendar keeps its height. */
export function monthWeeks(month: CalendarDay, firstDay: number): CalendarDay[][] {
  const start = startOfWeek({ ...month, day: 1 }, firstDay);
  return Array.from({ length: 6 }, (_w, week) =>
    Array.from({ length: 7 }, (_d, day) => addDays(start, week * 7 + day)),
  );
}

/** The date `at` is in a time zone (the system's when none is given). */
export function dayAt(at: Date, timeZone?: string): CalendarDay {
  if (!timeZone) return { year: at.getFullYear(), month: at.getMonth() + 1, day: at.getDate() };
  const parts = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(at);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

/** A day in words, as `options` ask. */
export function formatDay(day: CalendarDay, locale: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(toUtc(day));
}

/** Where a key moves the selected day, as in other calendars; `null` for other keys. */
export function moveDay(
  day: CalendarDay,
  { key, shiftKey = false }: { key: string; shiftKey?: boolean },
  firstDay: number,
): CalendarDay | null {
  switch (key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "PageUp":
      return addMonths(day, shiftKey ? -12 : -1);
    case "PageDown":
      return addMonths(day, shiftKey ? 12 : 1);
    case "Home":
      return startOfWeek(day, firstDay);
    case "End":
      return addDays(startOfWeek(day, firstDay), 6);
    default:
      return null;
  }
}
