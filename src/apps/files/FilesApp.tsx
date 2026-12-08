import { APPS_ROOT, appIdKey, parseAppsLocation, uninstallLink } from "@/core/apps/app-link";
import { createInstalledApps } from "@/core/apps/installed-apps";
import {
  flatpakIdOf,
  isBuiltinDuplicate,
  isHiddenByDefault,
  isUtilityEntry,
  overrideDesktopText,
} from "@/core/apps/apps-visibility";
import type { XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";
import { readFsTextFile, writeFsTextFile } from "@/platform/shared/fs-bridge";
import { ensureXdgApplicationsDir } from "@/platform/shared/web-apps-store";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import { ThumbnailFrame, useThumbnail } from "@/ui/hooks/use-thumbnail";
import { infoPaneMemory, useFolderView, type FolderView } from "@/apps/files/folder-view";
import {
  FILES_SETTINGS,
  filesViewMenuItems,
  FOLDER_OPEN_DELAY_MS,
  ICON_ZOOM_LEVELS,
  LIST_ZOOM_LEVELS,
  NO_ENTRIES,
  shownRemote,
  SOUND_SETTINGS,
  topmostPaths,
} from "@/apps/files/files-constants";
import { useGtkBookmarks } from "@/apps/files/use-gtk-bookmarks";
import { nextListViewSort } from "@/ui/components/ui/list-view";
import { FolderTreeView } from "@/ui/components/ui/folder-tree-view";
import { useFolderTree } from "@/ui/hooks/use-folder-tree";
import { topmostItems } from "@/core/files/folder-tree";
import * as React from "react";
import { useVfsList, useVfsQuery, useVfsRefresh, useVfsEntryDates, useVfsFileInfo, useVfsStat, useVfsWatch } from "@/ui/hooks/use-vfs";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePopupSurface } from "@/ui/hooks/popup-layer";
import { createPortal } from "react-dom";
import { usePiloti } from "@/platform/shared/piloti";
import { parentPath } from "@/core/ports/vfs";
import { BriefcaseIcon, GlobeIcon, LaptopIcon, StarIcon as LucideStarIcon, TagIcon } from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { canNavigate, currentNavEntry, navGo, navPush, startNavHistory } from "@/core/address/nav-history";
import { AlertCircleIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, DiscIcon, DownloadIcon, EjectIcon, FileTextIcon, FolderIcon, HomeIcon, ImageIcon, LayoutGridIcon, ListIcon, MonitorIcon, MusicIcon, ServerIcon, Trash2Icon, UsbIcon, VideoIcon, XIcon } from "@/ui/components/ui/symbols";
import { isOnDrive, useDrives } from "@/ui/hooks/use-drives";
import { useArchiveActions } from "@/ui/hooks/use-archive-actions";
import { useTemplatesDirPath } from "@/ui/hooks/use-desktop-dir";
import { useLauncherItems } from "@/ui/hooks/use-launcher-items";
import { NicePathLabel } from "@/ui/components/elements/NicePathLabel";
import {
  InfoPane,
  InfoPaneHeader,
  InfoPaneRow,
  InfoPaneRows,
  InfoPaneSection,
  InfoPaneToggle,
  useInfoPane,
} from "@/ui/components/ui/info-pane";
import {
  formatListColumns,
  LIST_COLUMN_IDS,
  parseListColumns,
  toggleListColumn,
  withLocationColumn,
} from "@/core/files/list-columns";
import { InfoPaneFilePreview } from "@/apps/files/info-previews";
import { InfoPanePermissions } from "@/ui/components/ui/info-pane-permissions";
import {
  readDirAccessFlags,
  type DirEntryAccess,
} from "@/platform/shared/system-commands";
import { formatFileSize } from "@/core/files/file-size";
import { computeFolderSize } from "@/core/files/folder-size";
import { HeaderBar, HeaderButton, HeaderSplitArrow, HeaderSplitButton, HeaderSplitMain } from "@/ui/components/elements/header-bar";
import { AppSplitView, type SidebarItem } from "@/ui/components/elements/split-view";
import { FolderIconView } from "@/ui/components/ui/folder-icon-view";
import { useExternalFileDrop } from "@/ui/hooks/use-external-file-drop";
import { useFolderOps } from "@/ui/hooks/use-folder-ops";
import {
  entryVisual,
  folderEntriesToItems,
} from "@/core/files/folder-items";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import {
  FileItemContextMenu,
  type FileItemContextMenuState,
} from "@/apps/files/FileItemContextMenu";
import { Button } from "@/ui/components/ui/button";
import { Slider } from "@/ui/components/ui/slider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import {
  MENU_ITEM_CLASS,
  MENU_POPUP_CLASS,
  MENU_SEPARATOR_CLASS,
  MENU_SUB_TRIGGER_CLASS,
} from "@/ui/components/ui/menu-styles";
import { useFilesHost } from "@/ui/components/files-host";
import { parseDroppedPaths } from "@/core/files/dropped-paths";
import { WEB_APPS_XDG_DIR, webAppDesktopFileName } from "@/core/xdg/xdg-web-apps";
import { publishWindowMenuState, useWindowMenuState } from "@/platform/shared/app-bridge";
import {
  type AppSymbolName,
  type IconGridItem,
  sortDesktopItems,
} from "@/core/files/desktop-icons";
import { _, getLocale } from "@/core/util/i18n";
import { UndoSnackbar } from "@/ui/components/ui/undo-snackbar";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { FileConflictDialog } from "@/ui/components/ui/file-conflict-dialog";
import { onShellEvent } from "@/core/windows/shell-events";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { APP_CATALOG } from "@/core/data/catalog";
import { AppMenuItems } from "@/ui/components/elements/AppMenuItems";
import { getWebAppFaviconUrl, resolveWebAppTitle } from "@/core/data/web-apps";
import { ThemeFolderIcon } from "@/ui/components/ui/folder-icon";
import {
  DynamicFileIcon,
  registerOpenFolderPath,
  useOpenFolderPaths,
} from "@/ui/components/folder-icons";
import { cn } from "@/core/util/utils";
import { classifyAddressInput, tildePath } from "@/core/address/input";
import { gvfsListing, isRemoteLocation, mountableLocation, type GvfsCredentials } from "@/core/files/gvfs-locations";
import { CredentialsDialog } from "@/ui/components/ui/credentials-dialog";
import { pathSuggestions } from "@/core/address/path-suggestions";
import { AddressBar } from "@/ui/components/address-bar/AddressBar";
import { useAddressField } from "@/ui/components/address-bar/use-address-field";
import { EmblemBadges } from "@/ui/components/elements/emblem-badges";
import { EMBLEM_META, getEmblems, subscribeEmblems, toggleEmblem, type EmblemId } from "@/platform/shared/emblems";
import { demoFiles } from "@/core/ports/demo-files";
import { getVfsClipboard, setVfsClipboard, subscribeVfsClipboard } from "@/core/files/vfs-clipboard";
import { isImageVfsFile, isZipVfsFile } from "@/core/files/vfs-media";
import { normalizeVfsPath, WEB_VFS_HOME, WEB_VFS_TRASH, type WebVfsEntry, WEB_VFS_FAVORITES_URI, WEB_VFS_RECENTS_URI, WEB_VFS_COMPUTER_URI, WEB_VFS_NETWORK_URI } from "@/core/files/vfs-paths";
import {
  createFsFileFromTemplate,
  createFsFolder,
  createFsTextFile,
  emptyFsTrash,
  listFsComputerEntries,
  listFsNetworkEntries,
  mountFsLocation,
  mountFsComputerEntry,
  listFsFavoriteEntries,
  listFsRecentEntries,
  RECENTLY_USED_XBEL_PATH,
  listFsTemplates,
  moveFsEntry,
  recordFsRecentFile,
  renameFsEntry,
  restoreFsEntry,
  subscribeFsErrors,
  trashFsEntry,
} from "@/platform/shared/fs-bridge";
import {
  onFileUndoApplied,
  recordCreated,
  redoFileOperation,
  restoreWithUndo,
  undoFileOperation,
  useFileUndoState,
} from "@/platform/shared/fs-undo";
import { playSoundThemeEvent } from "@/core/system/sound-effects";
import { inferMimeType } from "@/core/xdg/xdg-mimeapps";
import { resolveUserDirPath } from "@/core/xdg/xdg-user-dirs";

interface XdgPlaceItem {
  id: string;
  label: string;
  path: string;
  icon: React.ReactNode;
}

const WEB_VFS_APPS_URI = APPS_ROOT;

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
    path: WEB_VFS_APPS_URI,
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

const lastFsErrorNotified = { key: "", time: 0 };

function EmptyTrashButton({
  disabled,
  onRequestEmpty,
}: {
  disabled: boolean;
  onRequestEmpty: () => void;
}) {
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={disabled}
      onClick={onRequestEmpty}
    >
      {_("Empty Trash")}
    </Button>
  );
}

/** A `.desktop` file's path; some are listed relative to the home folder. */
const inHome = (path: string | undefined): string | undefined =>
  path && (path.startsWith("/") ? path : `${WEB_VFS_HOME}/${path}`);

export function FilesApp({
  initialPath,
  windowId,
}: {
  initialPath?: string;
  windowId?: string;
}) {
  const piloti = usePiloti();
  const host = useFilesHost();
  const settings = host.useDesktopSettings(FILES_SETTINGS);
  const sound = host.useDesktopSettings(SOUND_SETTINGS);
  const { realFilesystem } = useCapabilities();
  const { installedXdgApps, getAppIconUrl, ensureWaylandIcons, xdgUserDirs } = host.useApps();
  const { windows, focusedWindowId } = host.useWindows();
  const { launchApp, launchXdgApp, openWebUrl, notify } = host.useActions();
  const { drives, mount: mountDrive, eject: ejectDrive } = useDrives(notify);
  const { openPath, openPathWith } = host.useOpenPath();

  const viewMenuState = useWindowMenuState(windowId ?? null);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const sidebarRef = React.useRef<HTMLElement | null>(null);
  const mainViewRef = React.useRef<HTMLDivElement | null>(null);
  const openFolderPaths = useOpenFolderPaths();

  const [currentPath, setCurrentPath] = React.useState<string>(() => {
    if (initialPath?.startsWith("reveal:")) {
      return parentPath(normalizeVfsPath(initialPath.slice("reveal:".length)));
    }
    if (parseAppsLocation(initialPath)) return WEB_VFS_APPS_URI;
    return initialPath ? normalizeVfsPath(initialPath) : WEB_VFS_HOME;
  });
  // The app an `apps://<id>` location asks to have selected, until it is listed.
  // Entries a user hid (`NoDisplay=true`), loaded when hidden items are shown,
  // and the hide/show changes made here (desktop id → hidden) until the shell re-lists.
  const [hiddenApps, setHiddenApps] = React.useState<XdgDesktopEntry[]>([]);
  const [appHiddenOverrides, setAppHiddenOverrides] = React.useState<Record<string, boolean>>({});
  const [wantedApp, setWantedApp] = React.useState<string | null>(() => parseAppsLocation(initialPath)?.id ?? null);

  React.useEffect(() => {
    return registerOpenFolderPath(currentPath);
  }, [currentPath]);

  // The location field: a path (`~` for home) with its subfolders suggested
  // as it is typed; Tab completes. An address opens the browser; other text
  // filters the folder.
  // A remote location being mounted that asked for a login.
  const [loginFor, setLoginFor] = React.useState<{ uri: string; name: string; fields: readonly ("user" | "domain" | "password")[]; rejected?: boolean } | null>(null);
  // The address a mounted location was opened with, shown instead of its gvfs-fuse folder.
  const [remoteShown, setRemoteShown] = React.useState<{ uri: string; path: string } | null>(null);
  const mountLocation = React.useCallback(
    (uri: string, name: string, credentials?: GvfsCredentials) => {
      void mountFsLocation(piloti, uri, credentials).then((result) => {
        if (result.status === "mounted") {
          setLoginFor(null);
          setRemoteShown({ uri, path: result.path });
          setCurrentPath(result.path);
          setSelectedIds([]);
        } else if (result.status === "listing") {
          // A server with shares and no folder: Folders lists them itself.
          setLoginFor(null);
          setRemoteShown(null);
          setCurrentPath(uri);
          setSelectedIds([]);
        } else if (result.status === "auth") {
          setLoginFor({ uri, name, fields: result.fields, rejected: result.rejected });
        } else {
          setLoginFor(null);
          notify({ appName: _("Folders"), summary: _("Could not open %s", name), body: result.message });
        }
      });
    },
    [piloti, notify],
  );

  const locationField = useAddressField({
    value: shownRemote(remoteShown, currentPath) ?? tildePath(currentPath, WEB_VFS_HOME),
    suggest: (draft, untouched) =>
      untouched ? [] : pathSuggestions(draft, piloti.vfs, WEB_VFS_HOME),
    // Enter goes to what is typed (`/` stays `/`); Tab or Right completes.
    enterCompletes: false,
    onSubmit: ({ suggestion, text }) => {
      const raw = text.trim();
      if (suggestion?.target.kind === "path") {
        setCurrentPath(suggestion.target.path);
        setSelectedIds([]);
        return;
      }
      const listing = gvfsListing(raw);
      if (listing) {
        setCurrentPath(listing === "network://" ? WEB_VFS_NETWORK_URI : WEB_VFS_COMPUTER_URI);
        setSelectedIds([]);
        return;
      }
      const remote = mountableLocation(raw);
      if (remote) {
        // No server named (`smb://`): what is around, in Network.
        if (/^[^:]+:\/\/$/.test(remote) && /^(smb|sftp|ftp|dav|nfs|afp)/.test(remote)) {
          setCurrentPath(WEB_VFS_NETWORK_URI);
          setSelectedIds([]);
          return;
        }
        mountLocation(remote, remote);
        return;
      }
      const appsLocation = parseAppsLocation(raw);
      if (appsLocation) {
        setCurrentPath(WEB_VFS_APPS_URI);
        setWantedApp(appsLocation.id);
        setSelectedIds([]);
        return;
      }
      const input = classifyAddressInput(raw, WEB_VFS_HOME);
      if (input.kind === "path") {
        void piloti.vfs.stat(input.path).catch(() => null).then((stat) => {
          if (stat?.kind !== "directory") return;
          setCurrentPath(input.path);
          setSelectedIds([]);
        });
      } else if (input.kind === "url") {
        // An address opens in the Browser.
        openWebUrl(input.url);
      } else if (input.kind === "text") {
        setSearchOpen(true);
        setSearchQuery(input.text);
      }
    },
  });
  // A filter typed in the address bar is for the folder it was typed in.
  React.useEffect(() => {
    setSearchOpen(false);
    setSearchQuery("");
  }, [currentPath]);
  const editingLocation = locationField.editing;
  const locationInput = locationField.input;
  const { open: openLocation, close: closeLocation } = locationField;
  const setEditingLocation = React.useCallback(
    (editing: boolean) => {
      if (editing) {
        setSearchOpen(false);
        setSearchQuery("");
        openLocation();
      } else {
        closeLocation();
      }
    },
    [openLocation, closeLocation]
  );

  const infoPane = useInfoPane("files-info", infoPaneMemory);
  const { open: infoPaneOpen, setOpen: setInfoPaneOpen } = infoPane;
  // Favorites, Recents and Apps are built from everywhere; real folders are
  // VFS queries, refreshed by their watch.
  const isVirtualListing =
    currentPath === WEB_VFS_FAVORITES_URI ||
    currentPath === WEB_VFS_RECENTS_URI ||
    currentPath === WEB_VFS_COMPUTER_URI ||
    currentPath === WEB_VFS_NETWORK_URI ||
    isRemoteLocation(currentPath) ||
    currentPath === WEB_VFS_APPS_URI;
  // Opened on a folder: spatial, each folder keeps its view (see `folder-view.ts`).
  const {
    view: viewMode,
    sortBy,
    sortDir,
    gridZoom: gridZoomIndex,
    listZoom: listZoomIndex,
    showHidden,
    listColumns: listColumnsRaw,
    set: setFolderView,
  } = useFolderView(initialPath && !isVirtualListing ? currentPath : null);
  type Update<K extends keyof FolderView> = React.SetStateAction<FolderView[K]>;
  const { setViewMode, setSortBy, setSortDir, setGridZoomIndex, setListZoomIndex, setShowHidden, setListColumns } =
    React.useMemo(
      () => ({
        setViewMode: (v: Update<"view">) => setFolderView("view", v),
        setSortBy: (v: Update<"sortBy">) => setFolderView("sortBy", v),
        setSortDir: (v: Update<"sortDir">) => setFolderView("sortDir", v),
        setGridZoomIndex: (v: Update<"gridZoom">) => setFolderView("gridZoom", v),
        setListZoomIndex: (v: Update<"listZoom">) => setFolderView("listZoom", v),
        setShowHidden: (v: Update<"showHidden">) => setFolderView("showHidden", v),
        setListColumns: (v: Update<"listColumns">) => setFolderView("listColumns", v),
      }),
      [setFolderView],
    );
  const listColumns = React.useMemo(() => parseListColumns(listColumnsRaw), [listColumnsRaw]);
  const [virtualEntries, setVirtualEntries] = React.useState<WebVfsEntry[]>([]);
  const folderQuery = useVfsList(isVirtualListing ? null : currentPath);
  const folderListing = folderQuery.data;
  const folderError = folderQuery.error;
  // Opened and created dates cost a process: read them only while a column shows them.
  const wantsDates =
    viewMode === "list" && (listColumns.includes("opened") || listColumns.includes("created"));
  const entryDates = useVfsEntryDates(wantsDates && !isVirtualListing ? currentPath : null).data;
  const vfsEntries = isVirtualListing ? virtualEntries : (folderListing ?? NO_ENTRIES);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
    const [itemMenu, setItemMenu] =
    React.useState<FileItemContextMenuState | null>(null);
  const [bgMenu, setBgMenu] = React.useState<{ x: number; y: number } | null>(
    null
  );
  const [bgNewSubOpen, setBgNewSubOpen] = React.useState(false);
  const [columnsMenu, setColumnsMenu] = React.useState<{ x: number; y: number } | null>(null);
  usePopupSurface(Boolean(columnsMenu), () => setColumnsMenu(null));
  usePopupSurface(Boolean(bgMenu), () => setBgMenu(null));
  const templatesDir = useTemplatesDirPath(xdgUserDirs);
  // Listed when the background menu opens, not with every folder (and watched only while it is open).
  const templates =
    useVfsQuery(vfsKeys.templates(templatesDir), bgMenu ? templatesDir : null, () =>
      listFsTemplates(piloti, templatesDir),
    ).data ?? NO_ENTRIES;
  const refreshVfs = useVfsRefresh();

  React.useEffect(() => {
    if (!bgMenu) setBgNewSubOpen(false);
  }, [bgMenu]);

  const [clipboard, setLocalClipboard] = React.useState(() =>
    getVfsClipboard()
  );
  React.useEffect(() => {
    return subscribeVfsClipboard(() => {
      setLocalClipboard(getVfsClipboard());
    });
  }, []);

  const isTrashView = currentPath === WEB_VFS_TRASH;
  const isFavoritesView = currentPath === WEB_VFS_FAVORITES_URI;
  const isRecentsView = currentPath === WEB_VFS_RECENTS_URI;
  const isAppsView = currentPath === WEB_VFS_APPS_URI;
  const isComputerView = currentPath === WEB_VFS_COMPUTER_URI;
  // Network, and what a remote server lists (an smb server's shares).
  const isNetworkView = currentPath === WEB_VFS_NETWORK_URI || isRemoteLocation(currentPath);
  const isVirtualView = isFavoritesView || isRecentsView || isAppsView || isComputerView || isNetworkView;
  React.useEffect(() => {
    if (!settings.debugMode && viewMode === "desktop") setViewMode("grid");
  }, [settings.debugMode, viewMode, setViewMode]);
  // "As Desktop" places icons as the desktop does, whatever the sort order.
  const isDesktopView = viewMode === "desktop" && !isVirtualView && !isTrashView;
  const arrangement = isDesktopView
    ? "desktop"
    : sortBy === "manual" && viewMode === "grid" && !isAppsView
      ? "manual"
      : "flow";

  const openFilePaths = React.useMemo(() => {
    const set = new Set<string>();
    for (const w of windows) {
      if (w.payload && w.payload.startsWith("/")) {
        set.add(w.payload.replace(/\/+$/, "") || "/");
      }
      if (w.appId.startsWith("file:")) {
        set.add(w.appId.slice("file:".length).replace(/\/+$/, "") || "/");
      }
    }
    return set;
  }, [windows]);

  const reloadDir = React.useCallback(() => {
    refreshVfs(vfsKeys.templates(templatesDir));
    if (currentPath === WEB_VFS_APPS_URI) {
      setVirtualEntries([]);
      return;
    }
    if (currentPath === WEB_VFS_NETWORK_URI || isRemoteLocation(currentPath)) {
      const where = currentPath;
      void listFsNetworkEntries(piloti, where, () =>
        notify({
          appName: _("Folders"),
          summary: where === WEB_VFS_NETWORK_URI ? _("Network is not available") : _("Could not list %s", where),
          body:
            where === WEB_VFS_NETWORK_URI
              ? _("Install gvfs and gvfs-backends to browse the network.")
              : _("Check that the server is reachable and that you are logged in."),
        }),
      ).then((entries) => setVirtualEntries(entries));
      return;
    }
    if (currentPath === WEB_VFS_COMPUTER_URI) {
      void listFsComputerEntries(piloti).then((entries) => setVirtualEntries(entries));
      return;
    }
    if (currentPath === WEB_VFS_FAVORITES_URI) {
      if (!realFilesystem) setVirtualEntries(demoFiles().favorites());
      void listFsFavoriteEntries(piloti).then((entries) => setVirtualEntries(entries));
      return;
    }
    if (currentPath === WEB_VFS_RECENTS_URI) {
      if (!realFilesystem) setVirtualEntries(demoFiles().recents());
      void listFsRecentEntries(piloti).then((entries) => {
        setVirtualEntries(entries);
      });
      return;
    }
    refreshVfs(vfsKeys.list(currentPath));
  }, [currentPath, piloti, realFilesystem, refreshVfs, templatesDir, notify]);
  const archive = useArchiveActions(reloadDir, notify);
  // Recents also lists what other programs opened.
  // A volume mounted or ejected changes what `computer://` lists.
  React.useEffect(() => {
    return subscribeFsErrors((event) => {
      if (windowId && focusedWindowId !== windowId) return;
      const key = `${event.action}:${event.path}:${event.message}`;
      const now = Date.now();
      if (lastFsErrorNotified.key === key && now - lastFsErrorNotified.time < 250) {
        return;
      }
      lastFsErrorNotified.key = key;
      lastFsErrorNotified.time = now;
      notify({
        appName: _("Folders"),
        summary: _("File operation failed"),
        body: event.message,
      });
    });
  }, [focusedWindowId, notify, windowId]);

  React.useEffect(() => {
    if (isComputerView) reloadDir();
  }, [isComputerView, drives, reloadDir]);
  useVfsWatch(isRecentsView ? RECENTLY_USED_XBEL_PATH : null, reloadDir);

  React.useEffect(() => onFileUndoApplied(reloadDir), [reloadDir]);

  const undoCtx = React.useMemo(() => ({ piloti }), [piloti]);
  const { undoLabel, redoLabel } = useFileUndoState();

  const [confirmAction, setConfirmAction] = React.useState<
    | null
    | { kind: "empty-trash" }
    | {
        kind: "permanent-delete";
        items: readonly { id: string; path: string; name?: string }[];
      }
  >(null);

  const ops = useFolderOps({
    dirPath: currentPath,
    reload: reloadDir,
    setSelectedIds,
    isTrash: isTrashView,
    readOnly: isTrashView || isVirtualView,
  });
  const {
    pasteClipboard: handlePasteItems,
    duplicateItems: handleDuplicateItems,
    trashItems: runTrashItems,
    permanentDeleteItems,
  } = ops;
  const handleTrashItems = React.useCallback(
    (list: readonly { id: string; path: string; name?: string }[]) => {
      if (list.length === 0) return;
      if (isTrashView) {
        setConfirmAction({ kind: "permanent-delete", items: list });
        return;
      }
      runTrashItems(list);
    },
    [isTrashView, runTrashItems],
  );
  const externalDrop = useExternalFileDrop(
    currentPath,
    !isTrashView && !isVirtualView,
    reloadDir,
  );

  const handleRestoreItems = React.useCallback(
    (list: readonly { path: string; id: string }[]) => {
      const restoredIds = new Set<string>();
      void restoreWithUndo(undoCtx, list.map((t) => t.path)).then(reloadDir);
      for (const target of list) restoredIds.add(target.id);
      setSelectedIds((prev) => prev.filter((id) => !restoredIds.has(id)));
    },
    [reloadDir, undoCtx]
  );

  const latestActionsRef = React.useRef<{
    canGoUp: boolean;
    handleGoUp: () => void;
    navigate: (delta: number) => void;
    handleNewFolder: () => void;
    handleNewTextFile: () => void;
    stepZoom: (delta: number) => void;
    openSelected: () => void;
    openShown: (id: string) => boolean;
    cutSelected: () => void;
    copySelected: () => void;
    pasteClipboard: () => void;
    duplicateSelected: () => void;
    compressSelected: () => void;
    renameSelected: () => void;
    trashSelected: () => void;
    requestPermanentDeleteSelected: () => void;
    ejectCurrentDrive: () => void;
    /** Files dropped on this window from elsewhere (it runs on its own). */
    dropPaths: (paths: readonly string[], copy: boolean, dest?: string, appNames?: readonly string[]) => void;
  }>({
    dropPaths: () => {},
    canGoUp: false,
    handleGoUp: () => {},
    navigate: () => {},
    handleNewFolder: () => {},
    handleNewTextFile: () => {},
    stepZoom: () => {},
    openSelected: () => {},
    openShown: () => false,
    cutSelected: () => {},
    copySelected: () => {},
    pasteClipboard: () => {},
    duplicateSelected: () => {},
    compressSelected: () => {},
    renameSelected: () => {},
    trashSelected: () => {},
    requestPermanentDeleteSelected: () => {},
    ejectCurrentDrive: () => {},
  });

  React.useEffect(() => {
    if (!windowId || focusedWindowId !== windowId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        editingLocation ||
        renamingId ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "l") {
          e.preventDefault();
          locationInput?.select();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setEditingLocation(true);
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "h"
      ) {
        e.preventDefault();
        setShowHidden((prev) => !prev);
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        setEditingLocation(false);
        setSearchOpen((prev) => {
          const next = !prev;
          if (!next) setSearchQuery("");
          return next;
        });
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "x" &&
        selectedIds.length > 0 &&
        !isTrashView &&
        !isVirtualView
      ) {
        e.preventDefault();
        setVfsClipboard({ mode: "cut", paths: topmostPaths(selectedIds) });
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "c" &&
        selectedIds.length > 0 &&
        !isTrashView
      ) {
        e.preventDefault();
        setVfsClipboard({ mode: "copy", paths: topmostPaths(selectedIds) });
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y") &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        if (e.key.toLowerCase() === "y" || e.shiftKey) void redoFileOperation();
        else void undoFileOperation();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "v" &&
        clipboard
      ) {
        e.preventDefault();
        handlePasteItems();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === "d" &&
        selectedIds.length > 0 &&
        !isTrashView &&
        !isVirtualView
      ) {
        e.preventDefault();
        handleDuplicateItems(selectedIds.map((p) => ({ id: p, path: p })));
      } else if (
        ((e.ctrlKey && !e.altKey && !e.shiftKey && e.key === "Enter") ||
          e.key === "F2") &&
        selectedIds.length === 1 &&
        !isTrashView &&
        !isVirtualView
      ) {
        e.preventDefault();
        setRenamingId(selectedIds[0]);
      } else if (
        e.key === "Enter" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        selectedIds.length === 1 &&
        !(e.target as HTMLElement | null)?.closest('[role="grid"], [role="treegrid"]')
      ) {
        if (latestActionsRef.current.openShown(selectedIds[0])) e.preventDefault();
      } else if (
        e.key === "Delete" &&
        e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        selectedIds.length > 0 &&
        !isVirtualView
      ) {
        e.preventDefault();
        latestActionsRef.current.requestPermanentDeleteSelected();
      } else if (
        ((e.key === "Delete" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) ||
          (e.key === "Backspace" && e.metaKey && !e.shiftKey && !e.ctrlKey && !e.altKey)) &&
        selectedIds.length > 0
      ) {
        e.preventDefault();
        latestActionsRef.current.trashSelected();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "n" &&
        !isTrashView &&
        !isVirtualView
      ) {
        e.preventDefault();
        latestActionsRef.current.handleNewFolder();
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (e.key === "ArrowUp" && latestActionsRef.current.canGoUp) {
          e.preventDefault();
          latestActionsRef.current.handleGoUp();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          latestActionsRef.current.navigate(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          latestActionsRef.current.navigate(1);
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key === "1"
      ) {
        e.preventDefault();
        setViewMode("grid");
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key === "2"
      ) {
        e.preventDefault();
        setViewMode("list");
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        (e.key === "=" || e.key === "+")
      ) {
        e.preventDefault();
        latestActionsRef.current.stepZoom(1);
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key === "-"
      ) {
        e.preventDefault();
        latestActionsRef.current.stepZoom(-1);
      } else if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "i"
      ) {
        e.preventDefault();
        setInfoPaneOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    setShowHidden,
    setViewMode,
    clipboard,
    currentPath,
    editingLocation,
    locationInput,
    setEditingLocation,
    focusedWindowId,
    handleDuplicateItems,
    handlePasteItems,
    isTrashView,
    isVirtualView,
    renamingId,
    selectedIds,
    windowId,
    setInfoPaneOpen,
  ]);

  React.useEffect(() => {
    if (!searchOpen) return;
    const frame = requestAnimationFrame(() => {
      const el = searchInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [searchOpen]);

  const [dirAccess, setDirAccess] = React.useState<Record<string, DirEntryAccess>>({});
  React.useEffect(() => {
    if (!realFilesystem || isVirtualView || isTrashView || !currentPath.startsWith("/")) {
      setDirAccess({});
      return;
    }
    let alive = true;
    void readDirAccessFlags(piloti, currentPath).then((flags) => {
      if (alive) setDirAccess(flags);
    });
    return () => {
      alive = false;
    };
  }, [piloti, realFilesystem, isVirtualView, isTrashView, currentPath]);

  const [emblemTick, setEmblemTick] = React.useState(0);
  React.useEffect(() => subscribeEmblems(() => setEmblemTick((n) => n + 1)), []);
  const isCurrentFavorite = React.useMemo(
    () => getEmblems(currentPath).includes("favorite"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentPath, emblemTick],
  );

  React.useEffect(() => {
    // Virtual views depend on emblems/access counts anywhere, so they listen to
    // everything. Real folders and templates are watched by their queries.
    if (!isVirtualListing) return;
    reloadDir();
    const stopEmblems = subscribeEmblems(() => reloadDir());
    // The demo's access counts and recents are on any of its files.
    const stopDemo = demoFiles().watchAll(reloadDir);
    return () => {
      stopEmblems();
      stopDemo();
    };
  }, [isVirtualListing, reloadDir]);

  // Opened on a file: show its folder. The demo also falls back to home for a
  // path that isn't there.
  React.useEffect(() => {
    if (!initialPath) return;
    if (initialPath.startsWith("reveal:")) {
      const target = normalizeVfsPath(initialPath.slice("reveal:".length));
      setCurrentPath(parentPath(target));
      setSelectedIds([target]);
      return;
    }
    const appsLocation = parseAppsLocation(initialPath);
    if (appsLocation) {
      setCurrentPath(WEB_VFS_APPS_URI);
      setWantedApp(appsLocation.id);
      return;
    }
    const normalized = normalizeVfsPath(initialPath);
    let current = true;
    setCurrentPath(normalized);
    void piloti.vfs
      .stat(normalized)
      .catch(() => null)
      .then((stat) => {
        if (!current) return;
        if (stat?.kind === "file") {
          setCurrentPath(parentPath(normalized));
          setSelectedIds([normalized]);
        } else if (!stat && !realFilesystem) {
          setCurrentPath(WEB_VFS_HOME);
        }
      });
    return () => {
      current = false;
    };
  }, [initialPath, piloti, realFilesystem]);

  React.useEffect(() => {
    const candidates = new Set<string>();
    for (const entry of vfsEntries) {
      for (const candidate of entryVisual(entry).iconCandidates) {
        candidates.add(candidate);
      }
    }
    if (candidates.size > 0) {
      ensureWaylandIcons(Array.from(candidates));
    }
  }, [ensureWaylandIcons, vfsEntries]);

  const toItems = React.useCallback(
    (entries: readonly WebVfsEntry[], query?: string) =>
      folderEntriesToItems(entries, { showHidden, query, sortBy, sortDir, getAppIconUrl }).map(
        (item) => {
          const acc = dirAccess[item.name];
          if (!acc) return item;
          return {
            ...item,
            isUnreadable: !acc.readable,
            isUnwritable: !acc.writable,
            isExecutable: acc.executable,
          };
        },
      ),
    [dirAccess, getAppIconUrl, showHidden, sortBy, sortDir],
  );
  // The tree searches its open folders too, so it filters its own rows.
  const treeSearches = viewMode === "list" && !isVirtualView && !isTrashView;

  const listedItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (isAppsView) {
      const builtins = APP_CATALOG.filter((app) => Boolean(app.builtinComponent));
      const seenKeys = new Set<string>();
      const appItems: IconGridItem[] = [];
      for (const app of builtins) {
        seenKeys.add(app.id.toLowerCase());
        seenKeys.add(app.name.toLowerCase());
        appItems.push({
          id: `app:builtin:${app.id}`,
          appFile: inHome(
            installedXdgApps.find((e) => e.rawGroups?.["Desktop Entry"]?.["X-Piloti-AppId"] === app.id)?.filePath,
          ),
          name: _(app.name),
          kind: "desktop-entry",
          path: `${WEB_VFS_APPS_URI}${app.id}`,
          iconName: (app.iconName === "file-text"
            ? "notes"
            : app.iconName) as AppSymbolName,
          iconUrl: getAppIconUrl(app.id),
        });
      }
      const builtinKeys = {
        ids: new Set(builtins.map((app) => app.id.toLowerCase())),
        names: new Set(builtins.flatMap((app) => [app.name.toLowerCase(), _(app.name).toLowerCase()])),
      };
      const listedXdgApps = [
        ...installedXdgApps,
        ...hiddenApps.filter((hidden) => !installedXdgApps.some((e) => e.desktopId === hidden.desktopId)),
      ];
      for (const entry of listedXdgApps) {
        const hidden = appHiddenOverrides[entry.desktopId] ?? isHiddenByDefault(entry);
        if (hidden && !showHidden) continue;
        if (isBuiltinDuplicate(entry, builtinKeys)) continue;
        if (
          entry.desktopId.startsWith("piloti-webapp-") ||
          entry.exec?.startsWith("piloti-webapp ")
        ) {
          continue;
        }
        const idKey = entry.appId.toLowerCase();
        const desktopKey = entry.desktopId.toLowerCase();
        const nameKey = entry.name.toLowerCase();
        if (
          seenKeys.has(idKey) ||
          seenKeys.has(desktopKey) ||
          seenKeys.has(nameKey)
        ) {
          continue;
        }
        seenKeys.add(desktopKey);
        seenKeys.add(nameKey);
        appItems.push({
          id: `app:xdg:${entry.desktopId}`,
          appFile: inHome(entry.filePath),
          name: entry.name,
          kind: "desktop-entry",
          path: `${WEB_VFS_APPS_URI}${entry.desktopId}`,
          iconName: "sparkles",
          iconUrl:
            entry.iconUrl ??
            getAppIconUrl(entry.desktopId) ??
            (entry.icon && /^https?:\/\//i.test(entry.icon)
              ? entry.icon
              : undefined),
          desktopEntry: entry,
          isHidden: hidden,
        });
      }
      for (const webApp of settings.installedWebApps) {
        const webKey = `web:${webApp.url.toLowerCase()}`;
        if (seenKeys.has(webKey) || seenKeys.has(webApp.id.toLowerCase())) {
          continue;
        }
        seenKeys.add(webKey);
        seenKeys.add(webApp.id.toLowerCase());
        const resolvedIcon =
          (webApp.iconUrl && /^(https?:|data:|blob:|\/)/i.test(webApp.iconUrl)
            ? webApp.iconUrl
            : undefined) ||
          getWebAppFaviconUrl(webApp.url) ||
          getAppIconUrl("browser") ||
          getAppIconUrl("web-browser");
        appItems.push({
          id: `app:web:${webApp.id}`,
          appFile:
            inHome(installedXdgApps.find((e) => e.exec === `piloti-webapp ${webApp.url}`)?.filePath) ??
            `${WEB_APPS_XDG_DIR}/${webAppDesktopFileName(webApp)}`,
          name: resolveWebAppTitle({
            rawUrl: webApp.url,
            hostTitle: webApp.title,
            installedApps: settings.installedWebApps,
          }),
          kind: "desktop-entry",
          path: webApp.url,
          iconName: "globe",
          iconUrl: resolvedIcon,
        });
      }
      const filtered = q
        ? appItems.filter((item) => item.name.toLowerCase().includes(q))
        : appItems;
      return filtered.sort((a, b) => a.name.localeCompare(b.name));
    }
    const gridItems = toItems(vfsEntries, treeSearches ? undefined : q);
    return isDesktopView ? sortDesktopItems(gridItems) : gridItems;
  }, [
    appHiddenOverrides,
    getAppIconUrl,
    hiddenApps,
    installedXdgApps,
    isAppsView,
    isDesktopView,
    searchQuery,
    showHidden,
    settings.installedWebApps,
    toItems,
    treeSearches,
    vfsEntries,
  ]);
  const items = useLauncherItems(
    listedItems,
    { getAppIconUrl, ensureWaylandIcons, installedXdgApps },
    isDesktopView,
  );

  React.useEffect(() => {
    if (!wantedApp || !isAppsView) return;
    const wanted = appIdKey(wantedApp);
    const item = items.find(
      (candidate) => appIdKey(candidate.path.slice(WEB_VFS_APPS_URI.length)) === wanted,
    );
    if (!item) return;
    setSelectedIds([item.id]);
    setWantedApp(null);
    // Once the selection is drawn.
    window.setTimeout(() => {
      mainViewRef.current
        ?.querySelector('[role="gridcell"][aria-selected="true"], [role="row"][aria-selected="true"]')
        ?.scrollIntoView({ block: "center" });
    }, 100);
  }, [wantedApp, isAppsView, items]);

  const treeChildren = React.useCallback(
    (entries: readonly WebVfsEntry[]) => toItems(entries),
    [toItems],
  );
  const tree = useFolderTree({
    rootPath: currentPath,
    rootItems: items,
    toItems: treeChildren,
    query: treeSearches ? searchQuery.trim().toLowerCase() : "",
    enabled: treeSearches,
  });
  /** What is on screen: in the list, items of open folders too. */
  const shownItems = viewMode === "list" ? tree.visibleItems : items;
  React.useEffect(() => {
    const candidates = shownItems.flatMap((i) => i.iconCandidates ?? []);
    if (candidates.length > 0) ensureWaylandIcons(candidates);
  }, [ensureWaylandIcons, shownItems]);

  // Leave a drive that was ejected or unplugged.
  const previousDrivesRef = React.useRef(drives);
  React.useEffect(() => {
    const gone = previousDrivesRef.current.some(
      (drive) => isOnDrive(currentPath, drive) && !drives.some((d) => isOnDrive(currentPath, d)),
    );
    previousDrivesRef.current = drives;
    if (!gone) return;
    setCurrentPath(WEB_VFS_HOME);
    setSelectedIds([]);
  }, [currentPath, drives]);

  /** The drive the window is showing, else the first one: what "Eject" means. */
  const ejectableDrive = drives.find((d) => isOnDrive(currentPath, d)) ?? drives[0];
  const openDrive = React.useCallback(
    (drive: (typeof drives)[number]) =>
      void mountDrive(drive).then((path) => {
        if (!path) return;
        setCurrentPath(path);
        setSelectedIds([]);
      }),
    [mountDrive],
  );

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
    const onBookmarkDrop = (e: Event) => {
      const detail = (e as CustomEvent<{ paths?: string[] }>).detail;
      if (!detail?.paths?.length) return;
      for (const p of detail.paths) {
        addBookmark(p);
      }
    };
    window.addEventListener("piloti:sidebar-bookmark-drop", onBookmarkDrop);
    return () => window.removeEventListener("piloti:sidebar-bookmark-drop", onBookmarkDrop);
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
  const remoteAddress = shownRemote(remoteShown, currentPath);
  const currentTitle =
    activePlace?.label ??
    (remoteAddress ? decodeURIComponent(remoteAddress.split("/").pop() ?? remoteAddress) : null) ??
    (currentPath.split("/").filter(Boolean).pop() || _("Folders"));
  useWindowTitle(_(currentTitle));

  const canGoUp =
    !isTrashView &&
    !isVirtualView &&
    currentPath.startsWith("/") &&
    currentPath !== "/";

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
      setCurrentPath(path);
      setSelectedIds([]);
    },
    sidebarRef,
    contentRef: mainViewRef,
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
            place.path === WEB_VFS_FAVORITES_URI ||
            place.path === WEB_VFS_RECENTS_URI ||
            place.path === WEB_VFS_COMPUTER_URI ||
            place.path === WEB_VFS_NETWORK_URI ||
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
            setCurrentPath(place.path);
            setSelectedIds([]);
          },
        };
      }),
    [activeSidebarPath, placesList, bookmarks.length, toggleBookmark, moveBookmark, drives, openDrive, ejectDrive]
  );

  // Back and Forward walk the folders visited in this window.
  const [nav, setNav] = React.useState(() => startNavHistory({ location: currentPath, title: "" }));
  React.useEffect(() => {
    setNav((h) => navPush(h, { location: currentPath, title: currentTitle }));
  }, [currentPath, currentTitle]);
  const navigate = (delta: number) => {
    const next = navGo(nav, delta);
    if (next === nav) return;
    setNav(next);
    setCurrentPath(currentNavEntry(next).location);
    setSelectedIds([]);
  };

  const handleGoUp = () => {
    if (!canGoUp) return;
    const parent = parentPath(currentPath);
    if (parent === currentPath) return;
    setCurrentPath(parent);
    setSelectedIds([]);
  };

  const handleNewFolder = async () => {
    if (isTrashView || isVirtualView) return;
    const created = await createFsFolder(piloti, currentPath);
    recordCreated(undoCtx, [created.path], "New Folder");
    reloadDir();
    setSelectedIds([created.path]);
    setRenamingId(created.path);
  };

  const handleNewTextFile = async () => {
    if (isTrashView || isVirtualView) return;
    const created = await createFsTextFile(piloti, currentPath);
    recordCreated(undoCtx, [created.path], "New Text File");
    reloadDir();
    setSelectedIds([created.path]);
    setRenamingId(created.path);
  };

  const handleNewFromTemplate = (template: WebVfsEntry) => {
    if (isTrashView || isVirtualView) return;
    void createFsFileFromTemplate(piloti, currentPath,
      template
    ).then((created) => {
      recordCreated(undoCtx, [created.path], "New File");
      reloadDir();
      setSelectedIds([created.path]);
      setRenamingId(created.path);
    });
  };

  const newItemActionsRef = React.useRef({
    focusedWindowId,
    isTrashView,
    isVirtualView,
    handleNewFolder,
    handleNewTextFile,
  });
  newItemActionsRef.current = {
    focusedWindowId,
    isTrashView,
    isVirtualView,
    handleNewFolder,
    handleNewTextFile,
  };

  React.useEffect(() => {
    const onNewFolder = () => {
      const s = newItemActionsRef.current;
      const focused = !windowId || s.focusedWindowId === windowId;
      if (!s.isTrashView && !s.isVirtualView && focused) s.handleNewFolder();
    };
    const onNewFile = () => {
      const s = newItemActionsRef.current;
      const focused = !windowId || s.focusedWindowId === windowId;
      if (!s.isTrashView && !s.isVirtualView && focused) s.handleNewTextFile();
    };
    window.addEventListener("piloti:files-new-folder", onNewFolder);
    window.addEventListener("piloti:files-new-file", onNewFile);
    return () => {
      window.removeEventListener("piloti:files-new-folder", onNewFolder);
      window.removeEventListener("piloti:files-new-file", onNewFile);
    };
  }, [windowId]);

  React.useEffect(
    () =>
      onShellEvent("piloti:select-all", (detail, event) => {
        if (detail.windowId !== (windowId ?? null)) return;
        event.preventDefault();
        setSelectedIds(shownItems.map((i) => i.id));
      }),
    [shownItems, windowId],
  );

  // The entries hidden with `NoDisplay=true`, only when hidden items are shown.
  React.useEffect(() => {
    if (!isAppsView || !showHidden) return;
    let cancelled = false;
    void createInstalledApps(piloti, { session: realFilesystem })
      .list({ noDisplay: "only" })
      .then((entries) => {
        if (!cancelled) setHiddenApps(entries);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isAppsView, showHidden, piloti, realFilesystem]);

  /** Hides or shows an app with a copy in `~/.local/share/applications`; system files stay as they are. */
  const setAppHidden = React.useCallback(
    async (entry: XdgDesktopEntry, hidden: boolean) => {
      try {
        const source = await readFsTextFile(piloti, inHome(entry.filePath) ?? entry.filePath);
        await ensureXdgApplicationsDir(piloti);
        await writeFsTextFile(
          piloti,
          `${WEB_APPS_XDG_DIR}/${entry.desktopId}`,
          overrideDesktopText(source, hidden, isUtilityEntry(entry)),
        );
        setAppHiddenOverrides((prev) => ({ ...prev, [entry.desktopId]: hidden }));
      } catch (error) {
        notify({
          appName: _("Folders"),
          summary: hidden ? _("Could not hide %s", entry.name) : _("Could not show %s", entry.name),
          body: error instanceof Error ? error.message : String(error),
        });
      }
    },
    [notify, piloti],
  );

  const handleActivateItem = (item: IconGridItem) => {
    if (item.kind === "desktop-entry") {
      if (item.desktopEntry) {
        launchXdgApp(item.desktopEntry);
        return;
      }
      if (item.id.startsWith("app:builtin:")) {
        launchApp(item.id.slice("app:builtin:".length));
        return;
      }
      if (item.id.startsWith("app:web:")) {
        openWebUrl(item.path);
        return;
      }
      return;
    }
    if (item.kind === "directory" && isRemoteLocation(item.path)) {
      // A location to mount: gvfs-fuse then shows it as an ordinary folder.
      mountLocation(item.path, item.name);
      return;
    }
    if (item.kind === "directory" && item.path.startsWith("computer:///")) {
      // A disc or a disk that is not mounted yet.
      void mountFsComputerEntry(piloti, item.path).then((result) => {
        if ("path" in result) {
          setCurrentPath(result.path);
          setSelectedIds([]);
        } else {
          notify({ appName: _("Folders"), summary: _("Could not open %s", item.name), body: result.error });
        }
      });
      return;
    }
    if (item.kind === "directory") {
      setCurrentPath(item.path);
      setSelectedIds([]);
      return;
    }
    void openPath(item.path, {
      kind: "file",
      name: item.name,
      onExtracted: () => reloadDir(),
    });
  };

  const handleOpenContainingFolder = (item: IconGridItem) => {
    const idx = item.path.lastIndexOf("/");
    const parent = idx <= 0 ? WEB_VFS_HOME : item.path.slice(0, idx);
    setCurrentPath(parent);
    setSelectedIds([item.path]);
  };

  const handleCommitRename = (item: IconGridItem, nextName: string) => {
    setRenamingId(null);
    void ops.renameItem(item, nextName).then((renamed) => {
      if (renamed) tree.rename(item.path, renamed);
    });
  };

  const handleTrashItem = (item: IconGridItem) => {
    handleTrashItems([item]);
  };

  const zoom = ICON_ZOOM_LEVELS[gridZoomIndex] ?? ICON_ZOOM_LEVELS[5];
  const listIconSize = LIST_ZOOM_LEVELS[listZoomIndex] ?? LIST_ZOOM_LEVELS[0];
  const activeZoomIndex = viewMode === "list" ? listZoomIndex : gridZoomIndex;
  const maxZoomIndex =
    viewMode === "list"
      ? LIST_ZOOM_LEVELS.length - 1
      : ICON_ZOOM_LEVELS.length - 1;
  const stepZoom = (delta: number) => {
    if (viewMode === "list") {
      setListZoomIndex((z) =>
        Math.max(0, Math.min(LIST_ZOOM_LEVELS.length - 1, z + delta)),
      );
    } else {
      setGridZoomIndex((z) =>
        Math.max(0, Math.min(ICON_ZOOM_LEVELS.length - 1, z + delta)),
      );
    }
  };

  const selectedItems = React.useMemo(
    () => shownItems.filter((i) => selectedIds.includes(i.id)),
    [shownItems, selectedIds]
  );

  latestActionsRef.current = {
    ejectCurrentDrive: () => {
      if (ejectableDrive) ejectDrive(ejectableDrive);
    },
    dropPaths: (paths, copy, dest, appNames) => {
      if (isVirtualView && !dest) return;
      ops.dropItems(
        // Apps dragged here from another window are linked to.
        paths.map((path, i) => ({ id: path, path, ...(appNames ? { appFile: path, name: appNames[i] } : null) })),
        dest ?? currentPath,
        { copy },
      );
    },
    canGoUp,
    handleGoUp,
    navigate,
    handleNewFolder,
    handleNewTextFile,
    stepZoom,
    openShown: (id) => {
      const target = shownItems.find((i) => i.id === id);
      if (target) handleActivateItem(target);
      return Boolean(target);
    },
    openSelected: () => {
      if (selectedItems.length === 1) {
        handleActivateItem(selectedItems[0]);
      }
    },
    cutSelected: () => {
      if (selectedItems.length > 0 && !isTrashView && !isVirtualView) {
        setVfsClipboard({ mode: "cut", paths: topmostItems(selectedItems).map((i) => i.path) });
      }
    },
    copySelected: () => {
      if (selectedItems.length > 0 && !isTrashView) {
        setVfsClipboard({ mode: "copy", paths: topmostItems(selectedItems).map((i) => i.path) });
      }
    },
    pasteClipboard: () => handlePasteItems(),
    duplicateSelected: () => {
      if (selectedItems.length > 0 && !isTrashView && !isVirtualView) {
        handleDuplicateItems(selectedItems);
      }
    },
    compressSelected: () => {
      if (archive.available && selectedItems.length > 0 && !isTrashView && !isVirtualView) {
        archive.compress(topmostItems(selectedItems).map((i) => i.path));
      }
    },
    renameSelected: () => {
      if (selectedItems.length === 1 && !isTrashView && !isVirtualView) {
        setRenamingId(selectedItems[0].id);
      }
    },
    trashSelected: () => {
      if (selectedItems.length > 0) {
        handleTrashItems(selectedItems);
      }
    },
    requestPermanentDeleteSelected: () => {
      if (selectedItems.length > 0 && !isVirtualView) {
        setConfirmAction({ kind: "permanent-delete", items: selectedItems });
      }
    },
  };

  React.useEffect(() => {
    if (!windowId) return;
    const hasSel = selectedItems.length > 0;
    const hasSingleSel = selectedItems.length === 1;
    const canModifyDir = !isTrashView && !isVirtualView;
    const hasClip = Boolean(clipboard && clipboard.paths.length > 0);
    publishWindowMenuState(windowId, {
      "files:new-folder": { disabled: !canModifyDir },
      "files:new-text-file": { disabled: !canModifyDir },
      "files:open": { disabled: !hasSingleSel },
      "files:undo": { disabled: !undoLabel },
      "files:redo": { disabled: !redoLabel },
      "files:cut": { disabled: !hasSel || !canModifyDir },
      "files:copy": { disabled: !hasSel || isTrashView },
      "files:paste": { disabled: !hasClip || !canModifyDir },
      "files:duplicate": { disabled: !hasSel || !canModifyDir },
      "files:compress": { disabled: !hasSel || !canModifyDir || !archive.available },
      "files:rename": { disabled: !hasSingleSel || !canModifyDir },
      "files:trash": { disabled: !hasSel },
      "files:eject": { disabled: !ejectableDrive },
      "files:go-up": { disabled: !canGoUp },
      "files:empty-trash": { disabled: !isTrashView || items.length === 0 },
      "files:view-grid": { checked: viewMode === "grid" },
      "files:view-list": { checked: viewMode === "list" },
      "files:view-desktop": {
        checked: viewMode === "desktop",
        disabled: isTrashView || isVirtualView,
        hidden: !settings.debugMode,
      },
      "files:sort-manual": { checked: sortBy === "manual", disabled: isAppsView || isDesktopView },
      "files:sort-name": { checked: sortBy === "name", disabled: isAppsView || isDesktopView },
      "files:sort-kind": { checked: sortBy === "kind", disabled: isAppsView || isDesktopView },
      "files:sort-modified": { checked: sortBy === "modified", disabled: isAppsView || isDesktopView },
      "files:sort-size": { checked: sortBy === "size", disabled: isAppsView || isDesktopView },
      "files:sort-asc": { checked: sortDir === "asc", disabled: isAppsView || isDesktopView },
      "files:sort-desc": { checked: sortDir === "desc", disabled: isAppsView || isDesktopView },
      "files:zoom-in": { disabled: isDesktopView || activeZoomIndex >= maxZoomIndex },
      "files:zoom-out": { disabled: isDesktopView || activeZoomIndex <= 0 },
      "files:toggle-hidden": { checked: showHidden },
      "files:toggle-info": { checked: infoPaneOpen },
    });
  }, [
    activeZoomIndex,
    canGoUp,
    clipboard,
    infoPaneOpen,
    realFilesystem,
    isTrashView,
    isVirtualView,
    items.length,
    maxZoomIndex,
    selectedItems.length,
    showHidden,
    undoLabel,
    redoLabel,
    sortBy,
    sortDir,
    isAppsView,
    isDesktopView,
    ejectableDrive,
    viewMode,
    windowId,
    settings.debugMode,
    archive.available,
  ]);

  React.useEffect(() => {
    if (!windowId) return;
    const onAppAction = (e: Event) => {
      const detail = (
        e as CustomEvent<{ windowId?: string; actionId?: string }>
      ).detail;
      if (!detail?.actionId) return;
      if (detail.windowId && detail.windowId !== windowId) return;
      const dropped = parseDroppedPaths(detail.actionId);
      if (dropped) {
        latestActionsRef.current.dropPaths(dropped.paths, dropped.copy, dropped.dest, dropped.appNames);
        return;
      }
      switch (detail.actionId) {
        case "files:new-folder":
          latestActionsRef.current.handleNewFolder();
          break;
        case "files:new-text-file":
          latestActionsRef.current.handleNewTextFile();
          break;
        case "files:open":
          latestActionsRef.current.openSelected();
          break;
        case "files:cut":
          latestActionsRef.current.cutSelected();
          break;
        case "files:copy":
          latestActionsRef.current.copySelected();
          break;
        case "files:paste":
          latestActionsRef.current.pasteClipboard();
          break;
        case "files:duplicate":
          latestActionsRef.current.duplicateSelected();
          break;
        case "files:compress":
          latestActionsRef.current.compressSelected();
          break;
        case "files:rename":
          latestActionsRef.current.renameSelected();
          break;
        case "files:eject":
          latestActionsRef.current.ejectCurrentDrive();
          break;
        case "files:trash":
          latestActionsRef.current.trashSelected();
          break;
        case "files:undo":
          void undoFileOperation();
          break;
        case "files:redo":
          void redoFileOperation();
          break;
        case "files:go-up":
          if (latestActionsRef.current.canGoUp) {
            latestActionsRef.current.handleGoUp();
          }
          break;
        case "files:edit-location":
          setEditingLocation(true);
          break;
        case "files:find":
          setEditingLocation(false);
          setSearchOpen((prev) => {
            const next = !prev;
            if (!next) setSearchQuery("");
            return next;
          });
          break;
        case "files:empty-trash":
          if (isTrashView && items.length > 0) {
            setConfirmAction({ kind: "empty-trash" });
          }
          break;
        case "files:view-grid":
          setViewMode("grid");
          break;
        case "files:view-list":
          setViewMode("list");
          break;
        case "files:view-desktop":
          setViewMode("desktop");
          break;
        case "files:sort-manual":
          setSortBy("manual");
          setViewMode("grid");
          break;
        case "files:sort-name":
          setSortBy("name");
          break;
        case "files:sort-kind":
          setSortBy("kind");
          break;
        case "files:sort-modified":
          setSortBy("modified");
          break;
        case "files:sort-size":
          setSortBy("size");
          break;
        case "files:sort-asc":
          setSortDir("asc");
          break;
        case "files:sort-desc":
          setSortDir("desc");
          break;
        case "files:zoom-in":
          latestActionsRef.current.stepZoom(1);
          break;
        case "files:zoom-out":
          latestActionsRef.current.stepZoom(-1);
          break;
        case "files:toggle-hidden":
          setShowHidden((v) => !v);
          break;
        case "files:toggle-info":
          setInfoPaneOpen((v) => !v);
          break;
      }
    };
    window.addEventListener("piloti:app-action", onAppAction);
    return () => window.removeEventListener("piloti:app-action", onAppAction);
  }, [
    setEditingLocation,
    setShowHidden,
    setSortBy,
    setSortDir,
    setViewMode,
    currentPath,
    piloti,
    realFilesystem,
    isTrashView,
    items.length,
    reloadDir,
    windowId,
    setInfoPaneOpen,
  ]);

  const bgMenuPortal = bgMenu ? (
    <div
      data-popup-backdrop=""
      className="fixed inset-0 z-[500]"
      onClick={() => setBgMenu(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setBgMenu(null);
      }}
    >
      <div
        role="menu"
        style={{
          left: `${Math.min(window.innerWidth - 196, bgMenu.x)}px`,
          top: `${Math.min(window.innerHeight - 160, bgMenu.y)}px`,
        }}
        onClick={(e) => e.stopPropagation()}
        className={cn(MENU_POPUP_CLASS, "fixed min-w-44 overflow-visible")}
      >
        <button
          type="button"
          role="menuitem"
          onPointerEnter={() => setBgNewSubOpen(false)}
          onClick={() => {
            setBgMenu(null);
            handleNewFolder();
          }}
          className={cn(
            MENU_ITEM_CLASS,
            "w-full text-left hover:bg-ui-menu-highlight"
          )}
        >
          {_("New Folder")}
        </button>
        <div
          className="relative"
          onPointerEnter={() => setBgNewSubOpen(true)}
          onPointerLeave={() => setBgNewSubOpen(false)}
        >
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={bgNewSubOpen}
            // Hovering opened it already: a click must not close it.
            onClick={() => setBgNewSubOpen(true)}
            className={cn(
              MENU_SUB_TRIGGER_CLASS,
              "w-full text-left hover:bg-ui-menu-highlight",
              bgNewSubOpen && "bg-ui-menu-highlight"
            )}
          >
            <span>{_("New…")}</span>
            <ChevronRightIcon className="ml-auto size-3.5" strokeWidth={2.25} />
          </button>
          {bgNewSubOpen && (
            <div
              role="menu"
              className={cn(
                MENU_POPUP_CLASS,
                "absolute top-0 z-10 min-w-44",
                bgMenu.x + 380 > window.innerWidth
                  ? "right-full mr-1"
                  : "left-full ml-1"
              )}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setBgMenu(null);
                  handleNewTextFile();
                }}
                className={cn(
                  MENU_ITEM_CLASS,
                  "w-full text-left hover:bg-ui-menu-highlight"
                )}
              >
                {_("New Text File")}
              </button>
              {templates.length > 0 && (
                <>
                  <div className={MENU_SEPARATOR_CLASS} />
                  {templates.map((tmpl) => {
                    const label = tmpl.name.replace(/\.[a-z0-9]+$/i, "") || tmpl.name;
                    return (
                      <button
                        key={tmpl.path}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setBgMenu(null);
                          handleNewFromTemplate(tmpl);
                        }}
                        className={cn(
                          MENU_ITEM_CLASS,
                          "w-full text-left hover:bg-ui-menu-highlight"
                        )}
                      >
                        <span className="truncate">{_(label)}</span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>
        {clipboard && clipboard.paths.length > 0 ? (
          <button
            type="button"
            role="menuitem"
            onPointerEnter={() => setBgNewSubOpen(false)}
            onClick={() => {
              setBgMenu(null);
              handlePasteItems();
            }}
            className={cn(
              MENU_ITEM_CLASS,
              "w-full text-left hover:bg-ui-menu-highlight"
            )}
          >
            {_("Paste")}
          </button>
        ) : (
          <button
            type="button"
            role="menuitem"
            disabled
            className={cn(
              MENU_ITEM_CLASS,
              "w-full text-left disabled:pointer-events-none disabled:opacity-40"
            )}
          >
            {_("Paste")}
          </button>
        )}
        <div className={MENU_SEPARATOR_CLASS} />
        <button
          type="button"
          role="menuitem"
          onPointerEnter={() => setBgNewSubOpen(false)}
          onClick={() => {
            setBgMenu(null);
            launchApp("terminal", { payload: currentPath, forceNew: true });
          }}
          className={cn(
            MENU_ITEM_CLASS,
            "w-full text-left hover:bg-ui-menu-highlight"
          )}
        >
          {_("Open in Terminal")}
        </button>
      </div>
    </div>
  ) : null;

  const cutPaths = React.useMemo(
    () => (clipboard?.mode === "cut" ? new Set(clipboard.paths) : undefined),
    [clipboard],
  );
  const isMultiSelection = infoPaneOpen && selectedItems.length > 1;
  const inspectedItem =
    infoPaneOpen && selectedIds.length === 1
      ? shownItems.find((i) => i.id === selectedIds[0])
      : null;
  const inspectedDirTarget =
    infoPaneOpen &&
    !isMultiSelection &&
    !isVirtualListing &&
    !isTrashView &&
    (!inspectedItem || inspectedItem.kind === "directory")
      ? (inspectedItem ? inspectedItem.path : currentPath)
      : null;
  const [dirSize, setDirSize] = React.useState<{
    path: string;
    bytes: number;
    truncated: boolean;
  } | null>(null);
  React.useEffect(() => {
    if (!inspectedDirTarget) {
      setDirSize(null);
      return;
    }
    const controller = new AbortController();
    setDirSize(null);
    void computeFolderSize(piloti.vfs, inspectedDirTarget, {
      signal: controller.signal,
    }).then((res) => {
      if (!controller.signal.aborted) {
        setDirSize({
          path: inspectedDirTarget,
          bytes: res.bytes,
          truncated: res.truncated,
        });
      }
    });
    return () => controller.abort();
  }, [inspectedDirTarget, piloti.vfs]);
  const statPath = inspectedItem
    ? (inspectedItem.path ?? inspectedItem.id)
    : isVirtualListing || isMultiSelection
      ? null
      : currentPath;
  const inspectedStat = useVfsStat(infoPaneOpen ? statPath : null).data;
  const inspectedInfo = useVfsFileInfo(infoPaneOpen ? statPath : null).data;
  const inspectedThumbnail =
    useThumbnail(
      inspectedItem?.path ?? "",
      inspectedItem?.name ?? "",
      inspectedItem?.kind ?? "directory",
      inspectedItem?.modifiedMs,
      Boolean(inspectedItem) && !inspectedItem?.thumbnailUrl,
    ) ?? inspectedItem?.thumbnailUrl;
  const inspectedChildren = useVfsList(
    inspectedItem?.kind === "directory" ? (inspectedItem.path ?? null) : null,
  ).data;

  const infoPaneNode = infoPaneOpen
    ? (() => {
        if (isMultiSelection) {
          let fileCount = 0;
          let folderCount = 0;
          let knownBytes = 0;
          for (const item of selectedItems) {
            if (item.kind === "directory") {
              folderCount += 1;
            } else {
              fileCount += 1;
              if (typeof item.size === "number") knownBytes += item.size;
            }
          }
          const multiKind =
            fileCount > 0 && folderCount > 0
              ? _("%d files, %d folders", fileCount, folderCount)
              : folderCount > 0
                ? _("%d folders", folderCount)
                : _("%d files", fileCount);
          const multiSize =
            folderCount === 0
              ? formatFileSize(knownBytes)
              : fileCount > 0
                ? `${formatFileSize(knownBytes)} (+)`
                : "—";
          return (
            <InfoPane pane={infoPane}>
              <InfoPaneHeader
                icon={
                  <ThemeFolderIcon
                    accentColor={settings.accentColor}
                    opened={false}
                    pathOrName={currentPath}
                  />
                }
                title={_("%d items selected", selectedItems.length)}
                subtitle={
                  <NicePathLabel path={currentPath} className="justify-center" />
                }
                detail={multiSize !== "—" ? `${multiKind} · ${multiSize}` : multiKind}
              />
              <InfoPaneRows>
                <InfoPaneRow label={_("Size")} value={multiSize} />
              </InfoPaneRows>
            </InfoPane>
          );
        }
        const inspectedPath =
          inspectedItem?.path ??
          (!isVirtualView && !isTrashView ? currentPath : undefined);
        const inspectedEmblems = inspectedPath
          ? getEmblems(inspectedPath)
          : [];
        const displayName = inspectedItem?.name ?? _(currentTitle);
        const displayKind = inspectedItem
          ? inspectedItem.kind === "directory"
            ? _("Folder")
            : inspectedItem.name.includes(".")
              ? _("%s File", inspectedItem.name.split(".").pop()?.toUpperCase() ?? "")
              : _("File")
          : _("Folder");
        const childCount = inspectedItem
          ? inspectedChildren?.filter((e) => !e.name.startsWith(".")).length
          : shownItems.length;
        const folderBytesLabel =
          dirSize && dirSize.path === inspectedDirTarget
            ? `${formatFileSize(dirSize.bytes)}${dirSize.truncated ? "+" : ""}`
            : null;
        const displaySize =
          !inspectedItem || inspectedItem.kind === "directory"
            ? childCount !== undefined
              ? folderBytesLabel
                ? `${folderBytesLabel} (${_("%d items", childCount)})`
                : _("%d items", childCount)
              : (folderBytesLabel ?? "—")
            : inspectedStat?.size !== undefined
              ? formatFileSize(inspectedStat.size)
              : "—";
        const dateLabel = (ms: number | undefined) =>
          ms
            ? new Date(ms).toLocaleString(
                getLocale() === "fr" ? "fr-FR" : getLocale() === "es" ? "es-ES" : "en-US",
                { dateStyle: "medium", timeStyle: "short" },
              )
            : "—";
        const modifiedLabel = dateLabel(inspectedInfo?.modifiedMs ?? inspectedStat?.modifiedMs);
        const openedLabel = dateLabel(inspectedInfo?.accessedMs);
        const createdLabel = dateLabel(inspectedInfo?.createdMs);
        const emblemOrder: readonly EmblemId[] = [
          "favorite",
          "important",
          "work",
          "personal",
        ];
        return (
          <InfoPane pane={infoPane}>
            <InfoPaneHeader
              icon={
                <div className="relative [&>:first-child]:size-full">
                {inspectedItem?.kind === "file" && inspectedThumbnail ? (
                  <ThumbnailFrame url={inspectedThumbnail} />
                ) : !inspectedItem || inspectedItem.kind === "directory" ? (
                  <ThemeFolderIcon
                    accentColor={settings.accentColor}
                    opened={false}
                    pathOrName={inspectedItem?.path ?? currentPath}
                  />
                ) : (
                  <DynamicFileIcon
                    accentColor={settings.accentColor}
                    name={inspectedItem.name}
                    iconCandidates={inspectedItem.iconCandidates}
                    isEmpty={inspectedItem.isEmpty}
                  />
                )}
                <EmblemBadges emblems={inspectedEmblems} />
                </div>
              }
              title={displayName}
              subtitle={
                <NicePathLabel
                  path={inspectedItem?.path ?? currentPath}
                  className="justify-center"
                />
              }
              detail={`${displayKind} · ${displaySize}`}
            />
            <InfoPaneRows>
              <InfoPaneRow label={_("Size")} value={displaySize} />
              <InfoPaneRow label={_("Opened")} value={openedLabel} />
              <InfoPaneRow label={_("Modified")} value={modifiedLabel} />
              <InfoPaneRow label={_("Created")} value={createdLabel} />
              {inspectedItem?.kind === "file" &&
                // Only the demo counts opens.
                Boolean(inspectedItem.accessCount) && (
                  <InfoPaneRow label={_("Opens")} value={inspectedItem.accessCount} />
                )}
            </InfoPaneRows>
            {inspectedPath &&
              !isTrashView &&
              !isVirtualView &&
              inspectedItem?.kind === "file" && (
                <InfoPaneFilePreview
                  path={inspectedPath}
                  name={inspectedItem.name}
                  thumbnailUrl={inspectedThumbnail}
                  piloti={piloti}
                  systemServices={realFilesystem}
                />
              )}
            {inspectedPath && !isTrashView && (
              <InfoPaneSection title={_("Tags")}>
                <div className="flex flex-wrap gap-1 px-2.5">
                  {emblemOrder.map((emblem) => {
                    const meta = EMBLEM_META[emblem];
                    const active = inspectedEmblems.includes(emblem);
                    const Icon =
                      emblem === "favorite"
                        ? LucideStarIcon
                        : emblem === "important"
                          ? AlertCircleIcon
                          : emblem === "work"
                            ? BriefcaseIcon
                            : TagIcon;
                    return (
                      <button
                        key={emblem}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          toggleEmblem(inspectedPath, emblem);
                          reloadDir();
                        }}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-ui-small font-medium transition-colors active:bg-[color-mix(in_srgb,currentColor_22%,transparent)]",
                          meta.colorClass,
                          active
                            ? "border-current/45 bg-[color-mix(in_srgb,currentColor_14%,transparent)] hover-fill:bg-[color-mix(in_srgb,currentColor_22%,transparent)]"
                            : "border-ui-separator opacity-75 hover:opacity-100 hover-fill:bg-[color-mix(in_srgb,currentColor_12%,transparent)]"
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-3.5",
                            emblem === "favorite" && active && "fill-current"
                          )}
                        />
                        {_(meta.label)}
                      </button>
                    );
                  })}
                </div>
              </InfoPaneSection>
            )}
            {inspectedPath && !isTrashView && !isVirtualView && (
              <InfoPanePermissions
                path={inspectedPath}
                isFolder={!inspectedItem || inspectedItem.kind === "directory"}
              />
            )}
          </InfoPane>
        );
      })()
    : null;

  return (
    <AppSplitView
      title={_("Folders")}
      iconName="folder"
      sidebarItems={sidebarItems}
      sidebarAcceptsBookmarks
      sidebarWidthClass="w-40"
      sidebarId="files-sidebar"
      sidebarDefaultWidth={160}
      compactBreakpoint={580}
      sidebarRef={sidebarRef}
      onSidebarKeyDown={onSidebarKeyDown}
      onSidebarKeyUp={onSidebarKeyUp}
      onKeyDown={(e) => {
        if (
          (e.ctrlKey || e.metaKey) &&
          !e.altKey &&
          e.key.toLowerCase() === "f"
        ) {
          e.preventDefault();
          setEditingLocation(false);
          setSearchOpen(true);
          requestAnimationFrame(() => searchInputRef.current?.focus());
          return;
        }
        if (
          e.defaultPrevented ||
          editingLocation ||
          renamingId ||
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          (!searchOpen &&
            Boolean(
              (e.target as HTMLElement | null)?.closest('[role="grid"], [role="treegrid"]'),
            ))
        ) {
          return;
        }
        if (
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          e.key.length === 1 &&
          /^[a-z0-9._-]$/i.test(e.key)
        ) {
          e.preventDefault();
          setSearchOpen(true);
          setSearchQuery((prev) => (searchOpen ? prev + e.key : e.key));
          requestAnimationFrame(() => searchInputRef.current?.focus());
        }
      }}
      header={
        <HeaderBar className="[&>[data-slot=header-bar-start]]:flex-1">
          <HeaderBar.Start>
            <HeaderButton
              icon={ChevronLeftIcon}
              label={_("Back")}
              disabled={!canNavigate(nav, -1)}
              onClick={() => navigate(-1)}
            />
            <HeaderButton
              icon={ChevronRightIcon}
              label={_("Forward")}
              disabled={!canNavigate(nav, 1)}
              onClick={() => navigate(1)}
            />
            {/* Searching, the filter field takes the address bar's place. */}
            {searchOpen ? (
              <HeaderSearch
                fill
                showToggle={false}
                className="ml-1"
                open={searchOpen}
                onOpenChange={(open) => {
                  setEditingLocation(false);
                  setSearchOpen(open);
                }}
                query={searchQuery}
                onQueryChange={setSearchQuery}
                placeholder={_("Filter files")}
                inputRef={searchInputRef}
              />
            ) : (
              <AddressBar
                boxed
                field={locationField}
                label={_("Folder path")}
                suggestionsLabel={_("Folders")}
                className="ml-1"
                inputClassName="font-mono"
                leading={
                  isTrashView ? (
                    <Trash2Icon className="size-4" />
                  ) : (
                    <FolderIcon className="size-4" />
                  )
                }
                trailing={
                  !isVirtualView && !isTrashView && (
                    <button
                      type="button"
                      aria-pressed={isCurrentFavorite}
                      title={isCurrentFavorite ? _("Remove from Favorites") : _("Add to Favorites")}
                      aria-label={isCurrentFavorite ? _("Remove from Favorites") : _("Add to Favorites")}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => toggleEmblem(currentPath, "favorite")}
                      className={cn(
                        "flex items-center justify-center transition-colors hover-fill:bg-black/8 dark:hover-fill:bg-white/10",
                        isCurrentFavorite ? "text-ui-accent" : "opacity-70"
                      )}
                    >
                      <SymbolicIcon
                        name={isCurrentFavorite ? "starred" : "non-starred"}
                        fallback={LucideStarIcon}
                        className={cn("size-4", isCurrentFavorite && "fill-current")}
                      />
                    </button>
                  )
                }
              >
                <span className="font-medium text-ui-label">{_(currentTitle)}</span>
              </AddressBar>
            )}
            {/* Room to take the window by: the address bar is a button over the
                whole header, so in its own process nothing else would drag it. */}
            <span aria-hidden className="w-1.5 shrink-0 self-stretch" />
          </HeaderBar.Start>
          <HeaderBar.End>
            <HeaderSearch
              field={false}
              open={searchOpen}
              onOpenChange={(open) => {
                setEditingLocation(false);
                setSearchOpen(open);
              }}
              query={searchQuery}
              onQueryChange={setSearchQuery}
              placeholder={_("Filter files")}
              inputRef={searchInputRef}
            />

            {isTrashView && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={items.length === 0}
                  onClick={() => handleRestoreItems(items)}
                >
                  {_("Restore All")}
                </Button>
                <EmptyTrashButton
                  disabled={items.length === 0}
                  onRequestEmpty={() => setConfirmAction({ kind: "empty-trash" })}
                />
              </>
            )}
            <>
                {/* Split button, as in Nautilus: the first half switches between the
                    list and the grid (its icon is the view it switches to), the
                    second half opens the same View menu as the menu bar. */}
                <HeaderSplitButton>
                <HeaderSplitMain
                  icon={viewMode === "grid" ? ListIcon : LayoutGridIcon}
                  label={viewMode === "grid" ? _("List view") : _("Grid view")}
                  onClick={() => setViewMode(viewMode === "grid" ? "list" : "grid")}
                />
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<HeaderSplitArrow icon={ChevronDownIcon} label={_("View")} />}
                  />
                  <DropdownMenuContent align="end" className="min-w-56">
                    <AppMenuItems
                      items={filesViewMenuItems()}
                      menuState={viewMenuState}
                      onAction={(actionId) => {
                        if (!windowId) return;
                        window.dispatchEvent(
                          new CustomEvent("piloti:app-action", {
                            detail: { windowId, actionId },
                          })
                        );
                      }}
                      computerModel={settings.computerModel}
                    />
                  </DropdownMenuContent>
                </DropdownMenu>
                </HeaderSplitButton>
              </>
            <InfoPaneToggle pane={infoPane} />
          </HeaderBar.End>
        </HeaderBar>
      }
      rightPane={infoPaneNode}
    >
      <div
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-ui-window"
        onMouseUp={(e) => {
          if (e.button === 3) {
            e.preventDefault();
            navigate(-1);
          } else if (e.button === 4) {
            e.preventDefault();
            navigate(1);
          }
        }}
      >
        <div
          ref={mainViewRef}
          data-vfs-drop-path={isVirtualView ? undefined : currentPath}
          onKeyDown={onContentKeyDown}
          className="relative min-h-0 flex-1 overflow-auto bg-ui-window"
        {...externalDrop.handlers}
        onContextMenu={(e) => {
          if (isTrashView || isVirtualView) return;
          e.preventDefault();
          e.stopPropagation();
          setItemMenu(null);
          setBgMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {externalDrop.active && (
          <div className="pointer-events-none absolute inset-2 z-20 flex items-end justify-center rounded-ui-box border-2 border-dashed border-ui-accent/70 bg-ui-accent/10 pb-3">
            <span className="rounded-full bg-ui-hud-dark px-3 py-1 text-ui-body font-medium text-ui-hud-dark-label shadow-sm ring-1 ring-ui-hud-dark-border">
              {_("Drop files to copy here")}
            </span>
          </div>
        )}
        {!isVirtualListing && folderError ? (
          <EmptyState
            tone="error"
            icon={<AlertCircleIcon />}
            title={_("Cannot open folder")}
            description={
              folderError instanceof Error ? folderError.message : String(folderError)
            }
          />
        ) : !isVirtualListing && folderListing === undefined ? null : shownItems.length === 0 ? (
          <EmptyState
            icon={<FolderIcon />}
            title={
              isTrashView
                ? _("Trash is empty")
                : isFavoritesView
                  ? _("No favorites yet")
                  : _("Folder is empty")
            }
          />
        ) : viewMode === "list" ? (
          <FolderTreeView
            // Another folder: new scroll position, cursor and drag state.
            key={currentPath}
            tree={tree}
            sort={sortBy === "manual" || isAppsView ? undefined : { by: sortBy, dir: sortDir }}
            onSort={(column) => {
              if (isAppsView) return;
              const next = nextListViewSort({ by: sortBy, dir: sortDir }, column);
              setSortBy(next.by as typeof sortBy);
              setSortDir(next.dir);
            }}
            columns={
              isTrashView || isRecentsView || isFavoritesView
                ? withLocationColumn(listColumns)
                : listColumns
            }
            onColumnsChange={(next) =>
              setListColumns(
                formatListColumns(
                  isTrashView || isRecentsView || isFavoritesView
                    ? next.filter((c) => c !== "location")
                    : next,
                ),
              )
            }
            locationLabel={isTrashView ? _("Original Location") : _("Location")}
            locationOf={
              isTrashView || isRecentsView || isFavoritesView
                ? (item) => {
                    const source = isTrashView ? item.trashedFromPath : item.path;
                    return source && source.startsWith("/")
                      ? tildePath(parentPath(source), WEB_VFS_HOME)
                      : undefined;
                  }
                : undefined
            }
            onHeaderContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setItemMenu(null);
              setBgMenu(null);
              setColumnsMenu({ x: e.clientX, y: e.clientY });
            }}
            datesOf={(item) => entryDates?.[item.name]}
            iconSize={listIconSize}
            accentColor={settings.accentColor}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            cutPaths={cutPaths}
            openFilePaths={openFilePaths}
            emblemsOf={(item) => getEmblems(item.path)}
            renamingId={renamingId}
            onCommitRename={handleCommitRename}
            onCancelRename={() => setRenamingId(null)}
            activateOnClick={settings.fileActivationMode === "single"}
            onActivateItem={(item, row) => {
              captureLaunchOriginFromElement(row);
              handleActivateItem(item);
            }}
            onContextMenuItem={(item, e) => {
              e.preventDefault();
              e.stopPropagation();
              captureLaunchOriginFromElement(e.currentTarget, 10000);
              setBgMenu(null);
              setItemMenu({ item, x: e.clientX, y: e.clientY });
            }}
            onDropItems={isTrashView || (isVirtualView && !isAppsView) ? undefined : ops.dropItems}
            ariaLabel={currentTitle}
          />
        ) : (
          <FolderIconView
            items={items}
            dirPath={isVirtualView ? undefined : currentPath}
            arrangement={arrangement}
            folderOpenDelayMs={FOLDER_OPEN_DELAY_MS}
            cellWidth={zoom.cellWidth}
            cellHeight={zoom.cellHeight}
            iconSize={zoom.iconSize}
            onDropItems={ops.dropItems}
            onActivateItem={handleActivateItem}
            onContextMenuItem={(item, e) => {
              e.preventDefault();
              e.stopPropagation();
              setBgMenu(null);
              setItemMenu({ item, x: e.clientX, y: e.clientY });
            }}
            renamingId={renamingId}
            onCommitRename={handleCommitRename}
            onCancelRename={() => setRenamingId(null)}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            cutPaths={cutPaths}
            ariaLabel={currentTitle}
            className="[&_button[aria-selected=false]_span]:text-ui-label [&_button_span]:drop-shadow-none"
          />
        )}
        </div>
        {/* Bottom bar: item count and zoom (28px controls max, Piloti) */}
        <div
          data-slot="files-bottom-bar"
          data-window-no-drag
          className="flex h-[26px] shrink-0 items-center justify-between gap-3 border-t border-ui-separator bg-black/[0.03] px-2.5 dark:bg-white/[0.04]"
        >
          <span
            data-testid="files-status-pill"
            className="min-w-0 truncate text-ui-small text-ui-label-secondary"
          >
            {selectedIds.length > 0
              ? _("%d selected", selectedIds.length)
              : shownItems.length === 1
                ? _("%d item", shownItems.length)
                : _("%d items", shownItems.length)}
          </span>
          <div className="w-[96px] shrink-0">
            <Slider
              aria-label={_("Zoom")}
              disabled={isDesktopView}
              size="sm"
              min={0}
              max={maxZoomIndex}
              step={1}
              value={[activeZoomIndex]}
              onValueChange={(val) => {
                const next = Array.isArray(val) ? val[0] : val;
                if (typeof next !== "number") return;
                if (viewMode === "list") {
                  setListZoomIndex(Math.max(0, Math.min(maxZoomIndex, next)));
                } else {
                  setGridZoomIndex(Math.max(0, Math.min(maxZoomIndex, next)));
                }
              }}
            />
          </div>
        </div>
      </div>

      {/* Shared Icon Right-Click Menu */}
      <FileItemContextMenu
        menu={itemMenu}
        context={
          isTrashView
            ? "trash"
            : isFavoritesView
              ? "favorites"
              : isRecentsView
                ? "recents"
                : "normal"
        }
        selectedItems={selectedItems}
        onClose={() => setItemMenu(null)}
        onOpen={handleActivateItem}
        onToggleAppHidden={(target) => {
          if (target.desktopEntry) void setAppHidden(target.desktopEntry, !target.isHidden);
        }}
        onUninstallApp={(target) => {
          const flatpakId = target.desktopEntry && flatpakIdOf(target.desktopEntry);
          if (flatpakId) launchApp("applications", { payload: uninstallLink(flatpakId) });
        }}
        onOpenWithApp={(target, app) => {
          void openPathWith(target.path, app, { kind: target.kind === "directory" ? "directory" : "file" });
        }}
        bookmarkedPaths={bookmarkedPaths}
        onToggleBookmark={(target) => toggleBookmark(target.path)}
        onMakeLink={ops.makeLinks}
        onOpenInNewWindow={(target) =>
          launchApp("nautilus", { payload: target.path, forceNew: true })
        }
        onOpenContainingFolder={handleOpenContainingFolder}
        onShowOriginal={(target) => {
          const dest = target.symlinkTarget;
          if (!dest) return;
          launchApp("nautilus", { payload: `reveal:${dest}`, forceNew: true });
        }}
        onRestoreItems={handleRestoreItems}
        onOpenInTerminal={(target) =>
          launchApp("terminal", { payload: target.path, forceNew: true })
        }
        onRun={(target) =>
          launchApp("terminal", { payload: `run:${target.path}`, forceNew: true })
        }
        onCutItems={(list) =>
          setVfsClipboard({ mode: "cut", paths: topmostItems(list).map((i) => i.path) })
        }
        onCopyItems={(list) =>
          setVfsClipboard({ mode: "copy", paths: topmostItems(list).map((i) => i.path) })
        }
        onDuplicate={handleDuplicateItems}
        onCompress={
          archive.available ? (list) => archive.compress(topmostItems(list).map((i) => i.path)) : undefined
        }
        onExtract={archive.available ? (target) => archive.extract(target.path) : undefined}
        onDownload={
          !realFilesystem ? (target) => demoFiles().download(target.path) : undefined
        }
        canPaste={Boolean(clipboard && clipboard.paths.length > 0)}
        onPaste={handlePasteItems}
        onRename={(target) => setRenamingId(target.id)}
        onTrash={handleTrashItem}
        onTrashItems={handleTrashItems}
      />

      {columnsMenu && (
        <div
          data-popup-backdrop=""
          className="fixed inset-0 z-[500]"
          onClick={() => setColumnsMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setColumnsMenu(null);
          }}
        >
          <div
            role="menu"
            style={{
              left: `${Math.min(window.innerWidth - 196, columnsMenu.x)}px`,
              top: `${Math.min(window.innerHeight - 200, columnsMenu.y)}px`,
            }}
            onClick={(e) => e.stopPropagation()}
            className={cn(MENU_POPUP_CLASS, "fixed min-w-44 overflow-visible")}
          >
            {LIST_COLUMN_IDS.filter((id) => id !== "name" && id !== "location").map((id) => (
              <button
                key={id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={listColumns.includes(id)}
                onClick={() => setListColumns(formatListColumns(toggleListColumn(listColumns, id)))}
                className={cn(MENU_ITEM_CLASS, "w-full text-left hover:bg-ui-menu-highlight")}
              >
                <span className="w-4 shrink-0">{listColumns.includes(id) ? "✓" : ""}</span>
                {_(
                  id === "kind"
                    ? "Kind"
                    : id === "size"
                      ? "Size"
                      : id === "opened"
                        ? "Opened"
                        : id === "modified"
                          ? "Modified"
                          : "Created",
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Empty Space Context Menu */}
      {bgMenuPortal &&
        (typeof document !== "undefined"
          ? createPortal(bgMenuPortal, document.body)
          : bgMenuPortal)}
      {loginFor && (
        <CredentialsDialog
          location={loginFor.uri}
          fields={loginFor.fields}
          allowAnonymous={/^smb:/i.test(loginFor.uri)}
          message={loginFor.rejected ? _("Wrong user name or password") : undefined}
          onSubmit={(credentials) => mountLocation(loginFor.uri, loginFor.name, credentials)}
          onCancel={() => setLoginFor(null)}
        />
      )}
      {ops.pendingConflict && (
        <FileConflictDialog
          conflictNames={ops.pendingConflict.conflictNames}
          action={ops.pendingConflict.action}
          onResolve={ops.resolveConflict}
          onCancel={ops.cancelConflict}
        />
      )}
      {confirmAction && (
        <ConfirmDialog
          destructive
          title={
            confirmAction.kind === "empty-trash"
              ? _("Empty Trash?")
              : confirmAction.items.length === 1
                ? _(
                    "Delete \"%s\" permanently?",
                    confirmAction.items[0].name ??
                      confirmAction.items[0].path.split("/").pop() ??
                      "",
                  )
                : _(
                    "Delete %d items permanently?",
                    confirmAction.items.length,
                  )
          }
          description={
            confirmAction.kind === "empty-trash"
              ? _(
                  "All items in the Trash will be permanently deleted. This action cannot be undone.",
                )
              : _("This action cannot be undone.")
          }
          confirmLabel={
            confirmAction.kind === "empty-trash"
              ? _("Empty Trash")
              : _("Delete Permanently")
          }
          onConfirm={() => {
            const action = confirmAction;
            setConfirmAction(null);
            if (action.kind === "empty-trash") {
              void emptyFsTrash(piloti).then(() => {
                void playSoundThemeEvent("trash-empty", sound.volume, sound.muted);
                reloadDir();
              });
            } else {
              permanentDeleteItems(action.items);
            }
          }}
          onCancel={() => setConfirmAction(null)}
        />
      )}
      <UndoSnackbar active={!windowId || focusedWindowId === windowId} />
    </AppSplitView>
  );
}
