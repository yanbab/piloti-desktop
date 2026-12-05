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
export function useGtkBookmarks(
  piloti: Piloti,
  realFilesystem: boolean,
  defaultBookmarks: readonly GtkBookmark[] = [],
) {
  const bookmarksFile = `${WEB_VFS_HOME}/${GTK_BOOKMARKS_RELATIVE_PATH}`;
  const bookmarksText = useVfsText(bookmarksFile).data;
  const bookmarks = React.useMemo(() => {
    if (bookmarksText === undefined || bookmarksText === null) {
      return [...defaultBookmarks];
    }
    return parseGtkBookmarks(bookmarksText);
  }, [bookmarksText, defaultBookmarks]);
  const queryClient = useQueryClient();

  const saveBookmarks = React.useCallback(
    async (next: GtkBookmark[]) => {
      // Keep a trailing newline even when empty so an intentionally cleared file
      // stays empty instead of re-seeding defaults (`bookmarksText === null`).
      const text = next.length > 0 ? serializeGtkBookmarks(next) : "\n";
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

  const addBookmark = React.useCallback(
    (path: string, atIndex?: number) => {
      const next = addGtkBookmark(bookmarks, path);
      if (atIndex === undefined || atIndex < 0 || atIndex >= next.length) {
        void saveBookmarks(next);
        return;
      }
      const moved = next.find((b) => b.path === path);
      if (!moved) return;
      const without = next.filter((b) => b.path !== path);
      without.splice(Math.min(atIndex, without.length), 0, moved);
      void saveBookmarks(without);
    },
    [bookmarks, saveBookmarks],
  );

  const moveBookmark = React.useCallback(
    (path: string, toIndex: number) => {
      const idx = bookmarks.findIndex((b) => b.path === path);
      if (idx < 0) return;
      const copy = [...bookmarks];
      const [item] = copy.splice(idx, 1);
      if (!item) return;
      const clamped = Math.max(0, Math.min(toIndex, copy.length));
      copy.splice(clamped, 0, item);
      void saveBookmarks(copy);
    },
    [bookmarks, saveBookmarks],
  );

  return { bookmarks, bookmarkedPaths, toggleBookmark, addBookmark, moveBookmark };
}
