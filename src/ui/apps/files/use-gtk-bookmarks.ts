import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { hostFiles } from "@/core/files/host-files";
import { WEB_VFS_HOME } from "@/core/files/vfs-paths";
import {
  addGtkBookmark,
  GTK_BOOKMARKS_RELATIVE_PATH,
  parseGtkBookmarks,
  removeGtkBookmark,
  serializeGtkBookmarks,
  type GtkBookmark,
} from "@/core/xdg/xdg-bookmarks";
import { writeFsTextFile } from "@/platform/shared/fs-bridge";
import type { Piloti } from "@/platform/shared/piloti";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { useVfsText } from "@/ui/hooks/use-vfs";

/** Reads, saves, and toggles GTK sidebar bookmarks (`~/.config/gtk-3.0/bookmarks`). */
export function useGtkBookmarks(piloti: Piloti, realFilesystem: boolean) {
  const bookmarksFile = `${WEB_VFS_HOME}/${GTK_BOOKMARKS_RELATIVE_PATH}`;
  const bookmarksText = useVfsText(bookmarksFile).data;
  const bookmarks = React.useMemo(
    () => parseGtkBookmarks(bookmarksText ?? ""),
    [bookmarksText],
  );
  const queryClient = useQueryClient();

  const saveBookmarks = React.useCallback(
    async (next: GtkBookmark[]) => {
      const text = serializeGtkBookmarks(next);
      // Shown at once; the watch confirms once the file is written.
      queryClient.setQueryData(vfsKeys.text(bookmarksFile), text);
      if (realFilesystem) await hostFiles(piloti).createDir(".config/gtk-3.0").catch(() => undefined);
      void writeFsTextFile(piloti, bookmarksFile, text);
    },
    [bookmarksFile, piloti, queryClient, realFilesystem],
  );

  const bookmarkedPaths = React.useMemo(
    () => new Set(bookmarks.map((b) => b.path)),
    [bookmarks],
  );

  const toggleBookmark = React.useCallback(
    (path: string) =>
      void saveBookmarks(
        bookmarkedPaths.has(path) ? removeGtkBookmark(bookmarks, path) : addGtkBookmark(bookmarks, path),
      ),
    [bookmarkedPaths, bookmarks, saveBookmarks],
  );

  return { bookmarks, bookmarkedPaths, toggleBookmark };
}

