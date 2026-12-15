import { DndKitDragSession } from "@/ui/dnd/dnd-kit-session";
import * as React from "react";
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { getContrastForeground } from "@/core/data/web-apps";
import { useBrowserTabColor } from "@/shell/windows/browser-tab-page";
import { GlobeIcon, XIcon } from "lucide-react";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { createPortal } from "react-dom";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/ui/components/ui/context-menu";
import type { BrowserTab } from "@/ui/context/WindowsContext";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import {
  DRAG_THRESHOLD,
  dragShuffleTransition,
} from "@/ui/fx/drag-feedback";

/** Dragging this far above or below the bar tears the tab off into its own window. */
const DETACH_DISTANCE = 32;

/** Escape cancels a dnd-kit pointer drag, the way a tear-off ends the reorder. */
function cancelReorder() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape" }));
}

const tabClass = (active: boolean, pinned = false) =>
  cn(
    // Flat compartments: tabs fill the bar's height, share it up to 240px
    // each and are split by hairlines; the active one takes the page colour.
    "group relative flex min-w-0 max-w-60 flex-1 basis-0 items-stretch overflow-hidden border-ui-separator not-first:border-l text-ui-body select-none transition-colors duration-[var(--fx-duration-fade)]",
    // A narrow tab (see `TabContents`) measures itself.
    pinned ? "max-w-10 min-w-10 flex-none items-center justify-center" : "@container",
    active
      ? "z-1 bg-ui-window text-ui-label shadow-[0_1px_0_var(--color-ui-window)]"
      : "text-ui-label-secondary hover-fill:bg-black/4 dark:hover-fill:bg-white/5"
  );

/** The page's theme colour on the selected tab, as on its header bar below. */
function tabColorStyle(color: string | null): React.CSSProperties | undefined {
  if (!color) return undefined;
  const fg = getContrastForeground(color);
  return {
    backgroundColor: color,
    color: fg ?? undefined,
    boxShadow: `0 1px 0 ${color}`,
  };
}

/** Long titles fade out at the end instead of an ellipsis. */
const TITLE_FADE = "linear-gradient(to right, #000 calc(100% - 1.5rem), transparent)";

function TabIcon({ tab, className }: { tab: BrowserTab; className?: string }) {
  // A favicon that fails to load falls back to the globe: a narrow tab shows nothing else.
  const [failed, setFailed] = React.useState<string | null>(null);
  return tab.iconUrl && failed !== tab.iconUrl ? (
    <img
      src={tab.iconUrl}
      alt=""
      className={cn("size-4 shrink-0", className)}
      draggable={false}
      onError={() => setFailed(tab.iconUrl ?? null)}
    />
  ) : (
    <SymbolicIcon name="web-browser" fallback={GlobeIcon} className={cn("size-4 shrink-0", className)} />
  );
}

function TabContents({
  tab,
  active,
  onClose,
  moving,
}: {
  tab: BrowserTab;
  active: boolean;
  onClose?: () => void;
  /** Dragged: the title is cut, not faded. */
  moving?: boolean;
}) {
  if (tab.pinned) return <TabIcon tab={tab} />;
  // Too narrow for its title (7rem), the tab keeps only its favicon; hovered or active, its close
  // button takes the favicon's place.
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 pr-1.5 pl-3 @max-[7rem]:justify-center @max-[7rem]:px-0">
      <button
        type="button"
        aria-label={_("Close Tab")}
        title={_("Close Tab")}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onClose}
        className={cn(
          "order-last flex size-4 shrink-0 items-center justify-center rounded-ui-control text-ui-label-secondary hover-fill:bg-black/10 dark:hover-fill:bg-white/12",
          active
            ? "visible"
            : "invisible group-hover:visible @max-[7rem]:hidden @max-[7rem]:group-hover:flex"
        )}
      >
        <SymbolicIcon name="window-close" fallback={XIcon} className="size-3" />
      </button>
      <TabIcon
        tab={tab}
        className={active ? "@max-[7rem]:hidden" : "@max-[7rem]:group-hover:hidden"}
      />
      <span
        className="min-w-0 flex-1 overflow-hidden whitespace-nowrap @max-[7rem]:hidden"
        style={moving ? undefined : { maskImage: TITLE_FADE }}
      >
        {tab.title}
      </span>
    </div>
  );
}

function SortableTab({
  tab,
  active,
  single,
  grow,
  onSelect,
  onClose,
}: {
  tab: BrowserTab;
  active: boolean;
  /** Added after the bar was shown: it grows in. */
  grow: boolean;
  /** The only tab: it is the window's titlebar, a press on it moves the window. */
  single: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
}) {
  // Same springy neighbour shuffle as the Dock.
  const sortable = useSortable({ id: tab.id, transition: dragShuffleTransition });
  const { listeners } = sortable;
  const pageColor = useBrowserTabColor(tab.id);
  const [growsIn] = React.useState(grow);
  return (
    <div
      ref={sortable.setNodeRef}
      {...sortable.attributes}
      {...(single ? undefined : listeners)}
      role="tab"
      data-window-no-drag={single ? undefined : ""}
      aria-selected={active}
      data-slot="browser-tab"
      data-tab-id={tab.id}
      data-tab-pinned={tab.pinned || undefined}
      data-active={active || undefined}
      title={tab.title}
      onPointerDown={(e) => {
        if (e.button === 0) onSelect(tab.id);
        if (single) return;
        listeners?.onPointerDown?.(e);
        // The bar is the window's titlebar: a tab drags itself, not the window.
        e.stopPropagation();
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          onClose(tab.id);
        }
      }}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
        opacity: sortable.isDragging ? 0 : undefined,
        animation: growsIn ? "fx-tab-grow var(--fx-duration-quick) var(--fx-ease-settle)" : undefined,
        ...tabColorStyle(active ? pageColor : null),
      }}
      className={tabClass(active, tab.pinned)}
    >
      <TabContents tab={tab} active={active} onClose={() => onClose(tab.id)} />
    </div>
  );
}

/**
 * The tab strip of a web window. Tabs reorder with the Dock's dnd-kit feel
 * (horizontal only); pulling one away from the bar detaches it.
 */
export function BrowserTabBar({
  hidden,
  tabs,
  activeId,
  onSelect,
  onClose,
  onReorder,
  onDetach,
  onTearOff,
  onPin,
  onDuplicate,
  onReload,
  onCloseOthers,
  onCloseToRight,
  trailing,
}: {
  hidden: boolean;
  tabs: BrowserTab[];
  activeId?: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onDetach: (id: string) => void;
  /** The tab was pulled off the bar: it becomes a window following `pointer`. */
  onTearOff: (id: string, pointer: { clientX: number; clientY: number }) => void;
  onPin: (id: string, pinned: boolean) => void;
  onDuplicate: (id: string) => void;
  onReload: (id: string) => void;
  /** Closes every tab but `id` (pinned ones stay). */
  onCloseOthers: (id: string) => void;
  onCloseToRight: (id: string) => void;
  /** Sits right after the last tab (the new-tab button); the space past it drags the window. */
  trailing?: React.ReactNode;
}) {
  const [menuTab, setMenuTab] = React.useState<string | null>(null);
  const barShown = React.useRef(false);
  React.useEffect(() => {
    barShown.current = true;
  }, []);
  const menuTabInfo = tabs.find((t) => t.id === menuTab);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: DRAG_THRESHOLD } })
  );
  const [overlay, setOverlay] = React.useState<{ id: string; width: number; height: number } | null>(null);
  const barRef = React.useRef<HTMLDivElement | null>(null);
  // The bar's edges at drag start: a dragged tab stays between them.
  const barRectRef = React.useRef<DOMRect | null>(null);
  const keepInBar = React.useCallback<Modifier>(({ transform, activeNodeRect }) => {
    // Sideways only: the tab never follows the pointer up or down. Past
    // DETACH_DISTANCE vertically it tears off (see `trackPointer`).
    const bar = barRectRef.current;
    if (!bar || !activeNodeRect) return { ...transform, y: 0 };
    const minX = bar.left + 2 - activeNodeRect.left;
    const maxX = bar.right - 2 - activeNodeRect.right;
    return { ...transform, x: Math.min(maxX, Math.max(minX, transform.x)), y: 0 };
  }, []);
  const ids = tabs.map((t) => t.id);
  const overlayTab = overlay ? tabs.find((t) => t.id === overlay.id) : undefined;
  const overlayColor = useBrowserTabColor(overlayTab?.id);

  // The modifier zeroes the vertical offset dnd-kit reports, so follow the
  // pointer itself: past DETACH_DISTANCE up or down, the tab tears off.
  const dragRef = React.useRef<{ id: string; startY: number } | null>(null);
  const onTearOffRef = React.useRef(onTearOff);
  onTearOffRef.current = onTearOff;
  const canTearRef = React.useRef(false);
  canTearRef.current = ids.length > 1;
  const trackPointer = React.useCallback((e: PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !canTearRef.current) return;
    if (Math.abs(e.clientY - drag.startY) <= DETACH_DISTANCE) return;
    dragRef.current = null;
    window.removeEventListener("pointermove", trackPointer, true);
    cancelReorder();
    onTearOffRef.current(drag.id, { clientX: e.clientX, clientY: e.clientY });
  }, []);
  const stopTracking = React.useCallback(() => {
    dragRef.current = null;
    window.removeEventListener("pointermove", trackPointer, true);
  }, [trackPointer]);
  React.useEffect(() => stopTracking, [stopTracking]);

  const onDragStart = (e: DragStartEvent) => {
    barRectRef.current = barRef.current?.getBoundingClientRect() ?? null;
    dragRef.current = {
      id: String(e.active.id),
      startY: (e.activatorEvent as PointerEvent).clientY,
    };
    window.addEventListener("pointermove", trackPointer, true);
    // The ghost keeps the tab's size: measure the tab itself.
    const node = Array.from(
      barRef.current?.querySelectorAll<HTMLElement>("[data-tab-id]") ?? []
    ).find((el) => el.dataset.tabId === String(e.active.id));
    const rect = node?.getBoundingClientRect() ?? e.active.rect.current.initial;
    setOverlay({ id: String(e.active.id), width: rect?.width ?? 160, height: rect?.height ?? 28 });
  };
  const onDragEnd = (e: DragEndEvent) => {
    stopTracking();
    setOverlay(null);
    const id = String(e.active.id);
    const from = ids.indexOf(id);
    const to = e.over ? ids.indexOf(String(e.over.id)) : -1;
    if (from >= 0 && to >= 0 && from !== to) onReorder(arrayMove([...ids], from, to));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[keepInBar]}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        stopTracking();
        setOverlay(null);
      }}
    >
      <DndKitDragSession />
      <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
        <ContextMenu>
          <ContextMenuTrigger
            onContextMenuCapture={(e: React.MouseEvent) =>
              setMenuTab(
                (e.target as HTMLElement).closest<HTMLElement>("[data-tab-id]")?.dataset.tabId ?? null
              )
            }
            render={
              <div
                ref={barRef}
                role="tablist"
                data-slot="browser-tab-bar"
                hidden={hidden}
                className={cn(
                  "min-w-0 flex-1 items-stretch self-stretch",
                  hidden ? "hidden" : "flex"
                )}
              />
            }
          >
            {tabs.map((tab) => (
              <SortableTab
                key={tab.id}
                tab={tab}
                active={tab.id === activeId}
                single={tabs.length === 1}
                grow={barShown.current}
                onSelect={onSelect}
                onClose={onClose}
              />
            ))}
            {trailing}
          </ContextMenuTrigger>
          {menuTabInfo && (
            <ContextMenuContent className="min-w-48">
              <ContextMenuItem onClick={() => onReload(menuTabInfo.id)}>{_("Reload Tab")}</ContextMenuItem>
              <ContextMenuItem onClick={() => onDuplicate(menuTabInfo.id)}>{_("Duplicate Tab")}</ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => onPin(menuTabInfo.id, !menuTabInfo.pinned)}>
                {menuTabInfo.pinned ? _("Unpin Tab") : _("Pin Tab")}
              </ContextMenuItem>
              {tabs.length > 1 && (
                <ContextMenuItem onClick={() => onDetach(menuTabInfo.id)}>
                  {_("Move Tab to New Window")}
                </ContextMenuItem>
              )}
              <ContextMenuSeparator />
              <ContextMenuItem onClick={() => onClose(menuTabInfo.id)}>{_("Close Tab")}</ContextMenuItem>
              <ContextMenuItem
                disabled={!tabs.some((t) => t.id !== menuTabInfo.id && !t.pinned)}
                onClick={() => onCloseOthers(menuTabInfo.id)}
              >
                {_("Close Other Tabs")}
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!tabs.slice(tabs.findIndex((t) => t.id === menuTabInfo.id) + 1).some((t) => !t.pinned)}
                onClick={() => onCloseToRight(menuTabInfo.id)}
              >
                {_("Close Tabs to the Right")}
              </ContextMenuItem>
            </ContextMenuContent>
          )}
        </ContextMenu>
      </SortableContext>
      {typeof document !== "undefined" &&
        createPortal(
          <>
          {/* Pages are iframes/web views that swallow the pointer: cover them while dragging. */}
          {overlay && <div className="fixed inset-0 z-[9998] cursor-grabbing" />}
          {/* A moving tab stays flat: no shadow, fade or animation, it lands where it is dropped. */}
          <DragOverlay zIndex={9999} modifiers={[keepInBar]} dropAnimation={null}>
            {overlayTab && overlay ? (
              <div
                data-dnd-kit-overlay=""
                style={{
                  width: overlay.width,
                  height: overlay.height,
                  ...tabColorStyle(overlayTab.id === activeId ? overlayColor : null),
                }}
                className={cn(
                  tabClass(overlayTab.id === activeId, overlayTab.pinned),
                  // Same look as in the bar: its left hairline (the ghost is a first
                  // child, `not-first:` does not apply) and its bottom line stay.
                  ids.indexOf(overlayTab.id) > 0 && "border-l",
                  "max-w-none min-w-0 flex-none cursor-grabbing transition-none"
                )}
              >
                <TabContents tab={overlayTab} active={overlayTab.id === activeId} />
              </div>
            ) : null}
          </DragOverlay>
          </>,
          document.body
        )}
    </DndContext>
  );
}
