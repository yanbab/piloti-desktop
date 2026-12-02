import { DEVLOG_LEVELS, type DevlogCategory, type DevlogEntry, type DevlogLevel } from "@/core/devlog/devlog";

export interface LogFilter {
  categories: ReadonlySet<DevlogCategory>;
  /** Lines of this level and above. */
  level: DevlogLevel;
  /** Lower case; matched in the message and the category. */
  text: string;
}

export function matchesLogFilter(entry: DevlogEntry, filter: LogFilter): boolean {
  if (!filter.categories.has(entry.category)) return false;
  if (DEVLOG_LEVELS.indexOf(entry.level) < DEVLOG_LEVELS.indexOf(filter.level)) return false;
  const text = filter.text.trim().toLowerCase();
  return !text || entry.message.toLowerCase().includes(text) || entry.category.includes(text);
}

/** Keeps the newest `max` lines; `next` follows `current` (ids only grow). */
export function appendLogEntries(
  current: readonly DevlogEntry[],
  next: readonly DevlogEntry[],
  max = 3000,
): DevlogEntry[] {
  const last = current.at(-1)?.id ?? 0;
  const fresh = next.filter((e) => e.id > last);
  if (fresh.length === 0) return current as DevlogEntry[];
  const all = [...current, ...fresh];
  return all.length > max ? all.slice(-max) : all;
}
