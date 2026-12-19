/** Where the Launcher is and how big: dragged, resized, kept on screen and remembered. */
import * as React from "react";
import { computeLauncherListRoom, computeLauncherOffset, computeResizedListHeight, DEFAULT_LIST_HEIGHT, normalizeSavedListHeight, normalizeSavedOffset, parseTranslateOffset } from "@/shell/launcher/launcher-layout";
import { FLOATING_EDGE_MARGIN } from "@/core/windows/floating-window";
import { settleSurface } from "@/ui/fx/drag-feedback";
import { startPointerDrag } from "@/ui/dnd/pointer-drag";
import { readLauncherState, writeLauncherStatePatch } from "@/shell/launcher/launcher-state";

/** Height of the menu bar above the floating area. */
const MENU_BAR_HEIGHT = 30;
const MIN_WIDTH = 312;

export function useLauncherFrame({
  listRef,
  launcherOpen,
  setLauncherOpen,
}: {
  listRef: React.RefObject<HTMLDivElement | null>;
  launcherOpen: boolean;
  setLauncherOpen: (open: boolean) => void;
}) {
  const [listHeight, setListHeight] = React.useState<number>(() =>
    normalizeSavedListHeight(readLauncherState().height),
  );

  const [width, setWidth] = React.useState<number>(() =>
    Math.max(MIN_WIDTH, readLauncherState().width ?? MIN_WIDTH),
  );
  const [popupOffset, setPopupOffset] = React.useState<{ x: number; y: number }>(() =>
    normalizeSavedOffset(readLauncherState().offset),
  );
  const searchHeaderRef = React.useRef<HTMLDivElement | null>(null);
  const popupOffsetRef = React.useRef(popupOffset);
  popupOffsetRef.current = popupOffset;

  // The launcher is a floating window: free to move, snapping to the screen
  // edges, resisting past them, and settling back inside on release.
  const placePopupOffset = React.useCallback(
    (
      popup: HTMLElement,
      desiredX: number,
      desiredY: number,
      phase: "drag" | "settle" | "clamp"
    ) => {
      // Resting rectangle = current rectangle minus the current offset. Never
      // toggle `translate` to measure it: with a transition running, that
      // animates the launcher back to its resting spot and out again.
      const current = popup.getBoundingClientRect();
      const { x: tx, y: ty } = parseTranslateOffset(getComputedStyle(popup).translate || "");
      const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" ? window.innerHeight : 800;
      return computeLauncherOffset({
        baseRect: {
          left: current.left - tx,
          top: current.top - ty,
          width: current.width,
          height: current.height,
        },
        desiredX,
        desiredY,
        viewportWidth: vw,
        viewportHeight: vh,
        menuBarHeight: MENU_BAR_HEIGHT,
        phase,
      });
    },
    []
  );

  React.useLayoutEffect(() => {
    if (!launcherOpen) return;
    const popup = searchHeaderRef.current?.closest<HTMLElement>(
      '[data-slot="dropdown-menu-content"]'
    );
    if (!popup) return;

    const applyOffset = (placed: { x: number; y: number }) => {
      popup.style.translate =
        placed.x || placed.y ? `${placed.x}px ${placed.y}px` : "";
      if (
        placed.x !== popupOffsetRef.current.x ||
        placed.y !== popupOffsetRef.current.y
      ) {
        setPopupOffset(placed);
      }
    };

    const settleInBounds = () => {
      const cur = popupOffsetRef.current;
      if (cur.x === 0 && cur.y === 0) {
        popup.style.translate = "";
        return;
      }
      const placed = placePopupOffset(popup, cur.x, cur.y, "clamp");
      applyOffset(placed);
    };

    if (popupOffset.x === 0 && popupOffset.y === 0) {
      popup.style.translate = "";
    } else {
      popup.style.translate = `${popupOffset.x}px ${popupOffset.y}px`;
    }

    const frame = requestAnimationFrame(settleInBounds);
    window.addEventListener("resize", settleInBounds);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => settleInBounds())
        : null;
    observer?.observe(popup);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", settleInBounds);
      observer?.disconnect();
    };
  }, [placePopupOffset, launcherOpen, listHeight, popupOffset.x, popupOffset.y]);

  React.useLayoutEffect(() => {
    const popup = searchHeaderRef.current?.closest<HTMLElement>('[data-slot="dropdown-menu-content"]');
    if (popup) popup.style.width = `${Math.min(width, window.innerWidth - 16)}px`;
  }, [width, launcherOpen]);

  // Any press elsewhere closes it, also one the menu never hears (a floating
  // video, a window's surface).
  React.useEffect(() => {
    if (!launcherOpen) return;
    const onPress = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-menu="launcher"], [data-launcher-toggle], [data-menubar-nav="launcher"]')) return;
      setLauncherOpen(false);
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [launcherOpen, setLauncherOpen]);

  const handleHeaderDragPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0) return;
    const popup = searchHeaderRef.current?.closest<HTMLElement>(
      '[data-slot="dropdown-menu-content"]'
    );
    if (!popup) return;

    const baseOffset = popupOffsetRef.current;
    let latest = baseOffset;
    const showOffset = () => {
      popup.style.translate =
        latest.x || latest.y ? `${latest.x}px ${latest.y}px` : "";
    };

    startPointerDrag(e, {
      clearSelection: false,
      onMove: (_ev, { dx, dy }) => {
        latest = placePopupOffset(popup, baseOffset.x + dx, baseOffset.y + dy, "drag");
        showOffset();
      },
      onEnd: (ev, { moved }) => {
        if (!moved) {
          if (ev.target instanceof HTMLInputElement) {
            ev.target.focus();
          }
          return;
        }
        latest = placePopupOffset(popup, latest.x, latest.y, "settle");
        settleSurface(popup, "translate", showOffset);
        setPopupOffset(latest);
        writeLauncherStatePatch({ offset: latest });
      },
    });
  };

  // Room for the list on the whole screen: a saved height that no longer fits
  // (smaller screen) is cut to it. Not from where the launcher is: dropped low,
  // it would shrink, then move again to its new edge.
  const [listRoom, setListRoom] = React.useState<number>(Infinity);
  React.useLayoutEffect(() => {
    if (!launcherOpen) return;
    const measure = () => {
      const list = listRef.current;
      const popup = searchHeaderRef.current?.closest<HTMLElement>('[data-slot="dropdown-menu-content"]');
      if (!list || !popup) return;
      const aboveList = popup.offsetHeight - list.offsetHeight;
      setListRoom(computeLauncherListRoom(MENU_BAR_HEIGHT + FLOATING_EDGE_MARGIN + aboveList, window.innerHeight));
    };
    measure();
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [launcherOpen, listRef]);
  /** Pulled by its foot, it grows down to the screen's edge. */
  const roomBelow = () =>
    computeLauncherListRoom(listRef.current?.getBoundingClientRect().top ?? 0, window.innerHeight);
  const shownListHeight = Math.min(listHeight, listRoom);

  /** A side or corner pulled: `side` -1 is the left, 1 the right. The popup hangs by its right edge. */
  const handleSidePointerDown = (side: -1 | 1, corner: boolean) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startWidth = width;
    const startOffset = popupOffsetRef.current;
    const startHeight = listRef.current?.offsetHeight ?? shownListHeight;
    const maxHeight = roomBelow();
    const next = (dx: number) => {
      const w = Math.round(Math.min(window.innerWidth - 16, Math.max(MIN_WIDTH, startWidth + side * dx)));
      return { w, offset: { x: startOffset.x + (side > 0 ? w - startWidth : 0), y: startOffset.y } };
    };
    startPointerDrag(e, {
      threshold: 0,
      onMove: (_ev, { dx, dy }) => {
        const { w, offset } = next(dx);
        setWidth(w);
        setPopupOffset(offset);
        if (corner) setListHeight(computeResizedListHeight(startHeight, dy, maxHeight));
      },
      onEnd: (_ev, { dx, dy, moved }) => {
        if (!moved) return;
        const { w, offset } = next(dx);
        writeLauncherStatePatch({
          width: w,
          offset,
          ...(corner ? { height: computeResizedListHeight(startHeight, dy, maxHeight) } : {}),
        });
      },
    });
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Start from what is on screen: a short result list is below the saved
    // height, and growing from the saved one would not follow the pointer.
    const startHeight = Math.min(
      shownListHeight,
      listRef.current?.offsetHeight ?? shownListHeight
    );
    const maxAllowed = roomBelow();
    const heightFor = (dy: number) =>
      computeResizedListHeight(startHeight, dy, maxAllowed);

    startPointerDrag(e, {
      threshold: 0,
      onMove: (_ev, { dy }) => setListHeight(heightFor(dy)),
      onEnd: (_ev, { dy, moved }) => {
        if (moved) writeLauncherStatePatch({ height: heightFor(dy) });
      },
    });
  };

  /** Back to the default size and place. */
  const resetFrame = () => {
    setListHeight(DEFAULT_LIST_HEIGHT);
    setPopupOffset({ x: 0, y: 0 });
    setWidth(MIN_WIDTH);
    writeLauncherStatePatch({ height: DEFAULT_LIST_HEIGHT, width: MIN_WIDTH, offset: { x: 0, y: 0 } });
  };

  return { searchHeaderRef, shownListHeight, handleHeaderDragPointerDown, handleSidePointerDown, handleResizePointerDown, resetFrame };
}
