import { describe, expect, it } from "bun:test";
import { exportBookmarksHtml, mergeBookmarks, parseBookmarksHtml } from "../../src/core/address/bookmarks-html";
import { browserPageOf, browserPageUrl, shownAddress } from "../../src/core/windows/browser-pages";
import { normalizeWebUrl } from "../../src/core/windows/browser-url";

describe("browser pages", () => {
  it("knows a page by either address", () => {
    expect(browserPageOf("about:history")).toBe("history");
    expect(browserPageOf("about:blank#history")).toBe("history");
    expect(browserPageOf("ABOUT:Home/")).toBe("newtab");
    expect(browserPageOf("about:blank")).toBeNull();
    expect(browserPageOf("about:unknown")).toBeNull();
    expect(browserPageOf("https://example.com/about:history")).toBeNull();
  });

  it("holds a page as a blank page and shows the address people know", () => {
    expect(normalizeWebUrl("about:bookmarks")).toBe("about:blank#bookmarks");
    expect(normalizeWebUrl("about:blank")).toBe("about:blank");
    expect(shownAddress(browserPageUrl("downloads"))).toBe("about:downloads");
    expect(shownAddress("https://example.com/")).toBe("https://example.com/");
  });
});

describe("bookmarks file", () => {
  const bookmarks = [
    { url: "https://example.com/?a=1&b=2", title: 'A "quoted" <title>', added: 1_700_000_000_000 },
    { url: "https://piloti.org/", title: "Piloti", added: 1_710_000_000_000 },
  ];

  it("exports and imports the same bookmarks", () => {
    expect(parseBookmarksHtml(exportBookmarksHtml(bookmarks))).toEqual(bookmarks);
  });

  it("reads another browser's file and skips non-web links", () => {
    const text = `<DL><p><DT><H3>Folder</H3><DL><p><DT><A HREF="https://a.org/" ADD_DATE="100">A</A></DL><p>
      <DT><A HREF="javascript:alert(1)">bad</A><DT><A HREF="https://b.org/"><b>B</b></A></DL>`;
    expect(parseBookmarksHtml(text, 5).map((b) => [b.url, b.title, b.added])).toEqual([
      ["https://a.org/", "A", 100_000],
      ["https://b.org/", "B", 5],
    ]);
  });

  it("merges without duplicates", () => {
    expect(mergeBookmarks(bookmarks, [bookmarks[1]!, { url: "https://new.org/", title: "N", added: 1 }]).map((b) => b.url)).toEqual([
      "https://example.com/?a=1&b=2",
      "https://piloti.org/",
      "https://new.org/",
    ]);
  });
});
