import * as React from "react";
import type { DesktopWindowInstance } from "@/ui/context/windows/types";

import { createSelectorStore } from "@/ui/context/windows/window-manager-store";

const ALT_TAB_SHOW_DELAY_MS = 150;

/** `open`: an Alt+Tab press is under way; `visible`: the switcher is drawn. */
export interface AltTabState {
  open: boolean;
  visible: boolean;
  index: number;
}

// A quick tap switches at once and never shows the switcher (ALT_TAB_SHOW_DELAY_MS).
function createAltTabStore() {
  let state: AltTabState = { open: false, visible: false, index: 0 };
  const store = createSelectorStore(() => state);
  return {
    ...store,
    set(next: AltTabState) {
      if (next.open === state.open && next.visible === state.visible && next.index === state.index) return;
      state = next;
      store.notify();
    },
  };
}

export function useAltTab({
  combinedWindows,
  mruIds,
  focusShell,
  focusWindow,
}: {
  combinedWindows: readonly DesktopWindowInstance[];
  mruIds: readonly string[];
  focusShell: () => void;
  focusWindow: (windowId: string, below?: readonly string[]) => void;
}) {
  const [store] = React.useState(createAltTabStore);
  const altTabTimerRef = React.useRef<number | null>(null);

  const clearAltTabTimer = React.useCallback(() => {
    if (altTabTimerRef.current !== null) {
      window.clearTimeout(altTabTimerRef.current);
      altTabTimerRef.current = null;
    }
  }, []);
  React.useEffect(() => clearAltTabTimer, [clearAltTabTimer]);

  const resetAltTab = React.useCallback(() => {
    clearAltTabTimer();
    const state = store.get();
    if (state.open) store.set({ ...state, open: false, visible: false });
  }, [clearAltTabTimer, store]);

  const setAltTabIndex = React.useCallback(
    (index: number) => store.set({ ...store.get(), index }),
    [store],
  );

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

  // One entry per app: the most recent window stands for its siblings.
  const altTabWindows = React.useMemo(() => {
    const seen = new Set<string>();
    return mruWindows.filter((w) => {
      if (seen.has(w.appId)) return false;
      seen.add(w.appId);
      return true;
    });
  }, [mruWindows]);

  // Read at call time, so the actions below keep their identity.
  const listsRef = React.useRef({ mruWindows, altTabWindows });
  listsRef.current = { mruWindows, altTabWindows };

  const showAltTab = React.useCallback(() => {
    clearAltTabTimer();
    focusShell();
    const state = store.get();
    if (state.open && !state.visible) store.set({ ...state, visible: true });
  }, [clearAltTabTimer, focusShell, store]);

  // Menu / button entry: show the switcher right away.
  const openAltTab = React.useCallback(() => {
    const count = listsRef.current.altTabWindows.length;
    if (count === 0) return;
    focusShell();
    clearAltTabTimer();
    store.set({ open: true, visible: true, index: count > 1 ? 1 : 0 });
  }, [clearAltTabTimer, focusShell, store]);

  // Keyboard entry: the first press only arms a short timer.
  const cycleAltTab = React.useCallback(
    (delta: number) => {
      const count = listsRef.current.altTabWindows.length;
      if (count === 0) return;
      if (!store.get().open) {
        altTabTimerRef.current = window.setTimeout(showAltTab, ALT_TAB_SHOW_DELAY_MS);
        store.set({ open: true, visible: false, index: count > 1 ? 1 : 0 });
        return;
      }
      // A second press means the user is browsing: show it now.
      clearAltTabTimer();
      focusShell();
      const state = store.get();
      store.set({ ...state, visible: true, index: (state.index + delta + count) % count });
    },
    [clearAltTabTimer, focusShell, showAltTab, store],
  );

  const commitAltTab = React.useCallback(
    (explicitWindowId?: string) => {
      const { mruWindows, altTabWindows } = listsRef.current;
      const targetId = explicitWindowId ?? altTabWindows[store.get().index]?.id;
      const target = mruWindows.find((w) => w.id === targetId);
      resetAltTab();
      if (!targetId) return;
      // The app's other windows come up with it, oldest first, in the same update.
      const siblings = target
        ? mruWindows.filter((w) => w.appId === target.appId && w.id !== targetId).map((w) => w.id)
        : [];
      focusWindow(targetId, siblings.reverse());
    },
    [focusWindow, resetAltTab, store],
  );

  // Alt+` (or Alt+Shift+`): cycles through the focused app's windows.
  const cycleAppWindows = React.useCallback((direction: 1 | -1 = 1) => {
    const [current, ...rest] = listsRef.current.mruWindows;
    if (!current) return;
    const siblings = rest.filter((w) => w.appId === current.appId);
    const target = direction === -1 ? siblings[0] : siblings.at(-1);
    if (!target) return;
    resetAltTab();
    focusWindow(target.id);
  }, [focusWindow, resetAltTab]);

  const closeAltTab = resetAltTab;

  return {
    altTabStore: store,
    setAltTabIndex,
    mruWindows,
    altTabWindows,
    openAltTab,
    cycleAltTab,
    cycleAppWindows,
    commitAltTab,
    closeAltTab,
    resetAltTab,
  };
}

