import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { LAUNCHER_SETTINGS_PANES } from "@/core/system/launcher-sources";

const read = (path: string) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("the launcher finds every Settings panel", () => {
  const panes = read("apps/settings/SettingsApp.tsx").match(/const PANES[\s\S]*?\n\];/)?.[0] ?? "";
  const ids = [...panes.matchAll(/^ {4}id: "([^"]+)"/gm)].map((match) => match[1]);
  expect(ids.length).toBeGreaterThan(10);
  expect(LAUNCHER_SETTINGS_PANES.map((pane) => pane.id).sort()).toEqual(ids.sort());
});

test.each(["fr", "es"])("a panel's name and keywords are translated (%s)", (language) => {
  const strings = JSON.parse(readFileSync(new URL(`../../locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>;
  const missing = LAUNCHER_SETTINGS_PANES.flatMap((pane) => [pane.label, pane.keywords]).filter((text) => !strings[text]);
  expect(missing).toEqual([]);
});
