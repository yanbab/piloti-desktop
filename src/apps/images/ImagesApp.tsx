import { useOpenDroppedItems } from "@/ui/dnd/native-items";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import * as React from "react";
import { retainVfsWatch } from "@/platform/shared/vfs-query";
import { CropIcon } from "lucide-react";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ImageIcon,
  Maximize2Icon,
  RotateCcwIcon,
  RotateCwIcon,
  SaveIcon,
  XIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/ui/components/ui/symbols";
import { FilePathDialog } from "@/ui/components/ui/file-path-dialog";
import { InfoPaneToggle, useInfoPane } from "@/ui/components/ui/info-pane";
import { UnsavedChangesDialog } from "@/ui/components/ui/unsaved-changes-dialog";
import { Button } from "@/ui/components/ui/button";
import { EmptyState } from "@/ui/components/ui/empty-state";
import { Banner } from "@/ui/components/ui/banner";
import { useAppChrome } from "@/ui/components/elements/app-chrome";
import { HeaderBar, HeaderButton } from "@/ui/components/elements/header-bar";
import { useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { joinPath, parentPath, pathAfterRename, type VfsStat } from "@/core/ports/vfs";
import type { ImagesHost } from "@/apps/images/host";
import { ImagesInfoPane } from "@/apps/images/ImagesInfoPane";
import {
  decodeBase64DataUrlBytes,
  parseJpegExif,
  sortImageSiblings,
  type ImageExifInfo,
} from "@/apps/images/image-utils";
import { PdfView } from "@/ui/components/elements/pdf-view";

export interface ImagesAppProps {
  host: ImagesHost;
  initialPath?: string;
  windowId?: string;
}

const STATE_KEY = "images-state";
/** Skip persisting unsaved crops larger than this (data URL chars) to keep state files small. */
const MAX_PERSISTED_CROP_CHARS = 3_000_000;
const MAX_PERSISTED_FILES = 200;

function saveMimeForPath(path: string): { mime: string; quality?: number } | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "svg" || ext === "svgz" || ext === "gif") return null;
  if (ext === "jpg" || ext === "jpeg") return { mime: "image/jpeg", quality: 0.92 };
  if (ext === "webp") return { mime: "image/webp", quality: 0.92 };
  return { mime: "image/png" };
}

function screenPointToLocalPercent(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  rotation: number,
): [number, number] {
  const u = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const v = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const norm = ((rotation % 360) + 360) % 360;
  if (norm === 90) return [v * 100, (1 - u) * 100];
  if (norm === 180) return [(1 - u) * 100, (1 - v) * 100];
  if (norm === 270) return [(1 - v) * 100, u * 100];
  return [u * 100, v * 100];
}

interface PersistedImageViewState {
  zoom: number;
  panX: number;
  panY: number;
  rotation: number;
  /** Unsaved cropped version (PNG data URL). */
  unsavedCrop?: string;
  updatedAt: number;
}

type PersistedImageViewStateMap = Record<string, PersistedImageViewState>;

function readImageViewStateMap(host: ImagesHost): PersistedImageViewStateMap {
  return (
    host.readState<PersistedImageViewStateMap>(
      STATE_KEY,
      (val): val is PersistedImageViewStateMap =>
        Boolean(val && typeof val === "object" && !Array.isArray(val)),
    ) ?? {}
  );
}

function isLocalImagePath(path: string): boolean {
  return path.startsWith("/");
}

export const ImagesApp: React.FC<ImagesAppProps> = ({
  host,
  initialPath,
  windowId = "",
}) => {
  const [dragRegionHovered, setDragRegionHovered] = React.useState(false);
  const resolvedPath = React.useMemo(() => {
    if (initialPath) return initialPath;
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("path") ?? "";
    }
    return "";
  }, [initialPath]);
  const [activePath, setActivePath] = React.useState(resolvedPath);
  React.useEffect(() => {
    setActivePath(resolvedPath);
  }, [resolvedPath]);

  const menuHandlersRef = React.useRef({
    save: () => {},
    saveAs: () => {},
    toggleInfo: () => {},
  });

  const handleShellAction = React.useCallback((actionId: string) => {
    if (actionId === "piloti:header-enter") setDragRegionHovered(true);
    else if (actionId === "piloti:header-leave") setDragRegionHovered(false);
    else if (actionId === "images:save") menuHandlersRef.current.save();
    else if (actionId === "images:save-as") menuHandlersRef.current.saveAs();
    else if (actionId === "images:toggle-info") menuHandlersRef.current.toggleInfo();
    else if (actionId === "file:print" || actionId === "piloti:print-focused") window.print();
    else if (actionId.startsWith("piloti:open-path:")) {
      setActivePath(actionId.slice("piloti:open-path:".length));
    }
  }, []);
  const { binaryFiles } = host;
  const { decorations, insets } = useAppChrome();
  // As a tab the tab bar shows the file name: the header keeps only its buttons.
  const asTab = decorations === "host" && !!insets && insets.left + insets.right === 0;
  const baseBridge = useIsolatedAppBridge(windowId, decorations === "client", handleShellAction);
  const bridge = React.useMemo(
    () => (host.bridge ? { ...baseBridge, ...host.bridge } : baseBridge),
    [baseBridge, host],
  );
  useWindowTitle(activePath.split("/").filter(Boolean).pop() ?? null);
  React.useEffect(() => {
    host.opened?.(activePath || null);
  }, [activePath, host]);

  const [imageSrc, setImageSrc] = React.useState<string>(() => {
    if (!resolvedPath) return "";
    if (
      resolvedPath.startsWith("data:") ||
      resolvedPath.startsWith("http://") ||
      resolvedPath.startsWith("https://") ||
      resolvedPath.startsWith("blob:")
    ) {
      return resolvedPath;
    }
    return "";
  });
  const isPdf = activePath.toLowerCase().endsWith(".pdf");
  const [pdfSource, setPdfSource] = React.useState<Uint8Array | string | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = React.useState(false);
  const [rotation, setRotation] = React.useState(0);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saveAsOpen, setSaveAsOpen] = React.useState(false);
  const [openOpen, setOpenOpen] = React.useState(false);
  const [dimensions, setDimensions] = React.useState<{ width: number; height: number } | null>(null);
  const [fileStat, setFileStat] = React.useState<VfsStat | null>(null);
  const [exif, setExif] = React.useState<ImageExifInfo | null>(null);
  const [siblings, setSiblings] = React.useState<string[]>([]);
  const infoPane = useInfoPane("images-info");
  const [cropping, setCropping] = React.useState(false);
  const [cropRect, setCropRect] = React.useState({
    x: 15,
    y: 15,
    w: 70,
    h: 70,
  });
  const [croppedDataUrl, setCroppedDataUrl] = React.useState<string | null>(
    null,
  );
  const [editingTitle, setEditingTitle] = React.useState(false);
  const [draftTitle, setDraftTitle] = React.useState("");
  const titleInputRef = React.useRef<HTMLInputElement | null>(null);
  const imgRef = React.useRef<HTMLImageElement | null>(null);
  const panDragRef = React.useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const cropDragRef = React.useRef<{
    startX: number;
    startY: number;
    rect: DOMRect;
  } | null>(null);

  // Spatial state: restore zoom / pan / rotation / unsaved crop for this file.
  const restoredPathRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const persisted = isLocalImagePath(activePath)
      ? readImageViewStateMap(host)[host.normalizePath(activePath)]
      : undefined;
    setPan({ x: persisted?.panX ?? 0, y: persisted?.panY ?? 0 });
    setZoom(persisted?.zoom ?? 1);
    setRotation(persisted?.rotation ?? 0);
    setCroppedDataUrl(persisted?.unsavedCrop ?? null);
    setSaveError(null);
    setDimensions(null);
    setExif(null);
    restoredPathRef.current = activePath;
  }, [activePath, host]);

  // Sibling images in the containing folder for Prev/Next navigation.
  React.useEffect(() => {
    if (!isLocalImagePath(activePath) || isPdf) {
      setSiblings([]);
      return;
    }
    const dir = parentPath(activePath);
    let cancelled = false;
    const refreshSiblings = () => {
      void host.vfs
        .list(dir)
        .then((entries) => {
          if (cancelled || !entries) return;
          setSiblings(sortImageSiblings(entries).map((p) => host.normalizePath(p)));
        })
        .catch(() => {
          if (!cancelled) setSiblings([]);
        });
    };
    const stop = retainVfsWatch(host.vfs, dir, refreshSiblings);
    return () => {
      cancelled = true;
      stop();
    };
  }, [activePath, host, isPdf]);

  React.useEffect(() => {
    if (!activePath) return;
    if (
      activePath.startsWith("data:") ||
      activePath.startsWith("http://") ||
      activePath.startsWith("https://") ||
      activePath.startsWith("blob:")
    ) {
      setImageSrc(activePath);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setPdfSource(null);
    if (isPdf) {
      // pdf.js draws it: real files are bytes, the demo keeps a data URL or an asset URL.
      const showPdf = async () => {
        const source = binaryFiles ? await host.vfs.read(activePath) : await host.vfs.readText(activePath);
        if (!cancelled && source?.length) setPdfSource(source);
      };
      const stop = retainVfsWatch(host.vfs, activePath, () => void showPdf().catch(() => undefined));
      return () => {
        cancelled = true;
        stop();
      };
    }
    const isSvg = activePath.toLowerCase().endsWith(".svg");
    const refreshStat = () => {
      void host.vfs
        .stat(activePath)
        .then((st) => {
          if (!cancelled) setFileStat(st);
        })
        .catch(() => {
          if (!cancelled) setFileStat(null);
        });
    };
    const showBytes = async () => {
      refreshStat();
      // On a real disk images are binary files: load the bytes into a Blob URL.
      const bytes = await host.vfs.read(activePath);
      if (cancelled || !bytes?.length) return;
      const ext = activePath.split(".").pop()?.toLowerCase() ?? "png";
      setExif(ext === "jpg" || ext === "jpeg" ? parseJpegExif(bytes) : null);
      const mime =
        ext === "jpg" || ext === "jpeg"
          ? "image/jpeg"
          : ext === "gif"
            ? "image/gif"
            : ext === "webp"
              ? "image/webp"
              : "image/png";
      const previous = objectUrl;
      objectUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }));
      setImageSrc(objectUrl);
      if (previous) URL.revokeObjectURL(previous);
    };
    const showText = async () => {
      refreshStat();
      // SVG sources, and the demo's pictures (kept as data or asset URLs).
      const content = await host.vfs.readText(activePath);
      if (cancelled || !content) return;
      const decoded = content.startsWith("data:image/jpeg") ? decodeBase64DataUrlBytes(content) : null;
      setExif(decoded ? parseJpegExif(decoded) : null);
      if (content.startsWith("data:image/")) setImageSrc(content);
      else if (isSvg) setImageSrc(`data:image/svg+xml;utf8,${encodeURIComponent(content)}`);
      else setImageSrc(content);
    };
    if (!isLocalImagePath(activePath)) setFileStat(null);
    // Calls once when in place, then when the file changes. Not cached: bytes.
    const unwatch = retainVfsWatch(host.vfs, activePath, () => {
      void (binaryFiles && !isSvg ? showBytes() : showText()).catch(() => undefined);
    });
    return () => {
      cancelled = true;
      unwatch();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activePath, host.vfs, binaryFiles, isPdf]);

  const activeSrc = isPdf ? (pdfSource ? "pdf" : "") : (croppedDataUrl ?? imageSrc);

  const handleWheel = (e: React.WheelEvent) => {
    if (isPdf) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    setZoom((prev) =>
      Math.max(0.15, Math.min(12, Number((prev * factor).toFixed(3)))),
    );
  };

  const applyCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      setCropping(false);
      return;
    }
    const sx = Math.round((cropRect.x / 100) * img.naturalWidth);
    const sy = Math.round((cropRect.y / 100) * img.naturalHeight);
    const sw = Math.max(1, Math.round((cropRect.w / 100) * img.naturalWidth));
    const sh = Math.max(1, Math.round((cropRect.h / 100) * img.naturalHeight));

    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      try {
        setCroppedDataUrl(canvas.toDataURL("image/png"));
      } catch {
        // ignore tainted canvas
      }
    }
    setCropping(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const resetView = React.useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setCroppedDataUrl(null);
    setCropping(false);
    setCropRect({ x: 15, y: 15, w: 70, h: 70 });
  }, []);

  const canSave = Boolean(
    (croppedDataUrl || rotation !== 0) &&
      activePath.startsWith("/") &&
      saveMimeForPath(activePath) !== null,
  );

  const handleSave = React.useCallback(async (overridePath?: string): Promise<boolean> => {
    const img = imgRef.current;
    const rawDest = overridePath ?? activePath;
    if (!img || !rawDest.startsWith("/")) return false;
    const destPath = host.normalizePath(rawDest);
    const fmt = saveMimeForPath(destPath);
    if (!fmt) {
      setSaveError(_("Cannot overwrite this image format."));
      return false;
    }
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return false;

    const normRot = ((rotation % 360) + 360) % 360;
    const swap = normRot === 90 || normRot === 270;
    const canvas = document.createElement("canvas");
    canvas.width = swap ? natH : natW;
    canvas.height = swap ? natW : natH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((normRot * Math.PI) / 180);
    ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
    try {
      const nextDataUrl = canvas.toDataURL(fmt.mime, fmt.quality);
      // A disk gets the picture's bytes; the browser VFS keeps data URLs.
      const data = binaryFiles
        ? Uint8Array.from(atob(nextDataUrl.split(",")[1] ?? ""), (c) => c.charCodeAt(0))
        : nextDataUrl;
      await host.vfs.write(destPath, data);
      setImageSrc(nextDataUrl);
      setCroppedDataUrl(null);
      setRotation(0);
      setSaveError(null);
      if (overridePath && destPath !== activePath) setActivePath(destPath);
      return true;
    } catch (err) {
      console.warn("[piloti] failed to save image", err);
      setSaveError(err instanceof Error && err.message ? err.message : _("Failed to save image."));
      return false;
    }
  }, [activePath, host, binaryFiles, rotation]);

  const viewStateRef = React.useRef({ activePath, zoom, pan, rotation, croppedDataUrl });
  viewStateRef.current = { activePath, zoom, pan, rotation, croppedDataUrl };

  const persistViewStateNow = React.useCallback(() => {
    const cur = viewStateRef.current;
    if (!isLocalImagePath(cur.activePath) || restoredPathRef.current !== cur.activePath) return;
    const key = host.normalizePath(cur.activePath);
    const map = readImageViewStateMap(host);
    const isDefault =
      cur.zoom === 1 && cur.pan.x === 0 && cur.pan.y === 0 && cur.rotation === 0 && !cur.croppedDataUrl;
    if (isDefault) {
      if (!map[key]) return;
      delete map[key];
    } else {
      map[key] = {
        zoom: cur.zoom,
        panX: Math.round(cur.pan.x),
        panY: Math.round(cur.pan.y),
        rotation: cur.rotation,
        ...(cur.croppedDataUrl && cur.croppedDataUrl.length <= MAX_PERSISTED_CROP_CHARS
          ? { unsavedCrop: cur.croppedDataUrl }
          : {}),
        updatedAt: Date.now(),
      };
    }
    const keys = Object.keys(map);
    if (keys.length > MAX_PERSISTED_FILES) {
      keys
        .sort((a, b) => (map[a]?.updatedAt ?? 0) - (map[b]?.updatedAt ?? 0))
        .slice(0, keys.length - MAX_PERSISTED_FILES)
        .forEach((k) => delete map[k]);
    }
    host.writeState(STATE_KEY, map);
  }, [host]);

  // Debounced: pan/zoom change at pointer/wheel rate.
  React.useEffect(() => {
    if (restoredPathRef.current !== activePath) return;
    const timer = window.setTimeout(persistViewStateNow, 400);
    return () => window.clearTimeout(timer);
  }, [activePath, croppedDataUrl, pan, persistViewStateNow, rotation, zoom]);

  React.useEffect(() => {
    window.addEventListener("beforeunload", persistViewStateNow);
    return () => {
      window.removeEventListener("beforeunload", persistViewStateNow);
      persistViewStateNow();
    };
  }, [persistViewStateNow]);

  const [pendingDiscardTarget, setPendingDiscardTarget] = React.useState<
    { kind: "close" } | { kind: "navigate"; path: string } | null
  >(null);
  const dirtyRef = React.useRef(false);
  dirtyRef.current = canSave;
  const forceCloseRef = React.useRef(false);
  const performClose = React.useCallback(() => {
    persistViewStateNow();
    if (window.parent === window) {
      host.close(windowId);
    } else {
      bridge.closeWindow();
    }
  }, [bridge, host, persistViewStateNow, windowId]);
  const requestClose = React.useCallback(() => {
    if (dirtyRef.current && !forceCloseRef.current && host.confirmUnsavedOnClose()) {
      setPendingDiscardTarget({ kind: "close" });
      return;
    }
    performClose();
  }, [host, performClose]);

  const normalizedActivePath = isLocalImagePath(activePath) ? host.normalizePath(activePath) : "";
  const siblingIndex = normalizedActivePath ? siblings.indexOf(normalizedActivePath) : -1;
  const prevPath = siblingIndex > 0 ? siblings[siblingIndex - 1] : null;
  const nextPath = siblingIndex >= 0 && siblingIndex < siblings.length - 1 ? siblings[siblingIndex + 1] : null;

  const navigateToPath = React.useCallback(
    (targetPath: string) => {
      if (dirtyRef.current && host.confirmUnsavedOnClose()) {
        setPendingDiscardTarget({ kind: "navigate", path: targetPath });
        return;
      }
      persistViewStateNow();
      setActivePath(targetPath);
    },
    [host, persistViewStateNow],
  );
  // Files dragged from Folders open here.
  useOpenDroppedItems(windowId, navigateToPath);

  menuHandlersRef.current = {
    save: () => {
      if (canSave) void handleSave();
    },
    saveAs: () => {
      if (activeSrc && !isPdf) setSaveAsOpen(true);
    },
    toggleInfo: () => infoPane.setOpen((v) => !v),
  };

  React.useEffect(() => {
    if (!windowId) return;
    const onBeforeClose = (
      detail: { windowId: string },
      e: { preventDefault: () => void },
    ) => {
      if (detail?.windowId !== windowId) return;
      if (dirtyRef.current && !forceCloseRef.current && host.confirmUnsavedOnClose()) {
        e.preventDefault();
        setPendingDiscardTarget({ kind: "close" });
        return;
      }
      persistViewStateNow();
    };
    return host.onBeforeClose(onBeforeClose);
  }, [host, persistViewStateNow, windowId]);

  // A module's window closes without asking the shell first.
  React.useEffect(
    () =>
      host.guardClose?.(
        () => {
          persistViewStateNow();
          return dirtyRef.current && !forceCloseRef.current && host.confirmUnsavedOnClose();
        },
        () => setPendingDiscardTarget({ kind: "close" }),
      ),
    [host, persistViewStateNow],
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "s") {
        if (activeSrc && !isPdf) {
          e.preventDefault();
          setSaveAsOpen(true);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "s") {
        if (canSave) {
          e.preventDefault();
          void handleSave();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        infoPane.setOpen((v) => !v);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!cropping && e.key === "ArrowLeft" && prevPath) {
        e.preventDefault();
        navigateToPath(prevPath);
        return;
      }
      if (!cropping && e.key === "ArrowRight" && nextPath) {
        e.preventDefault();
        navigateToPath(nextPath);
        return;
      }
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setZoom((z) => Math.min(12, Number((z * 1.25).toFixed(2))));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setZoom((z) => Math.max(0.15, Number((z / 1.25).toFixed(2))));
      } else if (e.key === "0") {
        e.preventDefault();
        resetView();
      } else if (e.key === "r") {
        e.preventDefault();
        setRotation((r) => (r + 90) % 360);
      } else if (e.key === "R") {
        e.preventDefault();
        setRotation((r) => (r + 270) % 360);
      } else if (e.key === "Escape" && cropping) {
        e.preventDefault();
        setCropRect({ x: 15, y: 15, w: 70, h: 70 });
        setCropping(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeSrc, canSave, cropping, handleSave, infoPane, isPdf, navigateToPath, nextPath, prevPath, resetView]);

  const fileName = activePath
    ? (activePath.split("/").filter(Boolean).pop() ?? _("Viewer"))
    : _("Viewer");

  const isRenameableVfsFile =
    Boolean(activePath) &&
    !activePath.startsWith("data:") &&
    !activePath.startsWith("http://") &&
    !activePath.startsWith("https://") &&
    !activePath.startsWith("blob:");

  React.useEffect(() => {
    if (!isRenameableVfsFile) return;
    return host.onRenamed(({ oldPath, newPath }) => {
      const from = host.normalizePath(activePath);
      const to = pathAfterRename(from, host.normalizePath(oldPath), host.normalizePath(newPath));
      if (to) {
        const map = readImageViewStateMap(host);
        const prev = map[from];
        if (prev) {
          delete map[from];
          map[to] = prev;
          host.writeState(STATE_KEY, map);
        }
        setActivePath(to);
      }
    });
  }, [activePath, bridge, host, isRenameableVfsFile]);

  const commitTitleRename = React.useCallback(() => {
    setEditingTitle(false);
    if (!isRenameableVfsFile) return;
    const nextName = draftTitle.trim().replace(/[/\\]/g, "");
    if (!nextName || nextName === fileName) return;
    void host.rename(activePath, nextName).then((renamed) => {
      if (!renamed) return;
      setActivePath(renamed);
    });
  }, [activePath, draftTitle, fileName, host, isRenameableVfsFile]);

  React.useEffect(() => {
    if (!editingTitle) return;
    const onPointerDown = (e: PointerEvent) => {
      if (titleInputRef.current?.contains(e.target as Node)) return;
      commitTitleRename();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [commitTitleRename, editingTitle]);

  return (
    <div
      data-drop-window-id={windowId}
      className="relative flex h-full w-full flex-col overflow-hidden bg-ui-window text-ui-label select-none"
    >
      {/* Headerbar */}
      <HeaderBar onClose={requestClose}>
        {siblings.length > 1 && (
          <HeaderBar.Start>
            <HeaderButton
              icon={ChevronLeftIcon}
              label={_("Previous Image")}
              disabled={!prevPath}
              onClick={() => prevPath && navigateToPath(prevPath)}
            />
            <HeaderButton
              icon={ChevronRightIcon}
              label={_("Next Image")}
              disabled={!nextPath}
              onClick={() => nextPath && navigateToPath(nextPath)}
            />
          </HeaderBar.Start>
        )}
        <HeaderBar.Title interactive={isRenameableVfsFile && !asTab}>
          {asTab ? null : <>
          {editingTitle && isRenameableVfsFile ? (
            <input
              ref={titleInputRef}
              type="text"
              autoFocus
              data-window-no-drag
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitleRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitTitleRename();
                if (e.key === "Escape") setEditingTitle(false);
              }}
              onFocus={(e) => {
                const dot = e.currentTarget.value.lastIndexOf(".");
                if (dot > 0) e.currentTarget.setSelectionRange(0, dot);
                else e.currentTarget.select();
              }}
              className="h-6 w-48 rounded-ui-control border border-ui-accent bg-ui-window px-2 text-center text-ui-body font-semibold text-ui-label outline-none"
            />
          ) : isRenameableVfsFile ? (
            <button
              type="button"
              data-window-no-drag
              onClick={() => {
                setDraftTitle(fileName);
                setEditingTitle(true);
              }}
              className="truncate rounded-ui-control px-2 py-0.5 text-ui-body font-semibold whitespace-nowrap text-ui-label transition-colors hover-fill:bg-black/8 dark:hover-fill:bg-white/10"
            >
              {fileName}
            </button>
          ) : (
            <span className="pointer-events-none truncate text-ui-body font-semibold whitespace-nowrap text-ui-label">
              {fileName}
            </span>
          )}
          </>}
        </HeaderBar.Title>
        <HeaderBar.End>
          {canSave && (
            <button
              type="button"
              aria-label={_("Save Changes")}
              onClick={() => void handleSave()}
              className="flex size-7 items-center justify-center rounded-ui-control bg-ui-accent text-white transition-opacity hover-fill:opacity-90"
            >
              <SaveIcon className="size-4" />
            </button>
          )}
          <HeaderButton
            icon={DownloadIcon}
            label={_("Save As…")}
            disabled={!activeSrc || isPdf}
            onClick={() => setSaveAsOpen(true)}
          />
          <InfoPaneToggle pane={infoPane} />
        </HeaderBar.End>
      </HeaderBar>

      {saveError && (
        <Banner>
          <span role="alert">{saveError}</span>
          <button
            type="button"
            aria-label={_("Close")}
            onClick={() => setSaveError(null)}
            className="ml-2 inline-flex align-middle"
          >
            <XIcon className="size-3.5" />
          </button>
        </Banner>
      )}

      {/* Canvas + Info Pane */}
      <div className="flex min-h-0 flex-1">
      <div
        onWheel={handleWheel}
        onPointerDown={(e) => {
          if (isPdf || cropping || !activeSrc || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          panDragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
          };
          setIsPanning(true);
        }}
        onPointerMove={(e) => {
          const drag = panDragRef.current;
          if (!drag) return;
          setPan({
            x: drag.origX + (e.clientX - drag.startX),
            y: drag.origY + (e.clientY - drag.startY),
          });
        }}
        onPointerUp={() => {
          panDragRef.current = null;
          setIsPanning(false);
        }}
        onPointerCancel={() => {
          panDragRef.current = null;
          setIsPanning(false);
        }}
        className={cn(
          "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/25 dark:bg-black/45",
          !isPdf && !cropping && activeSrc && (isPanning ? "cursor-grabbing" : "cursor-grab"),
        )}
      >
        {isPdf && pdfSource ? (
          <div className="absolute inset-0 overflow-auto">
            <PdfView source={pdfSource} zoom={zoom} />
          </div>
        ) : activeSrc ? (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
            }}
            className={cn(
              "relative will-change-transform",
              !isPanning && "transition-transform duration-75 ease-out",
            )}
          >
            <img
              ref={imgRef}
              src={activeSrc}
              alt={fileName}
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth && el.naturalHeight) {
                  setDimensions({ width: el.naturalWidth, height: el.naturalHeight });
                }
              }}
              className="max-h-[82vh] max-w-[90vw] object-contain shadow-xl"
            />
            {cropping && (
              <div
                onPointerDown={(e) => {
                  const parent = e.currentTarget.parentElement;
                  if (!parent) return;
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  cropDragRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    rect: parent.getBoundingClientRect(),
                  };
                }}
                onPointerMove={(e) => {
                  const drag = cropDragRef.current;
                  if (!drag || drag.rect.width === 0 || drag.rect.height === 0)
                    return;
                  const [x1, y1] = screenPointToLocalPercent(
                    drag.startX,
                    drag.startY,
                    drag.rect,
                    rotation,
                  );
                  const [x2, y2] = screenPointToLocalPercent(
                    e.clientX,
                    e.clientY,
                    drag.rect,
                    rotation,
                  );
                  setCropRect({
                    x: Math.min(x1, x2),
                    y: Math.min(y1, y2),
                    w: Math.max(5, Math.abs(x2 - x1)),
                    h: Math.max(5, Math.abs(y2 - y1)),
                  });
                }}
                onPointerUp={() => {
                  cropDragRef.current = null;
                }}
                style={{
                  left: `${cropRect.x}%`,
                  top: `${cropRect.y}%`,
                  width: `${cropRect.w}%`,
                  height: `${cropRect.h}%`,
                }}
                className="absolute cursor-crosshair border-2 border-ui-accent bg-ui-accent/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              />
            )}
          </div>
        ) : (
          <EmptyState
            icon={<ImageIcon />}
            title={_("No Image Open")}
            description={_("Drag and drop files here")}
            action={<Button
                onClick={() =>
                  host.chooseFiles
                    ? void host.chooseFiles({ title: _("Open Files…") }).then((paths) => paths?.[0] && setActivePath(paths[0]))
                    : setOpenOpen(true)
                }
              >{_("Open Files…")}</Button>}
          />
        )}

        {/* Bottom Floating RoundRect Overlay Controls */}
        <div
          data-window-no-drag
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-1/2 z-20 cursor-default flex -translate-x-1/2 items-center gap-1 rounded-ui-box border border-white/15 bg-ui-hud-dark p-1 text-ui-hud-dark-label shadow-xl backdrop-blur-md"
        >
          <button
            type="button"
            title={_("Zoom Out")}
            onClick={() =>
              setZoom((z) => Math.max(0.15, Number((z / 1.25).toFixed(2))))
            }
            className="flex size-8 items-center justify-center rounded-ui-control hover-fill:bg-white/15 active:bg-white/25"
          >
            <ZoomOutIcon className="size-4" />
          </button>
          <span className="min-w-10 text-center font-mono text-ui-small tabular-nums opacity-85">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title={_("Zoom In")}
            onClick={() =>
              setZoom((z) => Math.min(12, Number((z * 1.25).toFixed(2))))
            }
            className="flex size-8 items-center justify-center rounded-ui-control hover-fill:bg-white/15 active:bg-white/25"
          >
            <ZoomInIcon className="size-4" />
          </button>
          <button
            type="button"
            title={_("Fit to Window")}
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="flex size-8 items-center justify-center rounded-ui-control hover-fill:bg-white/15 active:bg-white/25"
          >
            <Maximize2Icon className="size-3.5" />
          </button>
          {!isPdf && (<>
          <div className="mx-0.5 h-4 w-px bg-white/15" />
          <button
            type="button"
            title={_("Rotate 90°")}
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="flex size-8 items-center justify-center rounded-ui-control hover-fill:bg-white/15 active:bg-white/25"
          >
            <RotateCwIcon className="size-4" />
          </button>
          <button
            type="button"
            title={_("Crop")}
            onClick={() => setCropping((c) => !c)}
            className={cn(
              "flex size-8 items-center justify-center rounded-ui-control transition-colors",
              cropping ? "bg-ui-accent text-white" : "hover-fill:bg-white/15",
            )}
          >
            <CropIcon className="size-4" />
          </button>
          {cropping && (
            <>
              <button
                type="button"
                title={_("Apply Crop")}
                onClick={applyCrop}
                className="flex size-8 items-center justify-center rounded-ui-control bg-emerald-600 text-white hover-fill:bg-emerald-500"
              >
                <CheckIcon className="size-4" />
              </button>
              <button
                type="button"
                title={_("Cancel Crop")}
                onClick={() => {
                  setCropRect({ x: 15, y: 15, w: 70, h: 70 });
                  setCropping(false);
                }}
                className="flex size-8 items-center justify-center rounded-ui-control hover-fill:bg-white/15"
              >
                <XIcon className="size-4" />
              </button>
            </>
          )}
          </>)}
          <div className="mx-0.5 h-4 w-px bg-white/15" />
          <button
            type="button"
            title={_("Reset (0)")}
            onClick={resetView}
            className="flex size-8 items-center justify-center rounded-ui-control hover-fill:bg-white/15 active:bg-white/25"
          >
            <RotateCcwIcon className="size-3.5" />
          </button>
        </div>
      </div>
      <ImagesInfoPane
        pane={infoPane}
        filePath={activePath}
        fileName={fileName}
        dimensions={dimensions}
        stat={fileStat}
        exif={exif}
        position={siblingIndex}
        total={siblings.length}
      />
      </div>
      {pendingDiscardTarget && (
        <UnsavedChangesDialog
          onCancel={() => setPendingDiscardTarget(null)}
          onDiscard={() => {
            const target = pendingDiscardTarget;
            setPendingDiscardTarget(null);
            if (target.kind === "close") {
              forceCloseRef.current = true;
              performClose();
            } else {
              persistViewStateNow();
              setActivePath(target.path);
            }
          }}
          onSave={async () => {
            const ok = await handleSave();
            const target = pendingDiscardTarget;
            setPendingDiscardTarget(null);
            if (!ok) return;
            if (target.kind === "close") {
              forceCloseRef.current = true;
              performClose();
            } else {
              setActivePath(target.path);
            }
          }}
        />
      )}
      <FilePathDialog
        open={openOpen}
        onOpenChange={setOpenOpen}
        mode="open"
        vfs={host.vfs}
        initialPath={host.userDir("DESKTOP")}
        title={_("Open Files…")}
        confirmLabel={_("Open")}
        onConfirm={(target) => setActivePath(target)}
      />
      <FilePathDialog
        open={saveAsOpen}
        onOpenChange={setSaveAsOpen}
        mode="save"
        vfs={host.vfs}
        initialPath={
          isLocalImagePath(activePath)
            ? activePath
            : joinPath(host.userDir("DESKTOP"), "Image.png")
        }
        title={_("Save As…")}
        confirmLabel={_("Save")}
        onConfirm={(target) => handleSave(target)}
      />
    </div>
  );
};
