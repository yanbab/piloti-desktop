import * as React from "react";
import type { DesktopWindowInstance } from "@/ui/context/windows/types";

const ALT_TAB_SHOW_DELAY_MS = 150;

export function useAltTab({
  combinedWindows,
  mruIds,
  focusShell,
  focusWindow,
}: {
  combinedWindows: readonly DesktopWindowInstance[];
  mruIds: readonly string[];
  focusShell: () => void;
  focusWindow: (windowId: string) => void;
}) {
  // `open`: an Alt+Tab press is under way; `visible`: the switcher is drawn.
  // A quick tap switches at once and never shows it (ALT_TAB_SHOW_DELAY_MS).
  const [altTabState, setAltTabState] = React.useState<{
    open: boolean;
    visible: boolean;
    index: number;
  }>({ open: false, visible: false, index: 0 });
  const altTabOpen = altTabState.open;
  const altTabVisible = altTabState.visible;
  const altTabIndex = altTabState.index;
  const altTabTimerRef = React.useRef<number | null>(null);
  const altTabOpenRef = React.useRef(false);
  altTabOpenRef.current = altTabOpen;

  const clearAltTabTimer = React.useCallback(() => {
    if (altTabTimerRef.current !== null) {
      window.clearTimeout(altTabTimerRef.current);
      altTabTimerRef.current = null;
    }
  }, []);
  React.useEffect(() => clearAltTabTimer, [clearAltTabTimer]);

  const resetAltTab = React.useCallback(() => {
    clearAltTabTimer();
    setAltTabState((prev) =>
      prev.open ? { ...prev, open: false, visible: false } : prev,
    );
  }, [clearAltTabTimer]);

  const setAltTabIndex = React.useCallback<
    React.Dispatch<React.SetStateAction<number>>
  >((value) => {
    setAltTabState((prev) => ({
      ...prev,
      index: typeof value === "function" ? value(prev.index) : value,
    }));
  }, []);

  const mruWindows = React.useMemo(() => {
    const map = new Map(combinedWindows.map((w) => [w.id, w]));
    const ordered: DesktopWindowInstance[] = [];
    for (const id of mruIds) {
      const win = map.get(id);
      if (win) {
        ordered.push(win);
        map.delete(id);
      }
    }
    for (const win of map.values()) {
      ordered.push(win);
    }
    return ordered;
  }, [combinedWindows, mruIds]);

  const showAltTab = React.useCallback(() => {
    clearAltTabTimer();
    focusShell();
    setAltTabState((prev) =>
      prev.open && !prev.visible ? { ...prev, visible: true } : prev,
    );
  }, [clearAltTabTimer, focusShell]);

  // Menu / button entry: show the switcher right away.
  const openAltTab = React.useCallback(() => {
    if (mruWindows.length === 0) return;
    focusShell();
    clearAltTabTimer();
    setAltTabState({
      open: true,
      visible: true,
      index: mruWindows.length > 1 ? 1 : 0,
    });
  }, [clearAltTabTimer, focusShell, mruWindows.length]);

  // Keyboard entry: the first press only arms a short timer.
  const cycleAltTab = React.useCallback(
    (delta: number) => {
      if (mruWindows.length === 0) return;
      if (!altTabOpenRef.current) {
        altTabOpenRef.current = true;
        altTabTimerRef.current = window.setTimeout(
          showAltTab,
          ALT_TAB_SHOW_DELAY_MS,
        );
        setAltTabState({
          open: true,
          visible: false,
          index: mruWindows.length > 1 ? 1 : 0,
        });
        return;
      }
      // A second press means the user is browsing: show it now.
      showAltTab();
      setAltTabState((prev) => ({
        ...prev,
        index: (prev.index + delta + mruWindows.length) % mruWindows.length,
      }));
    },
    [mruWindows.length, showAltTab],
  );

  const commitAltTab = React.useCallback(
    (explicitWindowId?: string) => {
      const targetId = explicitWindowId ?? mruWindows[altTabIndex]?.id;
      clearAltTabTimer();
      setAltTabState((prev) =>
        prev.open ? { ...prev, open: false, visible: false } : prev,
      );
      if (targetId) {
        focusWindow(targetId);
      }
    },
    [altTabIndex, clearAltTabTimer, focusWindow, mruWindows],
  );

  const closeAltTab = resetAltTab;

  return {
    altTabOpen,
    altTabVisible,
    altTabIndex,
    setAltTabIndex,
    mruWindows,
    openAltTab,
    cycleAltTab,
    commitAltTab,
    closeAltTab,
    resetAltTab,
  };
}

