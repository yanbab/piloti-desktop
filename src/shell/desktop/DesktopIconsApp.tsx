import * as React from "react";
import {
  FileItemContextMenu,
  type FileItemContextMenuState,
} from "@/apps/files/FileItemContextMenu";
import { FolderIconView } from "@/ui/components/ui/folder-icon-view";
import { ConfirmDialog } from "@/ui/components/ui/confirm-dialog";
import { FileConflictDialog } from "@/ui/components/ui/file-conflict-dialog";
import { UndoSnackbar } from "@/ui/components/ui/undo-snackbar";
import {
  useApps,
  useSystemActions,
  useSystemBackendsSelector,
  useWindowActions,
  useWindowManagerSelector,
  useDesktopSettings,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import { useArchiveActions } from "@/ui/hooks/use-archive-actions";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useDesktopDirPath } from "@/ui/hooks/use-desktop-dir";
import { useExternalFileDrop } from "@/ui/hooks/use-external-file-drop";
import { useFolderOps } from "@/ui/hooks/use-folder-ops";
import { useLauncherItems } from "@/ui/hooks/use-launcher-items";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import { useVfsList, useVfsRefresh } from "@/ui/hooks/use-vfs";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { _ } from "@/core/util/i18n";
import { startBootPhase } from "@/core/util/perf-log";
import {
  createFsFileFromTemplate,
  createFsFolder,
  createFsTextFile,
  subscribeFsErrors,
} from "@/platform/shared/fs-bridge";
import {
  onFileUndoApplied,
  recordCreated,
  redoFileOperation,
  undoFileOperation,
} from "@/platform/shared/fs-undo";
import { usePiloti } from "@/platform/shared/piloti";
import { demoFiles } from "@/core/ports/demo-files";
import { getVfsClipboard, setVfsClipboard, subscribeVfsClipboard } from "@/core/files/vfs-clipboard";
import { type WebVfsEntry } from "@/core/files/vfs-paths";
import { onShellEvent } from "@/core/windows/shell-events";
import { type IconGridItem, sortDesktopItems } from "@/core/files/desktop-icons";
import { hiddenNamesOf, vfsEntryToGridItem, entryVisual } from "@/core/files/folder-items";

const NO_ENTRIES: WebVfsEntry[] = [];

/**
 * The desktop: the XDG Desktop folder's icons over the wallpaper (below
 * windows), in the same view Folders shows with "As Desktop".
 */
export const DesktopIconsApp = React.memo(function DesktopIconsApp({
  bottomInset = 0,
}: {
  bottomInset?: number;
}) {
  const piloti = usePiloti();
  const settings = useDesktopSettings(["debugMode", "desktopIconsEnabled"]);
  const { realFilesystem } = useCapabilities();
  const locked = useSystemBackendsSelector((s) => s.locked);
  const focusedWindowId = useWindowManagerSelector((s) => s.focusedWindowId);
  const { pushNotification } = useSystemActions();
  const { dockIconsReady, getAppIconUrl, ensureWaylandIcons, xdgUserDirs, installedXdgApps } = useApps();
  const { launchApp, launchXdgApp } = useWindowActions();
  const { openPath, openPathWith } = useOpenPath();
  const desktopDirPath = useDesktopDirPath(xdgUserDirs);

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = React.useState<
    readonly IconGridItem[] | null
  >(null);
  const [clipboard, setLocalClipboard] = React.useState(() => getVfsClipboard());
  const [contextMenu, setContextMenu] =
    React.useState<FileItemContextMenuState | null>(null);

  React.useEffect(
    () => subscribeVfsClipboard(() => setLocalClipboard(getVfsClipboard())),
    [],
  );

  // Debug mode lists the folder without waiting for the essential icons.
  const listingEnabled =
    settings.desktopIconsEnabled && (dockIconsReady || settings.debugMode);
  // Our own operations and other programs' (inotify via Domicile) refresh it.
  // On Linux the folder may be localised (`~/Bureau`): not before user-dirs is read.
  const desktopDirKnown = !realFilesystem || xdgUserDirs.length > 0;
  const listing = useVfsList(listingEnabled && desktopDirKnown ? desktopDirPath : null);
  const entries = (settings.desktopIconsEnabled && listing.data) || NO_ENTRIES;
  const refresh = useVfsRefresh();
  const reload = React.useCallback(
    () => refresh(vfsKeys.list(desktopDirPath)),
    [desktopDirPath, refresh],
  );

  const finishBootPhaseRef = React.useRef<((note: string) => void) | null | undefined>(
    undefined,
  );
  React.useEffect(() => {
    if (listingEnabled && finishBootPhaseRef.current === undefined) {
      finishBootPhaseRef.current = startBootPhase("desktop icons");
    }
  }, [listingEnabled]);
  React.useEffect(() => {
    if (!listing.data || !finishBootPhaseRef.current) return;
    finishBootPhaseRef.current(`${listing.data.length} items`);
    finishBootPhaseRef.current = null;
  }, [listing.data]);

  const archive = useArchiveActions(reload, pushNotification);

  React.useEffect(
    () =>
      subscribeFsErrors((event) => {
        if (focusedWindowId !== null) return;
        pushNotification({
          appName: _("Desktop"),
          summary: _("File operation failed"),
          body: event.message,
        });
      }),
    [focusedWindowId, pushNotification],
  );

  React.useEffect(() => onFileUndoApplied(reload), [reload]);

  React.useEffect(() => {
    if (!listingEnabled || locked) return;
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [listingEnabled, locked, reload]);

  const fileItems = React.useMemo(() => {
    const hidden = hiddenNamesOf(entries);
    return sortDesktopItems(
      entries
        .filter((e) => !e.name.startsWith(".") && !hidden.has(e.name))
        .map((e) => vfsEntryToGridItem(e, getAppIconUrl)),
    );
  }, [entries, getAppIconUrl]);

  React.useEffect(() => {
    const candidates = entries.flatMap((e) => [...entryVisual(e).iconCandidates]);
    if (candidates.length > 0) ensureWaylandIcons(Array.from(new Set(candidates)));
  }, [ensureWaylandIcons, entries]);

  const items = useLauncherItems(fileItems, { getAppIconUrl, ensureWaylandIcons, installedXdgApps });
  const ops = useFolderOps({ dirPath: desktopDirPath, reload, setSelectedIds });
  const externalDrop = useExternalFileDrop(desktopDirPath, true, reload);

  // "New Folder", "Paste", "Open in Terminal"... from the shell's desktop menus.
  const editCreated = React.useCallback(
    (created: WebVfsEntry, label?: string) => {
      if (label) recordCreated({ piloti }, [created.path], label);
      reload();
      setSelectedIds([created.path]);
      setRenamingId(created.path);
    },
    [piloti, reload],
  );
  const selectionRef = React.useRef<readonly string[]>([]);
  const clipSelection = React.useCallback((mode: "copy" | "cut") => {
    const paths = [...selectionRef.current];
    if (paths.length > 0) setVfsClipboard({ mode, paths });
  }, []);
  React.useEffect(() => {
    const listeners: Record<string, (e: Event) => void> = {
      "piloti:desktop-new-folder": () =>
        void createFsFolder(piloti, desktopDirPath).then((c) => editCreated(c, "New Folder")),
      "piloti:desktop-new-file": () =>
        void createFsTextFile(piloti, desktopDirPath).then((c) => editCreated(c, "New Text File")),
      "piloti:desktop-new-from-template": (e) => {
        const template = (e as CustomEvent<WebVfsEntry | undefined>).detail;
        if (template) {
          void createFsFileFromTemplate(piloti, desktopDirPath, template).then((c) =>
            editCreated(c, "New File"),
          );
        }
      },
      "piloti:desktop-paste": () => ops.pasteClipboard(),
      "piloti:desktop-copy": () => clipSelection("copy"),
      "piloti:desktop-cut": () => clipSelection("cut"),
      "piloti:desktop-open-terminal": () =>
        launchApp("terminal", { payload: desktopDirPath, forceNew: true }),
    };
    for (const [type, fn] of Object.entries(listeners)) window.addEventListener(type, fn);
    return () => {
      for (const [type, fn] of Object.entries(listeners)) {
        window.removeEventListener(type, fn);
      }
    };
  }, [clipSelection, desktopDirPath, editCreated, launchApp, ops, piloti]);

  const updateSettings = useUpdateSettings();
  React.useEffect(() => {
    const onAlignIcons = () => updateSettings({ desktopIconPositions: {} });
    window.addEventListener("piloti:desktop-align-icons", onAlignIcons);
    return () => window.removeEventListener("piloti:desktop-align-icons", onAlignIcons);
  }, [updateSettings]);

  React.useEffect(
    () =>
      onShellEvent("piloti:select-all", (detail, event) => {
        if (detail.windowId !== null || items.length === 0) return;
        event.preventDefault();
        setSelectedIds(items.map((i) => i.id));
        // Keys (Delete, Ctrl+C...) then act on the desktop.
        document
          .querySelector<HTMLElement>('[data-desktop-icons-root] [role="gridcell"]')
          ?.focus({ preventScroll: true });
      }),
    [items],
  );

  const handleActivateItem = React.useCallback(
    (item: IconGridItem) => {
      if (item.kind === "desktop-entry" && item.desktopEntry) {
        const lower = `${item.desktopEntry.desktopId} ${item.desktopEntry.exec}`.toLowerCase();
        if (!realFilesystem) {
          if (lower.includes("nautilus")) {
            launchApp("nautilus");
            return;
          }
          if (lower.includes("settings") || lower.includes("control-center")) {
            launchApp("settings");
            return;
          }
        }
        launchXdgApp(item.desktopEntry);
        return;
      }

      void openPath(item.path, {
        kind: item.kind === "directory" ? "directory" : "file",
        name: item.name,
        onExtracted: reload,
      });
    },
    [realFilesystem, launchApp, launchXdgApp, reload, openPath]
  );

  const cutPaths = React.useMemo(
    () => (clipboard?.mode === "cut" ? new Set(clipboard.paths) : undefined),
    [clipboard],
  );
  const selectedIdSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);
  if (!settings.desktopIconsEnabled) return null;

  const selectedItems = items.filter((i) => selectedIdSet.has(i.id));
  selectionRef.current = selectedItems.map((i) => i.path);
  const trashItems = (list: readonly IconGridItem[]) => {
    setContextMenu(null);
    ops.trashItems(list);
  };

  return (
    <div
      data-desktop-icons-root
      data-vfs-drop-path={desktopDirPath}
      style={{ bottom: `${bottomInset}px` }}
      className="pointer-events-auto absolute inset-x-0 top-0 z-0"
      onContextMenu={() => {
        // The desktop background menu is the shell's (Desktop.tsx); it acts
        // here through `piloti:desktop-*` events.
        setContextMenu(null);
      }}
      onKeyDown={(e) => {
        if (renamingId || e.target instanceof HTMLInputElement) return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && key === "c" && selectedItems.length > 0) {
          e.preventDefault();
          setVfsClipboard({
            mode: "copy",
            paths: selectedItems.map((i) => i.path),
          });
        } else if (mod && key === "x" && selectedItems.length > 0) {
          e.preventDefault();
          setVfsClipboard({
            mode: "cut",
            paths: selectedItems.map((i) => i.path),
          });
        } else if (mod && (key === "z" || key === "y")) {
          e.preventDefault();
          if (key === "y" || e.shiftKey) void redoFileOperation();
          else void undoFileOperation();
        } else if (mod && key === "v") {
          e.preventDefault();
          ops.pasteClipboard();
        } else if (mod && key === "d" && selectedItems.length > 0) {
          e.preventDefault();
          ops.duplicateItems(selectedItems);
        } else if (
          ((e.ctrlKey && !e.altKey && !e.shiftKey && e.key === "Enter") ||
            e.key === "F2") &&
          selectedIds.length === 1
        ) {
          e.preventDefault();
          setRenamingId(selectedIds[0]);
        } else if (
          e.key === "Enter" &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !e.shiftKey &&
          selectedItems.length === 1 &&
          !(e.target as HTMLElement | null)?.closest('[role="grid"]')
        ) {
          e.preventDefault();
          handleActivateItem(selectedItems[0]);
        } else if (
          e.key === "Delete" &&
          e.shiftKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          selectedItems.length > 0
        ) {
          e.preventDefault();
          setConfirmPermanentDelete(selectedItems);
        } else if (
          ((e.key === "Delete" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) ||
            (e.key === "Backspace" && e.metaKey && !e.shiftKey && !e.ctrlKey && !e.altKey)) &&
          selectedItems.length > 0
        ) {
          e.preventDefault();
          trashItems(selectedItems);
        }
      }}
      {...externalDrop.handlers}
    >
      <FolderIconView
        items={items}
        dirPath={desktopDirPath}
        arrangement="desktop"
        isDesktop
        onDropItems={ops.dropItems}
        onActivateItem={handleActivateItem}
        onContextMenuItem={(item, e) => {
          e.preventDefault();
          e.stopPropagation();
          setContextMenu({ item, x: e.clientX, y: e.clientY });
        }}
        renamingId={renamingId}
        onCommitRename={(item, nextName) => {
          setRenamingId(null);
          ops.renameItem(item, nextName);
        }}
        onCancelRename={() => setRenamingId(null)}
        selectedIds={selectedIds}
        onSelectIds={setSelectedIds}
        cutPaths={cutPaths}
        ariaLabel="Desktop Icons"
      />

      {externalDrop.active && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-end justify-center rounded-ui-box border-2 border-dashed border-ui-accent/70 bg-ui-accent/10 pb-4">
          <span className="rounded-full bg-ui-hud-dark px-3 py-1 text-ui-body font-medium text-ui-hud-dark-label shadow-sm ring-1 ring-ui-hud-dark-border">
            {_("Drop files to copy to Desktop")}
          </span>
        </div>
      )}

      <FileItemContextMenu
        menu={contextMenu}
        context="desktop"
        selectedItems={selectedItems}
        onClose={() => setContextMenu(null)}
        onOpen={handleActivateItem}
        onOpenWithApp={(target, app) => {
          void openPathWith(target.path, app, {
            kind: target.kind === "directory" ? "directory" : "file",
          });
        }}
        onMakeLink={ops.makeLinks}
        onShowOriginal={(target) => {
          const dest = target.symlinkTarget;
          if (!dest) return;
          launchApp("nautilus", { payload: `reveal:${dest}`, forceNew: true });
        }}
        onOpenInNewWindow={(target) =>
          launchApp("nautilus", { payload: target.path, forceNew: true })
        }
        onOpenInTerminal={(target) =>
          launchApp("terminal", { payload: target.path, forceNew: true })
        }
        onRun={(target) =>
          launchApp("terminal", { payload: `run:${target.path}`, forceNew: true })
        }
        onCutItems={(list) =>
          setVfsClipboard({ mode: "cut", paths: list.map((i) => i.path) })
        }
        onCopyItems={(list) =>
          setVfsClipboard({ mode: "copy", paths: list.map((i) => i.path) })
        }
        onDuplicate={ops.duplicateItems}
        onCompress={
          archive.available ? (list) => archive.compress(list.map((i) => i.path)) : undefined
        }
        onExtract={archive.available ? (target) => archive.extract(target.path) : undefined}
        onDownload={
          !realFilesystem ? (target) => demoFiles().download(target.path) : undefined
        }
        canPaste={Boolean(clipboard && clipboard.paths.length > 0)}
        onPaste={ops.pasteClipboard}
        onRename={(target) => setRenamingId(target.id)}
        onTrash={(target) => trashItems([target])}
        onTrashItems={trashItems}
      />
      {ops.pendingConflict && (
        <FileConflictDialog
          fixed
          conflictNames={ops.pendingConflict.conflictNames}
          action={ops.pendingConflict.action}
          onResolve={ops.resolveConflict}
          onCancel={ops.cancelConflict}
        />
      )}
      {confirmPermanentDelete && (
        <ConfirmDialog
          fixed
          destructive
          title={
            confirmPermanentDelete.length === 1
              ? _("Delete \"%s\" permanently?", confirmPermanentDelete[0].name)
              : _("Delete %d items permanently?", confirmPermanentDelete.length)
          }
          description={_("This action cannot be undone.")}
          confirmLabel={_("Delete Permanently")}
          onConfirm={() => {
            const list = confirmPermanentDelete;
            setConfirmPermanentDelete(null);
            ops.permanentDeleteItems(list);
          }}
          onCancel={() => setConfirmPermanentDelete(null)}
        />
      )}
      <UndoSnackbar active={focusedWindowId === null} />
    </div>
  );
});
