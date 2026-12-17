/** Folders' keyboard shortcuts, and what it shows and does in the menu bar. */
import { type FolderView } from "@/apps/files/folder-view";
import { topmostPaths } from "@/apps/files/files-constants";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { useFolderOps } from "@/ui/hooks/use-folder-ops";
import { parseDroppedPaths } from "@/core/files/dropped-paths";
import { publishWindowMenuState } from "@/platform/shared/app-bridge";
import { setVfsClipboard } from "@/core/files/vfs-clipboard";
import { useFileClipboard } from "@/ui/hooks/use-file-clipboard";
import { redoFileOperation, undoFileOperation, useFileUndoState } from "@/platform/shared/fs-undo";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";

/** What the keyboard and the menu bar call: the window's latest actions. */
export interface FilesActions {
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
}

export interface FilesShortcuts {
  windowId: string | undefined;
  isTrashView: boolean;
  isVirtualView: boolean;
  clipboard: ReturnType<typeof useFileClipboard>;
  latestActionsRef: React.RefObject<FilesActions>;
  setEditingLocation: (editing: boolean) => void;
  setInfoPaneOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  setShowHidden: (value: React.SetStateAction<FolderView["showHidden"]>) => void;
  setShowStatusBar: React.Dispatch<React.SetStateAction<boolean>>;
  showStatusBar: boolean;
  setViewMode: (value: React.SetStateAction<FolderView["view"]>) => void;
  focusedWindowId: string | null;
  editingLocation: boolean;
  locationInput: HTMLInputElement | null;
  renamingId: string | null;
  setRenamingId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedIds: string[];
  currentPath: string;
  handleDuplicateItems: ReturnType<typeof useFolderOps>["duplicateItems"];
  handlePasteItems: ReturnType<typeof useFolderOps>["pasteClipboard"];
}

export function useFilesShortcuts(files: FilesShortcuts) {
  const {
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
  } = files;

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
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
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
        setRenamingId(selectedIds[0]!);
      } else if (
        e.key === "Enter" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        selectedIds.length === 1 &&
        !(e.target as HTMLElement | null)?.closest('[role="grid"], [role="treegrid"]')
      ) {
        if (latestActionsRef.current.openShown(selectedIds[0]!)) e.preventDefault();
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
    setShowStatusBar,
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
    setInfoPaneOpen, latestActionsRef, setRenamingId, setSearchOpen, setSearchQuery]);
}

export interface FilesMenuBar {
  windowId: string | undefined;
  isTrashView: boolean;
  isVirtualView: boolean;
  clipboard: ReturnType<typeof useFileClipboard>;
  latestActionsRef: React.RefObject<FilesActions>;
  setEditingLocation: (editing: boolean) => void;
  setInfoPaneOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  setShowHidden: (value: React.SetStateAction<FolderView["showHidden"]>) => void;
  setShowStatusBar: React.Dispatch<React.SetStateAction<boolean>>;
  showStatusBar: boolean;
  setViewMode: (value: React.SetStateAction<FolderView["view"]>) => void;
  viewMode: FolderView["view"];
  sortBy: FolderView["sortBy"];
  sortDir: FolderView["sortDir"];
  showHidden: boolean;
  setSortBy: (value: React.SetStateAction<FolderView["sortBy"]>) => void;
  setSortDir: (value: React.SetStateAction<FolderView["sortDir"]>) => void;
  selectedItems: readonly unknown[];
  items: readonly unknown[];
  undoLabel: ReturnType<typeof useFileUndoState>["undoLabel"];
  redoLabel: ReturnType<typeof useFileUndoState>["redoLabel"];
  infoPaneOpen: boolean;
  archive: { available: boolean };
  ejectableDrive: unknown;
  canGoUp: boolean;
  isAppsView: boolean;
  isDesktopView: boolean;
  activeZoomIndex: number;
  maxZoomIndex: number;
  currentPath: string;
  piloti: ReturnType<typeof usePiloti>;
  realFilesystem: boolean;
  debugMode: boolean;
  reloadDir: () => void;
  setConfirmAction: (action: { kind: "empty-trash" }) => void;
}

export function useFilesMenuBar(files: FilesMenuBar) {
  const {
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
    setViewMode,
    viewMode,
    sortBy,
    sortDir,
    showHidden,
    showStatusBar,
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
    debugMode,
    reloadDir,
    setConfirmAction,
  } = files;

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
        hidden: !debugMode,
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
      "files:toggle-statusbar": { checked: showStatusBar },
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
    showStatusBar,
    undoLabel,
    redoLabel,
    sortBy,
    sortDir,
    isAppsView,
    isDesktopView,
    ejectableDrive,
    viewMode,
    windowId,
    debugMode,
    archive.available,
  ]);

  React.useEffect(() => {
    if (!windowId) return;
    const onAppAction = (detail: ShellEventMap["piloti:app-action"]) => {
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
        case "files:toggle-statusbar":
          setShowStatusBar((v) => !v);
          break;
        case "files:toggle-info":
          setInfoPaneOpen((v) => !v);
          break;
      }
    };
    return onShellEvent("piloti:app-action", onAppAction);
  }, [
    setEditingLocation,
    setShowHidden,
    setShowStatusBar,
    showStatusBar,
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
    setInfoPaneOpen, latestActionsRef, setConfirmAction, setSearchOpen, setSearchQuery, setShowStatusBar]);
}
