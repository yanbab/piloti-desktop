/** Bookmarks as the HTML file every browser imports and exports (the Netscape format). */
import type { WebBookmark } from "@/core/address/web-history";

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const unescapeHtml = (text: string): string =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

export function exportBookmarksHtml(bookmarks: readonly WebBookmark[]): string {
  const items = bookmarks.map(
    (b) => `    <DT><A HREF="${escapeHtml(b.url)}" ADD_DATE="${Math.round(b.added / 1000)}">${escapeHtml(b.title || b.url)}</A>`,
  );
  return [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Bookmarks</TITLE>",
    "<H1>Bookmarks</H1>",
    "<DL><p>",
    ...items,
    "</DL><p>",
    "",
  ].join("\n");
}

/** The links of a bookmarks file; folders are flattened (the list has none). */
export function parseBookmarksHtml(text: string, now = Date.now()): WebBookmark[] {
  const found: WebBookmark[] = [];
  for (const [, attributes, title] of text.matchAll(/<A\s+([^>]*)>([\s\S]*?)<\/A>/gi)) {
    const url = /HREF="([^"]*)"/i.exec(attributes!)?.[1];
    if (!url || !/^https?:\/\//i.test(unescapeHtml(url))) continue;
    const added = Number(/ADD_DATE="(\d+)"/i.exec(attributes!)?.[1]);
    found.push({
      url: unescapeHtml(url),
      title: unescapeHtml(title!.replace(/<[^>]*>/g, "").trim()),
      added: added > 0 ? added * 1000 : now,
    });
  }
  return found;
}

/** `current` and the imported ones that are not in it yet (same address). */
export function mergeBookmarks(current: readonly WebBookmark[], imported: readonly WebBookmark[]): WebBookmark[] {
  const known = new Set(current.map((b) => b.url));
  return [...current, ...imported.filter((b) => !known.has(b.url) && known.add(b.url))];
}
