import { describe, expect, test } from "bun:test";
import { completionFor, firstResults, followSelection, launcherKey, type KeyPress } from "@/core/launcher/selection";
import type { LauncherItem } from "@/core/launcher/items";

const item = (label: string): LauncherItem => ({ value: label, label, icon: { symbol: "file" }, run: () => {} });

describe("selection", () => {
  const follow = (over: Partial<Parameters<typeof followSelection>[0]>) =>
    followSelection({ selected: "b", first: "a", previousFirst: "a", queryChanged: false, isListed: () => true, ...over });

  test("stays where the arrows put it when late results arrive", () => {
    expect(follow({})).toBeNull();
    expect(follow({ first: "new" })).toBeNull();
  });

  test("goes to the first result when untouched, gone, or for another search", () => {
    expect(follow({ selected: "a", first: "new" })).toBe("new");
    expect(follow({ isListed: () => false })).toBe("a");
    expect(follow({ queryChanged: true })).toBe("a");
    expect(follow({ selected: "" })).toBe("a");
    expect(follow({ first: "" })).toBe("");
  });

  test("completes only what its label starts with", () => {
    expect(completionFor("calc", item("Calculator"))).toBe("Calculator");
    expect(completionFor("late", item("Calculator"))).toBeUndefined();
    expect(completionFor(" ", item("Calculator"))).toBeUndefined();
    expect(completionFor("calc", undefined)).toBeUndefined();
  });

  test("the first results keep their sections", () => {
    const sections = [
      { heading: "A", items: [item("1"), item("2")] },
      { heading: "B", items: [item("3"), item("4")] },
      { heading: "C", items: [item("5")] },
    ];
    expect(firstResults(sections, 3).map((s) => [s.heading, s.items.length])).toEqual([["A", 2], ["B", 1]]);
  });
});

describe("keys", () => {
  const press = (key: string, over: Partial<KeyPress> = {}): KeyPress => ({
    key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, inField: true, ...over,
  });
  const state = { query: "", history: ["latest", "older"], historyIndex: -1, onFirst: true };

  test("Up on the first result walks back through past searches, Down returns", () => {
    expect(launcherKey(press("ArrowUp"), state)).toEqual({ type: "query", query: "latest", historyIndex: 0 });
    expect(launcherKey(press("ArrowUp"), { ...state, historyIndex: 0 })).toEqual({ type: "query", query: "older", historyIndex: 1 });
    expect(launcherKey(press("ArrowUp"), { ...state, historyIndex: 1 })).toEqual({ type: "keep" });
    expect(launcherKey(press("ArrowDown"), { ...state, historyIndex: 1 })).toEqual({ type: "query", query: "latest", historyIndex: 0 });
    expect(launcherKey(press("ArrowDown"), { ...state, historyIndex: 0 })).toEqual({ type: "query", query: "", historyIndex: -1 });
  });

  test("further down, or with no past search, the arrows move the selection", () => {
    expect(launcherKey(press("ArrowUp"), { ...state, onFirst: false })).toEqual({ type: "keep" });
    expect(launcherKey(press("ArrowUp"), { ...state, history: [] })).toEqual({ type: "keep" });
    expect(launcherKey(press("ArrowDown"), state)).toEqual({ type: "keep" });
  });

  test("Escape empties the field, then closes", () => {
    expect(launcherKey(press("Escape"), { ...state, query: "x" })).toEqual({ type: "query", query: "", historyIndex: -1 });
    expect(launcherKey(press("Escape"), state)).toEqual({ type: "pass" });
  });

  test("Ctrl+A selects the text; other shortcuts reach the shell, letters do not", () => {
    expect(launcherKey(press("a", { ctrlKey: true }), state)).toEqual({ type: "select-text" });
    expect(launcherKey(press("a", { ctrlKey: true, inField: false }), state)).toEqual({ type: "pass" });
    expect(launcherKey(press(" ", { altKey: true }), state)).toEqual({ type: "pass" });
    expect(launcherKey(press("a"), state)).toEqual({ type: "keep" });
    expect(launcherKey(press("ArrowLeft"), state)).toEqual({ type: "pass" });
    expect(launcherKey(press("ArrowLeft"), { ...state, query: "x" })).toEqual({ type: "keep" });
  });
});
