/**
 * The time the desktop shows. On Linux it is the computer's. The demo cannot
 * change the visitor's clock: its Settings shift this one instead.
 */
export interface ClockShift {
  /** The time zone chosen in the demo; `undefined` is the computer's. */
  timeZone?: string;
  /** How far a time set by hand is from the computer's, in ms. */
  offsetMs: number;
}

let shift: ClockShift = { offsetMs: 0 };
const listeners = new Set<() => void>();

export const clockShift = (): ClockShift => shift;

export const clockNow = (): Date => new Date(Date.now() + shift.offsetMs);

/** Draws the clocks again: the time or the time zone was changed. */
export function refreshClocks(next: ClockShift = shift): void {
  shift = { ...next };
  for (const listener of [...listeners]) listener();
}

export function subscribeClock(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export interface ClockFormat {
  hour24: boolean;
  seconds?: boolean;
  /** The day of the week. */
  weekday?: boolean;
  /** The day and month. */
  date?: boolean;
  timeZone?: string;
}

/** The menu bar's clock: "14:05", "sam. 12 déc.  14:05". */
export function formatClock(at: Date, locale: string, format: ClockFormat): string {
  const { timeZone } = format;
  const time = at.toLocaleTimeString(locale, {
    timeZone,
    // `hour12: false` writes midnight 24:00 in some locales.
    hourCycle: format.hour24 ? "h23" : "h12",
    hour: format.hour24 ? "2-digit" : "numeric",
    minute: "2-digit",
    ...(format.seconds ? { second: "2-digit" as const } : {}),
  });
  if (!format.weekday && !format.date) return time;
  const day = at.toLocaleDateString(locale, {
    timeZone,
    ...(format.weekday ? { weekday: "short" as const } : {}),
    ...(format.date ? { day: "numeric" as const, month: "short" as const } : {}),
  });
  return `${day}  ${time}`;
}

/** How long until the clock's next minute (or second), in ms. */
export function untilNextTick(at: Date, seconds: boolean): number {
  return seconds
    ? 1000 - at.getMilliseconds() + 20
    : 60_000 - (at.getSeconds() * 1000 + at.getMilliseconds()) + 50;
}
