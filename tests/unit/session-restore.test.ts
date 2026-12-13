import { beforeAll, describe, expect, test } from "bun:test";
import { APP_MODULES, documentHash, initAppModules } from "@/core/data/app-modules";
import { createSessionRestore } from "@/core/windows/session-restore";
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
});
