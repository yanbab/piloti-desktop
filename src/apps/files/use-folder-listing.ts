/** What the window's location lists: a real folder (a VFS query) or one built from everywhere. */
import * as React from "react";
import { NO_ENTRIES } from "@/apps/files/files-constants";
import { isVirtualLocation, locationKind } from "@/core/files/folder-location";
import { WEB_VFS_NETWORK_URI, type WebVfsEntry } from "@/core/files/vfs-paths";
import { demoFiles } from "@/core/ports/demo-files";
import type { DriveInfo } from "@/core/ports/hardware";
import { _ } from "@/core/util/i18n";
import { subscribeEmblems } from "@/platform/shared/emblems";
import {
  listFsComputerEntries,
  listFsFavoriteEntries,
  listFsNetworkEntries,
  listFsRecentEntries,
  RECENTLY_USED_XBEL_PATH,
} from "@/platform/shared/fs-bridge";
import { onFileUndoApplied } from "@/platform/shared/fs-undo";
import type { Piloti } from "@/platform/shared/piloti";
import { vfsKeys } from "@/platform/shared/vfs-query";
import type { FilesNotify } from "@/ui/components/files-host";
import { useVfsList, useVfsRefresh, useVfsStat, useVfsWatch } from "@/ui/hooks/use-vfs";

export function useFolderListing(options: {
  currentPath: string;
  piloti: Piloti;
  realFilesystem: boolean;
  templatesDir: string;
  drives: readonly DriveInfo[];
  notify: FilesNotify;
}) {
  const { currentPath, piloti, realFilesystem, templatesDir, drives, notify } = options;
  const kind = locationKind(currentPath);
  // Favorites, Recents and Apps are built from everywhere; real folders are
  // VFS queries, refreshed by their watch.
  const isVirtual = isVirtualLocation(kind);
  const [virtualEntries, setVirtualEntries] = React.useState<WebVfsEntry[]>([]);
  // A server or the network takes a while to list: say so instead of "empty".
  const [listing, setListing] = React.useState(false);
  const folder = useVfsList(isVirtual ? null : currentPath);
  // A folder that is not there lists as empty: look before saying so.
  const listsNothing = kind === "folder" && folder.data?.length === 0;
  const isMissing = useVfsStat(listsNothing ? currentPath : null).data === null && listsNothing;
  const refreshVfs = useVfsRefresh();

  const asked = React.useRef(0);
  const reload = React.useCallback(() => {
    refreshVfs(vfsKeys.templates(templatesDir));
    // A slow listing (a server) must not replace the one asked after it.
    const turn = ++asked.current;
    const show = (entries: WebVfsEntry[]) => {
      if (turn !== asked.current) return;
      setVirtualEntries(entries);
      setListing(false);
    };
    setListing(kind === "network");
    switch (kind) {
      case "apps":
        setVirtualEntries([]);
        setListing(false);
        return;
      case "network":
        void listFsNetworkEntries(piloti, currentPath, () =>
          notify({
            appName: _("Folders"),
            summary:
              currentPath === WEB_VFS_NETWORK_URI ? _("Network is not available") : _("Could not list %s", currentPath),
            body:
              currentPath === WEB_VFS_NETWORK_URI
                ? _("Install gvfs and gvfs-backends to browse the network.")
                : _("Check that the server is reachable and that you are logged in."),
          }),
        ).then(show);
        return;
      case "computer":
        void listFsComputerEntries(piloti).then(show);
        return;
      case "favorites":
        if (!realFilesystem) setVirtualEntries(demoFiles().favorites());
        void listFsFavoriteEntries(piloti).then(show);
        return;
      case "recents":
        if (!realFilesystem) setVirtualEntries(demoFiles().recents());
        void listFsRecentEntries(piloti).then(show);
        return;
      default:
        refreshVfs(vfsKeys.list(currentPath));
    }
  }, [kind, currentPath, piloti, realFilesystem, refreshVfs, templatesDir, notify]);

  // A volume mounted or ejected changes what `computer://` lists.
  React.useEffect(() => {
    if (kind === "computer") reload();
  }, [kind, drives, reload]);
  // Recents also lists what other programs opened.
  useVfsWatch(kind === "recents" ? RECENTLY_USED_XBEL_PATH : null, reload);
  React.useEffect(() => onFileUndoApplied(reload), [reload]);

  React.useEffect(() => {
    // Virtual views depend on emblems/access counts anywhere, so they listen to
    // everything. Real folders and templates are watched by their queries.
    if (!isVirtual) return;
    reload();
    const stopEmblems = subscribeEmblems(() => reload());
    // The demo's access counts and recents are on any of its files.
    const stopDemo = demoFiles().watchAll(reload);
    return () => {
      stopEmblems();
      stopDemo();
    };
  }, [isVirtual, reload]);

  return {
    entries: isVirtual ? virtualEntries : (folder.data ?? NO_ENTRIES),
    error: isVirtual ? null : folder.error,
    isReading: isVirtual ? listing : folder.data === undefined,
    isMissing,
    reload,
  };
}
