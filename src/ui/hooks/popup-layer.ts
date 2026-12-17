/**
 * The popup layer holds one surface at a time: a menu, context menu or other
 * transient popup. Opening one closes whatever was open, so a single event
 * (a right-click handled at two levels, a shortcut…) can never leave two
 * menus on screen.
 *
 * Surfaces opened from inside another surface (a submenu, a select inside a
 * menu) are nested: they live inside their parent's popup and do not replace
 * it. Wrappers mark that with `PopupSurfaceScope` around their content.
 */

import * as React from "react";

interface Holder {
  token: symbol;
  close: () => void;
}

let current: Holder | null = null;
const layerListeners = new Set<(open: boolean) => void>();
const notifyLayer = () => layerListeners.forEach((l) => l(current !== null));

let switchTimer = 0;

/** Registers an open surface, closing the previous one. Returns a release. */
export function openPopupSurface(close: () => void): () => void {
  const previous = current;
  const token = Symbol("popup-surface");
  current = { token, close };
  if (previous) {
    if (typeof document !== "undefined") {
      document.documentElement.dataset.popupSwitching = "true";
      window.clearTimeout(switchTimer);
      switchTimer = window.setTimeout(() => {
        delete document.documentElement.dataset.popupSwitching;
      }, 50);
    }
    previous.close();
  }
  notifyLayer();
  return () => {
    if (current?.token !== token) return;
    current = null;
    notifyLayer();
  };
}

/** Hears whether a surface holds the popup layer, on each change. Returns stop. */
export function watchPopupLayer(listener: (open: boolean) => void): () => void {
  layerListeners.add(listener);
  return () => void layerListeners.delete(listener);
}

/**
 * Closes the surface on the layer, if any: a menu opened in another document
 * (an app module, the shell) takes the screen's one place.
 */
export function closePopupSurface(): void {
  const previous = current;
  if (!previous) return;
  current = null;
  previous.close();
  notifyLayer();
}

/** Whether a surface currently holds the popup layer (for tests/diagnostics). */
export function hasOpenPopupSurface(): boolean {
  return current !== null;
}

const NestedContext = React.createContext(false);

/** Wrap a surface's content so surfaces opened inside it count as nested. */
export function PopupSurfaceScope({ children }: { children: React.ReactNode }) {
  return React.createElement(NestedContext.Provider, { value: true }, children);
}

/**
 * Keeps a surface on the popup layer while `open` is true. `close` must close
 * it; it is called when another top-level surface opens.
 */
export function usePopupSurface(open: boolean, close: () => void): void {
  const nested = React.useContext(NestedContext);
  const closeRef = React.useRef(close);
  closeRef.current = close;
  React.useEffect(() => {
    if (!open || nested) return;
    return openPopupSurface(() => closeRef.current());
  }, [open, nested]);
}

/**
 * Marks a surface whose presses never dismiss the open popup, such as the
 * on-screen keyboard: typing into the Launcher must not close it.
 */
export const KEEPS_POPUPS_ATTRIBUTE = "data-keeps-popups";

/** Whether Base UI's close `details` come from a press on such a surface. */
function isPressOnKeepingSurface(details: unknown): details is { cancel?: () => void } {
  if (!details || typeof details !== "object") return false;
  const event = (details as { event?: Event }).event;
  const target = event?.target;
  return target instanceof Element && target.closest(`[${KEEPS_POPUPS_ATTRIBUTE}]`) !== null;
}

/** The app that had the keyboard can still take it back this long after a menu opened. */
const EARLY_FOCUS_OUT_MS = 400;

/** Whether Base UI closes because the focus left, not for a press or a key. */
function isFocusOut(details: unknown): details is { reason: string; cancel?: () => void } {
  return typeof details === "object" && details !== null && (details as { reason?: unknown }).reason === "focus-out";
}

/**
 * Open state for a menu root that may be controlled or not, registered on the
 * popup layer. Returns the props to pass to the Base UI root.
 */
export function usePopupSurfaceState<Details>(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean, details: Details) => void;
  /** Its `onOpenChange` hears an early loss of focus too (the calendar takes it back). */
  hearsEarlyFocusOut?: boolean;
}): { open: boolean; onOpenChange: (open: boolean, details: Details) => void } {
  const { open: openProp, defaultOpen, onOpenChange, hearsEarlyFocusOut = false } = props;
  const [inner, setInner] = React.useState(defaultOpen ?? false);
  const open = openProp ?? inner;
  const openedAt = React.useRef(0);
  const handleOpenChange = React.useCallback(
    (next: boolean, details: Details) => {
      if (next) openedAt.current = performance.now();
      else if (!hearsEarlyFocusOut && isFocusOut(details) && performance.now() - openedAt.current < EARLY_FOCUS_OUT_MS) {
        details.cancel?.();
        return;
      }
      if (!next && isPressOnKeepingSurface(details)) {
        details.cancel?.();
        return;
      }
      if (openProp === undefined) setInner(next);
      onOpenChange?.(next, details);
    },
    [hearsEarlyFocusOut, onOpenChange, openProp]
  );
  usePopupSurface(open, () => handleOpenChange(false, undefined as Details));
  return { open, onOpenChange: handleOpenChange };
}

/** Base UI's own backdrop, and the one of hand-made menus. */
const BACKDROP = "[data-base-ui-inert], [data-popup-backdrop]";

/**
 * Menus and context menus put an invisible backdrop over the page, which
 * swallows the press that dismisses them: a window could not be dragged while
 * one was open. A press over a window's drag region closes the open surface
 * and is handed on to what is under the backdrop, so the drag starts at once.
 * Elsewhere the first click still only dismisses.
 */
export function installPopupPressThrough(
  dragRegion: string,
  keepOut: string
): () => void {
  const onPointerDown = (event: PointerEvent) => {
    if (!current || !event.isTrusted || event.button !== 0) return;
    const target = event.target;
    if (!(target instanceof Element) || !target.matches(BACKDROP)) return;

    const backdrops = [...document.querySelectorAll<HTMLElement>(BACKDROP)];
    const previous = backdrops.map((b) => b.style.pointerEvents);
    backdrops.forEach((b) => (b.style.pointerEvents = "none"));
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const grabs = under?.closest(dragRegion) && !under.closest(keepOut);
    if (under && grabs) {
      event.preventDefault();
      event.stopImmediatePropagation();
      current.close();
      under.dispatchEvent(new PointerEvent("pointerdown", event));
    }
    backdrops.forEach((b, i) => (b.style.pointerEvents = previous[i] ?? ""));
  };
  window.addEventListener("pointerdown", onPointerDown, true);
  return () => window.removeEventListener("pointerdown", onPointerDown, true);
}
