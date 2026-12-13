import { beforeAll, describe, expect, test } from "bun:test";
import { APP_MODULES, documentHash, initAppModules } from "@/core/data/app-modules";
import { createSessionRestore, otherTabs, tabsStillOpen } from "@/core/windows/session-restore";
import type { XdgSessionWindow } from "@/core/xdg/xdg-session-management";

const page = (id: string) =>
  `domicile://app-${new Bun.CryptoHasher("sha256").update(APP_MODULES.find((m) => m.id === id)!.dir).digest("hex").slice(0, 32)}/`;
const record = (url: string, x: number) => ({ id: `web:${url}`, x }) as XdgSessionWindow;

beforeAll(() => initAppModules());

describe("windows of the last session", () => {
  test("two windows on the same page both come back, each in its place", () => {
    const session = createSessionRestore(0);
    session.add(record("https://a.example/", 1));
    session.add(record("https://a.example/", 2));
    expect(session.all()).toHaveLength(2);
    expect([1, 2, 3].map(() => session.takePage("https://a.example/")?.x)).toEqual([1, 2, undefined]);
  });

  test("an app's window is known by its document, whatever its name this time", () => {
    const session = createSessionRestore(0);
    session.add(record(page("files") + documentHash("/a", "old-1"), 1));
    session.add(record(page("files") + documentHash("/b", "old-2"), 2));
    session.add(record(page("texts") + documentHash("/b", "old-3"), 3));
    expect(session.takePage(page("files") + documentHash("/b", "new-1"), 10)?.x).toBe(2);
    expect(session.takePage(page("files") + documentHash("/c", "new-2"), 10)).toBeUndefined();
    // Listed before it says what it shows: the next of its app.
    expect(session.takePage(page("files"), 10)?.x).toBe(1);
    expect(session.takePage(page("files"), 10)).toBeUndefined();
    expect(session.all()).toHaveLength(1);
  });

  test("an app window opened much later is not one of them", () => {
    const session = createSessionRestore(0);
    session.add(record(page("files") + documentHash("/a", "old-1"), 1));
    expect(session.takePage(page("files"), 10 * 60_000)).toBeUndefined();
  });

  test("after a reload, pages still open go back to their window as tabs", () => {
    const tabs = (...urls: string[]) => urls.map((url) => ({ url }));
    const main = { ...record("/doc", 1), tabs: tabs("/doc", "/new", "/doc") };
    expect(otherTabs(main)).toEqual(["/new", "/doc"]);
    const page = (id: string, url: string) => ({ id, url });
    const pages = [page("a", "/doc"), page("b", "/new"), page("c", "/doc"), page("d", "/new")];
    // `/new` is also a window of its own: one of the two stays one.
    expect([...tabsStillOpen([main, record("/new", 2)], pages)]).toEqual([["d", "a"], ["c", "a"]]);
    // At login the pages are not there: nothing to take back.
    expect(tabsStillOpen([main], [page("a", "/doc")]).size).toBe(0);
  });

  test("windows still awaited stay in the saved session, for two minutes", () => {
    const restore = createSessionRestore(0);
    restore.add(record("/a", 1));
    restore.add(record("/b", 2));
    restore.takePage("/a", 10);
    expect(restore.awaited(20).map((r) => r.id)).toEqual([record("/b", 2).id]);
    expect(restore.awaited(120_001)).toEqual([]);
  });
});
