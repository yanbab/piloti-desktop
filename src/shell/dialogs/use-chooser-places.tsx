import * as React from "react";
import { useGtkBookmarks } from "@/apps/files/use-gtk-bookmarks";
import { _ } from "@/core/util/i18n";
import { buildChooserPlaces, type ChooserPlace } from "@/core/files/chooser-places";
import { resolveUserDirPath } from "@/core/xdg/xdg-user-dirs";
import { usePiloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useDrives } from "@/ui/hooks/use-drives";
import { useApps } from "@/ui/context/DesktopStateContext";

const USER_DIRS = [
  { key: "DESKTOP", label: "Desktop" },
  { key: "DOCUMENTS", label: "Documents" },
  { key: "DOWNLOAD", label: "Downloads" },
  { key: "MUSIC", label: "Music" },
  { key: "PICTURES", label: "Pictures" },
  { key: "VIDEOS", label: "Videos" },
] as const;

/**
 * The places a file chooser lists: the same ones as Folders' sidebar (Home, the
 * GTK bookmarks file, the removable drives), not a fixed list.
 */
export function useChooserPlaces(home: string): {
  places: ChooserPlace[];
  /** The folder to show for a place: a drive is mounted first. */
  resolve: (place: ChooserPlace) => Promise<string | null>;
} {
  const piloti = usePiloti();
  const { realFilesystem } = useCapabilities();
  const { xdgUserDirs } = useApps();
  const { drives, mount } = useDrives(
    React.useCallback((n) => console.warn(`[Piloti] ${n.summary}: ${n.body}`), []),
  );
  const defaults = React.useMemo(
    () =>
      USER_DIRS.map((d) => ({
        path: resolveUserDirPath(d.key, realFilesystem ? xdgUserDirs : [], home),
        label: _(d.label),
      })).filter((d) => d.path !== home),
    [home, realFilesystem, xdgUserDirs],
  );
  const { bookmarks } = useGtkBookmarks(piloti, realFilesystem, defaults);
  const places = React.useMemo(
    () =>
      buildChooserPlaces({
        home,
        homeLabel: _("Home"),
        bookmarks,
        drives: drives.map((d) => ({ id: d.id, label: d.label, mountPath: d.mountPath })),
      }),
    [home, bookmarks, drives],
  );
  const resolve = React.useCallback(
    async (place: ChooserPlace) => {
      if (place.driveId === undefined) return place.path;
      const drive = drives.find((d) => d.id === place.driveId);
      return drive ? mount(drive) : null;
    },
    [drives, mount],
  );
  return { places, resolve };
}
