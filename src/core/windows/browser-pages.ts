/**
 * The Browser's own pages (`about:newtab`, `about:history`…). The engine holds
 * each as a blank page with a fragment (`about:blank#history`), which gives
 * them Back, Forward and Reload for free; the shell draws the page over it
 * (`apps/browser-pages/`) and shows the address people know.
 */
export const BROWSER_PAGES = [
  "newtab",
  "history",
  "bookmarks",
  "downloads",
  "settings",
  "extensions",
  "version",
  "license",
] as const;

export type BrowserPageId = (typeof BROWSER_PAGES)[number];

/** Other names of a page: `about:home` is the new tab page. */
const ALIASES: Readonly<Record<string, BrowserPageId>> = { home: "newtab" };

/** The page's name in the tab bar. */
export const BROWSER_PAGE_TITLES: Readonly<Record<BrowserPageId, string>> = {
  newtab: "New Tab",
  history: "History",
  bookmarks: "Bookmarks",
  downloads: "Downloads",
  settings: "Browser Settings",
  extensions: "Extensions",
  version: "About Piloti",
  license: "License",
};

/** What the engine loads for a page. */
export const browserPageUrl = (page: BrowserPageId): string => `about:blank#${page}`;

/** The page an address stands for: `about:history` typed, or `about:blank#history` held by the engine. */
export function browserPageOf(url: string | undefined): BrowserPageId | null {
  const name = /^about:(?:blank#)?([a-z]+)\/?$/i.exec(url?.trim() ?? "")?.[1]?.toLowerCase();
  if (!name) return null;
  const page = ALIASES[name] ?? name;
  return (BROWSER_PAGES as readonly string[]).includes(page) ? (page as BrowserPageId) : null;
}

/** The address bar's text: `about:history` for a page, the address itself otherwise. */
export function shownAddress(url: string): string {
  const page = browserPageOf(url);
  return page ? `about:${page}` : url;
}
