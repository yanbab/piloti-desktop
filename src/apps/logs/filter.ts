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

/**
 * The chips on after a click on `id`. A plain click keeps only that chip (all of
 * them again if it was already the only one); Ctrl or Cmd keeps all but that
 * chip (all again if it was already the only one off); Shift adds or removes it.
 */
export function chipSelection<T extends string>(
  all: readonly T[],
  active: ReadonlySet<T>,
  id: T,
  mode: "only" | "except" | "toggle",
): Set<T> {
  if (mode === "toggle") {
    const next = new Set(active);
    if (!next.delete(id)) next.add(id);
    return next;
  }
  const target = new Set(mode === "only" ? [id] : all.filter((c) => c !== id));
  const same = target.size === active.size && [...target].every((c) => active.has(c));
  return same ? new Set(all) : target;
}
