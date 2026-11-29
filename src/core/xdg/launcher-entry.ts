/**
 * `com.canonical.Unity.LauncherEntry`: how apps put a count, a progress bar,
 * urgency and extra menu entries (a quicklist, as a dbusmenu) on their Dock icon.
 */
import { setXdgAppBadgeCount, setXdgAppProgress, setXdgAppUrgent } from "@/core/xdg/xdg-badge-count";

export const LAUNCHER_ENTRY_INTERFACE = "com.canonical.Unity.LauncherEntry";

export interface LauncherEntryUpdate {
  /** The desktop id, lowercased, without `.desktop`. */
  appKey: string;
  count?: number;
  countVisible?: boolean;
  progress?: number;
  progressVisible?: boolean;
  urgent?: boolean;
  /** The quicklist's object path on the sender; empty takes it away. */
  quicklist?: string;
}

/** Where an app's quicklist answers. */
export interface Quicklist {
  bus: string;
  path: string;
}

const unwrap = (value: unknown): unknown =>
  value && typeof value === "object" && "value" in value ? (value as { value: unknown }).value : value;

/** Parses the body of `Update(s app_uri, a{sv} properties)`. */
export function parseLauncherEntryUpdate(body: readonly unknown[]): LauncherEntryUpdate | null {
  const [uri, props] = body;
  if (typeof uri !== "string" || !props || typeof props !== "object") return null;
  const appKey = uri.replace(/^application:\/\//, "").replace(/\.desktop$/i, "").toLowerCase();
  if (!appKey) return null;
  const read = (name: string) => unwrap((props as Record<string, unknown>)[name]);
  const update: LauncherEntryUpdate = { appKey };
  const count = read("count");
  if (typeof count === "number" || typeof count === "bigint") update.count = Number(count);
  const progress = read("progress");
  if (typeof progress === "number") update.progress = progress;
  const countVisible = read("count-visible");
  if (typeof countVisible === "boolean") update.countVisible = countVisible;
  const progressVisible = read("progress-visible");
  if (typeof progressVisible === "boolean") update.progressVisible = progressVisible;
  const urgent = read("urgent");
  if (typeof urgent === "boolean") update.urgent = urgent;
  const quicklist = read("quicklist");
  if (typeof quicklist === "string") update.quicklist = quicklist;
  return update;
}

// An update carries only what changed: the rest is kept per app.
const entries = new Map<string, LauncherEntryUpdate & { sender: string }>();
const listeners = new Set<() => void>();
let quicklists: Record<string, Quicklist> = {};

function publishQuicklists() {
  quicklists = Object.fromEntries(
    [...entries].flatMap(([key, e]) => (e.quicklist ? [[key, { bus: e.sender, path: e.quicklist }]] : [])),
  );
  for (const listener of listeners) listener();
}

export function applyLauncherEntryUpdate(sender: string, update: LauncherEntryUpdate): void {
  const previous = entries.get(update.appKey);
  const next = { ...previous, ...update, sender };
  entries.set(update.appKey, next);
  setXdgAppBadgeCount(update.appKey, next.count ?? 0, Boolean(next.countVisible));
  setXdgAppProgress(update.appKey, next.progressVisible ? (next.progress ?? 0) : undefined);
  setXdgAppUrgent(update.appKey, Boolean(next.urgent));
  if (previous?.quicklist !== next.quicklist || previous?.sender !== sender) publishQuicklists();
}

/** Takes off everything a connection that left the bus had put on the Dock. */
export function dropLauncherEntries(sender: string): void {
  let changed = false;
  for (const [key, entry] of entries) {
    if (entry.sender !== sender) continue;
    entries.delete(key);
    setXdgAppBadgeCount(key, 0, false);
    setXdgAppProgress(key, undefined);
    setXdgAppUrgent(key, false);
    changed = true;
  }
  if (changed) publishQuicklists();
}

export const getQuicklists = (): Record<string, Quicklist> => quicklists;

export function subscribeQuicklists(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
