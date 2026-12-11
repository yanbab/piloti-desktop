/** What the Browser's own pages need from the shell that shows them. */
import type { Download } from "@domicile-desktop/sdk/desktop/downloads";
import type { BrowserHistoryEntry, WebBookmark } from "@/core/address/web-history";

export interface BrowserPagesHost {
  /** Goes to an address, or searches the web for text, in this tab. */
  go(urlOrText: string): void;
  /** Opens an address in another tab. */
  goNewTab(url: string): void;
  history: readonly BrowserHistoryEntry[];
  removeHistoryEntry(url: string): void;
  /** Forgets the pages visited since then (ms since epoch); `0` forgets all. */
  clearHistorySince(since: number): void;
  bookmarks: readonly WebBookmark[];
  removeBookmark(url: string): void;
  /** Adds bookmarks that are not there yet. */
  addBookmarks(bookmarks: readonly WebBookmark[]): void;
  /** Downloads in progress and done (a real system only). */
  downloads: readonly Download[];
  /** Whether the engine reports downloads. */
  hasDownloads: boolean;
  openFile(path: string): void;
  showInFolder(path: string): void;
  /** Where Downloads' folder is, for the bookmarks file. */
  downloadsFolder: string;
}
