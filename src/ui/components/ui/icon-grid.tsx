import { countRender } from "@/core/util/render-stats";
import { emitShellEvent, onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";
import { startPointerDrag, swallowClickAfterDrag } from "@/ui/dnd/pointer-drag";
import { findArrival, takeArrival } from "@/ui/dnd/arrivals";
import { carriesItems, dropEffectOf, peekDraggedItems, readDraggedItems, writeDraggedItems } from "@/ui/dnd/native-items";
import { trackDrag } from "@/ui/dnd/drag-session";
import {
  appendTypeAhead,
  isTypeAheadKey,
  matchTypeAhead,
  type TypeAheadState,
} from "@/core/files/type-ahead";
import * as React from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { BanIcon, BriefcaseIcon, LockIcon, PlayIcon, StarIcon, TagIcon } from "lucide-react";
import { AlertCircleIcon } from "@/ui/components/ui/symbols";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { resolveUserDirPath } from "@/core/xdg/xdg-user-dirs";
import { VFS_HOME } from "@/core/state/vfs-home";
import { ThemeFolderIcon } from "@/ui/components/ui/folder-icon";
import { isLottieIconUrl, LottieIcon } from "@/ui/components/ui/lottie-icon";
import { pulseIcon } from "@/ui/fx/open-pulse";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import {
  DRAG_THRESHOLD,
  DRAG_DURATION,
  DRAG_EASE_FLY_BACK,
  dragShuffleCss,
  settleFromOffset,
} from "@/ui/fx/drag-feedback";
import { buildDragGhost } from "@/ui/dnd/drag-ghost";
import {
  broadcastItemDrag,
  dragPayload,
  endItemDragBroadcast,
  isVirtualAppItem,
  pathItems,
  resolveTopDropTarget,
  routeItemDrop,
} from "@/ui/dnd/item-drop";
import { useFilesHost } from "@/ui/components/files-host";
import {
  DynamicFileIcon,
  getAccentFolderIconUrl,
  getAccentHtmlIconUrl,
  inferFileBadge,
  useOpenFolderPaths,
} from "@/ui/components/folder-icons";
import {
  assignGridPositions,
  clientPointToGridCell,
  computeGridMetrics,
  DESKTOP_GRID_PADDING,
  DESKTOP_ICON_CELL_HEIGHT,
  DESKTOP_ICON_CELL_WIDTH,
  type DesktopIconAlign,
  findItemsInRect,
  findNextKeyboardItemId,
  type GridCoord,
  type GridMetrics,
  type IconGridItem,
  type IconGridMode,
  normalizeRect,
  pushItemsToCells,
  selectIdRange,
} from "@/core/files/desktop-icons";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { EMBLEM_META, loadEmblemsMap, subscribeEmblems, toGnomeEmblemName, type EmblemId } from "@/platform/shared/emblems";
import { importFsFiles } from "@/platform/shared/fs-bridge";
import { recordCreated } from "@/platform/shared/fs-undo";
import { usePiloti } from "@/platform/shared/piloti";
import { LazyThumbnail, ThumbnailFrame, ThumbnailPlaceholder } from "@/ui/hooks/use-thumbnail";

function splitFileNameExt(name: string, kind: IconGridItem["kind"]): [string, string] {
  if (kind !== "file") return [name, ""];
  const dotIdx = name.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === name.length - 1) return [name, ""];
  return [name.slice(0, dotIdx), name.slice(dotIdx)];
}

export interface IconGridProps {
  items: readonly IconGridItem[];
  mode?: IconGridMode;
  align?: DesktopIconAlign;
  currentDirPath?: string;
  positions?: Readonly<Record<string, GridCoord>>;
  onMoveItem?: (itemId: string, cell: GridCoord, metrics: GridMetrics) => void;
  onMoveItems?: (
    itemIds: string[],
    primaryId: string,
    cell: GridCoord,
    metrics: GridMetrics,
  ) => void;
  onDropItem?: (item: IconGridItem, clientX: number, clientY: number) => void;
  /** `copy` is set when Ctrl / Alt / ⌘-Option was held on drop. */
  onDropItems?: (items: IconGridItem[], destPath: string, opts?: { copy?: boolean }) => void;
  onActivateItem: (item: IconGridItem) => void;
  onContextMenuItem?: (item: IconGridItem, event: React.MouseEvent) => void;
  /**
   * For grids that navigate in place (Folders): a folder shows its opening
   * for this long before `onActivateItem` runs, as a window opening does on
   * the desktop.
   */
  folderOpenDelayMs?: number;
  /** Spatial grid: equal cells spread to both edges (the desktop). */
  stretchCells?: boolean;
  renamingId?: string | null;
  onCommitRename?: (item: IconGridItem, nextName: string) => void;
  onCancelRename?: () => void;
  selectedIds: readonly string[];
  onSelectIds: (ids: string[]) => void;
  /** File paths currently on the clipboard in "cut" mode (rendered dimmed). */
  cutPaths?: ReadonlySet<string>;
  cellWidth?: number;
  cellHeight?: number;
  iconSize?: number;
  padding?: number;
  ariaLabel?: string;
  className?: string;
}

interface DragState {
  itemId: string;
  draggedIds: string[];
  pointerId: number;
  startX: number;
  startY: number;
  originLeft: number;
  originTop: number;
  currentX: number;
  currentY: number;
  active: boolean;
  canceling?: boolean;
  targetCell: GridCoord | null;
}

interface MarqueeState {
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  active: boolean;
  initialSelection: readonly string[];
  additive: boolean;
}

/** Longest an arriving item waits for its icon before it shows anyway. */
const ARRIVAL_ICON_WAIT_MS = 1500;
const ICON_DRAG_THRESHOLD = 3;

interface LatestGridState {
  selectedIds: readonly string[];
  selectedSet: ReadonlySet<string>;
  primarySelectedId: string | null;
  orderedIds: string[];
  onSelectIds: (ids: string[]) => void;
  activateItem: (item: IconGridItem) => void;
  onContextMenuItem: IconGridProps["onContextMenuItem"];
  onCommitRename: IconGridProps["onCommitRename"];
  onCancelRename: IconGridProps["onCancelRename"];
  nativeDragStart: (id: string, e: React.DragEvent<HTMLElement>) => void;
  nativeDragEnd: (e: React.DragEvent<HTMLElement>) => void;
}


/** Theme names of the emblems drawn on icons. */
const THEME_EMBLEMS = ["emblem-favorite", "emblem-important", "emblem-symbolic-link", "emblem-unreadable"];

/** A theme's emblem on a small disc, as Nautilus draws them. */
function ThemeEmblem({ url, size, label }: { url: string; size: number; label?: string }) {
  return (
    <span
      aria-label={label}
      style={{ width: `${size}px`, height: `${size}px` }}
      className="flex items-center justify-center rounded-full bg-neutral-200 dark:bg-neutral-600"
    >
      <img src={url} alt="" draggable={false} className="size-4/5 object-contain" />
    </span>
  );
}

export function IconGrid({
  items,
  mode = "spatial",
  align = "left",
  currentDirPath,
  positions,
  onMoveItem,
  onMoveItems,
  onDropItem,
  onDropItems,
  onActivateItem,
  onContextMenuItem,
  folderOpenDelayMs,
  stretchCells = false,
  renamingId = null,
  onCommitRename,
  onCancelRename,
  selectedIds,
  onSelectIds,
  cutPaths,
  cellWidth = DESKTOP_ICON_CELL_WIDTH,
  cellHeight = DESKTOP_ICON_CELL_HEIGHT,
  iconSize = 48,
  padding = DESKTOP_GRID_PADDING,
  ariaLabel = "Icon Grid",
  className,
}: IconGridProps) {
  countRender("IconGrid");
  const piloti = usePiloti();
  const host = useFilesHost();
  const settings = host.useDesktopSettings(["accentColor", "fileActivationMode", "showFileExtensionBadges"]);
  const { realFilesystem } = useCapabilities();
  const { getAppIconUrl, ensureWaylandIcons, iconLoading, xdgUserDirs } = host.useApps();
  React.useEffect(() => ensureWaylandIcons(THEME_EMBLEMS), [ensureWaylandIcons]);
  const { windows } = host.useWindows();
  const openFolderPaths = useOpenFolderPaths();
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
  const [hoveredDropPath, setHoveredDropPath] = React.useState<string | null>(
    null,
  );
  const [folderDropNonces, setFolderDropNonces] = React.useState<
    Record<string, number>
  >({});
  const [fileAnimNonces, setFileAnimNonces] = React.useState<
    Record<string, number>
  >({});
  const [openingDirPath, setOpeningDirPath] = React.useState<string | null>(null);
  const prevEmptyStateRef = React.useRef<Map<string, boolean>>(new Map());
  const prevOpenFilePathsRef = React.useRef<Set<string> | null>(null);

  React.useEffect(() => {
    const onFolderDrop = (detail: ShellEventMap["piloti:folder-drop-anim"]) => {
      const norm = detail?.path?.replace(/\/+$/, "") || "/";
      if (!norm) return;
      setFolderDropNonces((prev) => ({
        ...prev,
        [norm]: (prev[norm] ?? 0) + 1,
      }));
    };
    return onShellEvent("piloti:folder-drop-anim", onFolderDrop);
  }, []);

  React.useEffect(() => {
    const updates: Record<string, number> = {};
    const prevMap = prevEmptyStateRef.current;
    const nextMap = new Map<string, boolean>();
    for (const item of items) {
      if (item.kind !== "file" || !item.path || item.isEmpty === undefined) continue;
      const norm = item.path.replace(/\/+$/, "") || "/";
      if (prevMap.get(norm) === true && item.isEmpty === false) {
        updates[norm] = (updates[norm] ?? 0) + 1;
      }
      nextMap.set(norm, item.isEmpty);
    }
    prevEmptyStateRef.current = nextMap;
    if (Object.keys(updates).length > 0) {
      setFileAnimNonces((prev) => {
        const merged = { ...prev };
        for (const [k, delta] of Object.entries(updates)) {
          merged[k] = (merged[k] ?? 0) + delta;
        }
        return merged;
      });
    }
  }, [items]);

  React.useEffect(() => {
    if (prevOpenFilePathsRef.current === null) {
      prevOpenFilePathsRef.current = new Set(openFilePaths);
      return;
    }
    const prevSet = prevOpenFilePathsRef.current;
    const toggledPaths: string[] = [];
    for (const p of openFilePaths) {
      if (!prevSet.has(p)) toggledPaths.push(p);
    }
    for (const p of prevSet) {
      if (!openFilePaths.has(p)) toggledPaths.push(p);
    }
    prevOpenFilePathsRef.current = new Set(openFilePaths);
    if (toggledPaths.length > 0) {
      setFileAnimNonces((prev) => {
        const next = { ...prev };
        for (const p of toggledPaths) {
          next[p] = (next[p] ?? 0) + 1;
        }
        return next;
      });
    }
  }, [openFilePaths]);
  const [emblemsMap, setEmblemsMap] = React.useState<
    Record<string, EmblemId[]>
  >(() => loadEmblemsMap());
  React.useEffect(() => {
    return subscribeEmblems((next) => {
      // Keep the same object when unchanged so the whole grid doesn't re-render.
      setEmblemsMap((prev) =>
        JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
      );
    });
  }, []);
  const useAccentIcons = !realFilesystem || mode === "flow";
  const resolveItemIconUrl = (item: IconGridItem): string | undefined => {
    if (useAccentIcons) {
      if (item.kind === "directory") {
        return getAccentFolderIconUrl(settings.accentColor);
      }
      if (
        item.iconCandidates?.includes("text-html") ||
        /\.(html|htm)$/i.test(item.name)
      ) {
        return getAccentHtmlIconUrl(settings.accentColor);
      }
    }
    return item.iconUrl;
  };
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const itemRefs = React.useRef<Map<string, HTMLButtonElement>>(new Map());
  const dragGhostRef = React.useRef<HTMLDivElement | null>(null);
  const suppressContainerClickRef = React.useRef(false);
  const [size, setSize] = React.useState<{ width: number; height: number }>({
    width: 1200,
    height: 760,
  });
  const [drag, setDrag] = React.useState<DragState | null>(null);
  const dragRef = React.useRef<DragState | null>(null);
  dragRef.current = drag;
  const pendingSettleRef = React.useRef<{
    ids: Set<string>;
    oldCoords: Record<string, GridCoord>;
    dropDx: number;
    dropDy: number;
  } | null>(null);
  const [marquee, setMarquee] = React.useState<MarqueeState | null>(null);
  const typeAheadRef = React.useRef<TypeAheadState | null>(null);
  const selectionAnchorIdRef = React.useRef<string | null>(null);

  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);
  const draggedIdSet = React.useMemo(
    () => (drag?.active ? new Set(drag.draggedIds) : null),
    [drag],
  );
  const primarySelectedId = selectedIds[selectedIds.length - 1] ?? null;

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Layout size, not getBoundingClientRect: a window opening with a scale
    // animation would be measured small, and the ResizeObserver never fires
    // again for a transform (one column in a wide window).
    const update = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (width > 0 && height > 0) {
        setSize((cur) => (cur.width === width && cur.height === height ? cur : { width, height }));
      }
    };
    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const compactHorizontal = iconSize <= 24;
  const effectiveCellWidth = compactHorizontal ? Math.max(cellWidth, 168) : cellWidth;
  const effectiveCellHeight = compactHorizontal ? 30 : cellHeight;
  const emblemSize = Math.max(18, Math.round(iconSize * 0.32));
  const emblemGlyphSize = Math.max(10, Math.round(emblemSize * 0.58));
  const emblemStackOverlap = Math.max(5, Math.round(emblemSize * 0.36));

  const metrics = React.useMemo(
    () =>
      computeGridMetrics(
        size.width,
        size.height,
        effectiveCellWidth,
        effectiveCellHeight,
        padding,
        stretchCells && mode === "spatial",
      ),
    [effectiveCellHeight, effectiveCellWidth, mode, padding, size.height, size.width, stretchCells],
  );
  // Spatial cells use the (possibly stretched) metrics; flow cells keep their size.
  const spatialCellWidth = metrics.cellWidth;
  const spatialCellHeight = metrics.cellHeight;

  const flowPad = compactHorizontal ? 12 : 16;
  const flowGap = compactHorizontal ? 2 : 8;
  const flowCols = Math.max(
    1,
    Math.floor((size.width - flowPad * 2 + flowGap) / (effectiveCellWidth + flowGap)),
  );
  const flowRowStride = effectiveCellHeight + flowGap;
  const virtualizeFlow = mode === "flow" && items.length > 80;
  const flowRowCount = virtualizeFlow ? Math.ceil(items.length / flowCols) : 0;

  const rowVirtualizer = useVirtualizer({
    // Off, it doesn't follow the scroll: a small folder never renders for it.
    enabled: virtualizeFlow,
    count: flowRowCount,
    getScrollElement: () => containerRef.current,
    estimateSize: () => flowRowStride,
    overscan: 4,
    // A row coming in renders with the next frame, not inside the scroll
    // event (flushSync): the scroll itself never waits for React.
    useFlushSync: false,
  });

  React.useEffect(() => {
    if (virtualizeFlow) rowVirtualizer.measure();
  }, [flowRowStride, rowVirtualizer, virtualizeFlow]);

  const flowGeometryRef = React.useRef({
    virtualizeFlow,
    flowPad,
    flowGap,
    flowCols,
    effectiveCellWidth,
    effectiveCellHeight,
  });
  flowGeometryRef.current = {
    virtualizeFlow,
    flowPad,
    flowGap,
    flowCols,
    effectiveCellWidth,
    effectiveCellHeight,
  };

  const resolvedPositions = React.useMemo(() => {
    if (mode === "flow") {
      const map: Record<string, GridCoord> = {};
      for (let i = 0; i < items.length; i += 1) {
        map[items[i]!.id] = { col: i % flowCols, row: Math.floor(i / flowCols) };
      }
      return map;
    }
    return assignGridPositions(
      items,
      positions ?? {},
      metrics.cols,
      metrics.rows,
      align,
    );
  }, [align, flowCols, items, metrics.cols, metrics.rows, mode, positions]);
  const orderedIds = React.useMemo(() => {
    if (mode === "flow") return items.map((item) => item.id);
    return [...items]
      .sort((a, b) => {
        const pa = resolvedPositions[a.id] ?? { col: 0, row: 0 };
        const pb = resolvedPositions[b.id] ?? { col: 0, row: 0 };
        if (pa.row !== pb.row) return pa.row - pb.row;
        return pa.col - pb.col;
      })
      .map((item) => item.id);
  }, [items, mode, resolvedPositions]);
  const resolvedPositionsRef = React.useRef(resolvedPositions);
  resolvedPositionsRef.current = resolvedPositions;
  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  const metricsRef = React.useRef(metrics);
  metricsRef.current = metrics;
  const onSelectIdsRef = React.useRef(onSelectIds);
  onSelectIdsRef.current = onSelectIds;

  React.useLayoutEffect(() => {
    const pending = pendingSettleRef.current;
    if (!pending || mode !== "spatial") return;
    pendingSettleRef.current = null;
    const cancels: Array<() => void> = [];
    for (const id of pending.ids) {
      const btn = itemRefs.current.get(id);
      const oldCoord = pending.oldCoords[id];
      const newCoord = resolvedPositions[id];
      if (!btn || !oldCoord || !newCoord) continue;
      const offsetX =
        (oldCoord.col - newCoord.col) * spatialCellWidth + pending.dropDx;
      const offsetY =
        (oldCoord.row - newCoord.row) * spatialCellHeight + pending.dropDy;
      cancels.push(settleFromOffset(btn, offsetX, offsetY));
    }
    return () => {
      for (const cancel of cancels) cancel();
    };
  }, [spatialCellHeight, spatialCellWidth, mode, resolvedPositions]);

  // Items another window dropped here (`awaitArrival`): they start from where
  // they were let go, as its ghost showed them, and come in selected. The
  // ghost stays until they are drawn as it showed them: their icon found and
  // decoded, not the blank sheet that stands in for it meanwhile.
  const [arrivalTick, setArrivalTick] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!currentDirPath) return;
    const byName = new Map(items.map((item) => [item.path.slice(item.path.lastIndexOf("/") + 1), item]));
    const arrival = findArrival(currentDirPath, (name) => byName.has(name));
    if (!arrival) return;
    const arrived = arrival.names.flatMap((name) => byName.get(name) ?? []);
    const buttons = arrived.map((item) => itemRefs.current.get(item.id));
    // Some still on their way: those here wait hidden with them.
    const missing = arrived.length < arrival.names.length;
    const loading = buttons.flatMap((btn) =>
      btn ? [...btn.querySelectorAll("img")].filter((img) => !img.complete) : [],
    );
    // An icon still to come before the one shown (`text-x-generic` drawn
    // while `text-plain` loads): it would change under the user's eyes.
    const unresolved = arrived.some((item) => {
      // Seen empty while it is being written: its type, so its icon, is to come.
      if (item.kind === "file" && item.isEmpty) return true;
      if (item.kind === "directory" || !item.iconCandidates?.length) return false;
      const shown = resolveItemIconUrl(item);
      for (const name of item.iconCandidates) {
        if (getAppIconUrl(name) === shown && shown) return false;
        if (iconLoading?.(name)) return true;
      }
      return !shown;
    });
    const waited = performance.now() - arrival.since;
    console.debug(
      `[arrival] ${Math.round(waited)} ms`,
      arrived.map((item) => ({
        name: item.name,
        shown: resolveItemIconUrl(item)?.length,
        candidates: item.iconCandidates?.map((c) => `${c}:${getAppIconUrl(c)?.length ?? "-"}${iconLoading?.(c) ? "(loading)" : ""}`),
      })),
      { unresolved, loading: loading.length },
    );
    if ((missing || unresolved || loading.length > 0 || buttons.includes(undefined)) && waited < ARRIVAL_ICON_WAIT_MS) {
      for (const btn of buttons) if (btn) btn.style.opacity = "0";
      // Looked at again once decoded, or once waited long enough.
      let live = true;
      void Promise.allSettled(loading.map((img) => img.decode())).then(() => {
        if (live && loading.length > 0) setArrivalTick((n) => n + 1);
      });
      const timer = window.setTimeout(() => setArrivalTick((n) => n + 1), ARRIVAL_ICON_WAIT_MS - waited);
      return () => {
        live = false;
        window.clearTimeout(timer);
      };
    }
    takeArrival(arrival);
    for (const btn of buttons) if (btn) btn.style.opacity = "";
    const first = buttons[0]?.getBoundingClientRect();
    if (mode === "spatial" && first) {
      for (const btn of buttons) {
        if (!btn) continue;
        const r = btn.getBoundingClientRect();
        // Keeps the group's shape: each one where it sits from the first.
        const x = arrival.at.x + (r.left - first.left);
        const y = arrival.at.y + (r.top - first.top);
        settleFromOffset(btn, x - r.left, y - r.top);
      }
    }
    arrival.ghost?.remove();
    onSelectIdsRef.current(arrived.map((item) => item.id));
    // Not cancelled by the next listing: they finish their way in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDirPath, items, mode, arrivalTick]);

  /** Opens an item, with the same feedback everywhere (desktop and Folders). */
  const activateItem = (item: IconGridItem) => {
    const norm = item.path?.replace(/\/+$/, "") || "/";
    if (item.kind === "file" && item.path) {
      setFileAnimNonces((prev) => ({ ...prev, [norm]: (prev[norm] ?? 0) + 1 }));
    }
    if (item.kind === "directory" && folderOpenDelayMs && item.path) {
      setOpeningDirPath(norm);
      window.setTimeout(() => {
        setOpeningDirPath(null);
        onActivateItem(item);
      }, folderOpenDelayMs);
      return;
    }
    onActivateItem(item);
  };

  const focusItemButton = React.useCallback((id: string) => {
    const btn = itemRefs.current.get(id);
    if (btn) {
      btn.focus({ preventScroll: true });
      btn.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    const g = flowGeometryRef.current;
    if (!g.virtualizeFlow) return;
    const idx = itemsRef.current.findIndex((i) => i.id === id);
    if (idx < 0) return;
    rowVirtualizer.scrollToIndex(Math.floor(idx / g.flowCols));
    requestAnimationFrame(() => {
      itemRefs.current.get(id)?.focus({ preventScroll: true });
    });
  }, [rowVirtualizer]);

  // Enter and Escape remove the rename field, which would leave focus on the
  // page: give it back to the icon (under its new name once listed).
  const refocusAfterRenameRef = React.useRef(false);
  React.useEffect(() => {
    if (!refocusAfterRenameRef.current || renamingId || !primarySelectedId) return;
    if (!itemRefs.current.has(primarySelectedId)) return;
    refocusAfterRenameRef.current = false;
    focusItemButton(primarySelectedId);
  }, [focusItemButton, items, primarySelectedId, renamingId]);

  React.useEffect(() => {
    const onGlobalFileDrag = (detail: ShellEventMap["piloti:file-drag"]) => {
      if (
        !detail?.active ||
        typeof detail.clientX !== "number" ||
        typeof detail.clientY !== "number"
      ) {
        setHoveredDropPath(null);
        return;
      }
      const draggedPaths = detail.items?.length
        ? detail.items
          .map((d) => d.path)
          .filter((p): p is string => Boolean(p))
        : detail.item?.path
          ? [detail.item.path]
          : [];
      const topTarget = resolveTopDropTarget(
        detail.clientX,
        detail.clientY,
        draggedPaths,
      );
      const found = topTarget?.kind === "vfs" ? topTarget.destPath : null;
      setHoveredDropPath((prev) => (prev === found ? prev : found));
    };
    return onShellEvent("piloti:file-drag", onGlobalFileDrag);
  }, []);

  const dragEnabled =
    (mode === "spatial" && Boolean(onMoveItem || onMoveItems)) ||
    Boolean(onDropItem || onDropItems);
  const pendingDragIdsRef = React.useRef<string[] | null>(null);
  const lastPointerRef = React.useRef({ x: 0, y: 0, alt: false });
  const stopPointerRef = React.useRef<(() => void) | null>(null);
  // The ghost is a plain element moved by `transform` from the pointer events:
  // no React state per move.
  const ghostRef = React.useRef<HTMLDivElement | null>(null);
  // Unmounted mid-drag (the folder changed): the shell and the Dock forget it too.
  React.useEffect(
    () => () => {
      if (dragRef.current || ghostRef.current) dragApiRef.current.end(false, false);
      else stopPointerRef.current?.();
    },
    [],
  );
  const [preview, setPreview] = React.useState<Record<string, GridCoord> | null>(null);
  const previewKeyRef = React.useRef("");
  // Items just dropped elsewhere by the shell, hidden until they are gone.
  const [leaving, setLeaving] = React.useState<ReadonlySet<string>>(new Set());
  React.useEffect(() => {
    if (leaving.size === 0) return;
    const gone = [...leaving].every((id) => !items.some((i) => i.id === id));
    // Else (the move failed, or the folder did not change): show them back.
    const timer = window.setTimeout(() => setLeaving(new Set()), gone ? 0 : 2000);
    return () => window.clearTimeout(timer);
  }, [leaving, items]);
  // Folders on its own: its items drag as the engine drags anything (HTML5),
  // across every window (`ui/dnd/native-items.ts`).
  const nativeDrag = host.nativeDrag === true;
  // Items whose ghost is flying back: they show once it lands, not twice meanwhile.
  const [returning, setReturning] = React.useState<ReadonlySet<string>>(new Set());
  React.useEffect(() => {
    if (returning.size === 0) return;
    const timer = window.setTimeout(() => setReturning(new Set()), DRAG_DURATION.flyBack);
    return () => window.clearTimeout(timer);
  }, [returning]);

  const isDragStarted = Boolean(drag);
  /** Where the drag is, from the pointer here or from the shell once it owns the drag (`over`). */
  const followPointerRef = React.useRef<((x: number, y: number, copy: boolean) => void) | null>(null);
  // While dragging: broadcast the pointer (so Dock / windows can highlight drop targets) and,
  // on the spatial grid, preview where everything lands so neighbours slide out of the way.
  React.useEffect(() => {
    if (!isDragStarted) return;
    let rafId = 0;
    const follow = (x: number, y: number, copy: boolean) => {
      const cur = dragRef.current;
      if (!cur) return;
      lastPointerRef.current = { x, y, alt: copy };
      cur.currentX = x;
      cur.currentY = y;
      // Ctrl / Alt while dragging means "copy": show it with the cursor.
      document.body.style.cursor = copy ? "copy" : "";
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const latest = dragRef.current;
        if (!latest) return;
        const draggedSet = new Set(latest.draggedIds);
        const draggedItems = items.filter((i) => draggedSet.has(i.id));
        const draggedItem = items.find((i) => i.id === latest.itemId) ?? draggedItems[0];
        if (!draggedItem) return;
        broadcastItemDrag(draggedItem, draggedItems, latest.currentX, latest.currentY);
        if (mode !== "spatial") return;
        const rect = containerRef.current?.getBoundingClientRect();
        const top = resolveTopDropTarget(
          latest.currentX,
          latest.currentY,
          draggedItems.map((d) => d.path),
        );
        const overOwnGrid =
          Boolean(rect) &&
          latest.currentX >= rect!.left &&
          latest.currentX <= rect!.right &&
          latest.currentY >= rect!.top &&
          latest.currentY <= rect!.bottom &&
          (!top || (top.kind === "vfs" && top.destPath === currentDirPath));
        if (!overOwnGrid || !rect) {
          if (previewKeyRef.current) {
            previewKeyRef.current = "";
            setPreview(null);
          }
          return;
        }
        const cell = clientPointToGridCell(
          latest.currentX - rect.left,
          latest.currentY - rect.top,
          metrics,
        );
        const key = `${cell.col},${cell.row}`;
        if (key === previewKeyRef.current) return;
        previewKeyRef.current = key;
        setPreview(
          pushItemsToCells(
            resolvedPositionsRef.current,
            latest.draggedIds,
            latest.itemId,
            cell,
            metrics.cols,
            metrics.rows,
          ),
        );
      });
    };
    const handlePointerMove = (e: PointerEvent) => {
      follow(e.clientX, e.clientY, e.altKey || e.ctrlKey);
    };
    followPointerRef.current = follow;
    window.addEventListener("pointermove", handlePointerMove);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      followPointerRef.current = null;
      window.removeEventListener("pointermove", handlePointerMove);
      document.body.style.cursor = "";
    };
  }, [currentDirPath, isDragStarted, items, metrics, mode]);

  /** Tracks a press on an icon; past the threshold it becomes a drag. */
  const startItemDrag = (
    id: string,
    press: { clientX: number; clientY: number; pointerId: number },
  ) => {
    stopPointerRef.current?.();
    stopPointerRef.current = startPointerDrag(press, {
      // 3 px, not 5: the drag feels instant.
      threshold: ICON_DRAG_THRESHOLD,
      onStart: (ev) => dragApiRef.current.begin(id, press, ev),
      onMove: (ev, d) => {
        lastPointerRef.current = { x: ev.clientX, y: ev.clientY, alt: ev.altKey || ev.ctrlKey };
        const ghost = ghostRef.current;
        if (ghost) ghost.style.transform = `translate3d(${d.dx}px, ${d.dy}px, 0)`;
      },
      onEnd: (ev, end) => {
        stopPointerRef.current = null;
        if (!end.moved) return;
        lastPointerRef.current = { x: ev.clientX, y: ev.clientY, alt: ev.altKey || ev.ctrlKey };
        // Escape cancels; a release the shell never saw drops where it last was.
        dragApiRef.current.end(!end.escaped && ev.type !== "pointercancel");
      },
    });
  };

  const beginDrag = (
    id: string,
    press: { clientX: number; clientY: number; pointerId: number },
    ev: PointerEvent,
  ) => {
    const pending = pendingDragIdsRef.current;
    const ids = pending?.includes(id) ? pending : [id];
    const rect = itemRefs.current.get(id)?.getBoundingClientRect();
    lastPointerRef.current = { x: ev.clientX, y: ev.clientY, alt: ev.altKey || ev.ctrlKey };
    previewKeyRef.current = "";
    // dnd-kit did this: the release never also clicks (opens) the item.
    swallowClickAfterDrag();
    if (rect) {
      const el = document.createElement("div");
      el.setAttribute("data-drag-ghost", "");
      el.style.cssText = [
        "position:fixed",
        `left:${rect.left}px`,
        `top:${rect.top}px`,
        `width:${rect.width}px`,
        `height:${rect.height}px`,
        "z-index:9999",
        "pointer-events:none",
        "user-select:none",
        "will-change:transform",
      ].join(";");
      buildDragGhost(el, {
        ids,
        primaryId: id,
        nodeOf: (i) => itemRefs.current.get(i),
        origin: rect,
      });
      document.body.appendChild(el);
      ghostRef.current = el;
    }
    const started: DragState = {
      itemId: id,
      draggedIds: ids,
      pointerId: press.pointerId,
      startX: press.clientX,
      startY: press.clientY,
      originLeft: rect?.left ?? 0,
      originTop: rect?.top ?? 0,
      currentX: ev.clientX,
      currentY: ev.clientY,
      active: true,
      targetCell: resolvedPositionsRef.current[id] ?? { col: 0, row: 0 },
    };
    // Now, not at the next render: a release before it (a busy module) still
    // ends this drag, and tells the shell (`report([])`).
    dragRef.current = started;
    setDrag(started);
  };

  const endDrag = (commit: boolean, flyBack = true) => {
    stopPointerRef.current?.();
    stopPointerRef.current = null;
    const cur = dragRef.current;
    previewKeyRef.current = "";
    setPreview(null);
    endItemDragBroadcast();
    // The ghost only flies back when nothing moved. Dropped elsewhere, it
    // disappears there; moved in this grid, the items take over from the
    // drop point (see the settle effect).
    let fly = flyBack;
    if (cur && commit) {
      if (commitDrop(cur, lastPointerRef.current) !== "none") fly = false;
    }
    const ghost = ghostRef.current;
    ghostRef.current = null;
    if (ghost) {
      if (fly) {
        ghost.style.transition = `transform ${DRAG_DURATION.flyBack}ms ${DRAG_EASE_FLY_BACK}`;
        ghost.style.transform = "translate3d(0, 0, 0)";
        if (cur) setReturning(new Set(cur.draggedIds));
        // Until the item, shown again as it lands, has faded in under it.
        window.setTimeout(() => ghost.remove(), DRAG_DURATION.flyBack + 200);
      } else {
        ghost.remove();
      }
    }
    dragRef.current = null;
    setDrag(null);
  };

  /** A native drag of `id` (and the selection with it) starts: the engine paints its image. */
  const nativeDragStart = (id: string, e: React.DragEvent<HTMLElement>) => {
    const pending = pendingDragIdsRef.current;
    const ids = pending?.includes(id) ? pending : [id];
    const rect = e.currentTarget.getBoundingClientRect();
    const payload = dragPayload(items.filter((i) => ids.includes(i.id)));
    if (payload.paths.length === 0) {
      e.preventDefault();
      return;
    }
    writeDraggedItems(e.dataTransfer, { ...payload, cell: { x: rect.left - e.clientX, y: rect.top - e.clientY } });
    if (ids.length > 1) {
      // The others under it, as a stack: painted once, by the engine.
      const stack = document.createElement("div");
      stack.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;transform:translateZ(0);isolation:isolate;pointer-events:none`;
      buildDragGhost(stack, { ids, primaryId: id, nodeOf: (i) => itemRefs.current.get(i), origin: rect });
      document.body.appendChild(stack);
      e.dataTransfer.setDragImage(stack, e.clientX - rect.left, e.clientY - rect.top);
      requestAnimationFrame(() => stack.remove());
    }
    const started: DragState = {
      itemId: id,
      draggedIds: ids,
      pointerId: 0,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      currentX: e.clientX,
      currentY: e.clientY,
      active: true,
      targetCell: resolvedPositionsRef.current[id] ?? { col: 0, row: 0 },
    };
    dragRef.current = started;
    // Hidden only after the engine painted the drag image from the item:
    // React would apply it before the event returns, and the image be empty.
    requestAnimationFrame(() => {
      if (dragRef.current === started) setDrag(started);
    });
  };

  /** The native drag ended: dropped here already, moved away, or given up. */
  const nativeDragEnd = (e: React.DragEvent<HTMLElement>) => {
    const cur = dragRef.current;
    if (!cur) return;
    // Moved out of this folder: hidden until the listing drops them.
    if (e.dataTransfer.dropEffect === "move" && cur.draggedIds.every((i) => !isVirtualAppItem({ id: i }))) {
      setLeaving(new Set(cur.draggedIds));
    }
    endDrag(false, false);
  };

  /** Items dragged over this grid: ours (it previews and drops itself) or another window's. */
  const nativeDragHandlers = nativeDrag
    ? {
        // Accepted from the first event: a quick release may come before any dragover.
        onDragEnter: (e: React.DragEvent<HTMLDivElement>) => {
          if (!carriesItems(e.dataTransfer)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = dropEffectOf(e);
        },
        onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
          if (!carriesItems(e.dataTransfer)) return;
          e.preventDefault();
          const effect = dropEffectOf(e);
          e.dataTransfer.dropEffect = effect;
          if (dragRef.current) {
            followPointerRef.current?.(e.clientX, e.clientY, effect === "copy");
            return;
          }
          const dragged = peekDraggedItems(e.dataTransfer);
          if (!dragged) return;
          const list = pathItems(dragged.paths, dragged.appNames);
          broadcastItemDrag(list[0]!, list, e.clientX, e.clientY);
        },
        onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          if (dragRef.current) followPointerRef.current?.(-1e5, -1e5, false);
          else endItemDragBroadcast();
        },
        onDrop: (e: React.DragEvent<HTMLDivElement>) => {
          const dragged = readDraggedItems(e.dataTransfer);
          if (!dragged) return;
          e.preventDefault();
          const copy = dropEffectOf(e) === "copy";
          if (dragRef.current) {
            // Ours: as a pointer drag ends here (a folder, or a new place).
            lastPointerRef.current = { x: e.clientX, y: e.clientY, alt: copy };
            endDrag(true, true);
            return;
          }
          endItemDragBroadcast();
          const list = pathItems(dragged.paths, dragged.appNames);
          const outcome = routeItemDrop(list[0]!, list, { x: e.clientX, y: e.clientY, copy }, { onDropItems, onDropItem });
          // On the grid itself, no folder under it: into the folder it shows.
          if (outcome === "none" && currentDirPath) onDropItems?.(list, currentDirPath, { copy });
        },
      }
    : null;

  /** Routes a drop to the right place. */
  const commitDrop = (
    cur: DragState,
    pt: { x: number; y: number; alt: boolean },
  ): "external" | "moved" | "none" => {
    const rect = containerRef.current?.getBoundingClientRect();
    const dropCell = rect
      ? clientPointToGridCell(pt.x - rect.left, pt.y - rect.top, metrics)
      : cur.targetCell;
    const draggedSet = new Set(cur.draggedIds);
    const draggedItems = items.filter((i) => draggedSet.has(i.id));
    const draggedItem = items.find((i) => i.id === cur.itemId) ?? draggedItems[0];
    if (!draggedItem) return "none";
    const moveWithinGrid = (): "moved" | "none" => {
      if (mode !== "spatial" || !dropCell) return "none";
      // Items start from where they were dropped, then settle into their cells.
      pendingSettleRef.current = {
        ids: new Set(cur.draggedIds),
        oldCoords: { ...resolvedPositionsRef.current },
        dropDx: pt.x - cur.startX,
        dropDy: pt.y - cur.startY,
      };
      if (onMoveItems) onMoveItems(cur.draggedIds, cur.itemId, dropCell, metrics);
      else onMoveItem?.(cur.itemId, dropCell, metrics);
      return "moved";
    };
    const outcome = routeItemDrop(draggedItem, draggedItems, { x: pt.x, y: pt.y, copy: pt.alt }, {
      currentDirPath,
      onDropItems: onDropItems
        ? (list, destPath, opts) => {
            // Moved into a folder: hidden until the listing drops them, never
            // shown back in place for a moment.
            if (opts?.copy !== true && list.every((i) => !isVirtualAppItem(i))) {
              setLeaving(new Set(list.map((i) => i.id)));
            }
            onDropItems(list, destPath, opts);
          }
        : undefined,
      onDropItem,
    });
    if (outcome === "external") return "external";
    return outcome === "blocked" ? "none" : moveWithinGrid();
  };


  const dragApiRef = React.useRef({ begin: beginDrag, end: endDrag });
  dragApiRef.current = { begin: beginDrag, end: endDrag };
  const startItemDragRef = React.useRef(startItemDrag);
  startItemDragRef.current = startItemDrag;


  const latestRef = React.useRef<LatestGridState>(null as never);
  latestRef.current = {
    selectedIds,
    selectedSet,
    primarySelectedId,
    orderedIds,
    onSelectIds,
    activateItem,
    onContextMenuItem,
    onCommitRename,
    onCancelRename,
    nativeDragStart,
    nativeDragEnd,
  };
  const marqueeRef = React.useRef(marquee);
  marqueeRef.current = marquee;
  // The rectangle is drawn straight on the element, not through state: no
  // render of the whole grid per pointer move.
  const marqueeElRef = React.useRef<HTMLDivElement | null>(null);
  const drawMarquee = (r: { left: number; top: number; right: number; bottom: number }) => {
    const el = marqueeElRef.current;
    if (!el) return;
    el.style.display = "block";
    el.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`;
    el.style.width = `${r.right - r.left}px`;
    el.style.height = `${r.bottom - r.top}px`;
  };
  const isMarqueeOpen = Boolean(marquee);

  React.useEffect(() => {
    if (!isMarqueeOpen) return;

    const cachedRects: Array<{ id: string; left: number; top: number; right: number; bottom: number }> = [];
    const initContainer = containerRef.current;
    if (!flowGeometryRef.current.virtualizeFlow && initContainer && itemRefs.current.size > 0) {
      const initRect = initContainer.getBoundingClientRect();
      const initScrollLeft = initContainer.scrollLeft;
      const initScrollTop = initContainer.scrollTop;
      const inset = 4;
      for (const item of itemsRef.current) {
        const el = itemRefs.current.get(item.id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        cachedRects.push({
          id: item.id,
          left: r.left - initRect.left + initScrollLeft + inset,
          top: r.top - initRect.top + initScrollTop + inset,
          right: r.right - initRect.left + initScrollLeft - inset,
          bottom: r.bottom - initRect.top + initScrollTop - inset,
        });
      }
    }

    const getHitIds = (
      selectionRect: { left: number; top: number; right: number; bottom: number },
    ): string[] => {
      const fg = flowGeometryRef.current;
      if (fg.virtualizeFlow) {
        const inset = 4;
        const strideX = fg.effectiveCellWidth + fg.flowGap;
        const strideY = fg.effectiveCellHeight + fg.flowGap;
        const hit: string[] = [];
        const list = itemsRef.current;
        for (let i = 0; i < list.length; i += 1) {
          const col = i % fg.flowCols;
          const row = Math.floor(i / fg.flowCols);
          const itemLeft = fg.flowPad + col * strideX + inset;
          const itemTop = fg.flowPad + row * strideY + inset;
          const itemRight = itemLeft + fg.effectiveCellWidth - inset * 2;
          const itemBottom = itemTop + fg.effectiveCellHeight - inset * 2;
          if (
            selectionRect.left <= itemRight &&
            selectionRect.right >= itemLeft &&
            selectionRect.top <= itemBottom &&
            selectionRect.bottom >= itemTop
          ) {
            hit.push(list[i]!.id);
          }
        }
        return hit;
      }
      if (cachedRects.length === 0) {
        return findItemsInRect(itemsRef.current, resolvedPositionsRef.current, selectionRect, metricsRef.current);
      }
      const hit: string[] = [];
      for (const r of cachedRects) {
        if (
          selectionRect.left <= r.right &&
          selectionRect.right >= r.left &&
          selectionRect.top <= r.bottom &&
          selectionRect.bottom >= r.top
        ) {
          hit.push(r.id);
        }
      }
      return hit;
    };

    const sameIds = (a: readonly string[] | null, b: readonly string[]): boolean => {
      if (!a || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) return false;
      }
      return true;
    };

    let lastSelected: string[] | null = null;
    let rafId = 0;
    let pendingEvent: PointerEvent | null = null;

    const applyMarqueeSelection = (e: PointerEvent, commitMove: boolean) => {
      const cur = marqueeRef.current;
      const container = containerRef.current;
      if (!cur || !container) return;
      const rect = container.getBoundingClientRect();
      const currentX = Math.max(
        0,
        Math.min(container.scrollWidth, e.clientX - rect.left + container.scrollLeft),
      );
      const currentY = Math.max(
        0,
        Math.min(container.scrollHeight, e.clientY - rect.top + container.scrollTop),
      );
      const movedEnough =
        cur.active ||
        Math.hypot(currentX - cur.startX, currentY - cur.startY) >= 4;
      if (!movedEnough) return;

      const selectionRect = normalizeRect(
        cur.startX,
        cur.startY,
        currentX,
        currentY,
      );
      // Rectangle first, selection after: the rectangle never waits for it.
      drawMarquee(selectionRect);
      const hitIds = getHitIds(selectionRect);
      let nextIds: string[];
      if (cur.additive) {
        const merged = new Set(cur.initialSelection);
        for (const id of hitIds) merged.add(id);
        nextIds = Array.from(merged);
      } else {
        nextIds = hitIds;
      }
      if (!sameIds(lastSelected, nextIds)) {
        lastSelected = nextIds;
        onSelectIdsRef.current(nextIds);
      }

      if (commitMove) {
        marqueeRef.current = { ...cur, currentX, currentY, active: true };
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const cur = marqueeRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      pendingEvent = e;
      // The rectangle follows this very event; the selection work follows next frame.
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const x = Math.max(0, Math.min(container.scrollWidth, e.clientX - rect.left + container.scrollLeft));
        const y = Math.max(0, Math.min(container.scrollHeight, e.clientY - rect.top + container.scrollTop));
        if (cur.active || Math.hypot(x - cur.startX, y - cur.startY) >= 4) {
          drawMarquee(normalizeRect(cur.startX, cur.startY, x, y));
        }
      }
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const ev = pendingEvent;
        pendingEvent = null;
        if (ev) applyMarqueeSelection(ev, true);
      });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const cur = marqueeRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      pendingEvent = null;
      applyMarqueeSelection(e, false);
      if (marqueeRef.current?.active) {
        suppressContainerClickRef.current = true;
      }
      marqueeRef.current = null;
      setMarquee(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    // Escape or a missed release: the selection stays as drawn.
    const untrack = trackDrag(() => {
      marqueeRef.current = null;
      setMarquee(null);
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      untrack();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [isMarqueeOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (items.length === 0) return;

    if (
      e.key === "ArrowUp" ||
      e.key === "ArrowDown" ||
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight" ||
      e.key === "Home" ||
      e.key === "End"
    ) {
      e.preventDefault();
      const nextId = findNextKeyboardItemId(
        items,
        resolvedPositions,
        primarySelectedId,
        e.key,
        mode === "flow" ? "row-major" : "spatial",
      );
      if (nextId) {
        if (e.shiftKey) {
          const anchor = selectionAnchorIdRef.current ?? primarySelectedId ?? nextId;
          selectionAnchorIdRef.current = anchor;
          onSelectIds(selectIdRange(orderedIds, anchor, nextId));
        } else {
          selectionAnchorIdRef.current = nextId;
          onSelectIds([nextId]);
        }
        focusItemButton(nextId);
      }
      return;
    }

    if (
      (e.key === "Enter" || e.key === " ") &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      if (!primarySelectedId) return;
      const target = items.find((item) => item.id === primarySelectedId);
      if (target) {
        e.preventDefault();
        e.stopPropagation();
        activateItem(target);
      }
      return;
    }

    if (e.key === "Escape") {
      if (selectedIds.length > 0) {
        e.preventDefault();
        selectionAnchorIdRef.current = null;
        onSelectIds([]);
      }
      return;
    }

    if (isTypeAheadKey(e)) {
      const state = appendTypeAhead(typeAheadRef.current, e.key, e.timeStamp);
      typeAheadRef.current = state;
      const current = items.findIndex((item) => item.id === primarySelectedId);
      const index = matchTypeAhead(
        items.map((item) => item.name),
        current,
        state.buffer,
      );
      const nextId = index >= 0 ? items[index]!.id : null;
      if (nextId) {
        e.preventDefault();
        e.stopPropagation();
        selectionAnchorIdRef.current = nextId;
        onSelectIds([nextId]);
        focusItemButton(nextId);
      }
    }
  };

  const firstVisibleId = items[0]?.id ?? null;

  const renderGridItemNow = (item: IconGridItem, deps: readonly unknown[]) => {
    const selected = selectedSet.has(item.id);
    const isCut = Boolean(cutPaths?.has(item.path));
    const isHiddenFile = Boolean(item.isHidden || item.name.startsWith("."));
    const isDragging = Boolean(draggedIdSet?.has(item.id)) || leaving.has(item.id) || returning.has(item.id);
    const coord =
      (!isDragging && preview ? preview[item.id] : undefined) ??
      resolvedPositions[item.id] ?? { col: 0, row: 0 };

    const spatialStyle: React.CSSProperties =
      mode === "spatial"
        ? {
          position: "absolute",
          left: `${padding + coord.col * spatialCellWidth}px`,
          top: `${padding + coord.row * spatialCellHeight}px`,
          width: `${spatialCellWidth}px`,
          height: `${spatialCellHeight}px`,
          zIndex: isDragging ? 1 : selected ? 20 : 1,
          opacity: isDragging ? 0 : isCut ? 0.45 : isHiddenFile ? 0.55 : undefined,
          // Neighbours glide aside (springy) while a drag previews the drop.
          transition:
            drag && !isDragging
              ? dragShuffleCss("left", "top")
              : undefined,
        }
        : {
          width: `${effectiveCellWidth}px`,
          height: `${effectiveCellHeight}px`,
          opacity: isDragging ? 0 : isCut ? 0.45 : isHiddenFile ? 0.55 : undefined,
        };

    return (
      <CachedItem key={item.id} deps={deps}>
        {() => (
          <button
            ref={(node) => {
              if (node) {
                itemRefs.current.set(item.id, node);
              } else {
                itemRefs.current.delete(item.id);
              }
            }}
            type="button"
            role="gridcell"
            aria-selected={selected}
            draggable={dragEnabled && nativeDrag ? true : undefined}
            onDragStart={dragEnabled && nativeDrag ? (e) => L.current.nativeDragStart(item.id, e) : undefined}
            onDragEnd={dragEnabled && nativeDrag ? (e) => L.current.nativeDragEnd(e) : undefined}
            data-vfs-drop-path={
              item.kind === "directory" ? item.path : undefined
            }
            tabIndex={
              item.id === primarySelectedId ||
                (!primarySelectedId && item.id === firstVisibleId)
                ? 0
                : -1
            }
            style={spatialStyle}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              let nextSelectedIds: string[];
              if (e.metaKey || e.ctrlKey) {
                selectionAnchorIdRef.current = item.id;
                nextSelectedIds = L.current.selectedSet.has(item.id)
                  ? L.current.selectedIds.filter((id) => id !== item.id)
                  : [...L.current.selectedIds, item.id];
                L.current.onSelectIds(nextSelectedIds);
              } else if (e.shiftKey) {
                const anchor = selectionAnchorIdRef.current ?? L.current.primarySelectedId;
                if (!selectionAnchorIdRef.current && anchor) {
                  selectionAnchorIdRef.current = anchor;
                }
                nextSelectedIds = selectIdRange(L.current.orderedIds, anchor, item.id);
                L.current.onSelectIds(nextSelectedIds);
              } else if (!L.current.selectedSet.has(item.id)) {
                selectionAnchorIdRef.current = item.id;
                nextSelectedIds = [item.id];
                L.current.onSelectIds(nextSelectedIds);
              } else {
                selectionAnchorIdRef.current = item.id;
                nextSelectedIds = [...L.current.selectedIds];
              }
              const activeDraggedIds = nextSelectedIds.includes(item.id)
                ? nextSelectedIds
                : [item.id];
              pendingDragIdsRef.current = activeDraggedIds;
              if (dragEnabled && nativeDrag) {
                // Its own layer, so the engine paints the drag image with a
                // clear background (not the window's).
                const btn = e.currentTarget;
                btn.style.transform = "translateZ(0)";
                btn.style.isolation = "isolate";
                const clear = () => {
                  btn.style.transform = "";
                  btn.style.isolation = "";
                };
                window.addEventListener("pointerup", clear, { once: true });
                btn.addEventListener("dragend", clear, { once: true });
              } else if (dragEnabled) startItemDragRef.current(item.id, e);
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (e.metaKey || e.ctrlKey || e.shiftKey) {
                return;
              }
              if (L.current.selectedIds.length !== 1 || !L.current.selectedSet.has(item.id)) {
                L.current.onSelectIds([item.id]);
              }
              if (settings.fileActivationMode !== "double" || item.kind === "desktop-entry") {
                captureLaunchOriginFromElement(e.currentTarget);
                pulseIcon(e.currentTarget);
                L.current.activateItem(item);
              }
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (settings.fileActivationMode === "double" && item.kind !== "desktop-entry") {
                captureLaunchOriginFromElement(e.currentTarget);
                pulseIcon(e.currentTarget);
                L.current.activateItem(item);
              }
            }}
            onDragOver={(e) => {
              if (item.kind !== "directory") return;
              e.preventDefault();
              if (hoveredDropPath !== item.path) {
                setHoveredDropPath(item.path);
              }
            }}
            onDragLeave={() => {
              if (hoveredDropPath === item.path) {
                setHoveredDropPath(null);
              }
            }}
            onDrop={(e) => {
              if (hoveredDropPath === item.path) {
                setHoveredDropPath(null);
              }
              if (
                item.kind === "directory" &&
                item.path &&
                e.dataTransfer?.files?.length
              ) {
                e.preventDefault();
                e.stopPropagation();
                void importFsFiles(piloti, item.path, e.dataTransfer.files).then((created) => {
                  recordCreated({ piloti }, created, "Create");
                  emitShellEvent("piloti:folder-drop-anim", { path: item.path });
                });
              }
            }}
            onContextMenu={(e) => {
              captureLaunchOriginFromElement(e.currentTarget, 10000);
              if (!L.current.selectedSet.has(item.id)) {
                L.current.onSelectIds([item.id]);
              }
              if (L.current.onContextMenuItem) {
                L.current.onContextMenuItem?.(item, e);
              }
            }}
            className={cn(
              "group relative flex cursor-default rounded-ui-box outline-none select-none",
              compactHorizontal
                ? "flex-row items-center justify-start gap-1 px-1.5 py-0.5 text-left"
                : "flex-col items-center justify-start gap-1.5 px-1 py-1.5 text-center",
              !isDragging &&
              "transition-[left,top,width,height,background-color,opacity] duration-200 ease-[var(--fx-ease-settle)]",
              isDragging && "opacity-25",
            )}
          >
            <div
              style={{ width: `${iconSize}px`, height: `${iconSize}px` }}
              className={cn(
                "relative shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-[width,height,opacity,filter] duration-200 ease-[var(--fx-ease-settle)]",
                item.kind === "file" &&
                item.path &&
                openFilePaths.has(item.path.replace(/\/+$/, "") || "/") &&
                "opacity-55 grayscale-[0.45] brightness-90"
              )}
            >
              <LazyThumbnail item={item}>{(thumbUrl, pending) => {
                if (thumbUrl) {
                  return <ThumbnailFrame url={thumbUrl} />;
                }
                if (pending) return <ThumbnailPlaceholder />;
                if (item.kind === "directory" && item.placeIcon && item.iconUrl) {
                  return (
                    <img
                      src={item.iconUrl}
                      alt=""
                      draggable={false}
                      className="size-full object-contain"
                    />
                  );
                }
                if (item.kind === "directory") {
                  const normDir = item.path?.replace(/\/+$/, "") || "/";
                  const isOpened =
                    openFolderPaths.has(item.path) ||
                    hoveredDropPath === item.path ||
                    openingDirPath === normDir;
                  return (
                    <ThemeFolderIcon
                      candidates={xdgUserDirs.find((d) => d.key !== "HOME" && resolveUserDirPath(d.key, xdgUserDirs, VFS_HOME) === normDir)?.iconCandidates}
                      accentColor={settings.accentColor}
                      opened={isOpened}
                      playNonce={folderDropNonces[normDir] ?? 0}
                      pathOrName={item.path || item.name}
                      className="size-full"
                    />
                  );
                }
                if (item.kind === "file") {
                  const normFile = item.path?.replace(/\/+$/, "") || "/";
                  const isArchive =
                    inferFileBadge(item.name, item.iconCandidates, item.isEmpty) === "archive";
                  if (item.iconUrl && !isArchive) {
                    if (isLottieIconUrl(item.iconUrl)) {
                      return (
                        <LottieIcon
                          src={item.iconUrl}
                          playNonce={fileAnimNonces[normFile] ?? 0}
                          className="size-full"
                        />
                      );
                    }
                    return (
                      <img
                        src={item.iconUrl}
                        alt=""
                        draggable={false}
                        className="size-full object-contain"
                      />
                    );
                  }
                  return (
                    <DynamicFileIcon
                      accentColor={settings.accentColor}
                      name={item.name}
                      iconCandidates={item.iconCandidates}
                      isEmpty={item.isEmpty}
                      className="size-full"
                    />
                  );
                }
                return (
                  <AppSquircleIcon
                    iconName={item.iconName}
                    iconUrl={resolveItemIconUrl(item)}
                    squircle={false}
                    className="size-full"
                    glyphClassName="size-7"
                  />
                );
              }}</LazyThumbnail>
              {item.isSymlink && !getAppIconUrl("emblem-symbolic-link") && (
                <span
                  aria-hidden
                  title={item.isBrokenSymlink ? _("Broken symbolic link") : _("Symbolic link")}
                  className={cn(
                    "pointer-events-none absolute -bottom-0.5 -left-0.5 z-10 flex size-[1.1em] min-h-4 min-w-4 items-center justify-center rounded-full shadow ring-1 ring-black/25",
                    item.isBrokenSymlink
                      ? "bg-red-500 text-white"
                      : "bg-ui-emblem text-ui-emblem-label",
                  )}
                >
                  <svg viewBox="0 0 16 16" className="size-[0.77em] min-h-[11px] min-w-[11px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12 12 4M6 4h6v6" />
                  </svg>
                </span>
              )}
              {(item.isUnreadable || item.isUnwritable || (item.kind === "file" && item.isExecutable)) && (
                <div className="pointer-events-none absolute -top-1 -left-1 z-10 flex flex-col items-center gap-0.5">
                  {item.isUnreadable && (
                    <span
                      aria-label={_("Unreadable")}
                      title={_("Unreadable")}
                      style={{ width: `${emblemSize}px`, height: `${emblemSize}px` }}
                      className="flex items-center justify-center rounded-full bg-red-600 text-white shadow-xs ring-1 ring-black/25"
                    >
                      <BanIcon style={{ width: `${emblemGlyphSize}px`, height: `${emblemGlyphSize}px` }} />
                    </span>
                  )}
                  {!item.isUnreadable && item.isUnwritable && (
                    <span
                      aria-label={_("Read-only")}
                      title={_("Read-only")}
                      style={{ width: `${emblemSize}px`, height: `${emblemSize}px` }}
                      className="flex items-center justify-center rounded-full bg-amber-600 text-white shadow-xs ring-1 ring-black/25"
                    >
                      <LockIcon style={{ width: `${emblemGlyphSize}px`, height: `${emblemGlyphSize}px` }} />
                    </span>
                  )}
                  {item.kind === "file" && item.isExecutable && (
                    <span
                      aria-label={_("Executable")}
                      title={_("Executable")}
                      style={{ width: `${emblemSize}px`, height: `${emblemSize}px` }}
                      className="flex items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs ring-1 ring-black/25"
                    >
                      <PlayIcon style={{ width: `${emblemGlyphSize}px`, height: `${emblemGlyphSize}px` }} />
                    </span>
                  )}
                </div>
              )}
              {item.path && ((emblemsMap[item.path] ?? []).length > 0 || item.isSymlink) && (
                <div
                  className="pointer-events-none absolute -top-1 -right-2 z-10 flex flex-col items-center gap-0.5"
                >
                  {[
                    item.isSymlink && "emblem-symbolic-link",
                    item.isBrokenSymlink && "emblem-unreadable",
                  ].map((name) => {
                    const url = name && getAppIconUrl(name);
                    return url ? <ThemeEmblem key={name} url={url} size={emblemSize} /> : null;
                  })}
                  {(emblemsMap[item.path] ?? [])
                    .map((emblemId, emblemIdx) => {
                      const meta = EMBLEM_META[emblemId];
                      const overlapStyle =
                        emblemIdx > 0
                          ? { marginTop: `-${emblemStackOverlap}px` }
                          : undefined;
                      const EmblemIcon =
                        emblemId === "favorite"
                          ? StarIcon
                          : emblemId === "important"
                            ? AlertCircleIcon
                            : emblemId === "work"
                              ? BriefcaseIcon
                              : TagIcon;
                      // The icon theme's emblem, as other file managers draw it.
                      const themed = getAppIconUrl(toGnomeEmblemName(emblemId));
                      if (themed) {
                        return <ThemeEmblem key={emblemId} url={themed} size={emblemSize} label={meta.label} />;
                      }
                      return (
                        <span
                          key={emblemId}
                          aria-label={meta.label}
                          style={{
                            width: `${emblemSize}px`,
                            height: `${emblemSize}px`,
                            ...overlapStyle,
                          }}
                          className={cn(
                            "flex items-center justify-center rounded-full shadow-xs ring-1 ring-black/25 dark:ring-white/20",
                            meta.badgeBgClass,
                          )}
                        >
                          <EmblemIcon
                            style={{
                              width: `${emblemGlyphSize}px`,
                              height: `${emblemGlyphSize}px`,
                            }}
                          />
                        </span>
                      );
                    })}
                </div>
              )}
              {settings.showFileExtensionBadges !== false &&
                !compactHorizontal &&
                item.kind === "file" &&
                (() => {
                  const [, ext] = splitFileNameExt(item.name, item.kind);
                  const cleanExt = ext.replace(/^\./, "").toUpperCase();
                  if (!cleanExt || cleanExt.length > 6) return null;
                  return (
                    <span className="pointer-events-none absolute -right-0.5 -bottom-0.5 z-10 rounded bg-zinc-900/90 px-1 py-0.5 text-ui-caption leading-none font-bold tracking-wide !text-white shadow-xs ring-1 ring-white/15">
                      {cleanExt}
                    </span>
                  );
                })()}
            </div>
            {renamingId === item.id ? (
              <input
                type="text"
                defaultValue={item.name}
                autoFocus
                style={{ width: `${Math.max(4, item.name.length + 1)}ch` }}
                onInput={(e) => {
                  e.currentTarget.style.width = `${Math.max(4, e.currentTarget.value.length + 1)}ch`;
                }}
                ref={(el) => {
                  if (!el) return;
                  requestAnimationFrame(() => {
                    const [stem] = splitFileNameExt(item.name, item.kind);
                    el.setSelectionRange(0, stem.length);
                  });
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    e.preventDefault();
                    refocusAfterRenameRef.current = true;
                    L.current.onCommitRename?.(item, e.currentTarget.value);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    refocusAfterRenameRef.current = true;
                    L.current.onCancelRename?.();
                  }
                }}
                onBlur={(e) => {
                  L.current.onCommitRename?.(item, e.currentTarget.value);
                }}
                className={cn(
                  "w-auto min-w-[3.5rem] max-w-full rounded-ui-control border border-ui-accent bg-ui-window px-1.5 py-0.5 text-ui-body leading-tight font-medium text-ui-label outline-none",
                  compactHorizontal ? "text-left" : "text-center",
                )}
              />
            ) : (
              <span
                data-slot="icon-label"
                data-selected={selected || undefined}
                className={cn(
                  "w-fit max-w-full shrink-0 rounded px-1.5 py-0.5 text-ui-body leading-[1.3] font-medium text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]",
                  compactHorizontal && "truncate",
                  selected && "bg-ui-accent text-white drop-shadow-none",
                )}
              >
                <span
                  className={cn(
                    !compactHorizontal &&
                    "block line-clamp-2 break-words pb-[1px]",
                  )}
                >
                  {item.name}
                </span>
              </span>
            )}
          </button>
        )}
      </CachedItem>
    );
  };

  // Each icon draws again only when something it shows changed, not on every
  // render of the grid (a lasso changes the selection many times a second).
  // Handlers read what changes often through `L`, so they are never stale.
  const L = latestRef;
  const renderGridItem = (item: IconGridItem) => {
    const isDragging = Boolean(draggedIdSet?.has(item.id)) || leaving.has(item.id) || returning.has(item.id);
    const coord =
      (!isDragging && preview ? preview[item.id] : undefined) ??
      resolvedPositions[item.id] ?? { col: 0, row: 0 };
    const tabStop = item.id === primarySelectedId || (!primarySelectedId && item.id === firstVisibleId);
    const deps = [
      item, selectedSet.has(item.id), isDragging, coord.col, coord.row, tabStop,
      Boolean(cutPaths?.has(item.path)), Boolean(drag),
      mode, padding, spatialCellWidth, spatialCellHeight, effectiveCellWidth, effectiveCellHeight,
      dragEnabled, compactHorizontal, iconSize, emblemSize, emblemGlyphSize, emblemStackOverlap,
      openFilePaths.has(item.path?.replace(/\/+$/, "") || "/"), openFolderPaths.has(item.path),
      hoveredDropPath === item.path, openingDirPath === (item.path?.replace(/\/+$/, "") || "/"), xdgUserDirs, settings,
      folderDropNonces, fileAnimNonces, emblemsMap, renamingId === item.id, folderOpenDelayMs,
    ];
    return renderGridItemNow(item, deps);
  };

  return (
    <>
      <div
        ref={containerRef}
        role="grid"
        aria-label={ariaLabel}
        {...nativeDragHandlers}
        tabIndex={items.length > 0 && selectedIds.length === 0 ? 0 : -1}
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const targetEl = e.target as HTMLElement | null;
          if (targetEl?.closest?.('[role="gridcell"], input, textarea, button')) {
            return;
          }
          const container = containerRef.current;
          const rect = container?.getBoundingClientRect();
          if (!container || !rect) return;
          const startX = e.clientX - rect.left + container.scrollLeft;
          const startY = e.clientY - rect.top + container.scrollTop;
          const additive = e.shiftKey || e.metaKey || e.ctrlKey;
          if (!additive && selectedIds.length > 0) {
            selectionAnchorIdRef.current = null;
            onSelectIds([]);
          }
          setMarquee({
            pointerId: e.pointerId,
            startX,
            startY,
            currentX: startX,
            currentY: startY,
            active: false,
            initialSelection: selectedIds,
            additive,
          });
        }}
        onClick={(e) => {
          const targetEl = e.target as HTMLElement | null;
          if (
            !targetEl?.closest?.('[role="gridcell"]') &&
            suppressContainerClickRef.current
          ) {
            suppressContainerClickRef.current = false;
          }
        }}
        style={virtualizeFlow ? { padding: `${flowPad}px` } : undefined}
        className={cn(
          "relative h-full w-full overflow-hidden bg-transparent outline-none",
          virtualizeFlow
            ? "overflow-y-auto overflow-x-hidden"
            : mode === "flow" &&
            (compactHorizontal
              ? "flex flex-wrap content-start gap-0.5 overflow-y-auto p-3"
              : "flex flex-wrap content-start gap-2 overflow-y-auto p-4"),
          className,
        )}
      >
        {isMarqueeOpen && (
          <div
            ref={marqueeElRef}
            aria-hidden="true"
            style={{ display: "none", left: 0, top: 0, willChange: "transform" }}
            className="pointer-events-none absolute z-40 rounded-[3px] border border-ui-accent/85 bg-ui-accent/20"
          />
        )}

        {virtualizeFlow ? (
          <div
            className="relative w-full"
            style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
          >
            {rowVirtualizer.getVirtualItems().map((vRow) => {
              const start = vRow.index * flowCols;
              const rowItems = items.slice(start, start + flowCols);
              return (
                <div
                  key={vRow.key}
                  className="absolute inset-x-0 top-0 flex"
                  style={{
                    gap: `${flowGap}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                >
                  {rowItems.map(renderGridItem)}
                </div>
              );
            })}
          </div>
        ) : (
          items.map(renderGridItem)
        )}

      </div>
    </>
  );
}

/** One icon, drawn again only when `deps` changed (a lasso or a drag changes few). */
const CachedItem = React.memo(
  ({ children }: { deps: readonly unknown[]; children: () => React.ReactNode }) => {
    countRender("GridItemBuilt");
    return <>{children()}</>;
  },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((d, i) => Object.is(d, b.deps[i])),
);
