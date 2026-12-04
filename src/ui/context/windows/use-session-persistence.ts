import * as React from "react";
import {
  clearXdgSession,
  saveXdgSession,
  serializeWindowToXdgSession,
} from "@/core/xdg/xdg-session-management";
import type { DesktopWindowInstance } from "@/ui/context/windows/types";

/** Persists open windows across reloads via `xdg-session-management-v1` (debounced + beforeunload). */
export function useSessionPersistence({
  combinedWindows,
  primaryMonitorName,
  restoreWindowsOnLogin,
  sessionHydratedRef,
}: {
  combinedWindows: readonly DesktopWindowInstance[];
  primaryMonitorName: string;
  restoreWindowsOnLogin: boolean;
  sessionHydratedRef: React.RefObject<boolean>;
}) {
  const sessionSaveRef = React.useRef({
    combinedWindows,
    primaryMonitorName,
    restoreWindowsOnLogin,
  });
  sessionSaveRef.current = {
    combinedWindows,
    primaryMonitorName,
    restoreWindowsOnLogin,
  };

  React.useEffect(() => {
    const serializeCurrentSession = () => {
      const cur = sessionSaveRef.current;
      return cur.combinedWindows.map((w) =>
        serializeWindowToXdgSession(
          // Browser windows come back as Browser windows, not web apps, with their tabs.
          w.browserWindowId && w.appId === "browser"
            ? {
                ...w,
                payload: "browser",
                tabs: w.browserTabs?.filter((t) => !t.isApp).map((t) => ({ url: t.url })),
              }
            : w,
          cur.primaryMonitorName,
        ),
      );
    };

    if (!sessionHydratedRef.current) return;
    if (!restoreWindowsOnLogin) {
      clearXdgSession();
      return;
    }
    const timer = setTimeout(() => {
      if (sessionSaveRef.current.restoreWindowsOnLogin) {
        saveXdgSession(serializeCurrentSession());
      }
    }, 150);
    return () => {
      clearTimeout(timer);
    };
  }, [combinedWindows, primaryMonitorName, restoreWindowsOnLogin, sessionHydratedRef]);

  React.useEffect(() => {
    const flush = () => {
      const cur = sessionSaveRef.current;
      if (sessionHydratedRef.current && cur.restoreWindowsOnLogin) {
        saveXdgSession(
          cur.combinedWindows.map((w) =>
            serializeWindowToXdgSession(
              w.browserWindowId && w.appId === "browser"
                ? {
                    ...w,
                    payload: "browser",
                    tabs: w.browserTabs?.filter((t) => !t.isApp).map((t) => ({ url: t.url })),
                  }
                : w,
              cur.primaryMonitorName,
            ),
          ),
        );
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
    };
  }, [sessionHydratedRef]);
}

