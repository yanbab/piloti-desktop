import * as React from "react";
import type { Piloti } from "@/platform/shared/piloti";
import { GRABBED_CHORDS, isGrabbedChord } from "@/core/windows/global-shortcut-list";
import { emitShellEvent } from "@/core/windows/shell-events";
import { beginLauncherTypeahead, cancelLauncherTypeahead } from "./launcher-typeahead";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

export interface UseGlobalShortcutsParams {
  piloti: Piloti;
  locked: boolean;
  lockSession: () => void;
  overviewOpen: boolean;
  setOverviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toggleOverview: () => void;
  launcherOpen: boolean;
  setLauncherOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setControlPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  altTabStore: { get: () => { open: boolean } };
  cycleAltTab: (dir: 1 | -1) => void;
  cycleAppWindows: (direction?: 1 | -1) => void;
  commitAltTab: () => void;
  closeAltTab: () => void;
  switchWorkspace: (delta: -1 | 1) => void;
  switchToWorkspace: (workspace: number) => void;
  moveWindowByWorkspaceDelta: (delta: -1 | 1) => void;
  takeScreenshot: () => Promise<void>;
  focusedWindowId: string | null;
  launchApp: (
    appId: string,
    options?: { payload?: string; forceNew?: boolean; forceCsd?: boolean },
  ) => void;
  closeWindow: (id: string) => void;
  reopenClosedBrowserTab: (windowId: string) => boolean;
  reopenLastClosedWindow: () => boolean;
  toggleMinimizeWindow: (id: string) => void;
  toggleMaximizeWindow: (id: string) => void;
  toggleFullscreenWindow: (id: string) => void;
  tileWindow: (id: string, side: "left" | "right") => void;
}

export function useGlobalShortcuts({
  piloti,
  locked,
  lockSession,
  overviewOpen,
  setOverviewOpen,
  toggleOverview,
  launcherOpen,
  setLauncherOpen,
  setControlPanelOpen,
  altTabStore,
  cycleAltTab,
  cycleAppWindows,
  commitAltTab,
  closeAltTab,
  switchWorkspace,
  switchToWorkspace,
  moveWindowByWorkspaceDelta,
  takeScreenshot,
  focusedWindowId,
  launchApp,
  closeWindow,
  reopenClosedBrowserTab,
  reopenLastClosedWindow,
  toggleMinimizeWindow,
  toggleMaximizeWindow,
  toggleFullscreenWindow,
  tileWindow,
}: UseGlobalShortcutsParams) {
  const { compositor } = useCapabilities();
  // Grab once per lock state: the listener effect below re-runs on every focus
  // change and every Alt+Tab step, and each re-run used to ungrab and grab ~30
  // chords again (one IPC call each).
  React.useEffect(() => {
    if (locked) return;
    for (const c of GRABBED_CHORDS) {
      try {
        piloti.keyboard.grab(c);
      } catch {
        // ignore invalid keysym warnings in fake host
      }
    }
    return () => {
      for (const c of GRABBED_CHORDS) {
        try {
          piloti.keyboard.ungrab(c);
        } catch {
          // ignore
        }
      }
    };
  }, [locked, piloti]);

  // Shortcut listeners
  React.useEffect(() => {
    if (locked) return;
    const unlisten = piloti.keyboard.on("shortcut", ({ chord }) => {
      if (chord === "Meta+Shift+k" || chord === "Meta+Shift+K") {
        piloti.windows.focusShell();
        emitShellEvent("piloti:open-command-hud");
      } else if (chord === "Meta+l" || chord === "Meta+L") {
        lockSession();
      } else if (chord === "Meta") {
        piloti.windows.focusShell();
        if (launcherOpen) cancelLauncherTypeahead();
        else beginLauncherTypeahead();
        setLauncherOpen((v) => !v);
      } else if (chord === "Alt+Tab") {
        piloti.windows.focusShell();
        cycleAltTab(1);
      } else if (chord === "Alt+Shift+Tab") {
        piloti.windows.focusShell();
        cycleAltTab(-1);
      } else if (chord === "Alt+grave") {
        cycleAppWindows(1);
      } else if (chord === "Alt+Shift+grave") {
        cycleAppWindows(-1);
      } else if (chord === "Alt+Shift+T" || chord === "Alt+Shift+t") {
        reopenLastClosedWindow();
      } else if (chord === "Alt+F4" || chord === "Alt+w") {
        if (focusedWindowId) closeWindow(focusedWindowId);
      } else if (chord === "Alt+m") {
        if (focusedWindowId) toggleMinimizeWindow(focusedWindowId);
      } else if (chord === "Alt+f") {
        if (focusedWindowId) toggleMaximizeWindow(focusedWindowId);
      } else if (chord === "Meta+Alt+Left") {
        if (focusedWindowId) tileWindow(focusedWindowId, "left");
      } else if (chord === "Meta+Alt+Right") {
        if (focusedWindowId) tileWindow(focusedWindowId, "right");
      } else if (chord === "F11") {
        if (focusedWindowId) toggleFullscreenWindow(focusedWindowId);
      } else if (chord === "Meta+Return") {
        launchApp("terminal", { forceNew: true });
      } else if (chord === "Meta+Shift+Left") {
        moveWindowByWorkspaceDelta(-1);
      } else if (chord === "Meta+Shift+Right") {
        moveWindowByWorkspaceDelta(1);
      } else if (chord === "Meta+Left") {
        switchWorkspace(-1);
      } else if (chord === "Meta+Right") {
        switchWorkspace(1);
      } else if (chord === "Meta+Up" || chord === "Meta+Down" || chord === "F3") {
        toggleOverview();
      } else if (chord === "Print") {
        void takeScreenshot();
      } else {
        const wsMatch = /^Meta\+([1-9])$/.exec(chord);
        if (wsMatch) switchToWorkspace(Number(wsMatch[1]));
      }
    });
    const unlistenRelease = piloti.keyboard.on(
      "shortcutrelease",
      ({ chord, altKey }) => {
        if ((chord === "Alt+Tab" || chord === "Alt+Shift+Tab") && !altKey) {
          commitAltTab();
        }
      },
    );
    const unlistenMods = piloti.keyboard.on("modifierschange", () => {
      if (
        altTabStore.get().open &&
        piloti.keyboard.modifiers &&
        !piloti.keyboard.modifiers.alt
      ) {
        commitAltTab();
      }
    });
    return () => {
      unlisten();
      unlistenRelease();
      unlistenMods();
    };
  }, [
    altTabStore,
    closeWindow,
    commitAltTab,
    cycleAltTab,
    cycleAppWindows,
    focusedWindowId,
    launchApp,
    launcherOpen,
    lockSession,
    locked,
    moveWindowByWorkspaceDelta,
    piloti,
    reopenLastClosedWindow,
    setLauncherOpen,
    switchToWorkspace,
    switchWorkspace,
    takeScreenshot,
    tileWindow,
    toggleFullscreenWindow,
    toggleMaximizeWindow,
    toggleMinimizeWindow,
    toggleOverview,
  ]);

  // DOM keyboard shortcuts (Browser Dev Mode & shell-focused windows)
  React.useEffect(() => {
    if (locked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (overviewOpen && e.key === "Escape") {
        e.preventDefault();
        setOverviewOpen(false);
        return;
      }
      // The page hears a grabbed chord too when the shell has the keyboard (a
      // shell window, the desktop): the listener above already ran it.
      if (compositor && isGrabbedChord(e)) {
        e.preventDefault();
        return;
      }
      if (
        (e.key === "F3" && !e.altKey && !e.ctrlKey && !e.metaKey) ||
        (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown"))
      ) {
        e.preventDefault();
        toggleOverview();
        return;
      }
      if (!compositor && e.altKey && e.code === "Space") {
        e.preventDefault();
        setOverviewOpen(false);
        setLauncherOpen((v) => !v);
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        e.shiftKey &&
        e.key.toLowerCase() === "k"
      ) {
        // Shift+Cmd+K: Help ▸ search menus (application HUD).
        e.preventDefault();
        setOverviewOpen(false);
        emitShellEvent("piloti:open-command-hud");
        return;
      }
      if (!compositor && e.altKey && e.key === "Tab") {
        e.preventDefault();
        setOverviewOpen(false);
        cycleAltTab(e.shiftKey ? -1 : 1);
        return;
      }
      if (!compositor && e.altKey && e.code === "Backquote") {
        e.preventDefault();
        cycleAppWindows(e.shiftKey ? -1 : 1);
        return;
      }
      if (altTabStore.get().open) {
        if (e.key === "ArrowRight" || (!compositor && e.key === "Tab")) {
          e.preventDefault();
          cycleAltTab(e.shiftKey ? -1 : 1);
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          cycleAltTab(-1);
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          commitAltTab();
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          closeAltTab();
          return;
        }
      }
      if (e.metaKey && !e.altKey && !e.ctrlKey) {
        if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          moveWindowByWorkspaceDelta(e.key === "ArrowLeft" ? -1 : 1);
          return;
        }
        if (!e.shiftKey) {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            switchWorkspace(-1);
            return;
          }
          if (e.key === "ArrowRight") {
            e.preventDefault();
            switchWorkspace(1);
            return;
          }
          if (e.key.toLowerCase() === "l") {
            e.preventDefault();
            lockSession();
            return;
          }
          if (e.key === "Enter") {
            e.preventDefault();
            launchApp("terminal", { forceNew: true });
            return;
          }
          if (/^[1-9]$/.test(e.key)) {
            e.preventDefault();
            switchToWorkspace(Number(e.key));
            return;
          }
        }
      }
      if (
        !e.defaultPrevented &&
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "t"
      ) {
        if (focusedWindowId?.startsWith("browser:") && reopenClosedBrowserTab(focusedWindowId)) {
          e.preventDefault();
          return;
        }
        if (reopenLastClosedWindow()) {
          e.preventDefault();
          return;
        }
      }
      if (e.altKey && e.key === ",") {
        e.preventDefault();
        launchApp("settings");
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setControlPanelOpen((v) => !v);
        return;
      }
      if (
        (e.key === "F11" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) &&
        focusedWindowId
      ) {
        e.preventDefault();
        toggleFullscreenWindow(focusedWindowId);
        return;
      }
      if (
        ((e.altKey && !e.ctrlKey && !e.metaKey && e.key === "F4") ||
          (e.altKey && e.key.toLowerCase() === "w")) &&
        focusedWindowId
      ) {
        e.preventDefault();
        closeWindow(focusedWindowId);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "m" && focusedWindowId) {
        e.preventDefault();
        toggleMinimizeWindow(focusedWindowId);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === "f" && focusedWindowId) {
        e.preventDefault();
        toggleMaximizeWindow(focusedWindowId);
        return;
      }
      if (e.metaKey && e.altKey && e.key === "ArrowLeft" && focusedWindowId) {
        e.preventDefault();
        tileWindow(focusedWindowId, "left");
        return;
      }
      if (e.metaKey && e.altKey && e.key === "ArrowRight" && focusedWindowId) {
        e.preventDefault();
        tileWindow(focusedWindowId, "right");
        return;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (altTabStore.get().open && e.key === "Alt") {
        commitAltTab();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(
      "domicile-guest-keydown",
      onKeyDown as EventListener,
    );
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(
        "domicile-guest-keydown",
        onKeyDown as EventListener,
      );
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    altTabStore,
    closeAltTab,
    closeWindow,
    commitAltTab,
    cycleAltTab,
    cycleAppWindows,
    focusedWindowId,
    compositor,
    launchApp,
    lockSession,
    locked,
    moveWindowByWorkspaceDelta,
    reopenClosedBrowserTab,
    reopenLastClosedWindow,
    overviewOpen,
    setControlPanelOpen,
    setLauncherOpen,
    setOverviewOpen,
    switchToWorkspace,
    switchWorkspace,
    tileWindow,
    toggleFullscreenWindow,
    toggleMaximizeWindow,
    toggleMinimizeWindow,
    toggleOverview,
  ]);
}
