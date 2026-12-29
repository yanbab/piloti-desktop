import { DndKitDragSession } from "@/ui/dnd/dnd-kit-session";
import { emptyFsTrash } from "@/platform/shared/fs-bridge";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import * as React from "react";
import { DROP_SLOT_ATTR } from "@/ui/dnd/list-drop";
import { useVfsQuery, useVfsRefresh } from "@/ui/hooks/use-vfs";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { closestCenter, DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { arrayMove, horizontalListSortingStrategy, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { DRAG_THRESHOLD, dragFlyBackAnimation } from "@/ui/fx/drag-feedback";
import { createPortal } from "react-dom";
import { emitShellEvent } from "@/core/windows/shell-events";
import { countRender } from "@/core/util/render-stats";
import { usePiloti } from "@/platform/shared/piloti";
import { ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/ui/components/ui/context-menu";
import { Dock as DockSurface, DockItem, DockSeparator } from "@/ui/components/ui/dock";
import { resolveXdgVisualStyle, useApps } from "@/ui/context/AppsContext";
import { useSystemActions, useWindowActions, useWindowManagerSelector, useDesktopSettings, useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { WindowManagerStoreContext } from "@/ui/context/windows/window-manager-store";
import { matchXdgEntryForWaylandWindow } from "xdg-desktop-entry";
import { useQuicklist } from "@/ui/hooks/use-quicklist";
import { storeLink } from "@/core/apps/app-link";
import { APP_CATALOG, type AppDefinition } from "@/core/data/catalog";
import { getHostnameFallbackTitle, getWebAppFaviconUrl } from "@/core/data/web-apps";
import { useAltKey } from "@/ui/hooks/use-alt-key";
import { WEB_VFS_TRASH } from "@/core/files/vfs-paths";
import { useDrives } from "@/ui/hooks/use-drives";
import { subscribeStartupTimeouts } from "@/core/apps/startup-notification";
import { DockMenuFiles } from "@/shell/dock/DockMenuFiles";
import { DOCK_DRIVE_PREFIX, DOCK_TRASH_ID, DockDrives, DockTrashDrop, EjectBadge } from "@/shell/dock/DockDrives";
import type { DriveInfo } from "@/core/ports/hardware";
import { _ } from "@/core/util/i18n";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { cn } from "@/core/util/utils";
import { setXdgAppUrgent } from "@/core/xdg/xdg-badge-count";
import { getLiveIcons, setAppLiveIcon, subscribeLiveIcons } from "@/core/apps/dock-live-icon";
import { useXdgAppBadgeCounts, useXdgAppProgress, useXdgAppUrgent } from "@/ui/hooks/use-xdg-badges";
import { dockFolderLabel } from "@/shell/dock/dock-folders";
import { DockFolderStack } from "./DockFolderStack";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { DROP_FOLDER_SLOT_ATTR, useDockDrops } from "./use-dock-drops";
import { SortableDockTile } from "./SortableDockTile";

const DOCK_FOLDER_SORT_PREFIX = "dock-folder:";

/** A drive only meets the Trash (to eject); apps and folders only meet each other. */
const dockCollisionDetection: CollisionDetection = (args) => {
  if (String(args.active.id).startsWith(DOCK_DRIVE_PREFIX)) {
    return pointerWithin({
      ...args,
      droppableContainers: args.droppableContainers.filter((c) => c.id === DOCK_TRASH_ID),
    });
  }
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((c) => c.id !== DOCK_TRASH_ID),
  });
};

export const Dock = React.memo(function Dock() {
  countRender("Dock");
  const piloti = usePiloti();
  const { realFilesystem } = useCapabilities();
  const settings = useDesktopSettings(["debugMode", "dockAutoHide", "dockFolders", "dockMagnification", "dockMagnificationSize", "dockPosition", "dockSize", "dockTooltips", "installedWebApps", "pinnedAppIds"]);
  const updateSettings = useUpdateSettings();
  const { pushNotification } = useSystemActions();
  const wmStore = React.useContext(WindowManagerStoreContext);
  const {
    installedXdgApps,
    getAppIconUrl,
    dockIconsReady,
    xdgUserDirs,
    launchXdgEntry,
  } = useApps();
  // Only what the Dock draws: moving/resizing a window must not re-render it.
  const { windows, focusedWindowId, launchingApps, registerDockRef } =
    useWindowManagerSelector((wm) => ({
      windows: wm.windows.map((w) => ({
        id: w.id,
        appId: w.appId,
        title: w.title,
        minimized: w.minimized,
        ready: w.ready,
        workspace: w.workspace,
        pinned: w.pinned,
        browserWindowId: w.browserWindowId,
        iconName: w.iconName,
        iconUrl: w.iconUrl,
        payload: w.payload,
      })),
      focusedWindowId: wm.focusedWindowId,
      launchingApps: wm.launchingApps,
      registerDockRef: wm.registerDockRef,
    }));
  const {
    launchApp,
    launchXdgApp,
    openWebUrl,
    focusWindow,
    closeWindow,
    forceQuitApp,
    toggleMinimizeWindow,
    setLauncherOpen,
  } = useWindowActions();
  const altPressed = useAltKey();

  const [entered, setEntered] = React.useState(false);

  React.useEffect(() => {
    if (!dockIconsReady || entered) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [dockIconsReady, entered]);
  const [dragDockSize, setDragDockSize] = React.useState<number | null>(null);
  const [resizingDock, setResizingDock] = React.useState(false);
  const [draggingAppId, setDraggingAppId] = React.useState<string | null>(null);
  const [dropTargetAppId, setDropTargetAppId] = React.useState<string | null>(
    null
  );

  const [openStack, setOpenStack] = React.useState<{
    path: string;
    anchor: DOMRect;
  } | null>(null);
  const { dockFoldersRef, pinnedIdsRef, dockFolders, removeFolderFromDock, placingApp, itemDragged } = useDockDrops({
    piloti,
    settings,
    updateSettings,
    xdgUserDirs,
    realFilesystem,
    installedXdgApps,
    launchApp,
    setOpenStack,
    setDropTargetAppId,
  });

  const [contextTarget, setContextTarget] = React.useState<
    { kind: "dock" } | { kind: "trash" } | { kind: "drive"; id: string } | { kind: "app"; appId: string } | { kind: "folder"; path: string }
  >({ kind: "dock" });
  const [contextMenuOpen, setContextMenuOpen] = React.useState(false);
  // Folders and the trash stay closed on hover: they open while their menu or a
  // window on them is open (the folder a Folders window was opened on).
  const windowOpenOn = (path: string) =>
    windows.some((w) => w.appId === "nautilus" && !w.minimized && w.payload === path);
  const menuOpenOn = (kind: "trash" | "folder", path?: string) =>
    contextMenuOpen &&
    contextTarget.kind === kind &&
    (kind === "trash" || (contextTarget.kind === "folder" && contextTarget.path === path));
  const { drives, mount: mountDrive, eject: ejectDrive } = useDrives(pushNotification);
  const xdgBadgeCounts = useXdgAppBadgeCounts();
  const xdgProgress = useXdgAppProgress();
  const xdgUrgent = useXdgAppUrgent();
  const liveIcons = React.useSyncExternalStore(subscribeLiveIcons, getLiveIcons, getLiveIcons);
  // An app that closes cannot always say so (its frame or process is gone): no window, no live icon.
  const windowAppIds = windows.map((w) => w.appId.toLowerCase()).join(",");
  React.useEffect(() => {
    const open = new Set(windowAppIds.split(","));
    for (const key of Object.keys(liveIcons)) if (!open.has(key)) setAppLiveIcon(key, null);
  }, [liveIcons, windowAppIds]);
  const didReorderRef = React.useRef(false);
  const dockTilesRef = React.useRef<Map<string, HTMLElement>>(new Map());
  const dockPosition = settings.dockPosition ?? "bottom";
  const isVerticalDock = dockPosition === "left" || dockPosition === "right";
  const effectivePinnedIds = settings.pinnedAppIds;
  const [viewportSize, setViewportSize] = React.useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  }));
  React.useEffect(() => {
    let rafId = 0;
    const onResize = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        setViewportSize({ width: window.innerWidth, height: window.innerHeight });
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, []);
  const totalSlots = Math.max(1, effectivePinnedIds.length + dockFolders.length + 2);
  const availableSpan = isVerticalDock
    ? viewportSize.height - 96
    : viewportSize.width - 48;
  // Each tile costs its size + the 8px gap; the dock adds ~14px of padding.
  const maxDockSizeForSpace = Math.max(
    24,
    Math.min(96, Math.floor((availableSpan - 14) / totalSlots) - 8),
  );
  const activeDockSize = Math.min(
    96,
    Math.max(24, dragDockSize ?? settings.dockSize),
    maxDockSizeForSpace,
  );
  // Live with the Trash folder's watch; focus re-checks too.
  const trashEmpty =
    useVfsQuery(vfsKeys.trashEmpty(WEB_VFS_TRASH), WEB_VFS_TRASH, async () => {
      return ((await piloti.vfs.list(WEB_VFS_TRASH)) ?? []).length === 0;
    }).data ?? true;
  const refreshVfs = useVfsRefresh();
  const refreshTrashStatus = React.useCallback(
    async () => refreshVfs(vfsKeys.trashEmpty(WEB_VFS_TRASH)),
    [refreshVfs],
  );
  React.useEffect(() => {
    const refresh = () => void refreshTrashStatus();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refreshTrashStatus]);

  const resolveAppDefinition = React.useCallback(
    (appId: string): AppDefinition | null => {
      const catalogMatch = APP_CATALOG.find((a) => a.id === appId);
      if (catalogMatch) return catalogMatch;

      const xdgMatch = installedXdgApps.find(
        (e) =>
          e.appId === appId ||
          e.desktopId === appId ||
          e.appId.toLowerCase() === appId.toLowerCase()
      );
      if (xdgMatch) {
        const visual = resolveXdgVisualStyle(xdgMatch);
        return {
          id: xdgMatch.appId,
          name: xdgMatch.name,
          shortName: xdgMatch.name,
          description: xdgMatch.comment ?? "Installed Application",
          category: "Utilities",
          iconName:
            visual.iconName === "notes" ? "file-text" : visual.iconName,
          iconUrl: xdgMatch.iconUrl ?? getAppIconUrl(xdgMatch.appId),
          pinnedByDefault: false,
          defaultSize: { width: 740, height: 480 },
          menus: [],
        };
      }

      const webMatch = (settings.installedWebApps ?? []).find(
        (a) => a.id === appId
      );
      if (webMatch) {
        return {
          id: webMatch.id,
          name: webMatch.title,
          shortName: webMatch.title,
          description: webMatch.url,
          category: "Utilities",
          iconName: "globe",
          iconUrl: webMatch.iconUrl || getWebAppFaviconUrl(webMatch.url),
          isWebApp: true,
          pinnedByDefault: false,
          defaultSize: { width: 1040, height: 720 },
          menus: [],
        };
      }

      const winMatch = windows.find((w) => w.appId === appId);
      if (winMatch) {
        const isWebApp = Boolean(winMatch.browserWindowId);
        return {
          id: winMatch.appId,
          name: winMatch.title,
          shortName: winMatch.title,
          description: "Running Application",
          category: "Utilities",
          iconName: (winMatch.iconName as AppDefinition["iconName"]) || "sparkles",
          iconUrl:
            winMatch.iconUrl ??
            (isWebApp ? undefined : getAppIconUrl(winMatch.appId)),
          isWebApp,
          pinnedByDefault: false,
          defaultSize: { width: 720, height: 480 },
          menus: [],
        };
      }

      if (appId.startsWith("webview:")) {
        const rawUrl = appId.slice("webview:".length);
        const title = getHostnameFallbackTitle(rawUrl) || "Web View";
        return {
          id: appId,
          name: title,
          shortName: title,
          description: rawUrl,
          category: "Utilities",
          iconName: "globe",
          iconUrl: getWebAppFaviconUrl(rawUrl),
          isWebApp: true,
          pinnedByDefault: false,
          defaultSize: { width: 1040, height: 720 },
          menus: [],
        };
      }

      return null;
    },
    [getAppIconUrl, installedXdgApps, settings.installedWebApps, windows]
  );

  const firstSeenOrderRef = React.useRef<Map<string, number>>(new Map());
  const nextSeenCounterRef = React.useRef(0);

  // Build list of Dock apps: pinned apps + launching apps + running apps
  const dockApps = React.useMemo<AppDefinition[]>(() => {
    const pinnedDefs = effectivePinnedIds
      .map((id) => resolveAppDefinition(id))
      .filter((a): a is AppDefinition => Boolean(a));

    const seenSet = new Set(pinnedDefs.map((a) => a.id));
    const extras: AppDefinition[] = [];

    for (const appId of launchingApps) {
      if (!seenSet.has(appId)) {
        const def = resolveAppDefinition(appId);
        if (def) {
          seenSet.add(def.id);
          extras.push(def);
        }
      }
    }

    for (const win of windows) {
      if (!seenSet.has(win.appId)) {
        seenSet.add(win.appId);
        const def = resolveAppDefinition(win.appId);
        if (def) {
          extras.push(def);
        }
      }
    }

    const orderMap = firstSeenOrderRef.current;
    const activeExtraIds = new Set(extras.map((a) => a.id));
    for (const key of Array.from(orderMap.keys())) {
      if (!activeExtraIds.has(key)) {
        orderMap.delete(key);
      }
    }
    for (const app of extras) {
      if (!orderMap.has(app.id)) {
        orderMap.set(app.id, nextSeenCounterRef.current++);
      }
    }
    extras.sort(
      (a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0)
    );

    return [...pinnedDefs, ...extras];
  }, [effectivePinnedIds, launchingApps, resolveAppDefinition, windows]);

  const dockAppsRef = React.useRef(dockApps);
  dockAppsRef.current = dockApps;
  React.useEffect(() => {
    return subscribeStartupTimeouts((appId) => {
      const cleanId = appId.replace(/\.desktop$/i, "");
      const app = dockAppsRef.current.find(
        (a) => a.id === appId || a.id.replace(/\.desktop$/i, "") === cleanId,
      );
      const name = app ? _(app.name) : cleanId;
      pushNotification({
        appName: name,
        summary: _("%s did not start").replace("%s", name),
        body: _("No window appeared within 20 seconds."),
      });
    });
  }, [pushNotification]);

  // Reordering pinned apps with dnd-kit: neighbours slide aside with a springy transition,
  // the dragged icon is a DragOverlay that follows the pointer, and drop animates into place.
  const updateSettingsRef = React.useRef(updateSettings);
  updateSettingsRef.current = updateSettings;
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_THRESHOLD } }),
  );
  const [dragOverlay, setDragOverlay] = React.useState<{ id: string; size: number } | null>(null);
  // A drive dropped on the Trash is ejected: its icon goes, it does not fly back.
  const [droppedOnTrash, setDroppedOnTrash] = React.useState(false);
  const drivesRef = React.useRef(drives);
  drivesRef.current = drives;
  const ejectDriveRef = React.useRef(ejectDrive);
  ejectDriveRef.current = ejectDrive;
  const onDockDragStart = React.useCallback((e: DragStartEvent) => {
    didReorderRef.current = true;
    setDroppedOnTrash(false);
    const rect = e.active.rect.current.initial;
    setDraggingAppId(String(e.active.id));
    setDragOverlay({ id: String(e.active.id), size: Math.round(rect?.width ?? 48) });
  }, []);
  const onDockDragEnd = React.useCallback((e: DragEndEvent) => {
    setDraggingAppId(null);
    setDragOverlay(null);
    const activeId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : "";
    if (activeId.startsWith(DOCK_DRIVE_PREFIX)) {
      if (overId === DOCK_TRASH_ID) {
        const drive = drivesRef.current.find((d) => d.id === activeId.slice(DOCK_DRIVE_PREFIX.length));
        if (drive && !drive.ejecting) {
          setDroppedOnTrash(true);
          void ejectDriveRef.current(drive);
        }
      }
    } else if (activeId.startsWith(DOCK_FOLDER_SORT_PREFIX) && overId.startsWith(DOCK_FOLDER_SORT_PREFIX)) {
      const current = dockFoldersRef.current;
      const from = current.indexOf(activeId.slice(DOCK_FOLDER_SORT_PREFIX.length));
      const to = current.indexOf(overId.slice(DOCK_FOLDER_SORT_PREFIX.length));
      if (from >= 0 && to >= 0 && from !== to) {
        updateSettingsRef.current({ dockFolders: arrayMove([...current], from, to) });
      }
    } else {
      const current = pinnedIdsRef.current;
      const from = current.indexOf(activeId);
      const to = e.over ? current.indexOf(overId) : -1;
      if (from >= 0 && to >= 0 && from !== to) {
        updateSettingsRef.current({ pinnedAppIds: arrayMove([...current], from, to) });
      }
    }
    requestAnimationFrame(() => {
      didReorderRef.current = false;
    });
  }, [dockFoldersRef, pinnedIdsRef]);
  const onDockDragCancel = React.useCallback(() => {
    setDraggingAppId(null);
    setDragOverlay(null);
    requestAnimationFrame(() => {
      didReorderRef.current = false;
    });
  }, []);

  const focusedAppId = windows.find((w) => w.id === focusedWindowId)?.appId;
  React.useEffect(() => {
    if (focusedAppId && xdgUrgent[focusedAppId.toLowerCase()]) {
      setXdgAppUrgent(focusedAppId, false);
    }
  }, [focusedAppId, xdgUrgent]);

  const [launchNonces, setLaunchNonces] = React.useState<Record<string, number>>({});
  const handleDockAppClick = (appId: string) => {
    setXdgAppUrgent(appId, false);
    const appWins = windows.filter((w) => w.appId === appId);
    if (appWins.length === 0) {
      setLaunchNonces((prev) => ({ ...prev, [appId]: (prev[appId] ?? 0) + 1 }));
      const webApp = (settings.installedWebApps ?? []).find((a) => a.id === appId);
      const xdgEntry = installedXdgApps.find(
        (e) => e.appId === appId || e.desktopId === appId
      );
      if (webApp) {
        // A pinned web app opens as a page of the Browser, like in the Launcher.
        openWebUrl(webApp.url);
      } else if (xdgEntry) {
        launchXdgApp(xdgEntry);
      } else {
        launchApp(appId);
      }
      return;
    }
    // Every window of the app comes to the front, never minimising: the minimised
    // ones first, so the one last used stays on top.
    const zById = new Map(wmStore?.get().windows.map((w) => [w.id, w.zIndex]) ?? []);
    const ordered = [...appWins].sort(
      (a, b) => Number(b.minimized) - Number(a.minimized) || (zById.get(a.id) ?? 0) - (zById.get(b.id) ?? 0),
    );
    for (const win of ordered) focusWindow(win.id);
    const top = ordered[ordered.length - 1]!;
    if (!top.pinned) updateSettings({ activeWorkspace: top.workspace });
    emitShellEvent("piloti:keyboard-to-window");
  };

  const togglePinApp = (appId: string) => {
    const isPinned = settings.pinnedAppIds.includes(appId);
    updateSettings({
      pinnedAppIds: isPinned
        ? settings.pinnedAppIds.filter((id) => id !== appId)
        : [...settings.pinnedAppIds, appId],
    });
  };

  const handleOpenTrash = () => {
    launchApp("nautilus", {
      payload: WEB_VFS_TRASH,
    });
  };

  const handleOpenDrive = (drive: DriveInfo) =>
    void mountDrive(drive).then((path) => {
      if (path) launchApp("nautilus", { payload: path });
    });

  const [confirmEmptyTrash, setConfirmEmptyTrash] = React.useState(false);

  const handleEmptyTrash = async () => {
    setConfirmEmptyTrash(false);
    await emptyFsTrash(piloti);
    await refreshTrashStatus();
  };

  const contextApp =
    contextTarget.kind === "app"
      ? dockApps.find((a) => a.id === contextTarget.appId)
      : undefined;
  const contextAppWins = contextApp
    ? windows.filter((w) => w.appId === contextApp.id)
    : [];
  const contextAppRunning = contextAppWins.length > 0;
  // The app's own entries: its quicklist, and the actions of its `.desktop`.
  // Piloti's apps declare none, whatever shares their name on the system.
  const contextEntry =
    contextApp && !APP_CATALOG.some((a) => a.id === contextApp.id && a.builtinComponent)
      ? matchXdgEntryForWaylandWindow(installedXdgApps, contextApp.id)
      : undefined;
  const desktopActions = contextEntry?.actions ?? [];
  const quicklist = useQuicklist(
    contextApp ? [contextApp.id, contextEntry?.desktopId ?? contextApp.id] : undefined,
  );
  // The id the App Market knows this app by, when it lists it: built-in apps,
  // installed web apps and Flatpaks (not the system's packages).
  const storeId = !contextApp
    ? undefined
    : APP_CATALOG.some((a) => a.id === contextApp.id && a.builtinComponent)
      ? contextApp.id === "applications"
        ? undefined
        : contextApp.id
      : (settings.installedWebApps.find((w) => w.id === contextApp.id)?.id ??
        contextEntry?.rawGroups?.["Desktop Entry"]?.["X-Flatpak"]);
  // "New Window" once: the app's own takes the place of the shell's; none for an app with a single window.
  const hasOwnNewWindow =
    isSingleWindowApp(contextApp?.id) || desktopActions.some((a) => /^new[-_]?window$/i.test(a.id));
  const contextAppPinned = contextApp
    ? settings.pinnedAppIds.includes(contextApp.id)
    : false;

  const handleDockContextCapture = (e: React.MouseEvent) => {
    const raw = (e.target as HTMLElement | null)
      ?.closest<HTMLElement>("[data-dock-context]")
      ?.getAttribute("data-dock-context");
    if (raw === "trash") {
      setContextTarget({ kind: "trash" });
    } else if (raw?.startsWith("drive:")) {
      setContextTarget({ kind: "drive", id: raw.slice("drive:".length) });
    } else if (raw?.startsWith("folder:")) {
      setContextTarget({ kind: "folder", path: raw.slice(7) });
    } else if (raw?.startsWith("app:")) {
      setContextTarget({ kind: "app", appId: raw.slice(4) });
    } else {
      setContextTarget({ kind: "dock" });
    }
  };

  const dockWrapperClass =
    dockPosition === "left"
      ? "pointer-events-none fixed inset-y-0 left-0 z-100 flex flex-row items-center"
      : dockPosition === "right"
        ? "pointer-events-none fixed inset-y-0 right-0 z-100 flex flex-row-reverse items-center"
        : "pointer-events-none fixed inset-x-0 bottom-0 z-100 flex flex-col items-center";

  // Both separators resize the Dock by dragging.
  const separatorResize = {
    resizable: true,
    resizeSize: activeDockSize,
    minSize: 24,
    maxSize: maxDockSizeForSpace,
    onResizingChange: (dragging: boolean) => {
      setResizingDock(dragging);
      if (!dragging) setDragDockSize(null);
    },
    onResize: (next: number) => setDragDockSize(next),
    onResizeCommit: (finalSize: number) => {
      setDragDockSize(null);
      updateSettings({ dockSize: finalSize });
    },
  };
  const overlayDrive = dragOverlay?.id.startsWith(DOCK_DRIVE_PREFIX)
    ? drives.find((d) => d.id === dragOverlay.id.slice(DOCK_DRIVE_PREFIX.length))
    : undefined;

  const sortableIds = dockApps
    .filter((a) => settings.pinnedAppIds.includes(a.id))
    .map((a) => a.id);
  const overlayApp = dragOverlay ? dockApps.find((a) => a.id === dragOverlay.id) : undefined;

  return (
    <DndContext
      sensors={dndSensors}
      collisionDetection={dockCollisionDetection}
      onDragStart={onDockDragStart}
      onDragEnd={onDockDragEnd}
      onDragCancel={onDockDragCancel}
    >
      <DndKitDragSession />
    <SortableContext
      items={sortableIds}
      strategy={isVerticalDock ? verticalListSortingStrategy : horizontalListSortingStrategy}
    >
    <div className={dockWrapperClass}>
      <ContextMenu onOpenChange={setContextMenuOpen}>
        <ContextMenuTrigger
          onContextMenuCapture={handleDockContextCapture}
          render={
            <DockSurface
              size={activeDockSize}
              position={dockPosition}
              magnification={
                settings.dockMagnification && !resizingDock && !draggingAppId && !placingApp && !itemDragged
                  ? Math.max(settings.dockMagnificationSize, activeDockSize + 12)
                  : undefined
              }
              autoHide={settings.dockAutoHide}
              tooltips={settings.dockTooltips}
              // Debug mode shows the Dock at once, with whatever icons arrived.
              hidden={!entered && !settings.debugMode}
              resizing={resizingDock || draggingAppId !== null || placingApp}
              className="pointer-events-auto"
              data-dock-app-id="__dock__"
              // A click acts on a window, which keeps the keyboard (Tab still reaches the Dock).
              onMouseDown={(e: React.MouseEvent) => {
                if (e.currentTarget.contains(e.target as Node)) e.preventDefault();
              }}
            />
          }
        >
          {/* Pinned, Launching & Running Applications */}
          {dockApps.map((app, index) => {
            const appWins = windows.filter((w) => w.appId === app.id);
            const readyWins = appWins.filter((w) => w.ready !== false);
            const hasUnreadyWin = appWins.some((w) => w.ready === false);
            const isRunning = readyWins.length > 0;
            const isLaunching = launchingApps.includes(app.id) || hasUnreadyWin;
            const isPinned = settings.pinnedAppIds.includes(app.id);

            const renderTile = (
              sortable: ReturnType<typeof useSortable> | null,
            ) => (
              <DockItem
                key={app.id}
                label={_(app.name)}
                running={isRunning}
                runningCount={readyWins.length}
                launching={isLaunching}
                urgent={Boolean(
                  xdgUrgent[app.id.toLowerCase()] ||
                    (app.command && xdgUrgent[app.command.toLowerCase()])
                )}
                progress={(() => {
                  const key = app.id.toLowerCase();
                  if (key in xdgProgress) return xdgProgress[key];
                  const cmd = app.command?.toLowerCase();
                  if (cmd && cmd in xdgProgress) return xdgProgress[cmd];
                  return undefined;
                })()}
                tileRef={(node) => {
                  registerDockRef(app.id, node);
                  sortable?.setNodeRef(node);
                  if (node) {
                    dockTilesRef.current.set(app.id, node);
                  } else {
                    dockTilesRef.current.delete(app.id);
                  }
                }}
                tileProps={{
                  ...(sortable?.listeners ?? {}),
                  style: sortable
                    ? {
                        transform: CSS.Translate.toString(sortable.transform),
                        transition: sortable.transition,
                        opacity: sortable.isDragging ? 0 : undefined,
                      }
                    : undefined,
                  "data-dock-context": `app:${app.id}`,
                  "data-dock-pinned-id": isPinned ? app.id : undefined,
                  "data-dock-app-id": app.id,
                  [DROP_SLOT_ATTR]: isPinned ? app.id : undefined,
                  onAuxClick: (e) => {
                    if (e.button === 1 && isRunning) {
                      e.preventDefault();
                      e.stopPropagation();
                      const targetWin =
                        appWins.find((w) => w.id === focusedWindowId) ??
                        appWins[appWins.length - 1];
                      if (targetWin) closeWindow(targetWin.id);
                    }
                  },
                  onClickCapture: (e) => {
                    if (didReorderRef.current) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  },
                }}
                className={
                  dropTargetAppId === app.id
                      ? "scale-110 rounded-ui-box bg-ui-accent/20 ring-2 ring-ui-accent/80 transition-transform"
                      : undefined
                }
                onClick={(e) => {
                  captureLaunchOriginFromElement(e.currentTarget);
                  handleDockAppClick(app.id);
                }}
              >
                <div className="relative size-full">
                  <AppSquircleIcon
                    iconName={app.iconName}
                    iconUrl={liveIcons[app.id.toLowerCase()] ?? app.iconUrl ?? getAppIconUrl(app.id)}
                    fallbackIconUrl={
                      app.isWebApp ? getAppIconUrl("browser") : undefined
                    }
                    squircle={app.isWebApp}
                    playNonce={launchNonces[app.id]}
                    className="size-full"
                    glyphClassName="size-[56%]"
                  />
                  {isLaunching && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -right-0.5 -bottom-0.5 z-20 flex size-4 items-center justify-center rounded-full bg-ui-window/90 shadow-sm ring-1 ring-ui-label/15"
                    >
                      <span className="size-2.5 animate-spin rounded-full border-[1.75px] border-ui-accent border-t-transparent motion-reduce:animate-none" />
                    </span>
                  )}
                  {(() => {
                    const badge =
                      xdgBadgeCounts[app.id.toLowerCase()] ??
                      (app.command
                        ? xdgBadgeCounts[app.command.toLowerCase()]
                        : undefined);
                    if (!badge || !badge.visible || badge.count <= 0) return null;
                    return (
                      <span
                        aria-label={`${badge.count} updates`}
                        className="pointer-events-none absolute -top-1 -right-1 z-20 flex h-4 min-w-4 items-center justify-center rounded-full bg-ui-accent px-1.5 text-ui-caption leading-none font-semibold text-white shadow-sm ring-1 ring-black/10 tabular-nums"
                      >
                        {badge.count > 99 ? "99+" : badge.count}
                      </span>
                    );
                  })()}
                </div>
              </DockItem>
            );
            if (isPinned) {
              return (
                <SortableDockTile key={app.id} id={app.id}>
                  {renderTile}
                </SortableDockTile>
              );
            }
            // Apps that run without being kept in the Dock stand apart.
            const first = index > 0 && settings.pinnedAppIds.includes(dockApps[index - 1]!.id);
            return (
              <React.Fragment key={app.id}>
                {first && <DockSeparator {...separatorResize} />}
                {renderTile(null)}
              </React.Fragment>
            );
          })}

          {/* Trash Separator (drag up/down to resize Dock) & XDG Trash Icon */}
          <DockSeparator data-dock-separator="" {...separatorResize} />

          <SortableContext
            items={dockFolders.map((p) => `${DOCK_FOLDER_SORT_PREFIX}${p}`)}
            strategy={isVerticalDock ? verticalListSortingStrategy : horizontalListSortingStrategy}
          >
          {dockFolders.map((folderPath) => {
            const label = dockFolderLabel(folderPath);
            const stackOpen = openStack?.path === folderPath;
            const folderKey = `folder:${folderPath}`;
            const progressKey = folderKey.toLowerCase();
            return (
              <SortableDockTile key={folderKey} id={`${DOCK_FOLDER_SORT_PREFIX}${folderPath}`}>
                {(sortable) => (
                  <DockItem
                    label={stackOpen ? undefined : label}
                    tileRef={sortable.setNodeRef}
                    tileProps={{
                      ...sortable.listeners,
                      style: {
                        transform: CSS.Translate.toString(sortable.transform),
                        transition: sortable.transition,
                        opacity: sortable.isDragging ? 0 : undefined,
                      },
                      "data-dock-context": folderKey,
                      "data-dock-folder-path": folderPath,
                      "data-vfs-drop-path": folderPath,
                      [DROP_FOLDER_SLOT_ATTR]: folderPath,
                      onClickCapture: (e) => {
                        if (didReorderRef.current) {
                          e.preventDefault();
                          e.stopPropagation();
                        }
                      },
                    }}
                    progress={
                      progressKey in xdgProgress ? xdgProgress[progressKey] : undefined
                    }
                    urgent={Boolean(xdgUrgent[progressKey])}
                    onClick={(e) => {
                      const tile = e.currentTarget.parentElement ?? e.currentTarget;
                      setXdgAppUrgent(folderKey, false);
                      setOpenStack(
                        stackOpen
                          ? null
                          : { path: folderPath, anchor: tile.getBoundingClientRect() }
                      );
                    }}
                  >
                    <AppSquircleIcon
                      iconUrl={getAppIconUrl("folder")}
                      iconName="folder"
                      open={stackOpen || menuOpenOn("folder", folderPath) || windowOpenOn(folderPath)}
                      animateOnHover={false}
                      className="size-full"
                    />
                  </DockItem>
                )}
              </SortableDockTile>
            );
          })}
          </SortableContext>

          <DockDrives
            drives={drives}
            iconUrl={(drive) => getAppIconUrl(drive.kind === "optical" ? "__optical_drive__" : "__usb_drive__")}
            onOpen={(drive, tile) => {
              captureLaunchOriginFromElement(tile);
              handleOpenDrive(drive);
            }}
            suppressClick={() => didReorderRef.current}
          />

          <DockTrashDrop>
            {({ setNodeRef, ejecting }) => (
              <DockItem
                label={_("Trash")}
                tileRef={setNodeRef}
                tileProps={{
                  "data-dock-context": "trash",
                  "data-vfs-drop-path": WEB_VFS_TRASH,
                  className: ejecting ? "scale-110 transition-transform" : undefined,
                }}
                onClick={(e) => {
                  captureLaunchOriginFromElement(e.currentTarget);
                  handleOpenTrash();
                }}
              >
                <AppSquircleIcon
                  iconUrl={getAppIconUrl(
                    trashEmpty ? "__user_trash__" : "__user_trash_full__"
                  )}
                  open={menuOpenOn("trash") || windowOpenOn(WEB_VFS_TRASH) || ejecting}
                  animateOnHover={false}
                  overflowing
                  className="size-full"
                />
                {ejecting && (
                  <EjectBadge className="pointer-events-none absolute -top-1 -right-1 z-20 size-[40%] ring-1 ring-black/10" />
                )}
              </DockItem>
            )}
          </DockTrashDrop>
        </ContextMenuTrigger>

        <ContextMenuContent
          className={cn(
            "w-max",
            contextApp
              ? "min-w-52"
              : contextTarget.kind === "trash"
                ? "min-w-48"
                : "min-w-56"
          )}
        >
          {contextTarget.kind === "folder" ? (
            <>
              <DockMenuFiles path={contextTarget.path} />
              <ContextMenuItem
                onClick={() => removeFolderFromDock(contextTarget.path)}
              >
                {_("Remove from Dock")}
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                onClick={() =>
                  launchApp("nautilus", {
                    payload: contextTarget.path,
                    forceNew: true,
                  })
                }
              >
                {_("Open “%s”", dockFolderLabel(contextTarget.path))}
              </ContextMenuItem>
            </>
          ) : contextApp ? (
            <>
              {contextAppRunning && (
                <>
                  {contextAppWins.map((w) => (
                    <ContextMenuCheckboxItem
                      key={w.id}
                      checked={w.id === focusedWindowId}
                      onClick={() => focusWindow(w.id)}
                    >
                      <span className="max-w-60 truncate">{w.title}</span>
                    </ContextMenuCheckboxItem>
                  ))}
                  <ContextMenuSeparator />
                </>
              )}
              {(quicklist.length > 0 || desktopActions.length > 0) && (
                <>
                  {quicklist.map((item) =>
                    item.checked === undefined ? (
                      <ContextMenuItem key={`quick-${item.id}`} disabled={!item.enabled} onClick={item.activate}>
                        {item.label}
                      </ContextMenuItem>
                    ) : (
                      <ContextMenuCheckboxItem
                        key={`quick-${item.id}`}
                        disabled={!item.enabled}
                        checked={item.checked}
                        onClick={item.activate}
                      >
                        {item.label}
                      </ContextMenuCheckboxItem>
                    ),
                  )}
                  {desktopActions.map((action) => (
                    <ContextMenuItem
                      key={`desktop-${action.id}`}
                      onClick={() => launchXdgEntry(contextEntry!, action.id)}
                    >
                      {action.name}
                    </ContextMenuItem>
                  ))}
                  <ContextMenuSeparator />
                </>
              )}
              <ContextMenuItem onClick={() => handleDockAppClick(contextApp.id)}>
                {contextAppRunning
                  ? _("Show %s", _(contextApp.shortName))
                  : _("Open %s", _(contextApp.shortName))}
              </ContextMenuItem>
              {!hasOwnNewWindow && (
                <ContextMenuItem
                  onClick={() => {
                    if (contextApp.id.startsWith("webview:")) {
                      setLauncherOpen(true);
                      return;
                    }
                    const xdgEntry = installedXdgApps.find(
                      (e) =>
                        e.appId === contextApp.id || e.desktopId === contextApp.id
                    );
                    const webApp = (settings.installedWebApps ?? []).find((a) => a.id === contextApp.id);
                    if (webApp) {
                      openWebUrl(webApp.url);
                    } else if (xdgEntry) {
                      launchXdgApp(xdgEntry);
                    } else {
                      launchApp(contextApp.id, { forceNew: true });
                    }
                  }}
                >
                  {_("New Window")}
                </ContextMenuItem>
              )}
              {storeId && (
                <ContextMenuItem onClick={() => launchApp("applications", { payload: storeLink(storeId) })}>
                  {_("Information")}
                </ContextMenuItem>
              )}
              {!contextApp.id.startsWith("webview:") && (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem onClick={() => togglePinApp(contextApp.id)}>
                    {contextAppPinned ? _("Remove from Dock") : _("Keep in Dock")}
                  </ContextMenuItem>
                </>
              )}
              {!contextAppRunning && launchingApps.includes(contextApp.id) && (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem variant="destructive" onClick={() => forceQuitApp(contextApp.id)}>
                    {_("Force Quit %s", _(contextApp.shortName))}
                  </ContextMenuItem>
                </>
              )}
              {contextAppRunning && (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    onClick={() => {
                      for (const w of contextAppWins) {
                        toggleMinimizeWindow(w.id);
                      }
                    }}
                  >
                    {contextAppWins.every((w) => w.minimized)
                      ? _("Restore All")
                      : _("Minimize")}
                  </ContextMenuItem>
                  {altPressed ? (
                    <ContextMenuItem
                      variant="destructive"
                      onClick={() => forceQuitApp(contextApp.id)}
                    >
                      {_("Force Quit %s", _(contextApp.shortName))}
                    </ContextMenuItem>
                  ) : (
                    <ContextMenuItem
                      onClick={() => {
                        for (const w of contextAppWins) {
                          closeWindow(w.id);
                        }
                      }}
                    >
                      {_("Quit %s", _(contextApp.shortName))}
                    </ContextMenuItem>
                  )}
                </>
              )}
            </>
          ) : contextTarget.kind === "trash" ? (
            <>
              <DockMenuFiles path={WEB_VFS_TRASH} />
              <ContextMenuItem
                disabled={trashEmpty}
                onClick={() => setConfirmEmptyTrash(true)}
              >
                {_("Empty Trash…")}
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onClick={handleOpenTrash}>
                {_("Open “%s”", _("Trash"))}
              </ContextMenuItem>
            </>
          ) : contextTarget.kind === "drive" && drives.some((d) => d.id === contextTarget.id) ? (
            drives
              .filter((d) => d.id === contextTarget.id)
              .map((drive) => (
                <React.Fragment key={drive.id}>
                  {drive.mountPath && <DockMenuFiles path={drive.mountPath} />}
                  <ContextMenuItem disabled={drive.ejecting} onClick={() => ejectDrive(drive)}>{_("Eject")}</ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem onClick={() => handleOpenDrive(drive)}>{_("Open “%s”", drive.label)}</ContextMenuItem>
                </React.Fragment>
              ))
          ) : (
            <>
              <ContextMenuCheckboxItem
                checked={settings.dockAutoHide}
                closeOnClick
                onClick={() =>
                  updateSettings({ dockAutoHide: !settings.dockAutoHide })
                }
              >
                {_("Hide")}
              </ContextMenuCheckboxItem>
              <ContextMenuCheckboxItem
                checked={settings.dockMagnification}
                closeOnClick
                onClick={() =>
                  updateSettings({
                    dockMagnification: !settings.dockMagnification,
                  })
                }
              >
                {_("Zoom")}
              </ContextMenuCheckboxItem>
              <ContextMenuSeparator />
              <ContextMenuItem
                inset
                onClick={() => launchApp("settings", { payload: "dock" })}
              >
                {_("Dock Settings…")}
              </ContextMenuItem>
            </>
          )}
        </ContextMenuContent>
      </ContextMenu>
      {openStack && (
        <DockFolderStack
          path={openStack.path}
          anchor={openStack.anchor}
          dockPosition={dockPosition}
          onClose={() => setOpenStack(null)}
        />
      )}
    </div>
    </SortableContext>
    {typeof document !== "undefined" &&
      createPortal(
        <DragOverlay
          zIndex={9999}
          dropAnimation={droppedOnTrash ? null : dragFlyBackAnimation}
        >
          {overlayApp && dragOverlay ? (
            <div
              data-dnd-kit-overlay=""
              style={{ width: dragOverlay.size, height: dragOverlay.size }}
              className="cursor-grabbing"
            >
              <AppSquircleIcon
                iconName={overlayApp.iconName}
                iconUrl={overlayApp.iconUrl ?? getAppIconUrl(overlayApp.id)}
                fallbackIconUrl={overlayApp.isWebApp ? getAppIconUrl("browser") : undefined}
                squircle={overlayApp.isWebApp}
                className="size-full"
                glyphClassName="size-[56%]"
              />
            </div>
          ) : overlayDrive && dragOverlay ? (
            <div
              data-dnd-kit-overlay=""
              style={{ width: dragOverlay.size, height: dragOverlay.size }}
              className="cursor-grabbing"
            >
              <AppSquircleIcon
                iconUrl={getAppIconUrl(overlayDrive.kind === "optical" ? "__optical_drive__" : "__usb_drive__")}
                animateOnHover={false}
                className="size-full"
              />
            </div>
          ) : dragOverlay?.id.startsWith(DOCK_FOLDER_SORT_PREFIX) ? (
            <div
              data-dnd-kit-overlay=""
              style={{ width: dragOverlay.size, height: dragOverlay.size }}
              className="cursor-grabbing"
            >
              <AppSquircleIcon
                iconUrl={getAppIconUrl("folder")}
                iconName="folder"
                open={false}
                className="size-full"
              />
            </div>
          ) : null}
        </DragOverlay>,
        document.body,
      )}
    {confirmEmptyTrash &&
      typeof document !== "undefined" &&
      createPortal(
        <ConfirmDialog
          fixed
          destructive
          title={_("Empty Trash?")}
          description={_(
            "All items in the Trash will be permanently deleted. This action cannot be undone.",
          )}
          confirmLabel={_("Empty Trash")}
          onConfirm={() => void handleEmptyTrash()}
          onCancel={() => setConfirmEmptyTrash(false)}
        />,
        document.body,
      )}
    </DndContext>
  );
});
