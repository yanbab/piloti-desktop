/** The windows of the last session still to come back, each one given once. */
import { moduleDocument, resolveAppModuleByUrl } from "@/core/data/app-modules";
import type { XdgSessionWindow } from "@/core/xdg/xdg-session-management";

/** Past it, a window that never came back is given up: an app window that opens is the user's. */
const MODULE_RETURN_MS = 120_000;

export interface SessionRestore {
  add(record: XdgSessionWindow): void;
  all(): readonly XdgSessionWindow[];
  /** Those to keep in the saved session: a desktop stopped while it restores must not lose them. */
  awaited(now?: number): readonly XdgSessionWindow[];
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
    awaited: (now = Date.now()) => (now - startedAt > MODULE_RETURN_MS ? [] : [...records]),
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

/**
 * After a reload of the shell the pages are still there, and each is listed as
 * a window of its own: which ones are tabs, and of which page (both by id).
 * A page another saved window needs stays a window.
 */
export function tabsStillOpen(
  records: readonly XdgSessionWindow[],
  pages: readonly { id: string; url: string }[],
): Map<string, string> {
  const free = [...pages];
  const claim = (url: string | undefined) => {
    const at = free.findIndex((p) => p.url === url);
    return at < 0 ? undefined : free.splice(at, 1)[0]!.id;
  };
  const tabs = new Map<string, string>();
  for (const { record, main } of records.map((record) => ({ record, main: claim(pageOf(record)) }))) {
    if (!main || !record.tabs) continue;
    for (const url of otherTabs(record)) {
      const id = claim(url);
      if (id) tabs.set(id, main);
    }
  }
  return tabs;
}

/** The pages of a saved window besides its active one. */
export function otherTabs(record: XdgSessionWindow): string[] {
  const urls = record.tabs?.map((t) => t.url) ?? [];
  const at = urls.indexOf(pageOf(record) ?? "");
  return at < 0 ? urls : urls.toSpliced(at, 1);
}
