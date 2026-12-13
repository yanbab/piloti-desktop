import * as React from "react";
import { WEBVIEW_GUEST_FOCUS_EVENT } from "@domicile-desktop/sdk/webview-element";
import { usePiloti } from "@/platform/shared/piloti";
import { dismissOpenPopups } from "@/shell/windows/dismiss-popups";
import { watchPopupLayer } from "@/ui/hooks/popup-layer";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

/** How late the view of an app can say that it took the keyboard. */
const LATE_GUEST_FOCUS_MS = 400;

/**
 * A menu opened with a click while an app has the keyboard: its keys (Alt for
 * the alternate items, arrows, typing) would go to the app. The shell takes the
 * keyboard while a menu is open, then gives it back to the focused window.
 */
export function useKeyboardLoan(focusedWindowId: string | null | undefined): void {
  const piloti = usePiloti();
  const { compositor } = useCapabilities();
  const focusedIdRef = React.useRef<string | null>(null);
  focusedIdRef.current = focusedWindowId ?? null;

  React.useEffect(() => {
    if (!compositor) return;
    let lent: string | undefined;
    // What last had the keyboard in a window: a field, or a page. Pressing a
    // menu's title takes it before the menu opens.
    let field: HTMLElement | undefined;
    const onFocusIn = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && target.closest("[data-window-id]")) field = target;
    };
    document.addEventListener("focusin", onFocusIn, true);
    let giveBack: ReturnType<typeof setTimeout> | undefined;
    // A click in an app's window gives it the keyboard, but its press never
    // reaches the shell: close the menu then.
    let stopWatching: (() => void) | undefined;
    // A module's or web page's view only says that it took the focus. It says so
    // late: just after a menu opened, that is the click before the menu's.
    let openedAt = 0;
    const onGuestFocus = (event: Event) => {
      if (performance.now() - openedAt > LATE_GUEST_FOCUS_MS) return dismissOpenPopups();
      const { target } = event;
      if (!(target instanceof HTMLElement)) return;
      // Focusing its window again would close the Launcher and the control panel.
      const id = target.closest("[data-window-id]")?.getAttribute("data-window-id");
      if (id && id === focusedIdRef.current) event.stopPropagation();
      // Still focused, a click in it would say nothing.
      if (target === document.activeElement) target.blur();
    };
    const stop = () => {
      document.removeEventListener(WEBVIEW_GUEST_FOCUS_EVENT, onGuestFocus, true);
      stopWatching?.();
      stopWatching = undefined;
    };
    const unwatch = watchPopupLayer((open) => {
      stop();
      clearTimeout(giveBack);
      if (open) {
        openedAt = performance.now();
        // Already focused, a click in it would say nothing.
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.tagName === "WEBVIEW") active.blur();
        document.addEventListener(WEBVIEW_GUEST_FOCUS_EVENT, onGuestFocus, true);
        let shellHasIt = false;
        stopWatching = piloti.windows.on("change", () => {
          if (piloti.windows.focused === undefined) shellHasIt = true;
          else if (shellHasIt) dismissOpenPopups();
        });
        const focused = piloti.windows.focused;
        if (focused === undefined) return;
        lent = focused;
        piloti.windows.focusShell();
        return;
      }
      // Once the menu has put the focus back on its title, or another menu has
      // opened; unless its action moved to another window or field.
      giveBack = setTimeout(() => {
        const id = field?.closest("[data-window-id]")?.getAttribute("data-window-id");
        if (!field || !id || id !== focusedIdRef.current) return;
        const now = document.activeElement;
        if (!now?.closest("[data-window-id], [role=dialog], input, textarea")) field.focus({ preventScroll: true });
      }, 100);
      const owner = lent;
      lent = undefined;
      // Unless the menu's action moved the keyboard elsewhere.
      if (owner && piloti.windows.focused === undefined) piloti.windows.focus(owner);
    });
    return () => {
      stop();
      clearTimeout(giveBack);
      document.removeEventListener("focusin", onFocusIn, true);
      unwatch();
    };
  }, [compositor, piloti.windows]);
}
