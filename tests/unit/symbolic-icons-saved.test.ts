import { describe, expect, test } from "bun:test";
import { createModuleApps } from "@/core/apps/module-apps";
import {
  getSymbolicIcon,
  restoreSymbolicIcons,
  savedSymbolicIcons,
  setSymbolicIconResolver,
} from "@/core/icons/symbolic-icons";
import { SYMBOLIC_ICONS, type SymbolicIconName } from "@/core/icons/shell-icon-names";
import { iconThemeChain, openXdgIconThemeIndex, serializeXdgIconThemeIndex } from "@/core/xdg/xdg-icon-theme";

const names = Object.keys(SYMBOLIC_ICONS) as SymbolicIconName[];
const url = "data:image/svg+xml;base64,AAAA";
const ok = <T>(value: T) => ({ match: <R>(on: { Ok: (v: T) => R; Err: () => R }) => on.Ok(value) });
const err = { match: <R>(on: { Ok: (v: never) => R; Err: () => R }) => on.Err() };

describe("the shell's symbolic icons in an app's own process", () => {
  test("what the shell saved draws without reading the theme", async () => {
    await setSymbolicIconResolver(async ([name]) => (name === names[0] ? undefined : url));
    const saved = savedSymbolicIcons();
    await setSymbolicIconResolver(null);
    expect(savedSymbolicIcons()).toBeNull();
    expect(restoreSymbolicIcons(saved)).toBe(true);
    expect(getSymbolicIcon(names[0]!)).toBeNull();
    expect(getSymbolicIcon(names[1]!)).toBe(url);
  });

  test("a missing, cut or older file is refused", () => {
    expect(restoreSymbolicIcons(null)).toBe(false);
    expect(restoreSymbolicIcons('{"a":')).toBe(false);
    expect(restoreSymbolicIcons(JSON.stringify({ [names[0]!]: url }))).toBe(false);
  });
});

/** Counts the folders read; `saved` is the shell's index file. */
function files(saved: string | null) {
  const read: string[] = [];
  return {
    read,
    readDir: async (path: string) => {
      read.push(path);
      return ok([] as { name: string; fileType: number }[]);
    },
    readText: async (path: string) => (saved !== null && path.endsWith("icon-index.json") ? ok(saved) : err),
  };
}

describe("app icons in an app's own process", () => {
  const index = { themeOrder: ["Papirus"], themes: new Map(), subdirFiles: new Map(), fallbackFiles: new Map([["a", "/a.svg"]]) };

  test("the shell's index of the same theme is used, another's is not", async () => {
    const saved = serializeXdgIconThemeIndex(iconThemeChain("Papirus").join("|"), index);
    const same = files(saved);
    expect((await openXdgIconThemeIndex(same as never, "Papirus")).fallbackFiles.get("a")).toBe("/a.svg");
    expect(same.read).toEqual([]);
    const other = files(saved);
    await openXdgIconThemeIndex(other as never, "Yaru");
    expect(other.read.length).toBeGreaterThan(0);
  });

  test("listing the apps reads no icon folder", async () => {
    const host = files(null);
    await createModuleApps({ files: host, processes: { run: async () => err } } as never, async () => {}).list();
    expect(host.read.filter((path) => /icons|pixmaps/.test(path))).toEqual([]);
  });
});
