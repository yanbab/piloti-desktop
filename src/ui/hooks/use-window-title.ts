import * as React from "react";
import { setWindowTitle } from "@/core/windows/window-titles";
import { postToShell } from "@/platform/shared/app-bridge";

/** The shell window an app is drawn in; unset in app modules and frames. */
export const WindowIdContext = React.createContext<string | undefined>(undefined);

/**
 * Names the app's window after what it shows; `null` is the app's own name.
 * Works in the shell, in an app module (its document title) and in a demo frame.
 */
export function useWindowTitle(title: string | null): void {
  const windowId = React.useContext(WindowIdContext);
  const appName = React.useRef(typeof document === "undefined" ? "" : document.title);

  React.useEffect(() => {
    if (windowId) {
      setWindowTitle(windowId, title ?? undefined);
      return () => setWindowTitle(windowId, undefined);
    }
    if (typeof window === "undefined") return;
    if (window.parent !== window) {
      postToShell({ type: "piloti:set-title", windowId: "", title: title ?? "" });
    } else if (window.location.protocol === "domicile:" && window.location.hostname.startsWith("app-")) {
      document.title = title ?? appName.current;
    }
  }, [windowId, title]);
}
