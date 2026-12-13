/** Folders' sidebar: the places, the bookmarks GTK shares, the drives, and its keyboard. */
import * as React from "react";
import { GlobeIcon, LaptopIcon, StarIcon as LucideStarIcon } from "lucide-react";
import { useGtkBookmarks } from "@/apps/files/use-gtk-bookmarks";
import { APPS_ROOT } from "@/core/apps/app-link";
import {
  WEB_VFS_COMPUTER_URI,
  WEB_VFS_FAVORITES_URI,
  WEB_VFS_HOME,
  WEB_VFS_NETWORK_URI,
  WEB_VFS_RECENTS_URI,
  WEB_VFS_TRASH,
} from "@/core/files/vfs-paths";
import type { DriveInfo } from "@/core/ports/hardware";
import { _ } from "@/core/util/i18n";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";
import { resolveUserDirPath, type XdgUserDir } from "@/core/xdg/xdg-user-dirs";
import type { Piloti } from "@/platform/shared/piloti";
import type { SidebarItem } from "@/ui/components/elements/split-view";
import { ClockIcon, DiscIcon, DownloadIcon, EjectIcon, FileTextIcon, FolderIcon, HomeIcon, ImageIcon, LayoutGridIcon, MonitorIcon, MusicIcon, ServerIcon, Trash2Icon, UsbIcon, VideoIcon, XIcon } from "@/ui/components/ui/symbols";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import { useVfsList } from "@/ui/hooks/use-vfs";

/** Places with no folder to drop in. */
const NO_DROP = new Set<string>([WEB_VFS_FAVORITES_URI, WEB_VFS_RECENTS_URI, WEB_VFS_COMPUTER_URI, WEB_VFS_NETWORK_URI]);

interface XdgPlaceItem {
  id: string;
  label: string;
  path: string;
  icon: React.ReactNode;
}

/** Where the image mounts a VMware host's shared folders. */
const VM_SHARES_PATH = "/mnt/hgfs";

function buildXdgPlaces(): XdgPlaceItem[] {
  return [
  {
    id: "home",
    label: "Home",
    path: WEB_VFS_HOME,
    icon: <HomeIcon className="size-4" />,
  },
  {
    id: "favorites",
    label: "Favorites",
    path: WEB_VFS_FAVORITES_URI,
    icon: <LucideStarIcon className="size-4" />,
  },
  {
    id: "recents",
    label: "Recents",
    path: WEB_VFS_RECENTS_URI,
    icon: <ClockIcon className="size-4" />,
  },
  {
    id: "trash",
    label: "Trash",
    path: WEB_VFS_TRASH,
    icon: <Trash2Icon className="size-4" />,
  },
  {
    id: "applications",
    label: "Applications",
    path: APPS_ROOT,
    icon: <LayoutGridIcon className="size-4" />,
  },
  {
    id: "computer",
    label: "Computer",
    path: WEB_VFS_COMPUTER_URI,
    icon: <LaptopIcon className="size-4" />,
  },
  {
    id: "network",
    label: "Network",
    path: WEB_VFS_NETWORK_URI,
    icon: <GlobeIcon className="size-4" />,
  },
  ];
}

function buildDefaultXdgBookmarks(
  dirPath: (key: "DESKTOP" | "DOCUMENTS" | "DOWNLOAD" | "MUSIC" | "PICTURES" | "VIDEOS") => string,
) {
  const entries = [
    { key: "DESKTOP" as const, label: "Desktop", icon: <MonitorIcon className="size-4" /> },
    { key: "DOCUMENTS" as const, label: "Documents", icon: <FileTextIcon className="size-4" /> },
    { key: "DOWNLOAD" as const, label: "Downloads", icon: <DownloadIcon className="size-4" /> },
    { key: "MUSIC" as const, label: "Music", icon: <MusicIcon className="size-4" /> },
    { key: "PICTURES" as const, label: "Pictures", icon: <ImageIcon className="size-4" /> },
    { key: "VIDEOS" as const, label: "Videos", icon: <VideoIcon className="size-4" /> },
  ];
  return entries
    .map((e) => ({ ...e, path: dirPath(e.key) }))
    .filter((e) => e.path !== WEB_VFS_HOME)
    .sort((a, b) => _(a.label).localeCompare(_(b.label)));
}

export function useFilesSidebar(options: {
  piloti: Piloti;
  realFilesystem: boolean;
  xdgUserDirs: XdgUserDir[];
  drives: readonly DriveInfo[];
  openDrive: (drive: DriveInfo) => void;
  ejectDrive: (drive: DriveInfo) => void;
  currentPath: string;
  go: (path: string) => void;
  contentRef: React.RefObject<HTMLElement | null>;
}) {
  const { piloti, realFilesystem, xdgUserDirs, drives, openDrive, ejectDrive, currentPath, go, contentRef } = options;
  const sidebarRef = React.useRef<HTMLElement | null>(null);
  const xdgPlaces = React.useMemo(() => buildXdgPlaces(), []);
  const defaultXdgBookmarks = React.useMemo(
    () =>
      buildDefaultXdgBookmarks((key) =>
        !realFilesystem
          ? resolveUserDirPath(key, [], WEB_VFS_HOME)
          : resolveUserDirPath(key, xdgUserDirs, WEB_VFS_HOME),
      ),
    [realFilesystem, xdgUserDirs],
  );
  const xdgIconByPath = React.useMemo(
    () => new Map(defaultXdgBookmarks.map((b) => [b.path, b.icon])),
    [defaultXdgBookmarks],
  );

  // Sidebar bookmarks: the same GTK file Nautilus and file choosers use.
  const { bookmarks, bookmarkedPaths, toggleBookmark, addBookmark, moveBookmark } =
    useGtkBookmarks(
      piloti,
      realFilesystem,
      defaultXdgBookmarks.map((b) => ({ path: b.path, label: b.label })),
    );

  React.useEffect(() => {
    const onBookmarkDrop = (detail: ShellEventMap["piloti:sidebar-bookmark-drop"]) => {
      if (!detail?.paths?.length) return;
      for (const p of detail.paths) {
        addBookmark(p);
      }
    };
    return onShellEvent("piloti:sidebar-bookmark-drop", onBookmarkDrop);
  }, [addBookmark]);

  // Listed only when the host shares something.
  const hasVmShares = Boolean(useVfsList(realFilesystem ? VM_SHARES_PATH : null).data?.length);

  const placesList = React.useMemo<XdgPlaceItem[]>(
    () => {
      const base = [
        ...xdgPlaces,
        ...bookmarks.map((b) => ({
          id: `bookmark:${b.path}`,
          label: b.label ?? (b.path.slice(b.path.lastIndexOf("/") + 1) || "/"),
          path: b.path,
          icon: xdgIconByPath.get(b.path) ?? <FolderIcon className="size-4" />,
        })),
      ];
      return [
        ...base,
        ...(hasVmShares
          ? [{ id: "vm-shares", label: "Shared Folders", path: VM_SHARES_PATH, icon: <ServerIcon className="size-4" /> }]
          : []),
        // Not mounted yet: its id stands for the path until it is.
        ...drives.map((drive) => ({
          id: `drive:${drive.id}`,
          label: drive.label,
          path: drive.mountPath ?? drive.id,
          icon: drive.kind === "optical" ? <DiscIcon className="size-4" /> : <UsbIcon className="size-4" />,
        })),
      ];
    },
    [drives, xdgPlaces, bookmarks, xdgIconByPath, hasVmShares]
  );

  const activePlace = placesList.find((p) => p.path === currentPath);
  // Only the folder itself lights up its sidebar row, not its subfolders.
  const activeSidebarPath = activePlace?.path ?? "";
  const {
    onSidebarKeyDown,
    onSidebarKeyUp,
    onContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: placesList.map((p) => p.path),
    activeId: activeSidebarPath,
    onActivate: (path) => {
      const drive = drives.find((d) => d.id === path);
      if (drive) return openDrive(drive);
      go(path);
    },
    sidebarRef,
    contentRef,
  });

  const sidebarItems = React.useMemo<SidebarItem[]>(
    () =>
      placesList.map((place) => {
        const drive = drives.find((d) => `drive:${d.id}` === place.id);
        return {
          id: place.path,
          label: drive ? place.label : _(place.label),
          icon: place.icon,
          selected: activeSidebarPath === place.path,
          dropPath:
            NO_DROP.has(place.path) ||
            (drive && !drive.mountPath)
              ? undefined
              : place.path,
          separatorAfter: place.id === "network" && bookmarks.length > 0,
          pinnedBottom: Boolean(drive) || place.id === "vm-shares",
          bookmarkPath: place.id.startsWith("bookmark:") ? place.path : undefined,
          onBookmarkReorder: place.id.startsWith("bookmark:") ? moveBookmark : undefined,
          trailingAction: place.id.startsWith("bookmark:")
            ? {
                icon: <XIcon className="size-3.5" />,
                label: _("Remove from Bookmarks"),
                onClick: () => toggleBookmark(place.path),
              }
            : drive
            ? {
                icon: <EjectIcon className="size-3.5" />,
                label: _("Eject"),
                onClick: () => ejectDrive(drive),
              }
            : undefined,
          onClick: () => {
            if (drive) return openDrive(drive);
            go(place.path);
          },
        };
      }),
    [activeSidebarPath, placesList, bookmarks.length, toggleBookmark, moveBookmark, drives, openDrive, ejectDrive, go]
  );

  return {
    sidebarRef,
    sidebarItems,
    /** The name of the place shown, when it is one of the sidebar's. */
    placeLabel: activePlace?.label,
    bookmarkedPaths,
    toggleBookmark,
    onSidebarKeyDown,
    onSidebarKeyUp,
    onContentKeyDown,
  };
}
