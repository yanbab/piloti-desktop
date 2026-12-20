import { _ } from "@/core/util/i18n";
import * as React from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/ui/components/ui/tooltip";
import {
  parseWindowButtonLayout,
  useWindowContext,
  WindowControls,
  WindowTitlebar,
} from "@/ui/components/ui/window";
import type { AppSymbolName } from "@/core/files/desktop-icons";
import { PanelResizeHandle, usePanelWidth } from "@/ui/components/ui/resizable-panel";
import { DndKitDragSession } from "@/ui/dnd/dnd-kit-session";
import {
  DRAG_THRESHOLD,
  dragFlyBackAnimation,
  dragShuffleTransition,
} from "@/ui/fx/drag-feedback";
import { cn } from "@/core/util/utils";
import { onShellEvent } from "@/core/windows/shell-events";

export interface AdwSplitSidebarItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  selected: boolean;
  onClick: () => void;
  ariaLabel?: string;
  dropPath?: string;
  separatorAfter?: boolean;
  pinnedBottom?: boolean;
  /** Bookmark path when this sidebar item is a user bookmark (supports drag-reorder). */
  bookmarkPath?: string;
  onBookmarkReorder?: (fromPath: string, toIndex: number) => void;
  badge?: string | number;
  trailingAction?: {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
  };
}

export interface AdwSplitRenderContext {
  isCompact: boolean;
  /** The sidebar shows icons only: its header has no room for window buttons. */
  sidebarCompact: boolean;
  contentScrolled: boolean;
  setContentScrolled: (scrolled: boolean) => void;
  onContentScroll: (e: React.UIEvent<HTMLElement>) => void;
}

export interface AdwSplitViewProps {
  /** Window / app metadata for CSD sidebar titlebar controls and menu button */
  title: string;
  appId: string;
  iconName?: AppSymbolName;
  windowId?: string;
  isCsd?: boolean;
  /** The window menu button for the sidebar's titlebar (`AppChrome.menu`). */
  menu?: (side: "left" | "right") => React.ReactNode;
  /**
   * The shell lays its window controls over the sidebar's titlebar (an app in
   * its own process): pixels to keep free on the left.
   */
  hostInset?: number;
  /** Sidebar configuration */
  sidebarItems: readonly AdwSplitSidebarItem[];
  sidebarWidthClass?: string;
  /** Makes the sidebar resizable (width remembered under this id). */
  sidebarId?: string;
  sidebarDefaultWidth?: number;
  sidebarDensity?: "default" | "tall";
  /** Marks the sidebar nav as a drop target for bookmarking dragged folders. */
  sidebarAcceptsBookmarks?: boolean;
  compactBreakpoint?: number;
  sidebarRef?: React.RefObject<HTMLElement | null>;
  /**
   * Above the sidebar's list and not scrolled with it (a search field). Hidden
   * while the sidebar shows icons only.
   */
  sidebarTop?: React.ReactNode;
  onSidebarKeyDown?: React.KeyboardEventHandler<HTMLElement>;
  onSidebarKeyUp?: React.KeyboardEventHandler<HTMLElement>;
  onCompactChange?: (compact: boolean) => void;
  /** Right column header, body, optional right pane (e.g. Info), and footer */
  header?:
  | React.ReactNode
  | ((ctx: AdwSplitRenderContext) => React.ReactNode);
  children:
  | React.ReactNode
  | ((ctx: AdwSplitRenderContext) => React.ReactNode);
  rightPane?: React.ReactNode;
  footer?: React.ReactNode;
  contentClassName?: string;
  className?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
}

/**
 * Shared Adwaita split-view shell (responsive collapsible `<aside>` sidebar
 * with compact icon tooltips, CSD window controls, optional right header/footer,
 * and optional auxiliary right inspector pane).
 */
/**
 * Lines the page title in the header (`data-slot="page-title"`) up with the
 * row titles of the content below, in every theme and at any width (the
 * Adwaita form is centred, the Piloti one is not). Re-measured on resize,
 * page changes and theme changes.
 */
function usePageTitleAlignment(containerRef: React.RefObject<HTMLDivElement | null>) {
  React.useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let frame = 0;
    let passes = 0;
    const align = () => {
      frame = 0;
      const title = container.querySelector<HTMLElement>(PAGE_TITLE_SELECTOR);
      if (!title) return;
      // Content that is not a form marks what the title lines up with.
      const anchor = container.querySelector<HTMLElement>("[data-page-title-anchor]");
      // Where row content starts: the first visible row's padding box edge.
      const row = Array.from(
        container.querySelectorAll<HTMLElement>('[data-slot="grouped-form-row"]'),
      ).find((el) => el.getBoundingClientRect().width > 0);
      // Adwaita lines up with the group's box; the other themes with the row text.
      const group =
        document.documentElement.dataset.interfaceTheme === "adwaita"
          ? Array.from(
            container.querySelectorAll<HTMLElement>('[data-slot="grouped-form-group"]'),
          ).find((el) => el.getBoundingClientRect().width > 0)
          : undefined;
      const target = anchor
        ? { left: anchor.getBoundingClientRect().left }
        : group
          ? { left: group.getBoundingClientRect().left }
          : row
            ? {
              left:
                row.getBoundingClientRect().left +
                (Number.parseFloat(getComputedStyle(row).paddingLeft) || 0),
            }
            : null;
      if (!target) {
        title.style.paddingLeft = "";
        passes = 0;
        return;
      }
      // Compare the title *text* with the row title and correct the padding
      // by the difference; the header may move the title box too, so repeat
      // until it settles.
      const range = document.createRange();
      range.selectNodeContents(title);
      const textLeft = range.getBoundingClientRect().left;
      const delta = target.left - textLeft;
      if (Math.abs(delta) < 0.5) {
        passes = 0;
        return;
      }
      const current = Number.parseFloat(getComputedStyle(title).paddingLeft) || 0;
      title.style.paddingLeft = `${Math.max(0, Math.round(current + delta))}px`;
      if (++passes < 4) schedule();
      else passes = 0;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(align);
    };
    align();
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    const content = new MutationObserver(schedule);
    content.observe(container, { childList: true, subtree: true });
    const theme = new MutationObserver(schedule);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-interface-theme", "class", "style"],
    });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      content.disconnect();
      theme.disconnect();
    };
  }, [containerRef]);
}

const PAGE_TITLE_SELECTOR = '[data-slot="page-title"]';

/** Binds one sidebar bookmark row to dnd-kit's sortable list (springy neighbour shuffle). */
function SortableSidebarBookmark({
  id,
  children,
}: {
  id: string;
  children: (sortable: ReturnType<typeof useSortable>) => React.ReactNode;
}) {
  const sortable = useSortable({
    id,
    transition: dragShuffleTransition,
  });
  return <>{children(sortable)}</>;
}

export function AdwSplitView({
  title,
  windowId,
  isCsd = false,
  menu,
  hostInset,
  sidebarItems,
  sidebarWidthClass = "w-44",
  sidebarId,
  sidebarDefaultWidth = 176,
  sidebarDensity = "default",
  sidebarAcceptsBookmarks = false,
  compactBreakpoint = 640,
  sidebarRef,
  sidebarTop,
  onSidebarKeyDown,
  onSidebarKeyUp,
  onCompactChange,
  header,
  children,
  rightPane,
  footer,
  contentClassName = "bg-ui-window",
  className,
  onKeyDown,
}: AdwSplitViewProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const panel = usePanelWidth({
    id: sidebarId ?? "unused-sidebar",
    side: "right",
    defaultWidth: sidebarDefaultWidth,
    min: 136,
    max: 320,
    collapseBelow: 104,
    collapsedWidth: 47,
  });
  const resizable = Boolean(sidebarId);
  const [isCompact, setIsCompact] = React.useState(false);
  const [sidebarScrolled, setSidebarScrolled] = React.useState(false);
  const navRef = React.useRef<HTMLElement | null>(null);

  // Items dragged over the sidebar: a place that takes them lights up, and over the
  // bookmarks of a sidebar that takes folders a line shows where the bookmark would go.
  // Set on the elements themselves: it follows the pointer, so no re-render.
  React.useEffect(() => {
    const clear = () => {
      navRef.current?.querySelectorAll("[data-drop-over],[data-drop-before],[data-drop-after]").forEach((el) => {
        el.removeAttribute("data-drop-over");
        el.removeAttribute("data-drop-before");
        el.removeAttribute("data-drop-after");
      });
    };
    const off = onShellEvent("piloti:file-drag", (detail) => {
      const nav = navRef.current;
      clear();
      if (!nav || !detail.active || detail.clientX === undefined || detail.clientY === undefined) return;
      const rect = nav.getBoundingClientRect();
      const { clientX: x, clientY: y } = detail;
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return;
      const hit = document
        .elementsFromPoint(x, y)
        .find((el) => nav.contains(el) && el.closest("[data-sidebar-item]"))
        ?.closest<HTMLElement>("[data-sidebar-item]");
      if (hit?.hasAttribute("data-vfs-drop-path")) {
        hit.setAttribute("data-drop-over", "");
        return;
      }
      const dirs = detail.items?.every((i) => i.kind === "directory") ?? false;
      if (!dirs || !nav.hasAttribute("data-sidebar-bookmarks")) return;
      const marks = Array.from(nav.querySelectorAll<HTMLElement>("[data-sidebar-item^='bookmark:']"));
      if (marks.length === 0) return;
      const target = marks.find((m) => y < m.getBoundingClientRect().top + m.getBoundingClientRect().height / 2);
      if (target) target.setAttribute("data-drop-before", "");
      else marks[marks.length - 1]!.setAttribute("data-drop-after", "");
    });
    return () => {
      off();
      clear();
    };
  }, []);
  const [dragOverlay, setDragOverlay] = React.useState<{
    id: string;
    width: number;
    height: number;
  } | null>(null);
  const [dragDropped, setDragDropped] = React.useState(false);
  const [contentScrolled, setContentScrolled] = React.useState(false);

  const dndSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: DRAG_THRESHOLD },
    }),
  );

  const onCompactChangeRef = React.useRef(onCompactChange);
  onCompactChangeRef.current = onCompactChange;

  usePageTitleAlignment(containerRef);

  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }
    const update = () => {
      if (el.clientWidth === 0) return;
      const compact = el.clientWidth < compactBreakpoint;
      setIsCompact(compact);
      onCompactChangeRef.current?.(compact);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [compactBreakpoint]);

  const onContentScroll = React.useCallback((e: React.UIEvent<HTMLElement>) => {
    setContentScrolled(e.currentTarget.scrollTop > 2);
  }, []);

  React.useEffect(() => {
    if (!onKeyDown) return;
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const el = containerRef.current;
      if (!el) return;
      const target = e.target as Node | null;
      if (target && el.contains(target)) return;
      const winEl = el.closest('[data-slot="window"]');
      if (winEl && winEl.hasAttribute("data-inactive")) return;
      if (
        document.querySelector(
          '[data-slot="menubar-content"], [data-slot="dropdown-menu-content"], [data-slot="context-menu-content"], [role="dialog"]',
        )
      ) {
        return;
      }
      onKeyDown(e as unknown as React.KeyboardEvent<HTMLDivElement>);
    };
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, [onKeyDown]);

  const showCompact = isCompact || (resizable && panel.collapsed);
  const buttonLayout = useWindowContext()?.buttonLayout;
  // Two or more buttons on the left leave a narrow sidebar no room for a title.
  const crowdedTitle =
    parseWindowButtonLayout(buttonLayout).left.length > 1 &&
    (resizable ? panel.width : sidebarDefaultWidth) < 220;

  const renderCtx: AdwSplitRenderContext = {
    isCompact,
    sidebarCompact: showCompact,
    contentScrolled,
    setContentScrolled,
    onContentScroll,
  };

  const tall = sidebarDensity === "tall";
  return (
    <div
      ref={containerRef}
      onKeyDown={onKeyDown}
      className={cn(
        "relative flex h-full w-full overflow-hidden bg-transparent text-ui-label select-none",
        className,
      )}
    >
      {/* Left Sidebar (collapses to compact icon bar; kept as <aside> for Adwaita transparent titlebar styling) */}
      <aside
        ref={sidebarRef}
        onKeyDown={onSidebarKeyDown}
        onKeyUp={onSidebarKeyUp}
        className={cn(
          // bg-ui-sidebar also marks sidebars for window and theme rules.
          "ui-sidebar bg-ui-sidebar",
          resizable ? undefined : isCompact ? "w-[47px]" : sidebarWidthClass,
        )}
        style={
          resizable ? { width: showCompact ? 47 : panel.width } : undefined
        }
      >
        {(isCsd || hostInset !== undefined) && (
          <WindowTitlebar
            data-window-drag-region
            style={hostInset !== undefined && !showCompact ? { paddingLeft: hostInset } : undefined}
            className={cn(
              "bg-transparent transition-colors",
              showCompact && "justify-center px-[9px]",
            )}
          >
            {/* Collapsed, the content's header draws the window buttons. The
                menu button stays here, in the same place in the tree, so it
                isn't remounted (and its icon reloaded). */}
            <div className={cn("relative flex items-center justify-between gap-1.5", !showCompact && "w-full")}>
              <div className="relative z-10 flex shrink-0 items-center gap-1.5" data-window-no-drag>
                {!showCompact && windowId && isCsd && <WindowControls side="left" />}
                {menu?.("left")}
              </div>
              {!showCompact && !crowdedTitle && (
                <span
                  // Centred on the sidebar, not on what is left beside the host's buttons.
                  style={
                    hostInset !== undefined
                      ? { left: Math.max(40, hostInset - 8) - hostInset, right: 31 }
                      : undefined
                  }
                  className="pointer-events-none absolute inset-x-10 truncate text-center text-ui-body font-medium tracking-tight whitespace-nowrap text-ui-label"
                >
                  {title}
                </span>
              )}
            </div>
          </WindowTitlebar>
        )}

        {sidebarTop && !showCompact && (
          <div data-slot="sidebar-top" className="shrink-0 px-[9px] pt-0.5 pb-2">
            {sidebarTop}
          </div>
        )}

        <TooltipProvider delay={450}>
          <nav
            ref={navRef}
            data-slot="sidebar-nav"
            data-sidebar-bookmarks={sidebarAcceptsBookmarks ? "" : undefined}
            onScroll={(e) => setSidebarScrolled(e.currentTarget.scrollTop > 2)}
            className={cn(
              "ui-sidebar-nav border-t transition-colors",
              // What scrolled under the top edge: a line shows that there is more above.
              sidebarScrolled ? "border-ui-separator" : "border-transparent",
              showCompact
                ? "overflow-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                : "overflow-y-auto",
              isCsd ? "pt-0.5" : tall ? "pt-2.5" : "pt-2",
            )}
          >
            {(() => {
              const bookmarkItems = sidebarItems.filter(
                (s) => Boolean(s.bookmarkPath && s.onBookmarkReorder && !showCompact),
              );
              const bookmarkIds = bookmarkItems.map((b) => b.id);
              const overlayItem = dragOverlay
                ? bookmarkItems.find((b) => b.id === dragOverlay.id)
                : undefined;

              const onBookmarkDragStart = (e: DragStartEvent) => {
                setDragDropped(false);
                const rect = e.active.rect.current.initial;
                setDragOverlay({
                  id: String(e.active.id),
                  width: Math.round(rect?.width ?? 160),
                  height: Math.round(rect?.height ?? (tall ? 37 : 32)),
                });
              };

              const onBookmarkDragEnd = (e: DragEndEvent) => {
                const activeId = String(e.active.id);
                const overId = e.over ? String(e.over.id) : null;
                const from = bookmarkIds.indexOf(activeId);
                const to = overId ? bookmarkIds.indexOf(overId) : -1;
                const moved = from >= 0 && to >= 0 && from !== to;
                setDragDropped(moved);
                setDragOverlay(null);
                if (moved) {
                  const item = bookmarkItems[from];
                  if (item?.bookmarkPath && item.onBookmarkReorder) {
                    item.onBookmarkReorder(item.bookmarkPath, to);
                  }
                }
              };

              const onBookmarkDragCancel = () => {
                setDragDropped(false);
                setDragOverlay(null);
              };

              const renderItem = (item: AdwSplitSidebarItem) => {
                const isBookmark = Boolean(item.bookmarkPath);
                const isSortableBookmark = Boolean(
                  item.bookmarkPath && item.onBookmarkReorder && !showCompact,
                );

                const buildItemContent = (sortable?: ReturnType<typeof useSortable>) => {
                  const dragging = sortable?.isDragging ?? false;
                  const sortableProps = sortable
                    ? {
                        ref: sortable.setNodeRef,
                        style: {
                          transform: CSS.Transform.toString(sortable.transform),
                          transition: sortable.transition,
                        },
                        ...sortable.attributes,
                        ...sortable.listeners,
                      }
                    : {};

                  const baseBtn = (
                    <button
                      key={item.trailingAction ? undefined : item.id}
                      type="button"
                      aria-label={item.ariaLabel ?? item.label}
                      data-sidebar-item={item.id}
                      data-slot="sidebar-item"
                      data-selected={item.selected ? "" : undefined}
                      data-compact={showCompact ? "" : undefined}
                      data-tall={tall ? "" : undefined}
                      data-trailing={item.trailingAction ? "" : undefined}
                      data-vfs-drop-path={item.dropPath}
                      onClick={item.onClick}
                      {...(!item.trailingAction ? sortableProps : {})}
                      className={cn(
                        "ui-sidebar-item",
                        !item.trailingAction && dragging && "opacity-0",
                      )}
                    >
                      <span className="ui-sidebar-icon">
                        {item.icon}
                      </span>
                      {!showCompact && (
                        <>
                          <span className="ui-sidebar-label">{item.label}</span>
                          {item.badge !== undefined && item.badge !== "" && (
                            <span
                              className={cn(
                                "ml-auto shrink-0 rounded-full text-ui-caption leading-none font-semibold tabular-nums",
                                item.selected
                                  ? "px-0.5 text-white/90"
                                  : "bg-black/8 px-1.5 py-0.5 text-ui-label/60 dark:bg-white/10",
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );

                  const itemNode = item.trailingAction && !showCompact ? (
                    <div
                      data-slot="sidebar-item-group"
                      data-selected={item.selected ? "" : undefined}
                      data-bookmark-path={item.bookmarkPath}
                      {...sortableProps}
                      className={cn(
                        "ui-sidebar-item-group group",
                        dragging && "opacity-0",
                      )}
                    >
                      {baseBtn}
                      <button
                        type="button"
                        data-bm-delete=""
                        aria-label={item.trailingAction.label}
                        title={item.trailingAction.label}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          item.trailingAction?.onClick();
                        }}
                        className="absolute right-1.5 flex size-6 items-center justify-center rounded-ui-control text-ui-label-secondary opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover-fill:bg-black/10 hover-fill:text-ui-label dark:hover-fill:bg-white/12 [&_svg]:size-3.5"
                      >
                        {item.trailingAction.icon}
                      </button>
                    </div>
                  ) : (
                    baseBtn
                  );

                  const sep = item.separatorAfter ? (
                    <div className="my-1 h-px shrink-0 bg-ui-separator" />
                  ) : null;

                  if (!showCompact) {
                    return (
                      <React.Fragment key={item.id}>
                        {itemNode}
                        {sep}
                      </React.Fragment>
                    );
                  }
                  return (
                    <React.Fragment key={item.id}>
                      <Tooltip>
                        <TooltipTrigger render={baseBtn} />
                        <TooltipContent
                          side="right"
                          sideOffset={-36}
                          className={cn(
                            "pointer-events-none rounded-ui-control border border-ui-separator px-2.5 shadow-md",
                            tall
                              ? "h-[37px] gap-3 py-2 text-ui-body"
                              : "h-8 gap-2.5 py-1.5 text-ui-body",
                            item.selected
                              ? "bg-ui-accent font-medium text-white shadow-xs"
                              : "bg-ui-sidebar font-normal text-ui-label",
                          )}
                        >
                          <span className="flex size-4 shrink-0 items-center justify-center opacity-85 [&_svg]:size-4">
                            {item.icon}
                          </span>
                          <span className="whitespace-nowrap">{item.label}</span>
                        </TooltipContent>
                      </Tooltip>
                      {sep}
                    </React.Fragment>
                  );
                };

                if (isSortableBookmark) {
                  return (
                    <SortableSidebarBookmark key={item.id} id={item.id}>
                      {(sortable) => buildItemContent(sortable)}
                    </SortableSidebarBookmark>
                  );
                }
                return buildItemContent();
              };

              return (
                <DndContext
                  sensors={dndSensors}
                  collisionDetection={closestCenter}
                  onDragStart={onBookmarkDragStart}
                  onDragEnd={onBookmarkDragEnd}
                  onDragCancel={onBookmarkDragCancel}
                >
                  <DndKitDragSession />
                  <SortableContext
                    items={bookmarkIds}
                    strategy={verticalListSortingStrategy}
                  >
                    {sidebarItems.filter((item) => !item.pinnedBottom).map(renderItem)}
                    {(() => {
                      const bottomItems = sidebarItems.filter((item) => item.pinnedBottom);
                      return bottomItems.length > 0 ? (
                        <div className="mt-auto flex flex-col gap-0.5 border-t border-ui-separator/60 pt-1.5">
                          {bottomItems.map(renderItem)}
                        </div>
                      ) : null;
                    })()}
                  </SortableContext>
                  {typeof document !== "undefined" &&
                    createPortal(
                      <DragOverlay
                        zIndex={9999}
                        dropAnimation={dragDropped ? null : dragFlyBackAnimation}
                      >
                        {overlayItem && dragOverlay ? (
                          <div
                            data-dnd-kit-overlay=""
                            style={{
                              width: dragOverlay.width,
                              height: dragOverlay.height,
                            }}
                            data-selected={overlayItem.selected ? "" : undefined}
                            data-tall={tall ? "" : undefined}
                            className={cn(
                              "ui-sidebar-item pointer-events-none cursor-grabbing shadow-md",
                              !overlayItem.selected &&
                                "border border-ui-separator bg-ui-sidebar text-ui-label",
                            )}
                          >
                            <span className="ui-sidebar-icon">
                              {overlayItem.icon}
                            </span>
                            <span className="ui-sidebar-label">
                              {overlayItem.label}
                            </span>
                          </div>
                        ) : null}
                      </DragOverlay>,
                      document.body,
                    )}
                </DndContext>
              );
            })()}
          </nav>
        </TooltipProvider>
      </aside>
      {resizable && !isCompact && (
        <PanelResizeHandle
          side="right"
          dragging={panel.dragging}
          handleProps={panel.handleProps}
          label={_("Resize sidebar")}
          style={{ left: panel.width - 4 }}
        />
      )}

      {/* Right Main Column */}
      <div
        className={cn(
          "flex min-w-0 flex-1 flex-col overflow-hidden",
          contentClassName,
        )}
      >
        {typeof header === "function" ? header(renderCtx) : header}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {typeof children === "function" ? children(renderCtx) : children}
          {rightPane}
        </div>
        {footer}
      </div>
    </div>
  );
}

