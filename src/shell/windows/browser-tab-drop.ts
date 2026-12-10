import { createDropIndicator, insertionIndex, insertionOffset } from "@/ui/dnd/list-drop";

/**
 * Where a carried tab lands: the tab bar of another Browser window, or
 * its toolbar when it shows a single page (no bar yet). While the tab hovers
 * one, an accent line marks the slot it will take and the zone is tinted.
 */

/** A multi-tab window that takes tabs (set on its tabs container). */
export const TAB_DROP_ATTR = "data-tab-drop";
/** The appId of the window accepting tabs (so tabs only merge within the same app). */
export const TAB_APP_ATTR = "data-tab-app";

export interface TabDropTarget {
  /** The window's id, `browser:<group>`. */
  windowId: string;
  /** The slot among its tabs. */
  index: number;
  /** The zone to tint, in viewport coordinates. */
  zone: { left: number; top: number; width: number; height: number };
  /** The insertion line: x, and its top and height. */
  line: { x: number; top: number; height: number };
}

/**
 * The target under the pointer, topmost window first, skipping window
 * `exclude` (the one being carried).
 */
export function findTabDropTarget(
  x: number,
  y: number,
  exclude: string,
  appId?: string,
): TabDropTarget | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const frame = el.closest<HTMLElement>("[data-window-id]");
    if (!frame) continue;
    if (frame.dataset.windowId === exclude) continue;
    const host = frame.querySelector<HTMLElement>(`[${TAB_DROP_ATTR}]`);
    const windowId = host?.getAttribute(TAB_DROP_ATTR);
    // The first other window under the pointer decides: covered ones don't count.
    if (!host || !windowId) return null;
    if (appId && host.getAttribute(TAB_APP_ATTR) !== appId) return null;
    const bar = host.querySelector<HTMLElement>('[data-slot="browser-tab-bar"]:not([hidden])');
    const barRect = bar?.getBoundingClientRect();
    if (bar && barRect && barRect.height > 0) {
      // The bar, and a little above and below it.
      if (y < barRect.top - 14 || y > barRect.bottom + 14) return null;
      const tabs = Array.from(bar.querySelectorAll<HTMLElement>("[data-tab-id]")).map((t) => t.getBoundingClientRect());
      const pinned = bar.querySelectorAll("[data-tab-pinned]").length;
      const index = Math.max(pinned, insertionIndex(tabs, x));
      return {
        windowId,
        index,
        zone: { left: barRect.left, top: barRect.top, width: barRect.width, height: barRect.height },
        line: { x: insertionOffset(tabs, index, barRect.left + 4), top: barRect.top + 3, height: barRect.height - 6 },
      };
    }
    // One tab: its toolbar or window titlebar takes the tab, after the active view.
    const toolbar =
      host
        .querySelector<HTMLElement>('[data-active-tab] [data-slot="header-bar-start"]')
        ?.parentElement?.getBoundingClientRect() ??
      frame.querySelector<HTMLElement>('[data-slot="window-titlebar"]')?.getBoundingClientRect();
    if (!toolbar || y < toolbar.top || y > toolbar.bottom + 14) return null;
    return {
      windowId,
      index: 1,
      zone: { left: toolbar.left, top: toolbar.top, width: toolbar.width, height: toolbar.height },
      line: { x: toolbar.right - 6, top: toolbar.top + 6, height: toolbar.height - 12 },
    };
  }
  return null;
}

/** The tint and the line, drawn over everything while the tab hovers a target. */
export function createTabDropIndicator() {
  const indicator = createDropIndicator("browser-tab-drop");
  return {
    show(target: TabDropTarget | null) {
      indicator.show(
        target && {
          zone: target.zone,
          line: { left: Math.round(target.line.x - 1.5), top: target.line.top, width: 3, height: target.line.height },
        },
      );
    },
    remove: indicator.remove,
  };
}

/**
 * A window carried by its (only) tab: over another window's tab bar it shows
 * where it would land, and dropped there it joins that window's tabs.
 */
export function createTabDock(
  windowId: string,
  onJoin: (target: { windowId: string; index: number }) => void,
  appId?: string,
) {
  let indicator: ReturnType<typeof createTabDropIndicator> | null = null;
  return {
    pointer(at: { x: number; y: number } | null) {
      if (!at) {
        indicator?.remove();
        indicator = null;
        return;
      }
      indicator ??= createTabDropIndicator();
      indicator.show(findTabDropTarget(at.x, at.y, windowId, appId));
    },
    /** True when the window joined another's tabs. */
    drop(at: { x: number; y: number }): boolean {
      const target = findTabDropTarget(at.x, at.y, windowId, appId);
      if (!target) return false;
      onJoin({ windowId: target.windowId, index: target.index });
      return true;
    },
  };
}
