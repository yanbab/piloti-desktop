import * as React from "react";
import type { WindowMenuAction } from "@/core/menubar/shell-items";
import { emitShellEvent } from "@/core/windows/shell-events";
import { useWindowActions } from "@/ui/context/DesktopStateContext";

/** Does what the Window menu says to the window `windowId`. */
export function useWindowMenuAction(windowId: string | null | undefined): (action: WindowMenuAction) => void {
  const { toggleMinimizeWindow, toggleMaximizeWindow, tileWindow } = useWindowActions();
  return React.useCallback(
    (action) => {
      if (!windowId) return;
      if (action === "minimize") toggleMinimizeWindow(windowId);
      else if (action === "maximize") toggleMaximizeWindow(windowId);
      else if (action === "tile-left") tileWindow(windowId, "left");
      else if (action === "tile-right") tileWindow(windowId, "right");
      else emitShellEvent("piloti:request-animated-close", { windowId });
    },
    [windowId, toggleMinimizeWindow, toggleMaximizeWindow, tileWindow],
  );
}
