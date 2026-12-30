import type { BrowserPageId } from "@/core/windows/browser-pages";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import { NewTabPage } from "@/apps/browser-pages/NewTabPage";
import { HistoryPage } from "@/apps/browser-pages/HistoryPage";
import { BookmarksPage } from "@/apps/browser-pages/BookmarksPage";
import { DownloadsPage } from "@/apps/browser-pages/DownloadsPage";
import { SettingsPage } from "@/apps/browser-pages/SettingsPage";
import { ExtensionsPage } from "@/apps/browser-pages/ExtensionsPage";
import { VersionPage, LicensePage } from "@/apps/browser-pages/AboutPages";

/** The Browser's own page for `page` (`about:history`…), drawn over a blank tab. */
export function BrowserPageView({ page, host }: { page: BrowserPageId; host: BrowserPagesHost }) {
  switch (page) {
    case "newtab":
      return <NewTabPage host={host} />;
    case "history":
      return <HistoryPage host={host} />;
    case "bookmarks":
      return <BookmarksPage host={host} />;
    case "downloads":
      return <DownloadsPage host={host} />;
    case "settings":
      return <SettingsPage host={host} />;
    case "extensions":
      return <ExtensionsPage />;
    case "version":
      return <VersionPage />;
    case "license":
      return <LicensePage />;
  }
}
