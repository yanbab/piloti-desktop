import { describe, expect, it } from "bun:test";
import {
  fitListColumns,
  formatListColumns,
  moveListColumn,
  parseListColumns,
  toggleListColumn,
  withLocationColumn,
} from "@/core/files/list-columns";

describe("list columns", () => {
  it("reads a saved list, keeping Name first and dropping junk", () => {
    expect(parseListColumns(undefined)).toEqual(["name", "kind", "size", "modified"]);
    expect(parseListColumns("size,name,bogus,size,created")).toEqual(["name", "size", "created"]);
    expect(parseListColumns("name")).toEqual(["name"]);
  });

  it("round-trips", () => {
    const columns = parseListColumns("name,created,opened");
    expect(parseListColumns(formatListColumns(columns))).toEqual(columns);
  });

  it("moves a column but never Name or to the first place", () => {
    const cols = parseListColumns("name,kind,size,modified");
    expect(moveListColumn(cols, "modified", 1)).toEqual(["name", "modified", "kind", "size"]);
    expect(moveListColumn(cols, "kind", 0)).toEqual(["name", "kind", "size", "modified"]);
    expect(moveListColumn(cols, "name", 3)).toEqual(cols);
    expect(moveListColumn(cols, "kind", 99)).toEqual(["name", "size", "modified", "kind"]);
  });

  it("shows and hides a column", () => {
    const cols = parseListColumns("name,kind");
    expect(toggleListColumn(cols, "created")).toEqual(["name", "kind", "created"]);
    expect(toggleListColumn(cols, "kind")).toEqual(["name"]);
    expect(toggleListColumn(cols, "name")).toEqual(cols);
  });

  it("drops the least useful columns first in a narrow window", () => {
    const all = parseListColumns("name,kind,size,opened,modified,created");
    expect(fitListColumns(all, 1000)).toEqual(all);
    expect(fitListColumns(all, 500)).toEqual(["name", "kind", "size", "modified"])
    expect(fitListColumns(all, 400)).toEqual(["name", "size", "modified"]);
    expect(fitListColumns(all, 100)).toEqual(["name"]);
  });

  it("inserts the Location column after Name and keeps it visible in narrow virtual views", () => {
    const base = parseListColumns(undefined);
    expect(withLocationColumn(base)).toEqual(["name", "location", "kind", "size", "modified"]);
    expect(withLocationColumn(["name", "location", "size"])).toEqual(["name", "location", "size"]);
    expect(fitListColumns(withLocationColumn(base), 460)).toEqual(["name", "location", "size"]);
  });
});

import { parseEntryDetails, parseStatLine, recursiveChmodSpec, modeString, withPermission } from "@/core/files/permissions";

describe("permissions", () => {
  it("reads a stat line", () => {
    expect(parseStatLine("81ed|1000|1000|alice|alice|1700000000|1700000100|0", 1000)).toEqual({
      mode: 0o755,
      owner: "alice",
      group: "alice",
      ownedByUser: true,
      accessedMs: 1700000000000,
      modifiedMs: 1700000100000,
      createdMs: undefined,
    });
    expect(parseStatLine("nonsense", 1)).toBeNull();
  });

  it("writes modes", () => {
    expect(modeString(0o754)).toBe("rwxr-xr--");
    expect(withPermission(0o644, "group", "write", true)).toBe(0o664);
    expect(withPermission(0o755, "others", "execute", false)).toBe(0o754);
    expect(recursiveChmodSpec(0o751)).toBe("u=rwX,g=rX,o=X");
  });

  it("reads entry dates, names with a bar included", () => {
    const dates = parseEntryDetails("1700000000.5|1600000000.0|1650000000.0|12|a|b.txt\n1.0|0|2.0|0|plain\n");
    expect(dates["a|b.txt"]).toEqual({ accessedMs: 1700000000500, createdMs: 1600000000000, modifiedMs: 1650000000000, size: 12 });
    expect(dates.plain).toEqual({ accessedMs: 1000, createdMs: undefined, modifiedMs: 2000, size: 0 });
  });
});

import { findMatches, stepMatch } from "@/core/text/find-matches";

describe("text find", () => {
  it("finds every occurrence, ignoring case and blank queries", () => {
    expect(findMatches("Abc abc ABC", "abc")).toEqual([
      { from: 0, to: 3 },
      { from: 4, to: 7 },
      { from: 8, to: 11 },
    ]);
    expect(findMatches("aaa", "aa")).toEqual([{ from: 0, to: 2 }]);
    expect(findMatches("abc", "  ")).toEqual([]);
  });

  it("steps through the matches and wraps", () => {
    const m = findMatches("a b a b a", "a");
    expect(stepMatch(m, { from: 0, to: 0 }, true)).toEqual({ from: 0, to: 1 });
    expect(stepMatch(m, { from: 0, to: 1 }, true)).toEqual({ from: 4, to: 5 });
    expect(stepMatch(m, { from: 8, to: 9 }, true)).toEqual({ from: 0, to: 1 });
    expect(stepMatch(m, { from: 0, to: 1 }, false)).toEqual({ from: 8, to: 9 });
    expect(stepMatch([], { from: 0, to: 0 }, true)).toBeUndefined();
  });
});

import { clampWidth, detectLineBreak, documentTypeName, textStats } from "@/core/text/text-info";

describe("text info", () => {
  it("detects the line ending", () => {
    expect(detectLineBreak("a\nb")).toBe("lf");
    expect(detectLineBreak("a\r\nb\r\n")).toBe("crlf");
    expect(detectLineBreak("a\rb")).toBe("cr");
    expect(detectLineBreak("a\r\nb\n")).toBe("mixed");
    expect(detectLineBreak("none")).toBe("lf");
  });

  it("counts lines, words and characters", () => {
    expect(textStats("")).toEqual({ lines: 1, words: 0, characters: 0 });
    expect(textStats("one two\nthree  four\r\nx")).toEqual({ lines: 3, words: 5, characters: 22 });
    expect(textStats("é😀")).toMatchObject({ characters: 2 });
  });

  it("names the document type", () => {
    expect(documentTypeName("/a/BUGS.md")).toBe("Markdown");
    expect(documentTypeName("/a/.bashrc")).toBe("Plain Text");
    expect(documentTypeName(null)).toBe("Plain Text");
  });

  it("keeps widths between 1 and 8", () => {
    expect(clampWidth(0, 4)).toBe(1);
    expect(clampWidth(20, 4)).toBe(8);
    expect(clampWidth(Number.NaN, 4)).toBe(4);
  });
});
