import { DEVLOG_LEVELS, type DevlogEntry, type DevlogLevel } from "@/core/devlog/devlog";

/**
 * Lines of `level` and above whose message or source holds `text`. A word
 * `category:api` keeps that source only (a category, or a journal service).
 */
export function matchesLogRow(
  row: { level: DevlogLevel; source: string; message: string },
  level: DevlogLevel,
  text: string,
): boolean {
  if (DEVLOG_LEVELS.indexOf(row.level) < DEVLOG_LEVELS.indexOf(level)) return false;
  const source = row.source.toLowerCase();
  let needle = text.trim().toLowerCase();
  const wanted = /(?:^|\s)category:(\S+)/.exec(needle);
  if (wanted) {
    if (source !== wanted[1]) return false;
    needle = needle.replace(wanted[0], " ").trim();
  }
  return !needle || `${row.source} ${row.message}`.toLowerCase().includes(needle);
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
