import { trackDrag } from "@/ui/dnd/drag-session";
import {
  appendTypeAhead,
  isTypeAheadKey,
  matchTypeAhead,
  rowsInBand,
  type TypeAheadState,
} from "@/core/files/type-ahead";
import * as React from "react";
import {
  createExpandedRowModel,
  rowExpandingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { formatFileSize } from "@/core/files/file-size";
import { BriefcaseIcon, StarIcon, TagIcon } from "lucide-react";
import {
  AlertCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
} from "@/ui/components/ui/symbols";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { ThemeFolderIcon } from "@/ui/components/ui/folder-icon";
import type { ListViewSort } from "@/ui/components/ui/list-view";
import { DynamicFileIcon, useOpenFolderPaths } from "@/ui/components/folder-icons";
import {
  fitListColumns,
  LIST_COLUMN_IDS,
  LIST_COLUMN_WIDTH_PX,
  moveListColumn,
  type ListColumnId,
} from "@/core/files/list-columns";
import type { VfsEntryDetails } from "@/core/ports/vfs";
import type { FolderTree } from "@/ui/hooks/use-folder-tree";
import { VFS_EMBLEM_META, type VfsEmblemId } from "@/core/files/emblems";
import { _, getLocale } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { parentPath } from "@/core/ports/vfs";
import type { IconGridItem } from "@/core/files/desktop-icons";
import {
  DRAG_DURATION,
  DRAG_EASE_FLY_BACK,
  DRAG_EASE_SETTLE,
} from "@/ui/fx/drag-feedback";
import { startPointerDrag } from "@/ui/dnd/pointer-drag";
import { buildDragImage, flyDragImageBack } from "@/ui/dnd/drag-ghost";
import { carriesItems, dropEffectOf, writeDraggedItems } from "@/ui/dnd/native-items";
import { topmostItems, type FolderTreeNode } from "@/core/files/folder-tree";
import {
  broadcastItemDrag,
  dragPayload,
  endItemDragBroadcast,
  resolveTopDropTarget,
  routeItemDrop,
} from "@/ui/dnd/item-drop";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";

const INDENT_PX = 16;
const HEADER_PX = 28;

const features = tableFeatures({
  rowExpandingFeature,
  expandedRowModel: createExpandedRowModel(),
});

type ColumnId = ListColumnId;
export type TreeSortColumn = "name" | "kind" | "size" | "modified";
/** Opened and Created have no sort: the listing does not carry them. */
const SORTABLE: readonly ColumnId[] = ["name", "kind", "size", "modified"];
const DATE_COLUMNS: readonly ColumnId[] = ["opened", "modified", "created"];

const columnWidth = (id: ColumnId): string =>
  id === "name" ? "minmax(0, 1fr)" : `${LIST_COLUMN_WIDTH_PX[id]}px`;
const columns = LIST_COLUMN_IDS.map((id) => ({ id }));

const columnLabel = (id: ColumnId, locationLabel?: string): string =>
  id === "name"
    ? _("Name")
    : id === "location"
      ? (locationLabel ?? _("Location"))
      : id === "kind"
        ? _("Kind")
        : id === "size"
          ? _("Size")
          : id === "modified"
            ? _("Modified")
            : id === "opened"
              ? _("Opened")
              : _("Created");

const kindLabel = (item: IconGridItem): string =>
  item.kind === "desktop-entry"
    ? _("Application")
    : item.kind === "directory"
      ? _("Directory")
      : _("File");

const sizeLabel = (item: IconGridItem): string =>
  item.kind === "desktop-entry"
    ? "—"
    : item.kind === "directory"
      ? _("Folder")
      : item.size === undefined
        ? "—"
        : formatFileSize(item.size);

const dateLabel = (ms: number | undefined): string =>
  ms
    ? new Date(ms).toLocaleDateString(
      getLocale() === "fr" ? "fr-FR" : getLocale() === "es" ? "es-ES" : "en-US",
    )
    : "—";

export interface FolderTreeViewProps {
  tree: FolderTree;
  sort?: ListViewSort<string>;
  onSort: (column: TreeSortColumn) => void;
  iconSize: number;
  accentColor: React.ComponentProps<typeof ThemeFolderIcon>["accentColor"];
  selectedIds: readonly string[];
  onSelectIds: (ids: string[]) => void;
  /** File paths currently on the clipboard in "cut" mode (rendered dimmed). */
  cutPaths?: ReadonlySet<string>;
  /** Files open in a window are dimmed. */
  openFilePaths: ReadonlySet<string>;
  emblemsOf: (item: IconGridItem) => readonly VfsEmblemId[];
  renamingId: string | null;
  onCommitRename: (item: IconGridItem, name: string) => void;
  onCancelRename: () => void;
  onActivateItem: (item: IconGridItem, row: HTMLElement) => void;
  activateOnClick: boolean;
  onContextMenuItem: (item: IconGridItem, event: React.MouseEvent<HTMLElement>) => void;
  /** Unset where nothing can be dropped (Trash, virtual views). */
  onDropItems?: (items: IconGridItem[], destPath: string, opts?: { copy?: boolean }) => void;
  ariaLabel?: string;
  /** The columns shown, in order (Name first). */
  columns: readonly ListColumnId[];
  /** The user dragged a column to a new place. */
  onColumnsChange: (columns: ListColumnId[]) => void;
  /** Right-click on the header: offer to show or hide columns. */
  onHeaderContextMenu?: (event: React.MouseEvent<HTMLElement>) => void;
  /** Opened and created dates, by file name; unset where there are none. */
  datesOf?: (item: IconGridItem) => VfsEntryDetails | undefined;
  /** Folder / original location shown in the Location column (Trash, Recents, Favorites). */
  locationOf?: (item: IconGridItem) => string | undefined;
  /** Header label for the Location column (e.g. "Original Location" in Trash). */
  locationLabel?: string;
}

/**
 * Folders' list view: a tree. TanStack Table holds the rows and their depth,
 * TanStack Virtual renders the visible ones, dnd-kit drags them with the same
 * feedback and drop targets as the icon grids.
 */
export function FolderTreeView({
  tree,
  sort,
  onSort,
  iconSize,
  accentColor,
  selectedIds,
  onSelectIds,
  cutPaths,
  openFilePaths,
  emblemsOf,
  renamingId,
  onCommitRename,
  onCancelRename,
  onActivateItem,
  activateOnClick,
  onContextMenuItem,
  onDropItems,
  ariaLabel,
  columns: shownColumns,
  onColumnsChange,
  onHeaderContextMenu,
  datesOf,
  locationOf,
  locationLabel,
}: FolderTreeViewProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const openFolderPaths = useOpenFolderPaths();

  const table = useTable({
    features,
    columns,
    data: tree.nodes,
    getRowId: (node: FolderTreeNode) => node.item.id,
    getSubRows: (node: FolderTreeNode) => node.children,
    getRowCanExpand: (row) => tree.expandable && row.original.item.kind === "directory",
    state: { expanded: { ...tree.expanded } },
    autoResetExpanded: false,
  });
  const rows = table.getRowModel().rows;
  const indexById = React.useMemo(() => new Map(rows.map((r, i) => [r.id, i])), [rows]);
  const selected = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  // Narrow windows drop the less useful columns.
  const [width, setWidth] = React.useState(800);
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth || 800));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const visibleColumns = React.useMemo(
    () => fitListColumns(shownColumns, width - 16),
    [shownColumns, width],
  );
  const gridTemplateColumns = visibleColumns.map(columnWidth).join(" ");

  // ── Moving a column by its header ──
  const headerRef = React.useRef<HTMLDivElement>(null);
  const suppressSortRef = React.useRef(false);
  const [movingColumn, setMovingColumn] = React.useState<{ id: ColumnId; to: number } | null>(null);
  const startColumnDrag = (id: ColumnId, e: React.PointerEvent) => {
    if (id === "name" || e.button !== 0) return;
    const cells = () =>
      [...(headerRef.current?.querySelectorAll<HTMLElement>('[role="columnheader"]') ?? [])];
    // Where the pointer is among the columns: the index the column would take.
    const indexAt = (x: number) => {
      const rects = cells().map((cell) => cell.getBoundingClientRect());
      let at = 1;
      rects.forEach((rect, i) => {
        if (i >= 1 && x > rect.left + rect.width / 2) at = i + 1;
      });
      return Math.min(at, rects.length);
    };
    let to = visibleColumns.indexOf(id);
    startPointerDrag(e, {
      onStart: () => {
        suppressSortRef.current = true;
        setMovingColumn({ id, to });
      },
      onMove: (ev) => {
        to = indexAt(ev.clientX);
        setMovingColumn({ id, to });
      },
      onEnd: (_ev, end) => {
        setMovingColumn(null);
        // The click that follows the release must not sort.
        window.setTimeout(() => (suppressSortRef.current = false), 0);
        if (!end.moved || end.cancelled) return;
        // `to` is a place among the visible columns; ones hidden by a narrow window keep their order after.
        const from = visibleColumns.indexOf(id);
        const order = moveListColumn(visibleColumns, id, to > from ? to - 1 : to);
        onColumnsChange([...order, ...shownColumns.filter((c) => !order.includes(c))]);
      },
    });
  };

  // ── Keyboard cursor and Shift ranges ──
  const [cursorId, setCursorId] = React.useState<string | null>(null);
  const anchorRef = React.useRef<string | null>(null);
  const cursorIndex =
    (cursorId !== null && selected.has(cursorId) ? indexById.get(cursorId) : undefined) ??
    indexById.get(selectedIds.at(-1) ?? "") ??
    -1;

  const select = (index: number, mode: "one" | "toggle" | "range") => {
    const id = rows[index]?.id;
    if (id === undefined) return;
    setCursorId(id);
    if (mode === "range") {
      const from = indexById.get(anchorRef.current ?? "") ?? index;
      onSelectIds(rows.slice(Math.min(from, index), Math.max(from, index) + 1).map((r) => r.id));
      return;
    }
    anchorRef.current = id;
    if (mode === "one") onSelectIds([id]);
    else onSelectIds(selected.has(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id]);
  };

  // ── Opening and closing ──
  const [revealing, setRevealing] = React.useState<string | null>(null);
  const setOpen = (item: IconGridItem, open: boolean) => {
    if (open) {
      setRevealing(item.path);
    } else {
      // Nothing stays selected out of sight.
      const kept = selectedIds.filter((id) => !id.startsWith(`${item.path}/`));
      if (kept.length !== selectedIds.length) onSelectIds(kept);
    }
    tree.setOpen(item.path, open);
  };
  const revealPending = revealing !== null && tree.loading.has(revealing);
  React.useEffect(() => {
    if (revealing === null || revealPending) return;
    const timer = window.setTimeout(() => setRevealing(null), DRAG_DURATION.reveal);
    return () => window.clearTimeout(timer);
  }, [revealPending, revealing]);

  // ── Drag and drop ──
  // Rows drag as the engine drags anything (HTML5): it paints the image.
  const [drag, setDrag] = React.useState<{ id: string; items: IconGridItem[] } | null>(null);
  const [dropPath, setDropPath] = React.useState<string | null>(null);
  const pendingDragRef = React.useRef<IconGridItem[]>([]);
  const pointerRef = React.useRef({ x: 0, y: 0, copy: false });
  const suppressClickRef = React.useRef(false);
  const nameCells = React.useRef(new Map<string, HTMLElement>());
  const rowNodes = React.useRef(new Map<string, HTMLElement>());

  // While dragging a row, anywhere in this page: tell the Dock and other
  // views where the pointer is, and drop where it is released.
  const dragRef = React.useRef(drag);
  dragRef.current = drag;
  const endDragRef = React.useRef<(commit: boolean) => void>(() => {});
  React.useEffect(() => {
    let frame = 0;
    const own = (e: DragEvent) => Boolean(dragRef.current) && carriesItems(e.dataTransfer);
    const onOver = (e: DragEvent) => {
      if (!own(e)) return;
      e.preventDefault();
      pointerRef.current = { x: e.clientX, y: e.clientY, copy: dropEffectOf(e) === "copy" };
      e.dataTransfer!.dropEffect = pointerRef.current.copy ? "copy" : "move";
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const cur = dragRef.current;
        const primary = cur?.items.find((i) => i.id === cur.id) ?? cur?.items[0];
        if (cur && primary) broadcastItemDrag(primary, cur.items, pointerRef.current.x, pointerRef.current.y);
      });
    };
    const onDrop = (e: DragEvent) => {
      if (!own(e)) return;
      e.preventDefault();
      e.stopPropagation();
      pointerRef.current = { x: e.clientX, y: e.clientY, copy: dropEffectOf(e) === "copy" };
      endDragRef.current(true);
    };
    window.addEventListener("dragenter", onOver, true);
    window.addEventListener("dragover", onOver, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("dragenter", onOver, true);
      window.removeEventListener("dragover", onOver, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, []);

  const cancelImageRef = React.useRef<HTMLElement | null>(null);
  const startPointRef = React.useRef({ x: 0, y: 0 });

  /** A native drag of this row (and the selection with it) starts. */
  const startRowDrag = (id: string, e: React.DragEvent<HTMLElement>) => {
    const items = pendingDragRef.current;
    const payload = dragPayload(items);
    if (payload.paths.length === 0) {
      e.preventDefault();
      return;
    }
    writeDraggedItems(e.dataTransfer, payload);
    const imageOf = () =>
      buildDragImage({
        ids: items.map((i) => i.id),
        primaryId: id,
        nodeOf: (rowId) => nameCells.current.get(rowId),
        pointer: { x: e.clientX, y: e.clientY },
        extra: "color:var(--ui-label)",
      });
    const image = imageOf();
    if (image) {
      document.body.appendChild(image.element);
      e.dataTransfer.setDragImage(image.element, image.hotspot.x, image.hotspot.y);
      requestAnimationFrame(() => image.element.remove());
    }
    // A second copy, to fly back if the drag is given up.
    cancelImageRef.current = image ? (imageOf()?.element ?? null) : null;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    suppressClickRef.current = true;
    const started = { id, items };
    pointerRef.current = { x: e.clientX, y: e.clientY, copy: false };
    dragRef.current = started;
    // Faded only after the engine took the image.
    requestAnimationFrame(() => {
      if (dragRef.current === started) setDrag(started);
    });
  };

  // The folder under any dragged item (from here or elsewhere) lights up.
  React.useEffect(() => {
    const onItemDrag = (detail: ShellEventMap["piloti:file-drag"]) => {
      if (!detail?.active || detail.clientX === undefined || detail.clientY === undefined) {
        setDropPath(null);
        return;
      }
      const target = resolveTopDropTarget(
        detail.clientX,
        detail.clientY,
        detail.items?.map((i) => i.path) ?? [],
      );
      setDropPath(target?.kind === "vfs" ? target.destPath : null);
    };
    return onShellEvent("piloti:file-drag", onItemDrag);
  }, []);

  // Hovering a closed folder opens it.
  const springRef = React.useRef(setOpen);
  React.useLayoutEffect(() => {
    springRef.current = setOpen;
  });
  const hovered = dropPath === null ? undefined : rows[indexById.get(dropPath) ?? -1];
  const springItem =
    hovered?.getCanExpand() && !hovered.getIsExpanded() ? hovered.original.item : null;
  const springPath = springItem?.path;
  const springItemRef = React.useRef(springItem);
  React.useLayoutEffect(() => {
    springItemRef.current = springItem;
  });
  React.useEffect(() => {
    if (!springPath) return;
    const timer = window.setTimeout(() => {
      const item = springItemRef.current;
      if (item) springRef.current(item, true);
    }, DRAG_DURATION.springLoad);
    return () => window.clearTimeout(timer);
  }, [springPath]);

  // A folder that received a drop plays its animation.
  const [dropNonces, setDropNonces] = React.useState<Record<string, number>>({});
  React.useEffect(() => {
    const onFolderDrop = (detail: ShellEventMap["piloti:folder-drop-anim"]) => {
      const path = detail?.path;
      if (path) setDropNonces((prev) => ({ ...prev, [path]: (prev[path] ?? 0) + 1 }));
    };
    return onShellEvent("piloti:folder-drop-anim", onFolderDrop);
  }, []);

  const endDrag = (commit: boolean) => {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    endItemDragBroadcast();
    window.setTimeout(() => (suppressClickRef.current = false), 0);
    const primary = current?.items.find((i) => i.id === current.id) ?? current?.items[0];
    if (!commit || !current || !primary) return;
    routeItemDrop(primary, current.items, pointerRef.current, { onDropItems });
  };
  endDragRef.current = endDrag;

  // ── Rendering only what is on screen ──
  const rowHeight = Math.max(28, iconSize + 10);
  // These rows stay mounted when scrolled away: focus, a half-typed name, the
  // row in hand.
  const pinned = [cursorId, renamingId, drag?.id ?? null]
    .map((id) => (id === null ? undefined : indexById.get(id)))
    .filter((i): i is number => i !== undefined);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    getItemKey: (index) => rows[index]!.id,
    overscan: 12,
    scrollMargin: HEADER_PX,
    scrollPaddingStart: HEADER_PX,
    rangeExtractor: (range: Range) =>
      [...new Set([...defaultRangeExtractor(range), ...pinned])].sort((a, b) => a - b),
  });
  React.useLayoutEffect(() => virtualizer.measure(), [rowHeight, virtualizer]);

  // Bring a new, renamed or keyboard-selected row into view, once.
  const primaryId = renamingId ?? (selectedIds.length === 1 ? selectedIds[0]! : null);
  const primaryIndex = primaryId === null ? undefined : indexById.get(primaryId);
  const shownRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (primaryId === null) {
      shownRef.current = null;
      return;
    }
    if (primaryIndex === undefined || shownRef.current === primaryId) return;
    shownRef.current = primaryId;
    virtualizer.scrollToIndex(primaryIndex);
  }, [primaryId, primaryIndex, virtualizer]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const row = rows[cursorIndex];
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 0) / rowHeight) - 1);
    const go = (index: number) => {
      const next = Math.max(0, Math.min(rows.length - 1, index));
      select(next, e.shiftKey ? "range" : "one");
      virtualizer.scrollToIndex(next);
    };
    if (e.key === "ArrowDown") go(cursorIndex + 1);
    else if (e.key === "ArrowUp") go(cursorIndex < 0 ? rows.length - 1 : cursorIndex - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(rows.length - 1);
    else if (e.key === "PageDown") go(cursorIndex + page);
    else if (e.key === "PageUp") go(cursorIndex - page);
    else if (e.key === "ArrowRight" && row?.getCanExpand()) {
      if (!row.getIsExpanded()) setOpen(row.original.item, true);
      else if (row.subRows.length > 0) go(cursorIndex + 1);
    } else if (e.key === "ArrowLeft" && row && (row.getIsExpanded() || row.parentId)) {
      // On a closed top-level row Left goes on to the sidebar.
      if (row.getCanExpand() && row.getIsExpanded()) setOpen(row.original.item, false);
      else go(indexById.get(row.parentId!) ?? cursorIndex);
    } else if ((e.key === "Enter" || e.key === " ") && row) {
      onActivateItem(row.original.item, rowNodes.current.get(row.id) ?? scrollRef.current!);
    } else if (e.key === "Escape" && selectedIds.length > 0) onSelectIds([]);
    else if (isTypeAheadKey(e)) {
      const state = appendTypeAhead(typeAheadRef.current, e.key, e.timeStamp);
      typeAheadRef.current = state;
      const found = matchTypeAhead(
        rows.map((r) => r.original.item.name),
        cursorIndex,
        state.buffer,
      );
      if (found < 0) return;
      go(found);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // ── Rubber-band selection, started on the empty space below the rows ──
  const typeAheadRef = React.useRef<TypeAheadState | null>(null);
  const [band, setBand] = React.useState<{
    pointerId: number;
    startY: number;
    currentY: number;
    active: boolean;
    base: readonly string[];
    additive: boolean;
  } | null>(null);
  const suppressBandClickRef = React.useRef(false);

  const bandRef = React.useRef(band);
  bandRef.current = band;
  const rowsRef = React.useRef(rows);
  rowsRef.current = rows;
  const rowHeightRef = React.useRef(rowHeight);
  rowHeightRef.current = rowHeight;
  const onSelectIdsRef = React.useRef(onSelectIds);
  onSelectIdsRef.current = onSelectIds;
  const isBandOpen = Boolean(band);

  React.useEffect(() => {
    if (!isBandOpen) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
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

    const yOf = (e: PointerEvent) => e.clientY - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const apply = (e: PointerEvent, finish: boolean) => {
      const cur = bandRef.current;
      if (!cur) return;
      const curRows = rowsRef.current;
      const currentY = Math.max(0, Math.min(scroller.scrollHeight, yOf(e)));
      const active = cur.active || Math.abs(currentY - cur.startY) >= 4;
      if (active) {
        const hit = rowsInBand(cur.startY, currentY, HEADER_PX, rowHeightRef.current, curRows.length);
        const ids = hit ? curRows.slice(hit.from, hit.to + 1).map((r) => r.id) : [];
        const nextIds = cur.additive ? [...new Set([...cur.base, ...ids])] : ids;
        if (!sameIds(lastSelected, nextIds)) {
          lastSelected = nextIds;
          onSelectIdsRef.current(nextIds);
        }
        const last = hit ? curRows[hit.to]?.id : undefined;
        if (last !== undefined) setCursorId(last);
      }
      if (finish) {
        if (active) suppressBandClickRef.current = true;
        bandRef.current = null;
        setBand(null);
      } else {
        bandRef.current = { ...cur, currentY, active };
        setBand((prev) => (prev ? { ...prev, currentY, active } : prev));
      }
    };
    const onMove = (e: PointerEvent) => {
      const cur = bandRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      pendingEvent = e;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const ev = pendingEvent;
        pendingEvent = null;
        if (ev) apply(ev, false);
      });
    };
    const onUp = (e: PointerEvent) => {
      const cur = bandRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      pendingEvent = null;
      apply(e, true);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    // Escape or a missed release: the selection stays as drawn.
    const untrack = trackDrag(() => {
      bandRef.current = null;
      setBand(null);
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      untrack();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [isBandOpen]);

  // Enter and Escape remove the rename field: keep the keyboard in the tree.
  const refocus = () => scrollRef.current?.focus({ preventScroll: true });

  const isUnderDrag = (path: string) =>
    Boolean(drag?.items.some((i) => path === i.path || path.startsWith(`${i.path}/`)));

  const renderCell = (column: ColumnId, row: (typeof rows)[number]) => {
    const item = row.original.item;
    const emblems = item.kind === "desktop-entry" ? [] : emblemsOf(item);
    if (column === "location") {
      const loc = locationOf?.(item);
      return (
        <span title={loc} className="truncate px-3 text-ui-small text-ui-label-secondary">
          {loc || "—"}
        </span>
      );
    }
    if (column === "kind") {
      return (
        <span className="truncate px-3 text-ui-label-secondary">
          {kindLabel(item)}
        </span>
      );
    }
    if (column === "size" || DATE_COLUMNS.includes(column)) {
      const dates = datesOf?.(item);
      const text =
        column === "size"
          ? sizeLabel(item)
          : dateLabel(
            column === "modified"
              ? item.modifiedMs
              : column === "opened"
                ? dates?.accessedMs
                : dates?.createdMs,
          );
      return (
        <span className="truncate px-3 text-right font-mono text-ui-small text-ui-label-secondary">
          {text}
        </span>
      );
    }
    const expanded = row.getCanExpand() && row.getIsExpanded();
    return (
      <span
        className="flex min-w-0 items-center gap-1 pr-2 pl-1"
        style={{ paddingLeft: 4 + row.depth * INDENT_PX }}
      >
        {row.getCanExpand() ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label={expanded ? _("Collapse") : _("Expand")}
            aria-busy={tree.loading.has(item.path) || undefined}
            onPointerDown={(e) => e.stopPropagation()}
            // Focus stays on the tree: this row can scroll out of the DOM.
            onMouseDown={(e) => {
              e.preventDefault();
              refocus();
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(item, !expanded);
            }}
            className="inline-flex size-5 shrink-0 items-center justify-center text-ui-label-secondary outline-none aria-busy:opacity-50"
          >
            <ChevronRightIcon
              className={cn(
                "size-4 transition-transform motion-reduce:transition-none",
                expanded && "rotate-90",
              )}
              style={{
                transitionDuration: `${DRAG_DURATION.reveal}ms`,
                transitionTimingFunction: DRAG_EASE_SETTLE,
              }}
            />
          </button>
        ) : (
          <span className="size-5 shrink-0" />
        )}
        <span
          ref={(node) => {
            if (node) nameCells.current.set(row.id, node);
            else nameCells.current.delete(row.id);
          }}
          className="flex min-w-0 items-center gap-2 font-medium"
        >
          <span
            style={{ width: iconSize, height: iconSize }}
            className={cn(
              "relative inline-flex shrink-0",
              item.kind === "file" &&
              openFilePaths.has(item.path.replace(/\/+$/, "") || "/") &&
              "opacity-55 grayscale-[0.45] brightness-90",
            )}
          >
            {item.kind === "desktop-entry" ? (
              <AppSquircleIcon
                iconName={item.iconName}
                iconUrl={item.iconUrl}
                squircle={item.id.startsWith("app:web:")}
                className="size-full"
              />
            ) : item.kind === "directory" && item.placeIcon && item.iconUrl ? (
              <img src={item.iconUrl} alt="" draggable={false} className="size-full object-contain" />
            ) : item.kind === "directory" ? (
              <ThemeFolderIcon
                accentColor={accentColor}
                opened={expanded || dropPath === item.path || openFolderPaths.has(item.path)}
                playNonce={dropNonces[item.path] ?? 0}
                pathOrName={item.path || item.name}
                className="size-full"
              />
            ) : (
              <DynamicFileIcon
                accentColor={accentColor}
                name={item.name}
                iconCandidates={item.iconCandidates}
                isEmpty={item.isEmpty}
                className="size-full"
              />
            )}
            {item.isSymlink && (
              <span
                aria-hidden
                title={item.isBrokenSymlink ? _("Broken symbolic link") : _("Symbolic link")}
                className={cn(
                  "pointer-events-none absolute -bottom-0.5 -left-0.5 z-10 flex size-3.5 items-center justify-center rounded-full shadow ring-1 ring-black/25",
                  item.isBrokenSymlink
                    ? "bg-red-500 text-white"
                    : "bg-ui-emblem text-ui-emblem-label",
                )}
              >
                <svg viewBox="0 0 16 16" className="size-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12 12 4M6 4h6v6" />
                </svg>
              </span>
            )}
          </span>
          {renamingId === item.id ? (
            <RenameField
              item={item}
              onCommit={onCommitRename}
              onCancel={onCancelRename}
              onKeyDone={refocus}
            />
          ) : (
            <span className="truncate">{item.name}</span>
          )}
          {emblems.map((id) => {
            const Icon =
              id === "favorite"
                ? StarIcon
                : id === "important"
                  ? AlertCircleIcon
                  : id === "work"
                    ? BriefcaseIcon
                    : TagIcon;
            return (
              <Icon
                key={id}
                className={cn(
                  "size-3 shrink-0",
                  VFS_EMBLEM_META[id].colorClass,
                  id === "favorite" && "fill-current",
                )}
              />
            );
          })}
        </span>
      </span>
    );
  };

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <>
      <div
        ref={scrollRef}
        role="treegrid"
        aria-label={ariaLabel}
        aria-multiselectable="true"
        aria-rowcount={rows.length + 1}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          const target = e.target as HTMLElement;
          if (e.button !== 0 || target.closest('[role="row"], input, textarea, button')) return;
          const scroller = scrollRef.current;
          if (!scroller) return;
          const rect = scroller.getBoundingClientRect();
          // Not on the scroll bar.
          if (e.clientX - rect.left >= scroller.clientWidth) return;
          const startY = e.clientY - rect.top + scroller.scrollTop;
          const additive = e.shiftKey || e.metaKey || e.ctrlKey;
          setBand({
            pointerId: e.pointerId,
            startY,
            currentY: startY,
            active: false,
            base: additive ? selectedIds : [],
            additive,
          });
        }}
        onClick={(e) => {
          if (suppressBandClickRef.current) {
            suppressBandClickRef.current = false;
            return;
          }
          if (!(e.target as HTMLElement).closest('[role="row"]') && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
            onSelectIds([]);
          }
        }}
        className="group/tree relative h-full select-none overflow-auto text-ui-body outline-none"
      >
        {band?.active && (
          <div
            aria-hidden="true"
            style={{
              top: Math.min(band.startY, band.currentY),
              height: Math.abs(band.currentY - band.startY),
            }}
            className="pointer-events-none absolute inset-x-2 z-20 rounded-[3px] border border-ui-accent/85 bg-ui-accent/20"
          />
        )}
        <div
          ref={headerRef}
          role="row"
          data-slot="list-view-header"
          onContextMenu={onHeaderContextMenu}
          style={{ gridTemplateColumns, height: HEADER_PX }}
          className="sticky top-0 z-10 grid items-stretch border-b border-ui-separator bg-ui-window px-2 text-ui-small font-semibold text-ui-label-secondary"
        >
          {visibleColumns.map((id, index) => {
            const active = sort?.by === id;
            const right = id === "size" || DATE_COLUMNS.includes(id);
            const moving = movingColumn?.id === id;
            const dropBefore = movingColumn !== null && movingColumn.to === index && !moving && index > 0;
            const Arrow = sort?.dir === "desc" ? ChevronDownIcon : ChevronUpIcon;
            return (
              <span
                key={id}
                role="columnheader"
                aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                className={cn(
                  "relative flex min-w-0",
                  moving && "opacity-50",
                  dropBefore && "before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded before:bg-ui-accent",
                )}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  data-slot="list-view-sort"
                  data-active={active || undefined}
                  // Name's label starts where the rows' icons do: the arrow slot (4 + 20 + 4).
                  style={id === "name" ? { paddingLeft: 4 + 20 + 4 } : undefined}
                  onPointerDown={(e) => startColumnDrag(id, e)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (suppressSortRef.current || !SORTABLE.includes(id)) return;
                    onSort(id as TreeSortColumn);
                  }}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-1 px-3 outline-none data-[active]:text-ui-label",
                    right && "flex-row-reverse",
                  )}
                >
                  <span className="truncate">{columnLabel(id, locationLabel)}</span>
                  {active && <Arrow className="size-3 shrink-0" strokeWidth={2.5} />}
                </button>
              </span>
            );
          })}
        </div>
        <div className="relative mx-2" style={{ height: virtualizer.getTotalSize() }}>
          {virtualRows.map((virtualRow) => {
            const row = rows[virtualRow.index];
            if (!row) return null;
            const item = row.original.item;
            const isSelected = selected.has(row.id);
            const dropInto =
              onDropItems && item.kind !== "desktop-entry"
                ? item.kind === "directory"
                  ? item.path
                  : parentPath(item.path)
                : undefined;
            return (
              <TreeRow
                key={row.id}
                onDragStart={(e) => startRowDrag(row.id, e)}
                onDragEnd={(e) => {
                  // Given up (Escape, a refused drop): the names fly back.
                  const flying = e.dataTransfer.dropEffect === "none" ? cancelImageRef.current : null;
                  cancelImageRef.current = null;
                  if (!flying) return endDrag(false);
                  const from = pointerRef.current;
                  flyDragImageBack(flying, { dx: from.x - startPointRef.current.x, dy: from.y - startPointRef.current.y }, DRAG_DURATION.flyBack, DRAG_EASE_FLY_BACK, () => endDrag(false));
                }}
                nodeRef={(node) => {
                  if (node) rowNodes.current.set(row.id, node);
                  else rowNodes.current.delete(row.id);
                }}
                role="row"
                data-slot="list-view-row"
                data-selected={isSelected || undefined}
                data-vfs-drop-path={dropInto}
                data-drop-blocked={isUnderDrag(item.path) ? "" : undefined}
                aria-rowindex={virtualRow.index + 2}
                aria-level={row.depth + 1}
                aria-selected={isSelected}
                aria-expanded={row.getCanExpand() ? row.getIsExpanded() : undefined}
                style={{
                  top: virtualRow.start - HEADER_PX,
                  height: rowHeight,
                  gridTemplateColumns,
                  opacity: drag?.items.some((i) => i.id === row.id)
                    ? 0.35
                    : cutPaths?.has(item.path)
                    ? 0.45
                    : item.isHidden || item.name.startsWith(".")
                      ? 0.55
                      : undefined,
                  animationDuration: `${DRAG_DURATION.reveal}ms`,
                  animationTimingFunction: DRAG_EASE_SETTLE,
                }}
                className={cn(
                  "group absolute inset-x-0 grid cursor-default items-center border-b border-ui-separator/40 transition-colors",
                  isSelected || (item.kind === "directory" && dropPath === item.path)
                    ? "bg-ui-accent/20 text-ui-label"
                    : "hover-fill:bg-black/4 dark:hover-fill:bg-white/5",
                  virtualRow.index === cursorIndex &&
                  "group-focus-visible/tree:ring-1 group-focus-visible/tree:ring-ui-accent/70 group-focus-visible/tree:ring-inset",
                  revealing !== null &&
                  row.id.startsWith(`${revealing}/`) &&
                  "animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none",
                )}
                onPress={(e) => {
                  scrollRef.current?.focus({ preventScroll: true });
                  if (e.shiftKey) select(virtualRow.index, "range");
                  else if (e.metaKey || e.ctrlKey) select(virtualRow.index, "toggle");
                  else if (!isSelected) select(virtualRow.index, "one");
                  pendingDragRef.current = isSelected
                    ? topmostItems(
                      rows.filter((r) => selected.has(r.id)).map((r) => r.original.item),
                    )
                    : [item];
                }}
                onClick={(e) => {
                  if (suppressClickRef.current || e.shiftKey || e.metaKey || e.ctrlKey) return;
                  select(virtualRow.index, "one");
                  if (activateOnClick || item.kind === "desktop-entry") {
                    onActivateItem(item, e.currentTarget);
                  }
                }}
                onDoubleClick={(e) => {
                  if (!activateOnClick && item.kind !== "desktop-entry") {
                    onActivateItem(item, e.currentTarget);
                  }
                }}
                onContextMenu={(e) => {
                  if (!isSelected) select(virtualRow.index, "one");
                  onContextMenuItem(item, e);
                }}
              >
                {visibleColumns.map((column) => (
                  <span key={column} role="gridcell" className="grid min-w-0">
                    {renderCell(column, row)}
                  </span>
                ))}
              </TreeRow>
            );
          })}
        </div>
      </div>
    </>
  );
}

function TreeRow({
  nodeRef,
  onPress,
  onDragStart,
  onDragEnd,
  ...props
}: Omit<React.ComponentProps<"div">, "id"> & {
  nodeRef: (node: HTMLElement | null) => void;
  onPress: (e: React.PointerEvent) => void;
}) {
  return (
    <div
      {...props}
      draggable
      ref={nodeRef}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        onPress(e);
      }}
    />
  );
}

function RenameField({
  item,
  onCommit,
  onCancel,
  onKeyDone,
}: {
  item: IconGridItem;
  onCommit: (item: IconGridItem, name: string) => void;
  onCancel: () => void;
  onKeyDone: () => void;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  // Leaving the field after Enter or Escape must not commit a second time.
  const done = React.useRef(false);
  React.useEffect(() => {
    const input = ref.current;
    if (!input) return;
    input.focus();
    const dot = item.kind === "file" ? item.name.lastIndexOf(".") : -1;
    input.setSelectionRange(0, dot > 0 ? dot : item.name.length);
  }, [item.kind, item.name]);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <input
      ref={ref}
      type="text"
      defaultValue={item.name}
      onClick={stop}
      onDoubleClick={stop}
      onPointerDown={stop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== "Enter" && e.key !== "Escape") return;
        e.preventDefault();
        done.current = true;
        if (e.key === "Enter") onCommit(item, e.currentTarget.value);
        else onCancel();
        onKeyDone();
      }}
      onBlur={(e) => {
        if (!done.current) onCommit(item, e.currentTarget.value);
      }}
      className="min-w-28 rounded-ui-control border border-ui-accent bg-ui-window px-1.5 py-0.5 text-ui-body font-medium text-ui-label outline-none"
    />
  );
}
