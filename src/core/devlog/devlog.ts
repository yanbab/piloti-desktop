/**
 * The shell's trace: what DevTools shows. Anything may write a line
 * (`devlog("vfs", "info", "write /a/b")`); a viewer reads it by id, so it can
 * run in another process (see `devlog.read` in `core/ports/shell-calls.ts`).
 *
 * Cheap on purpose: a bounded ring buffer, a minimum level below which nothing
 * is recorded (the message is not even built when it is a function), and no
 * work for anyone who is not looking.
 */

export const DEVLOG_CATEGORIES = ["console", "vfs", "api", "window", "module", "startup", "ipc"] as const;
export type DevlogCategory = (typeof DEVLOG_CATEGORIES)[number];

export const DEVLOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type DevlogLevel = (typeof DEVLOG_LEVELS)[number];

export interface DevlogEntry {
  id: number;
  /** Milliseconds since the epoch. */
  ts: number;
  category: DevlogCategory;
  level: DevlogLevel;
  message: string;
  /** How long it took, when it is an operation. */
  ms?: number;
}

const MAX_ENTRIES = 3000;
const MAX_MESSAGE = 400;
const rank = (level: DevlogLevel): number => DEVLOG_LEVELS.indexOf(level);

let entries: DevlogEntry[] = [];
let nextId = 1;
let minLevel: DevlogLevel = "info";
const listeners = new Set<() => void>();
let notifyQueued = false;

/** Whether a line of this level would be kept: check before building a costly message. */
export const devlogWants = (level: DevlogLevel): boolean => rank(level) >= rank(minLevel);

/** `debug` also records the chatty lines (VFS reads, focus changes, IPC). */
export function setDevlogVerbose(verbose: boolean): void {
  minLevel = verbose ? "debug" : "info";
}
export const isDevlogVerbose = (): boolean => minLevel === "debug";

function notify(): void {
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => {
    notifyQueued = false;
    for (const listener of listeners) listener();
  });
}

/** Records one line; does nothing when its level is below the minimum. */
export function devlog(
  category: DevlogCategory,
  level: DevlogLevel,
  message: string | (() => string),
  ms?: number,
): void {
  if (!devlogWants(level)) return;
  let text = typeof message === "function" ? message() : message;
  if (text.length > MAX_MESSAGE) text = `${text.slice(0, MAX_MESSAGE)}… (${text.length} chars)`;
  const entry: DevlogEntry = { id: nextId++, ts: Date.now(), category, level, message: text };
  if (ms !== undefined) entry.ms = Math.round(ms * 10) / 10;
  entries.push(entry);
  // Trimmed in steps, so a full buffer does not shift an array on every line.
  if (entries.length > MAX_ENTRIES + 250) entries = entries.slice(-MAX_ENTRIES);
  notify();
}

export interface DevlogRead {
  entries: DevlogEntry[];
  /** The id of the newest line the shell has, to ask `after` next time. */
  lastId: number;
  /** VFS watches started and not stopped yet (0 until a logged VFS reports). */
  watchers?: number;
  /** Where they are (`path`, or `path ×n`). */
  watchedPaths?: string[];
}

/** The lines newer than `after`, oldest first, at most `limit`. */
export function readDevlog(after = 0, limit = 500): DevlogRead {
  const from = after >= (entries[0]?.id ?? 0) ? after : 0;
  const newer = entries.filter((e) => e.id > from);
  return { entries: newer.slice(0, Math.max(1, Math.min(limit, MAX_ENTRIES))), lastId: nextId - 1 };
}

export const subscribeDevlog = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function clearDevlog(): void {
  entries = [];
  notify();
}

/** Test helper: back to an empty, quiet log. */
export function resetDevlog(): void {
  entries = [];
  nextId = 1;
  minLevel = "info";
  listeners.clear();
}

/** One line of a file, as DevTools copies it. */
export function formatDevlogLine(e: DevlogEntry): string {
  const time = new Date(e.ts).toISOString().slice(11, 23);
  const took = e.ms === undefined ? "" : ` (${e.ms} ms)`;
  return `${time} ${e.level.toUpperCase().padEnd(5)} ${e.category.padEnd(7)} ${e.message}${took}`;
}
