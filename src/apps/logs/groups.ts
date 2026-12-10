import type { LogViewRow } from "@/ui/components/ui/log-view";

/** Messages that differ only by their numbers (pids, addresses, durations) are the same. */
export const messageShape = (message: string): string =>
  message.replace(/0x[\da-f]+|\b[\da-f]{8,}\b|\d+(\.\d+)?/gi, "#");

/** One row per source, level and message shape: the latest one, with its count. */
export function groupLogRows(rows: readonly LogViewRow[]): LogViewRow[] {
  const groups = new Map<string, LogViewRow>();
  for (const row of rows) {
    const key = `${row.source}\0${row.level}\0${messageShape(row.message)}`;
    groups.set(key, { ...row, key, count: (groups.get(key)?.count ?? 0) + 1 });
  }
  return [...groups.values()];
}
