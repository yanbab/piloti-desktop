import type { BrowserHistoryEntry } from "@/core/address/web-history";

export interface HistoryDay {
  /** Midnight (local) of the day, ms since epoch. */
  day: number;
  entries: BrowserHistoryEntry[];
}

const startOfDay = (ms: number): number => {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/** The pages that match every word of `query` (address or title), newest day first, newest page first within it. */
export function historyByDay(entries: readonly BrowserHistoryEntry[], query = ""): HistoryDay[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const days = new Map<number, BrowserHistoryEntry[]>();
  for (const entry of [...entries].sort((a, b) => b.last - a.last)) {
    const text = `${entry.title} ${entry.url}`.toLowerCase();
    if (!words.every((word) => text.includes(word))) continue;
    const day = startOfDay(entry.last);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return [...days].sort((a, b) => b[0] - a[0]).map(([day, list]) => ({ day, entries: list }));
}

/** Days between `day` and `now`'s day (0 today, 1 yesterday). */
export const daysAgo = (day: number, now: number): number => Math.round((startOfDay(now) - day) / 86_400_000);

/** Where "the last hour / day / week" starts; `0` for everything. */
export function clearSince(range: "hour" | "day" | "week" | "all", now: number): number {
  return range === "all" ? 0 : now - { hour: 3_600_000, day: 86_400_000, week: 604_800_000 }[range];
}
