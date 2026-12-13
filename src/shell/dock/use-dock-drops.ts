/** The Dock's folders, and what is dragged onto it: apps to pin, folders to keep, files to open. */
import type { DesktopSettings } from "@/core/config/desktop-settings";
import * as React from "react";
import type { IconGridItem } from "@/core/files/desktop-icons";
import { createDropGap, dropBefore, placeAt } from "@/ui/dnd/list-drop";
import { resolveTopDropTarget } from "@/ui/dnd/item-drop";
import { dockPinIdFor, isAppLauncherItem } from "@/shell/dock/dock-pins";
import { readFsTextFile } from "@/platform/shared/fs-bridge";
import { parentPath } from "@/core/ports/vfs";
import { parseDesktopEntry } from "@/core/xdg/xdg-desktop-entry";
import { usePiloti } from "@/platform/shared/piloti";
import { useUpdateSettings } from "@/ui/context/DesktopStateContext";
import { APP_CATALOG } from "@/core/data/catalog";
import { addDockFolder, effectiveDockFolders, placeDockFolder, removeDockFolder, resolveDefaultDockFolders } from "@/shell/dock/dock-folders";

export const DROP_FOLDER_SLOT_ATTR = "data-drop-folder-slot";

export interface DockDropsHost {
  piloti: ReturnType<typeof usePiloti>;
  settings: Pick<DesktopSettings, "dockFolders" | "dockPosition" | "installedWebApps" | "pinnedAppIds">;
  updateSettings: ReturnType<typeof useUpdateSettings>;
  xdgUserDirs: Parameters<typeof resolveDefaultDockFolders>[0];
  realFilesystem: boolean;
  installedXdgApps: Parameters<typeof dockPinIdFor>[1]["installed"];
  launchApp: (appId: string, options?: { payload?: string; forceNew?: boolean }) => void;
  setOpenStack: React.Dispatch<React.SetStateAction<{ path: string; anchor: DOMRect } | null>>;
  setDropTargetAppId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function useDockDrops(host: DockDropsHost) {
  const {
    piloti,
    settings,
    updateSettings,
    xdgUserDirs,
    realFilesystem,
    installedXdgApps,
    launchApp,
    setOpenStack,
    setDropTargetAppId,
  } = host;
  const dockFolders = React.useMemo(
    () =>
      effectiveDockFolders(
        settings.dockFolders,
        resolveDefaultDockFolders(xdgUserDirs, !realFilesystem)
      ),
    [settings.dockFolders, xdgUserDirs, realFilesystem]
  );
  const dockFoldersRef = React.useRef(dockFolders);
  dockFoldersRef.current = dockFolders;
  const addFolderToDock = React.useCallback(
    (path: string) => {
      updateSettings({ dockFolders: addDockFolder(dockFoldersRef.current, path) });
    },
    [updateSettings]
  );
  const placeFolderInDock = React.useCallback(
    (path: string, before?: string | null) => {
      const next = placeDockFolder(dockFoldersRef.current, path, before);
      if (next.join("\0") !== dockFoldersRef.current.join("\0")) {
        updateSettings({ dockFolders: next });
      }
    },
    [updateSettings]
  );
  const removeFolderFromDock = React.useCallback(
    (path: string) => {
      setOpenStack((cur) => (cur?.path === path ? null : cur));
      updateSettings({
        dockFolders: removeDockFolder(dockFoldersRef.current, path),
      });
    },
    [updateSettings, setOpenStack]
  );

  const pinnedIdsRef = React.useRef(settings.pinnedAppIds);
  pinnedIdsRef.current = settings.pinnedAppIds;
  const pinDroppedApps = async (items: IconGridItem[], beforeId?: string | null) => {
    const catalog = {
      builtins: APP_CATALOG,
      installed: installedXdgApps,
      webApps: settings.installedWebApps ?? [],
    };
    const ids = await Promise.all(
      items.map(async (item) => {
        // A `.desktop` file: read what it launches.
        const file = item.appFile ?? (item.path.endsWith(".desktop") ? item.path : undefined);
        const entry =
          item.desktopEntry ??
          (file
            ? (parseDesktopEntry(await readFsTextFile(piloti, file), {
                filePath: file,
                baseDir: parentPath(file),
              }) ?? undefined)
            : undefined);
        return dockPinIdFor(item, catalog, entry);
      }),
    );
    const pinned = pinnedIdsRef.current;
    const next = placeAt(pinned, ids.filter((id) => id !== null), beforeId);
    if (next.join() !== pinned.join()) updateSettings({ pinnedAppIds: next });
  };
  const pinDroppedAppsRef = React.useRef(pinDroppedApps);
  pinDroppedAppsRef.current = pinDroppedApps;

  // An app dragged over the Dock goes between its pins, never onto one: the
  // Dock grows by one tile and they part to make room, until the drag leaves.
  const [placingApp, setPlacingApp] = React.useState(false);
  // While anything is dragged, tiles don't grow under the pointer: the Dock
  // must not change size from one icon to the next.
  const [itemDragged, setItemDragged] = React.useState(false);
  // After a drop, the room waits for the pins to be drawn: closed in the same
  // frame, the Dock keeps its size.
  const filledRoomRef = React.useRef<ReturnType<typeof createDropGap> | null>(null);
  React.useLayoutEffect(() => {
    filledRoomRef.current?.close(false);
    filledRoomRef.current = null;
  }, [settings.pinnedAppIds]);
  const filledFolderRoomRef = React.useRef<ReturnType<typeof createDropGap> | null>(null);
  React.useLayoutEffect(() => {
    filledFolderRoomRef.current?.close(false);
    filledFolderRoomRef.current = null;
  }, [dockFolders]);
  const verticalRef = React.useRef(false);
  verticalRef.current = settings.dockPosition === "left" || settings.dockPosition === "right";

  React.useEffect(() => {
    let gap: ReturnType<typeof createDropGap> | null = null;
    let placed: string | null | undefined;
    let folderGap: ReturnType<typeof createDropGap> | null = null;
    let placedFolder: string | null | undefined;
    let closing = 0;
    const keepGap = () => {
      window.clearTimeout(closing);
      closing = 0;
    };
    const endPlacing = () => {
      keepGap();
      gap?.close();
      gap = null;
      placed = undefined;
      folderGap?.close();
      folderGap = null;
      placedFolder = undefined;
      setPlacingApp(false);
    };
    const axis = () => (verticalRef.current ? "y" : "x");
    /** The Dock whose element with `attribute` is under the point. */
    const dockAt = (x: number, y: number, attribute: string) =>
      document
        .elementsFromPoint(x, y)
        .find((el) => el.hasAttribute(attribute))
        ?.closest('[data-slot="dock"]');
    const inFoldersSection = (dock: Element, x: number, y: number): boolean => {
      if (dockAt(x, y, "data-dock-folder-path")) return true;
      const sep = dock.querySelector("[data-dock-separator]");
      if (!sep) return false;
      const r = sep.getBoundingClientRect();
      return verticalRef.current ? y >= r.bottom : x >= r.right;
    };
    const handleFileDrag = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          active: boolean;
          item?: IconGridItem;
          items?: IconGridItem[];
          clientX?: number;
          clientY?: number;
        }>
      ).detail;
      if (
        !detail?.active ||
        !detail.item ||
        detail.clientX === undefined ||
        detail.clientY === undefined
      ) {
        setDropTargetAppId(null);
        setItemDragged(false);
        // A drop is announced after the drag ends: it takes the gap over first.
        if (gap || folderGap) closing ||= window.setTimeout(endPlacing, 0);
        return;
      }
      const { clientX, clientY, item } = detail;
      setItemDragged(true);
      const draggedItems = detail.items ?? [item];
      // The same hit test as every drop: a window over the Dock hides it.
      const allDirectories = draggedItems.every((i) => i.kind === "directory");
      const target = resolveTopDropTarget(clientX, clientY, [], {
        isDirectory: allDirectories,
      });
      const hoveredId = target?.kind === "dock" ? target.appId : null;
      if (draggedItems.some(isAppLauncherItem)) {
        folderGap?.close();
        folderGap = null;
        placedFolder = undefined;
        setDropTargetAppId(null);
        const dock = hoveredId ? dockAt(clientX, clientY, "data-dock-app-id") : null;
        if (!dock) {
          // Over the Dock's folders and Trash the room stays as it is.
          if (gap && target?.kind === "vfs" && dockAt(clientX, clientY, "data-vfs-drop-path")) return keepGap();
          return endPlacing();
        }
        keepGap();
        setPlacingApp(true);
        placed = (gap ??= createDropGap(axis())).place(dock, { x: clientX, y: clientY });
        return;
      }
      gap?.close();
      gap = null;
      placed = undefined;
      if (allDirectories && hoveredId === "__dock__") {
        const dock = dockAt(clientX, clientY, "data-dock-app-id");
        if (dock && inFoldersSection(dock, clientX, clientY)) {
          keepGap();
          setDropTargetAppId(null);
          setPlacingApp(true);
          placedFolder = (folderGap ??= createDropGap(axis(), DROP_FOLDER_SLOT_ATTR)).place(dock, {
            x: clientX,
            y: clientY,
          });
          return;
        }
      }
      folderGap?.close();
      folderGap = null;
      placedFolder = undefined;
      setPlacingApp(false);
      // A file lights only a tile that opens it.
      const opens =
        (hoveredId === "texts" && item.kind === "file") ||
        (hoveredId === "images" && item.kind === "file") ||
        (hoveredId === "nautilus" && item.kind === "directory");
      setDropTargetAppId(opens ? hoveredId : null);
    };

    const handleFileDrop = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          appId?: string;
          item?: IconGridItem;
          items?: IconGridItem[];
          clientX?: number;
          clientY?: number;
        }>
      ).detail;
      setDropTargetAppId(null);
      const droppedItems = detail?.items?.length
        ? detail.items
        : detail?.item
          ? [detail.item]
          : [];
      // Apps are pinned where the gap showed (or where they were dropped).
      const apps = droppedItems.filter(isAppLauncherItem);
      const dockDirs =
        detail?.appId === "__dock__"
          ? droppedItems.filter((i) => !apps.includes(i) && i.kind === "directory" && Boolean(i.path))
          : [];
      if (apps.length > 0) {
        keepGap();
        folderGap?.close();
        folderGap = null;
        placedFolder = undefined;
        const point = { x: detail.clientX ?? 0, y: detail.clientY ?? 0 };
        const dock = dockAt(point.x, point.y, "data-dock-app-id");
        const before = placed !== undefined ? placed : dock ? dropBefore(dock, point, axis()) : undefined;
        const room = gap;
        gap = null;
        placed = undefined;
        setItemDragged(false);
        // The room stays until the app is there, so the icons don't close up first.
        filledRoomRef.current = room;
        void pinDroppedAppsRef.current(apps, before).finally(() =>
          // Nothing new to draw (unknown app, same place): it closes here.
          requestAnimationFrame(() => {
            filledRoomRef.current?.close();
            filledRoomRef.current = null;
            setPlacingApp(false);
          }),
        );
      } else if (dockDirs.length > 0) {
        keepGap();
        const point = { x: detail.clientX ?? 0, y: detail.clientY ?? 0 };
        const dock = dockAt(point.x, point.y, "data-dock-app-id");
        const before =
          placedFolder !== undefined
            ? placedFolder
            : dock
              ? dropBefore(dock, point, axis(), DROP_FOLDER_SLOT_ATTR)
              : undefined;
        const room = folderGap;
        folderGap = null;
        placedFolder = undefined;
        setItemDragged(false);
        filledFolderRoomRef.current = room;
        for (const dir of dockDirs) {
          placeFolderInDock(dir.path, before);
        }
        requestAnimationFrame(() => {
          filledFolderRoomRef.current?.close();
          filledFolderRoomRef.current = null;
          setPlacingApp(false);
        });
      } else {
        endPlacing();
      }
      for (const item of droppedItems) {
        if (!item.path || apps.includes(item) || dockDirs.includes(item)) continue;
        if (detail?.appId === "texts" && item.kind === "file") {
          launchApp("texts", { payload: item.path });
        } else if (
          detail?.appId === "images" &&
          item.kind === "file" &&
          /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(item.name ?? item.path)
        ) {
          launchApp("images", { payload: item.path });
        } else if (detail?.appId === "nautilus" && item.kind === "directory") {
          launchApp("nautilus", { payload: item.path, forceNew: true });
        } else if (detail?.appId === "__dock__" && item.kind === "directory") {
          addFolderToDock(item.path);
        }
      }
    };

    window.addEventListener("residence:file-drag", handleFileDrag);
    window.addEventListener("residence:file-drop-dock", handleFileDrop);
    return () => {
      window.removeEventListener("residence:file-drag", handleFileDrag);
      window.removeEventListener("residence:file-drop-dock", handleFileDrop);
      endPlacing();
    };
  }, [addFolderToDock, launchApp, placeFolderInDock, piloti, setDropTargetAppId]);

  return { dockFoldersRef, pinnedIdsRef, dockFolders, removeFolderFromDock, placingApp, itemDragged };
}
