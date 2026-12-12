import { describe, expect, test } from "bun:test";
import {
  clipboardLine,
  createClipboardKeeper,
  isPasswordManager,
  searchClipboard,
  type ClipboardEntry,
} from "@/core/clipboard/clipboard-history";
import { GLOBAL_SHORTCUTS } from "@/core/windows/global-shortcut-list";

const row = (id: number, preview = `copy ${id}`, more: Partial<ClipboardEntry> = {}): ClipboardEntry => ({
  id,
  preview,
  current: false,
  image: false,
  thumbnail: undefined,
  ...more,
});
/** Newest first; the newest is on the clipboard. */
const list = (...ids: number[]) => ids.map((id, i) => row(id, undefined, { current: i === 0 }));
const on = { enabled: true, secretSource: false };

describe("clipboard history", () => {
  test("shows what the compositor lists, and drops nothing", () => {
    expect(createClipboardKeeper()(list(2, 1), on)).toEqual({ shown: list(2, 1), drop: [] });
  });

  test("a copy made in a password manager is never shown, and dropped once replaced", () => {
    const review = createClipboardKeeper();
    review(list(1), on);
    const secret = review(list(2, 1), { ...on, secretSource: true });
    expect(secret.shown.map((e) => e.id)).toEqual([1]);
    // Still on the clipboard: it has to paste.
    expect(secret.drop).toEqual([]);
    const after = review(list(3, 2, 1), on);
    expect(after.shown.map((e) => e.id)).toEqual([3, 1]);
    expect(after.drop).toEqual([2]);
    expect(review(list(3, 1), on)).toEqual({ shown: list(3, 1), drop: [] });
  });

  test("older copies are not secret because a password manager has the keyboard", () => {
    const review = createClipboardKeeper();
    expect(review(list(2, 1), { ...on, secretSource: true }).shown).toHaveLength(2);
    expect(review(list(2, 1), { ...on, secretSource: true }).shown).toHaveLength(2);
    // An old copy put back while it has the keyboard.
    expect(review([row(1, undefined, { current: true }), row(2)], { ...on, secretSource: true }).shown).toHaveLength(2);
  });

  test("turned off: shows nothing, keeps only what is on the clipboard", () => {
    expect(createClipboardKeeper()(list(3, 2, 1), { ...on, enabled: false })).toEqual({ shown: [], drop: [2, 1] });
  });

  test("password managers are known by their desktop or app id", () => {
    expect(isPasswordManager(["w1", "org.keepassxc.KeePassXC"])).toBe(true);
    expect(isPasswordManager([undefined, "com.bitwarden.desktop"])).toBe(true);
    expect(isPasswordManager(["org.gnome.World.Secrets"])).toBe(true);
    expect(isPasswordManager(["org.mozilla.firefox", null, ""])).toBe(false);
    expect(isPasswordManager([])).toBe(false);
  });

  test("search: every word, without accents or case, and images by name", () => {
    const entries = [row(1, "Été à la plage"), row(2, "plage horaire"), row(3, "800 × 600", { image: true })];
    const ids = (query: string) => searchClipboard(entries, query, "Image").map((e) => e.id);
    expect(ids("")).toEqual([1, 2, 3]);
    expect(ids("plage")).toEqual([1, 2]);
    expect(ids("PLAGE ete")).toEqual([1]);
    expect(ids("image")).toEqual([3]);
    expect(ids("nothing")).toEqual([]);
  });

  test("a copy is shown on one line", () => {
    expect(clipboardLine("  if (a) {\n\t  b();\n}\n")).toBe("if (a) { b(); }");
  });

  test("the shortcut is listed in Settings", () => {
    expect(GLOBAL_SHORTCUTS.flatMap((g) => g.items).find(([label]) => label === "Clipboard history")).toEqual([
      "Clipboard history",
      "Meta+Shift+V",
    ]);
  });
});
