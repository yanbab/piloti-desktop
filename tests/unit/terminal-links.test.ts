import { describe, expect, it } from "bun:test";
import { findLinksInLine, findUrlsInLine } from "@/apps/terminal/terminal-utils";

describe("terminal links (URLs and paths)", () => {
  it("detects URLs and trims trailing punctuation", () => {
    const urls = findUrlsInLine("See (https://example.com/docs?a=1).");
    expect(urls).toEqual([{ startCol: 6, endCol: 33, url: "https://example.com/docs?a=1" }]);
  });

  it("detects absolute, home-relative, and dot-relative paths without colliding with URLs", () => {
    const links = findLinksInLine("open https://example.com/a/b /etc/hosts ~/Documents/note.md ./src/app.ts:42:5");
    expect(links.map((l) => ({ kind: l.kind, text: l.text }))).toEqual([
      { kind: "url", text: "https://example.com/a/b" },
      { kind: "path", text: "/etc/hosts" },
      { kind: "path", text: "~/Documents/note.md" },
      { kind: "path", text: "./src/app.ts" },
    ]);
  });
});

