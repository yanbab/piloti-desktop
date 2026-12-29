import { APPS_ROOT, appIdKey, uninstallLink } from "@/core/apps/app-link";
import { flatpakIdOf } from "@/core/apps/apps-visibility";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { infoPaneMemory, useFolderView, type FolderView } from "@/apps/files/folder-view";
import { FILES_SETTINGS, FOLDER_OPEN_DELAY_MS, ICON_ZOOM_LEVELS, LIST_ZOOM_LEVELS, NO_ENTRIES, SOUND_SETTINGS } from "@/apps/files/files-constants";
import { nextListViewSort } from "@/ui/components/ui/list-view";
import { FolderTreeView } from "@/ui/components/ui/folder-tree-view";
import { useFolderTree } from "@/ui/hooks/use-folder-tree";
import { topmostItems } from "@/core/files/folder-tree";
import * as React from "react";
import { useVfsQuery, useVfsEntryDates } from "@/ui/hooks/use-vfs";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { usePiloti } from "@/platform/shared/piloti";
import { parentPath } from "@/core/ports/vfs";
import { AlertCircleIcon, FolderIcon } from "@/ui/components/ui/symbols";
import { isOnDrive, useDrives } from "@/ui/hooks/use-drives";
import { useArchiveActions } from "@/ui/hooks/use-archive-actions";
import { groupTemplates } from "@/core/files/templates";
import { useTemplatesDirPath } from "@/ui/hooks/use-desktop-dir";
import { useLauncherItems } from "@/ui/hooks/use-launcher-items";
import { useLocalizedNames } from "@/ui/hooks/use-localized-names";
import { useInfoPane } from "@/ui/components/ui/info-pane";
import { formatListColumns, parseListColumns, withLocationColumn } from "@/core/files/list-columns";
import { readDirAccessFlags, type DirEntryAccess } from "@/platform/shared/system-commands";
import { AppSplitView } from "@/ui/components/elements/split-view";
import { FolderIconView } from "@/ui/components/ui/folder-icon-view";
import { useExternalFileDrop } from "@/ui/hooks/use-external-file-drop";
import { useFolderOps } from "@/ui/hooks/use-folder-ops";
import { entryVisual, folderEntriesToItems } from "@/core/files/folder-items";
import { FileItemContextMenu, type FileItemContextMenuState } from "@/apps/files/FileItemContextMenu";
import { useFilesHost } from "@/ui/components/files-host";
import { type IconGridItem, sortDesktopItems } from "@/core/files/desktop-icons";
import { _ } from "@/core/util/i18n";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { FileConflictDialog } from "@/ui/components/ui/file-conflict-dialog";
import { onShellEvent } from "@/core/windows/shell-events";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { APP_CATALOG } from "@/core/data/catalog";
import { registerOpenFolderPath, useOpenFolderPaths } from "@/ui/components/folder-icons";
import { tildePath } from "@/core/address/input";
import { CredentialsDialog } from "@/ui/components/ui/credentials-dialog";
import { getEmblems, subscribeEmblems, toggleEmblem } from "@/platform/shared/emblems";
import { demoFiles } from "@/core/ports/demo-files";
import { setVfsClipboard } from "@/core/files/vfs-clipboard";
import { useFileClipboard } from "@/ui/hooks/use-file-clipboard";
import { WEB_VFS_HOME, type WebVfsEntry } from "@/core/files/vfs-paths";
import { createFsFileFromTemplate, createFsFolder, createFsTextFile, emptyFsTrash, mountFsComputerEntry, listFsTemplates, subscribeFsErrors } from "@/platform/shared/fs-bridge";
import { recordCreated, restoreWithUndo, useFileUndoState } from "@/platform/shared/fs-undo";
import { playEventSound } from "@/platform/shared/event-sounds";
import { useFilesMenuBar, useFilesShortcuts, type FilesActions } from "./use-files-commands";
import { ColumnsMenu } from "./ColumnsMenu";
import { FilesBottomBar } from "./FilesBottomBar";
import { VersionsDialog } from "./VersionsDialog";
import { isVersionedPath, listHomeSnapshots } from "@/core/versions/snapshot-versions";
import { FilesConfirmDialog, type FilesConfirmation } from "./FilesConfirmDialog";
import { FilesHeader } from "./FilesHeader";
import { useFilesLocation, useFolderHistory } from "./use-files-location";
import { useFilesSidebar } from "./use-files-sidebar";
import { useFolderListing } from "./use-folder-listing";
import { useHiddenApps } from "./use-hidden-apps";
import { listApps } from "@/core/apps/apps-listing";
import { isVirtualLocation, locationKind, openDocumentPaths, planItemOpening } from "@/core/files/folder-location";
import { FilesInfoPane } from "./FilesInfoPane";
import { FolderBackgroundMenu } from "./FolderBackgroundMenu";

const lastFsErrorNotified = { key: "", time: 0 };

const itemCount = (n: number) => (n === 1 ? _("%d item", n) : _("%d items", n));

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

  const [versionsFor, setVersionsFor] = React.useState<string | null>(null);
  const [hasVersions, setHasVersions] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    void listHomeSnapshots(piloti.vfs).then((s) => !cancelled && setHasVersions(s.length > 0));
    return () => {
      cancelled = true;
    };
  }, [piloti]);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);
  const mainViewRef = React.useRef<HTMLDivElement | null>(null);
  const openFolderPaths = useOpenFolderPaths();

  const location = useFilesLocation({
    initialPath,
    piloti,
    realFilesystem,
    notify,
    openWebUrl,
    onFilter: (text) => {
      setSearchOpen(true);
      setSearchQuery(text);
    },
  });
  const { currentPath, go, selectedIds, setSelectedIds, wantedApp, setWantedApp, mountLocation } = location;
  const { remoteAddress, loginFor, field: locationField } = location;

  React.useEffect(() => {
    return registerOpenFolderPath(currentPath);
  }, [currentPath]);
  React.useEffect(() => host.showsFolder?.(currentPath), [host, currentPath]);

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
  const [showStatusBar, setShowStatusBar] = React.useState(true);
  const kind = locationKind(currentPath);
  // Built from everywhere; the others are folders of the disk.
  const isVirtualView = isVirtualLocation(kind);
  const isTrashView = kind === "trash";
  const isAppsView = kind === "apps";
  /** Its items come from several folders. */
  const isGathered = isTrashView || kind === "recents" || kind === "favorites";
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
  } = useFolderView(initialPath && !isVirtualView ? currentPath : null);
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
  const templatesDir = useTemplatesDirPath(xdgUserDirs);
  const {
    entries: vfsEntries,
    error: folderError,
    isReading,
    isMissing,
    reload: reloadDir,
  } = useFolderListing({ currentPath, piloti, realFilesystem, templatesDir, drives, notify });
  // Opened and created dates cost a process: read them only while a column shows them.
  const wantsDates =
    viewMode === "list" && (listColumns.includes("opened") || listColumns.includes("created"));
  const entryDates = useVfsEntryDates(wantsDates && !isVirtualView ? currentPath : null).data;
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
    const [itemMenu, setItemMenu] =
    React.useState<FileItemContextMenuState | null>(null);
  const [bgMenu, setBgMenu] = React.useState<{ x: number; y: number } | null>(
    null
  );
  const [columnsMenu, setColumnsMenu] = React.useState<{ x: number; y: number } | null>(null);
  // Listed when the background menu opens, not with every folder (and watched only while it is open).
  const templates =
    useVfsQuery(vfsKeys.templates(templatesDir), bgMenu ? templatesDir : null, () =>
      listFsTemplates(piloti, templatesDir),
    ).data ?? NO_ENTRIES;
  const clipboard = useFileClipboard({ onFocus: true });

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

  const openFilePaths = React.useMemo(() => openDocumentPaths(windows), [windows]);

  const archive = useArchiveActions(reloadDir, notify);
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

  const undoCtx = React.useMemo(() => ({ piloti }), [piloti]);
  const { undoLabel, redoLabel } = useFileUndoState();

  const [confirmAction, setConfirmAction] = React.useState<FilesConfirmation | null>(null);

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
    (paths, copy, dest, appNames) => latestActionsRef.current.dropPaths(paths, copy, dest, appNames),
  );

  const handleRestoreItems = React.useCallback(
    (list: readonly { path: string; id: string }[]) => {
      const restoredIds = new Set<string>();
      void restoreWithUndo(undoCtx, list.map((t) => t.path)).then(reloadDir);
      for (const target of list) restoredIds.add(target.id);
      setSelectedIds((prev) => prev.filter((id) => !restoredIds.has(id)));
    },
    [reloadDir, undoCtx, setSelectedIds]
  );

  const latestActionsRef = React.useRef<FilesActions>({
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

  useFilesShortcuts({
    windowId,
    isTrashView,
    isVirtualView,
    clipboard,
    latestActionsRef,
    setEditingLocation,
    setInfoPaneOpen,
    setSearchOpen,
    setSearchQuery,
    setShowHidden,
    setShowStatusBar,
    showStatusBar,
    setViewMode,
    focusedWindowId,
    editingLocation,
    locationInput,
    renamingId,
    setRenamingId,
    selectedIds,
    currentPath,
    handleDuplicateItems,
    handlePasteItems,
  });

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

  const { hidden: hiddenApps, hiddenOverrides, setAppHidden } = useHiddenApps(
    piloti,
    realFilesystem,
    isAppsView && showHidden,
    notify,
  );
  const listedItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (isAppsView) {
      return listApps({
        catalog: APP_CATALOG,
        installed: installedXdgApps,
        hidden: hiddenApps,
        hiddenOverrides,
        showHidden,
        webApps: settings.installedWebApps,
        query: q,
        iconUrl: getAppIconUrl,
      });
    }
    const gridItems = toItems(vfsEntries, treeSearches ? undefined : q);
    return isDesktopView ? sortDesktopItems(gridItems) : gridItems;
  }, [
    hiddenOverrides,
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
  const items = useLocalizedNames(
    useLauncherItems(listedItems, { getAppIconUrl, ensureWaylandIcons, installedXdgApps }, isDesktopView),
  );

  React.useEffect(() => {
    if (!wantedApp || !isAppsView) return;
    const wanted = appIdKey(wantedApp);
    const item = items.find(
      (candidate) => appIdKey(candidate.path.slice(APPS_ROOT.length)) === wanted,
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
  }, [wantedApp, isAppsView, items, setSelectedIds, setWantedApp]);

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
    go(WEB_VFS_HOME);
  }, [currentPath, drives, go]);

  /** The drive the window is showing, else the first one: what "Eject" means. */
  const ejectableDrive = drives.find((d) => isOnDrive(currentPath, d)) ?? drives[0];
  const openDrive = React.useCallback(
    (drive: (typeof drives)[number]) =>
      void mountDrive(drive).then((path) => {
        if (!path) return;
        go(path);
      }),
    [mountDrive, go],
  );

  const {
    sidebarRef,
    sidebarItems,
    placeLabel,
    bookmarkedPaths,
    toggleBookmark,
    onSidebarKeyDown,
    onSidebarKeyUp,
    onContentKeyDown,
  } = useFilesSidebar({
    piloti,
    realFilesystem,
    xdgUserDirs,
    drives,
    openDrive,
    ejectDrive,
    currentPath,
    go,
    contentRef: mainViewRef,
  });
  const currentTitle =
    placeLabel ??
    (remoteAddress ? decodeURIComponent(remoteAddress.split("/").pop() ?? remoteAddress) : null) ??
    (currentPath.split("/").filter(Boolean).pop() || _("Folders"));
  useWindowTitle(_(currentTitle));

  const canGoUp =
    !isTrashView &&
    !isVirtualView &&
    currentPath.startsWith("/") &&
    currentPath !== "/";

  const { canGoBack, canGoForward, navigate } = useFolderHistory(currentPath, currentTitle, go);

  const handleGoUp = () => {
    if (!canGoUp) return;
    const parent = parentPath(currentPath);
    if (parent === currentPath) return;
    go(parent);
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
    const offNewFolder = onShellEvent("piloti:files-new-folder", onNewFolder);
    const offNewFile = onShellEvent("piloti:files-new-file", onNewFile);
    return () => {
      offNewFolder();
      offNewFile();
    };
  }, [windowId]);

  React.useEffect(
    () =>
      onShellEvent("piloti:select-all", (detail, event) => {
        if (detail.windowId !== (windowId ?? null)) return;
        event.preventDefault();
        setSelectedIds(shownItems.map((i) => i.id));
      }),
    [shownItems, windowId, setSelectedIds],
  );

  const handleActivateItem = (item: IconGridItem) => {
    const plan = planItemOpening(item);
    switch (plan.kind) {
      case "entry":
        return launchXdgApp(plan.entry);
      case "builtin":
        return launchApp(plan.appId);
      case "browse":
        return openWebUrl(plan.url);
      case "mount":
        return mountLocation(plan.uri, item.name);
      case "mount-drive":
        void mountFsComputerEntry(piloti, plan.path).then((result) => {
          if ("path" in result) go(result.path);
          else notify({ appName: _("Folders"), summary: _("Could not open %s", item.name), body: result.error });
        });
        return;
      case "go":
        return go(plan.path);
      case "file":
        void openPath(plan.path, { kind: "file", name: item.name, onExtracted: () => reloadDir() });
    }
  };

  const handleOpenContainingFolder = (item: IconGridItem) => {
    const idx = item.path.lastIndexOf("/");
    const parent = idx <= 0 ? WEB_VFS_HOME : item.path.slice(0, idx);
    go(parent, [item.path]);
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
        handleActivateItem(selectedItems[0]!);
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
        setRenamingId(selectedItems[0]!.id);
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

  useFilesMenuBar({
    windowId,
    isTrashView,
    isVirtualView,
    clipboard,
    latestActionsRef,
    setEditingLocation,
    setInfoPaneOpen,
    setSearchOpen,
    setSearchQuery,
    setShowHidden,
    setShowStatusBar,
    showStatusBar,
    setViewMode,
    viewMode,
    sortBy,
    sortDir,
    showHidden,
    setSortBy,
    setSortDir,
    selectedItems,
    items,
    undoLabel,
    redoLabel,
    infoPaneOpen,
    archive,
    ejectableDrive,
    canGoUp,
    isAppsView,
    isDesktopView,
    activeZoomIndex,
    maxZoomIndex,
    currentPath,
    piloti,
    realFilesystem,
    debugMode: settings.debugMode,
    reloadDir,
    setConfirmAction,
  });

  const bgMenuElement = bgMenu ? (
    <FolderBackgroundMenu
      at={bgMenu}
      templates={groupTemplates(templates, templatesDir)}
      canPaste={Boolean(clipboard && clipboard.paths.length > 0)}
      onClose={() => setBgMenu(null)}
      onNewFolder={handleNewFolder}
      onNewTextFile={handleNewTextFile}
      onNewFromTemplate={handleNewFromTemplate}
      onPaste={handlePasteItems}
      onOpenTerminal={() => launchApp("terminal", { payload: currentPath, forceNew: true })}
    />
  ) : null;

  const cutPaths = React.useMemo(
    () => (clipboard?.mode === "cut" ? new Set(clipboard.paths) : undefined),
    [clipboard],
  );
  const infoPaneNode = infoPaneOpen ? (
    <FilesInfoPane
      pane={infoPane}
      currentPath={currentPath}
      currentTitle={currentTitle}
      selectedIds={selectedIds}
      selectedItems={selectedItems}
      shownItems={shownItems}
      isVirtualListing={isVirtualView}
      isVirtualView={isVirtualView}
      isTrashView={isTrashView}
      isReading={isReading}
      accentColor={settings.accentColor}
      piloti={piloti}
      realFilesystem={realFilesystem}
      reloadDir={reloadDir}
    />
  ) : null;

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
        <FilesHeader
          windowId={windowId}
          title={currentTitle}
          field={locationField}
          isTrashView={isTrashView}
          isEmpty={items.length === 0}
          favorite={isVirtualView || isTrashView ? null : isCurrentFavorite}
          onToggleFavorite={() => toggleEmblem(currentPath, "favorite")}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onNavigate={navigate}
          searchOpen={searchOpen}
          onSearchOpenChange={(open) => {
            setEditingLocation(false);
            setSearchOpen(open);
          }}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          searchInputRef={searchInputRef}
          onEmptyTrash={() => setConfirmAction({ kind: "empty-trash" })}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          infoPane={infoPane}
          computerModel={settings.computerModel}
        />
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
        {folderError ? (
          <EmptyState
            tone="error"
            icon={<AlertCircleIcon />}
            title={_("Cannot open folder")}
            description={
              folderError instanceof Error ? folderError.message : String(folderError)
            }
          />
        ) : isMissing ? (
          <EmptyState tone="error" icon={<AlertCircleIcon />} title={_("This folder does not exist")} />
        ) : isReading ? null : shownItems.length === 0 ? (
          <EmptyState
            icon={<FolderIcon />}
            title={
              isTrashView
                ? _("Trash is empty")
                : kind === "favorites"
                  ? _("No favorites yet")
                  : kind === "network" || kind === "computer" || kind === "recents" || kind === "apps"
                    ? _("Nothing here")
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
              isGathered
                ? withLocationColumn(listColumns)
                : listColumns
            }
            onColumnsChange={(next) =>
              setListColumns(
                formatListColumns(
                  isGathered
                    ? next.filter((c) => c !== "location")
                    : next,
                ),
              )
            }
            locationLabel={isTrashView ? _("Original Location") : _("Location")}
            locationOf={
              isGathered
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
        {showStatusBar && (
          <FilesBottomBar
            text={
              isReading
                ? null
                : selectedItems.length > 0
                  ? // Those still here: items moved away leave the selection.
                    _("%d selected", selectedItems.length)
                  : itemCount(shownItems.length)
            }
            zoom={activeZoomIndex}
            maxZoom={maxZoomIndex}
            zoomDisabled={isDesktopView}
            onZoom={viewMode === "list" ? setListZoomIndex : setGridZoomIndex}
          />
        )}
      </div>

      {/* Shared Icon Right-Click Menu */}
      <FileItemContextMenu
        menu={itemMenu}
        context={isGathered ? (kind as "trash" | "favorites" | "recents") : "normal"}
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
        onOpenContainingFolder={handleOpenContainingFolder}
        onShowOriginal={(target) => {
          const dest = target.symlinkTarget;
          if (!dest) return;
          launchApp("nautilus", { payload: `reveal:${dest}`, forceNew: true });
        }}
        onRestoreItems={handleRestoreItems}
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
        onVersions={hasVersions ? (target) => isVersionedPath(target.path) && setVersionsFor(target.path) : undefined}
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
        <ColumnsMenu
          at={columnsMenu}
          columns={listColumns}
          onChange={(columns) => setListColumns(formatListColumns(columns))}
          onClose={() => setColumnsMenu(null)}
        />
      )}

      {/* Empty Space Context Menu */}
      {bgMenuElement}
      {loginFor && (
        <CredentialsDialog
          location={loginFor.uri}
          fields={loginFor.fields}
          allowAnonymous={/^smb:/i.test(loginFor.uri)}
          message={loginFor.rejected ? _("Wrong user name or password") : undefined}
          onSubmit={(credentials) => mountLocation(loginFor.uri, loginFor.name, credentials)}
          onCancel={location.cancelLogin}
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
      {versionsFor && (
        <VersionsDialog
          path={versionsFor}
          onOpen={(p) => void openPath(p)}
          onClose={() => setVersionsFor(null)}
          onChanged={reloadDir}
        />
      )}
      {confirmAction && (
        <FilesConfirmDialog
          action={confirmAction}
          onConfirm={() => {
            setConfirmAction(null);
            if (confirmAction.kind === "empty-trash") {
              void emptyFsTrash(piloti).then(() => {
                playEventSound(piloti, "trash-empty", sound);
                reloadDir();
              });
            } else {
              permanentDeleteItems(confirmAction.items);
            }
          }}
          onCancel={() => setConfirmAction(null)}
        />
      )}
    </AppSplitView>
  );
}
