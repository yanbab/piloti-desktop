/** The tabs of Browser windows: open, select, reorder, detach, move, close and reopen. */
import { STARTUP_TIMEOUT_MS } from "@/core/apps/startup-notification";
import { readVfsStateJson, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { AppReuse } from "@domicile-desktop/sdk/desktop/browser";
import { APP_MODULES, demoAppModuleUrl, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { openAppModule } from "@/platform/shared/desktop-integration";
import { tiled } from "@/core/windows/tiling";
import { clampWindowBounds } from "@/core/windows/window-bounds";
import type { ExternalWindowMeta } from "./types";
import { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";
import { detachToFrame, moveToFrame, updateFrameStack, type FrameRoots } from "@/core/windows/layout/frames";
import { pinTab, reorderTabs, selectTab } from "@/core/windows/layout/stack";
import { surfacesOf } from "@/core/windows/layout/tree";
import { nextZ } from "./z-order";

export type LaunchApp = (
  appId: string,
  options?: { payload?: string; forceNew?: boolean; forceCsd?: boolean; inShell?: boolean },
) => void;

/** What the window manager lends this hook. Its refs and setters never change. */
export interface UseBrowserTabsHost {
  piloti: ReturnType<typeof usePiloti>;
  browserWindows: NonNullable<ReturnType<typeof usePiloti>["browser"]["windows"]>;
  compositor: boolean;
  screenWidth: number;
  screenHeight: number;
  closeWindow: (windowId: string) => void;
  launchAppRef: React.MutableRefObject<LaunchApp | null>;
  browserMetaRef: React.MutableRefObject<Record<string, ExternalWindowMeta>>;
  setBrowserMeta: React.Dispatch<React.SetStateAction<Record<string, ExternalWindowMeta>>>;
  frameRootsRef: React.MutableRefObject<FrameRoots>;
  setFrameRoots: React.Dispatch<React.SetStateAction<FrameRoots>>;
  setFocusedWindowId: React.Dispatch<React.SetStateAction<string | null>>;
  setMruIds: React.Dispatch<React.SetStateAction<string[]>>;
  pendingModuleTabsRef: React.MutableRefObject<Array<{ group: string; moduleId: string; until: number }>>;
  pendingRestoreTabsRef: React.MutableRefObject<Map<string, string[]>>;
  pendingTabGroupsRef: React.MutableRefObject<string[]>;
}

export function useBrowserTabs(host: UseBrowserTabsHost) {
  const {
    piloti,
    browserWindows,
    compositor,
    screenWidth,
    screenHeight,
    closeWindow,
    launchAppRef,
    browserMetaRef,
    setBrowserMeta,
    frameRootsRef,
    setFrameRoots,
    setFocusedWindowId,
    setMruIds,
    pendingModuleTabsRef,
    pendingRestoreTabsRef,
    pendingTabGroupsRef,
  } = host;

  const openBrowserTab = React.useCallback(
    (windowId: string, rawUrl?: string) => {
      if (!windowId.startsWith("browser:")) return;
      const url =
        normalizeWebUrl(rawUrl ?? "") ??
        (!compositor ? BROWSER_DEMO_HOME_URL : BROWSER_HOME_URL);
      pendingTabGroupsRef.current.push(windowId.slice("browser:".length));
      piloti.browser.open(url);
    },
    [piloti.browser, compositor, pendingTabGroupsRef]
  );

  const openModuleTab = React.useCallback(
    (windowId: string, moduleId: string) => {
      if (!windowId.startsWith("browser:")) return;
      if (!compositor) {
        const mod = APP_MODULES.find((m) => m.id === moduleId);
        if (!mod) return;
        pendingModuleTabsRef.current.push({
          group: windowId.slice("browser:".length),
          moduleId,
          until: Date.now() + STARTUP_TIMEOUT_MS,
        });
        piloti.browser.openApp(demoAppModuleUrl(moduleId), {
          id: mod.appId ?? mod.id,
          reuse: AppReuse.New,
        });
        return;
      }
      pendingModuleTabsRef.current.push({
        group: windowId.slice("browser:".length),
        moduleId,
        // A module starts as a process of its own: give it time.
        until: Date.now() + STARTUP_TIMEOUT_MS,
      });
      void openAppModule(piloti, moduleId)
        .catch(() => false)
        .then((opened) => {
          if (opened) return;
          // Not installed as a module (a shell built without its apps): it
          // can't be a tab, so it opens in the shell rather than not at all.
          pendingModuleTabsRef.current = pendingModuleTabsRef.current.filter(
            (p) => p.moduleId !== moduleId,
          );
          console.warn(`[Piloti] app module ${moduleId} is not installed: opening it in the shell`);
          launchAppRef.current?.(moduleId, { inShell: true });
        });
    },
    [piloti, compositor, launchAppRef, pendingModuleTabsRef]
  );

  // The other tabs of a restored Browser window open once it exists.
  React.useEffect(() => {
    const pending = pendingRestoreTabsRef.current;
    if (pending.size === 0) return;
    const live = new Set(browserWindows.map((bw) => bw.id));
    for (const [id, urls] of [...pending]) {
      if (!live.has(id)) continue;
      pending.delete(id);
      for (const url of urls) {
        const mod = resolveAppModuleByUrl(url);
        if (mod) openModuleTab(`browser:${id}`, mod.id);
        else openBrowserTab(`browser:${id}`, url);
      }
    }
  }, [browserWindows, openBrowserTab, openModuleTab, pendingRestoreTabsRef]);

  const selectBrowserTab = React.useCallback((windowId: string, tabId: string) => {
    const tab = `browser:${tabId}`;
    setFrameRoots((prev) => updateFrameStack(prev, windowId, tab, (stack) => selectTab(stack, tab)) ?? prev);
  }, [ setFrameRoots]);

  const reorderBrowserTabs = React.useCallback((windowId: string, tabIds: string[]) => {
    const tabs = tabIds.map((id) => `browser:${id}`);
    setFrameRoots((prev) => updateFrameStack(prev, windowId, tabs[0], (stack) => reorderTabs(stack, tabs)) ?? prev);
  }, [ setFrameRoots]);

  const pinBrowserTab = React.useCallback((windowId: string, tabId: string, pinned: boolean) => {
    const tab = `browser:${tabId}`;
    setFrameRoots((prev) => updateFrameStack(prev, windowId, tab, (stack) => pinTab(stack, tab, pinned)) ?? prev);
  }, [ setFrameRoots]);

  const detachBrowserTab = React.useCallback(
    (windowId: string, tabId: string, at?: { x: number; y: number }): string | undefined => {
      const group = windowId.slice("browser:".length);
      const meta = browserMetaRef.current[group];
      if (!meta) return undefined;
      const newKey = `${tabId}~${Date.now().toString(36)}`;
      const next = detachToFrame(frameRootsRef.current, windowId, `browser:${tabId}`, `browser:${newKey}`);
      if (!next) return undefined;
      frameRootsRef.current = next;
      setFrameRoots(next);
      const clamped = clampWindowBounds(
        at ?? { x: meta.position.x + 36, y: meta.position.y + 36 },
        meta.size,
        screenWidth,
        screenHeight,
        { minWidth: 420, minHeight: 300 }
      );
      setBrowserMeta((prev) => ({
        ...prev,
        [newKey]: {
          ...meta,
          position: clamped.position,
          size: clamped.size,
          minimized: false,
          maximized: false,
          fullscreen: false,
          tiled: null,
          zIndex: nextZ(),
        },
      }));
      setFocusedWindowId(`browser:${newKey}`);
      setMruIds((prev) => [`browser:${newKey}`, ...prev]);
      return `browser:${newKey}`;
    },
    [setBrowserMeta, screenWidth, screenHeight, browserMetaRef, frameRootsRef, setFocusedWindowId, setFrameRoots, setMruIds]
  );

  const moveBrowserTab = React.useCallback(
    (fromWindowId: string, tabId: string, toWindowId: string, index: number) => {
      if (!fromWindowId.startsWith("browser:") || !toWindowId.startsWith("browser:")) return;
      const from = fromWindowId.slice("browser:".length);
      const to = toWindowId.slice("browser:".length);
      const moved = moveToFrame(frameRootsRef.current, fromWindowId, toWindowId, `browser:${tabId}`, index);
      if (!moved) return;
      frameRootsRef.current = moved.roots;
      setFrameRoots(moved.roots);
      setBrowserMeta((prev) => {
        const target = prev[to];
        const next = { ...prev };
        if (moved.fromEmptied) delete next[from];
        if (target) next[to] = { ...target, minimized: false, zIndex: nextZ() };
        return next;
      });
      setFocusedWindowId(toWindowId);
      setMruIds((prev) => [toWindowId, ...prev.filter((id) => id !== toWindowId && !(moved.fromEmptied && id === fromWindowId))]);
    },
    [setBrowserMeta, frameRootsRef, setFocusedWindowId, setFrameRoots, setMruIds]
  );

  /** Pages closed as tabs, newest last, for "Reopen Closed Tab". */
  const closedTabsRef = React.useRef<string[] | null>(null);
  // Read on first use, so Ctrl+Shift+T also works after a restart.
  const closedTabs = React.useCallback(() => {
    if (!closedTabsRef.current) {
      const saved = readVfsStateJson<string[]>(VFS_STATE_PATHS.closedTabs);
      closedTabsRef.current = Array.isArray(saved) ? saved.filter((url) => typeof url === "string") : [];
    }
    return closedTabsRef.current;
  }, []);
  const saveClosedTabs = React.useCallback((urls: string[]) => {
    closedTabsRef.current = urls;
    writeVfsStateJson(VFS_STATE_PATHS.closedTabs, urls);
  }, []);
  const browserWindowsRef = React.useRef(browserWindows);
  browserWindowsRef.current = browserWindows;

  const reopenClosedBrowserTab = React.useCallback(
    (windowId: string): boolean => {
      const urls = closedTabs();
      const url = urls.at(-1);
      if (!url) return false;
      saveClosedTabs(urls.slice(0, -1));
      openBrowserTab(windowId, url);
      return true;
    },
    [closedTabs, openBrowserTab, saveClosedTabs]
  );

  const closeBrowserTab = React.useCallback(
    (windowId: string, tabId: string) => {
      const closedUrl = browserWindowsRef.current.find((bw) => bw.id === tabId)?.url;
      if (closedUrl) saveClosedTabs([...closedTabs().slice(-19), closedUrl]);
      const tabs = surfacesOf(frameRootsRef.current[windowId] ?? null);
      if (tabs.length <= 1) closeWindow(windowId);
      else piloti.browser.close(tabId);
    },
    [closeWindow, closedTabs, piloti.browser, saveClosedTabs, frameRootsRef]
  );

  return { closeBrowserTab, detachBrowserTab, moveBrowserTab, openBrowserTab, openModuleTab, pinBrowserTab, reopenClosedBrowserTab, reorderBrowserTabs, selectBrowserTab };
}
