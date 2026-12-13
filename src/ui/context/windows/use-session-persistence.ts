import * as React from "react";
import type { SessionRestore } from "@/core/windows/session-restore";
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
  pendingSession,
}: {
  combinedWindows: readonly DesktopWindowInstance[];
  primaryMonitorName: string;
  restoreWindowsOnLogin: boolean;
  sessionHydratedRef: React.RefObject<boolean>;
  pendingSession: SessionRestore;
}) {
  const saveRef = React.useRef(() => {});
  saveRef.current = () => {
    if (!sessionHydratedRef.current || !restoreWindowsOnLogin) return;
    const open = combinedWindows.map((w) =>
      serializeWindowToXdgSession(
        // Browser windows come back as Browser windows, not web apps, with their tabs.
        w.browserWindowId && w.appId === "browser"
          ? {
              ...w,
              payload: "browser",
              tabs: w.browserTabs?.filter((t) => !t.isApp).map((t) => ({ url: t.url })),
            }
          : w,
        primaryMonitorName,
      ),
    );
    saveXdgSession([...open, ...pendingSession.awaited()]);
  };

  React.useEffect(() => {
    if (!sessionHydratedRef.current) return;
    if (!restoreWindowsOnLogin) {
      clearXdgSession();
      return;
    }
    const timer = setTimeout(() => saveRef.current(), 150);
    return () => clearTimeout(timer);
  }, [combinedWindows, primaryMonitorName, restoreWindowsOnLogin, sessionHydratedRef]);

  React.useEffect(() => {
    const flush = () => saveRef.current();
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);
}
