/** The shell's side of the Browser's own pages: the data they show and what their buttons do. */
import * as React from "react";
import { DownloadState, type Download } from "@domicile-desktop/sdk/desktop/downloads";
import type { BrowserPagesHost } from "@/apps/browser-pages/host";
import {
  browserHistoryVersion,
  clearBrowserHistorySince,
  readBrowserHistory,
  removeBrowserHistoryEntry,
  subscribeBrowserHistory,
} from "@/core/address/web-history";
import { mergeBookmarks } from "@/core/address/bookmarks-html";
import { VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import { VFS_HOME } from "@/core/state/vfs-home";
import { usePiloti } from "@/platform/shared/piloti";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import { readBrowserBookmarks, toggleBrowserBookmark, useBrowserBookmarks } from "@/shell/windows/browser-bookmarks";
import { downloadFolder } from "@/shell/windows/browser-downloads";
import { useDownloads } from "@/shell/windows/BrowserDownloadsMenu";

/** The history, again whenever it changes. */
function useBrowserHistory() {
  React.useSyncExternalStore(subscribeBrowserHistory, browserHistoryVersion, browserHistoryVersion);
  return readBrowserHistory();
}

export function useBrowserPagesHost(go: (urlOrText: string) => void, goNewTab: (url: string) => void): BrowserPagesHost {
  const piloti = usePiloti();
  const { openPath } = useOpenPath();
  const history = useBrowserHistory();
  const bookmarks = useBrowserBookmarks();
  const downloads = useDownloads();
  return React.useMemo<BrowserPagesHost>(
    () => ({
      go,
      goNewTab,
      history,
      removeHistoryEntry: removeBrowserHistoryEntry,
      clearHistorySince: clearBrowserHistorySince,
      bookmarks,
      removeBookmark: (url) => {
        toggleBrowserBookmark(url, "");
      },
      addBookmarks: (added) => writeVfsStateJson(VFS_STATE_PATHS.browserBookmarks, mergeBookmarks(readBrowserBookmarks(), added)),
      downloads: downloads.filter((d: Download) => d.state !== DownloadState.InProgress || d.receivedBytes >= 0),
      hasDownloads: piloti.downloads.list !== undefined,
      openFile: (path) => void openPath(path, { kind: "file" }),
      showInFolder: (path) => void openPath(downloadFolder(path), { kind: "directory" }),
      downloadsFolder: `${VFS_HOME}/Downloads`,
    }),
    [go, goNewTab, history, bookmarks, downloads, piloti.downloads, openPath],
  );
}
