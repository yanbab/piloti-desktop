/** The windows of the last session still to come back, each one given once. */
import { moduleDocument, resolveAppModuleByUrl } from "@/core/data/app-modules";
import type { XdgSessionWindow } from "@/core/xdg/xdg-session-management";

/** Past it, an app window that opens is the user's, not the one that never came back. */
const MODULE_RETURN_MS = 120_000;

export interface SessionRestore {
  add(record: XdgSessionWindow): void;
  all(): readonly XdgSessionWindow[];
  clear(): void;
  /** The first record with one of these ids. Several windows may share one (two on the same page). */
  take(...ids: string[]): XdgSessionWindow | undefined;
  /**
   * The record of a page that has just opened. A module's window gets a new
   * name each time, and may be listed before it says its document: it is then
   * the next of its app, since they open in this order.
   */
  takePage(url: string, now?: number): XdgSessionWindow | undefined;
}

const pageOf = (record: XdgSessionWindow) => (record.id.startsWith("web:") ? record.id.slice(4) : undefined);

export function createSessionRestore(startedAt = Date.now()): SessionRestore {
  let records: XdgSessionWindow[] = [];
  const takeFirst = (matches: (record: XdgSessionWindow) => boolean) => {
    const at = records.findIndex(matches);
    return at < 0 ? undefined : records.splice(at, 1)[0];
  };
  const take = (...ids: string[]) => takeFirst((r) => ids.includes(r.id));
  return {
    add: (record) => void records.push(record),
    all: () => [...records],
    clear: () => {
      records = [];
    },
    take,
    takePage(url, now = Date.now()) {
      const app = resolveAppModuleByUrl(url);
      if (!app) return take(`web:${url}`);
      if (now - startedAt > MODULE_RETURN_MS) return undefined;
      const document = moduleDocument(url);
      return takeFirst((r) => {
        const page = pageOf(r);
        return resolveAppModuleByUrl(page)?.id === app.id && (!document || moduleDocument(page) === document);
      });
    },
  };
}
