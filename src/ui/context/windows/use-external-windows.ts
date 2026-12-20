/** Domicile's browser and native windows: each new one gets its place; the gone ones are forgotten. */
import { getDockInset } from "@/core/windows/window-presentation";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { useWindows } from "@domicile-desktop/react/windows";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import { lookupSpatialWindowBounds } from "@/core/windows/spatial-window-bounds";
import { occupiedBy, placeNewWindow } from "@/core/windows/place-window";
import type { DesktopWindowInstance } from "@/core/windows/types";
import { mruRaise } from "@/core/windows/mru";
import { matchXdgEntryForWaylandWindow, resolveWaylandClientFrame } from "xdg-desktop-entry";
import { otherTabs, type SessionRestore, tabsStillOpen } from "@/core/windows/session-restore";
import { resolveWaylandOuterConstraints } from "@/core/windows/window-bounds";
import { type AppsContextValue } from "../AppsContext";
import { type SettingsContextValue } from "../SettingsContext";
import type { ExternalWindowMeta } from "./types";
import { syncFrames, updateFrameStack, type FrameRoots } from "@/core/windows/layout/frames";
import { selectTab } from "@/core/windows/layout/stack";
import { pruneBrowserRecord } from "./window-meta";
import { useWindowReadiness } from "./use-window-readiness";
import { nextZ } from "./z-order";

/** What the window manager lends this hook. Its refs and setters never change. */
export interface UseExternalWindowsHost {
  piloti: ReturnType<typeof usePiloti>;
  browserWindows: NonNullable<ReturnType<typeof usePiloti>["browser"]["windows"]>;
  waylandWindows: ReturnType<typeof useWindows>;
  settings: SettingsContextValue["settings"];
  updateSettings: SettingsContextValue["updateSettings"];
  screenWidth: number;
  screenHeight: number;
  clearLaunchOverlays: () => void;
  ensureWaylandIcons: AppsContextValue["ensureWaylandIcons"];
  markWindowUnready: ReturnType<typeof useWindowReadiness>["markWindowUnready"];
  installedXdgAppsRef: React.MutableRefObject<AppsContextValue["installedXdgApps"]>;
  windowDecorationModeRef: React.MutableRefObject<SettingsContextValue["settings"]["windowDecorationMode"]>;
  browserMetaRef: React.MutableRefObject<Record<string, ExternalWindowMeta>>;
  waylandMetaRef: React.MutableRefObject<Record<string, ExternalWindowMeta>>;
  setBrowserMeta: React.Dispatch<React.SetStateAction<Record<string, ExternalWindowMeta>>>;
  setWaylandMeta: React.Dispatch<React.SetStateAction<Record<string, ExternalWindowMeta>>>;
  frameRootsRef: React.MutableRefObject<FrameRoots>;
  setFrameRoots: React.Dispatch<React.SetStateAction<FrameRoots>>;
  setBrowserFavicons: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setBrowserTitles: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setFocusedWindowId: React.Dispatch<React.SetStateAction<string | null>>;
  setMruIds: React.Dispatch<React.SetStateAction<string[]>>;
  pendingBrowserAppRef: React.MutableRefObject<number>;
  pendingModuleTabsRef: React.MutableRefObject<Array<{ group: string; moduleId: string; until: number }>>;
  pendingRestoreTabsRef: React.MutableRefObject<Map<string, string[]>>;
  pendingSession: SessionRestore;
  pendingTabGroupsRef: React.MutableRefObject<string[]>;
  reopenTabsRef: React.MutableRefObject<string[] | null>;
  /** The windows on screen, which a new one avoids covering (`placeNewWindow`). */
  openWindowsRef: React.RefObject<readonly DesktopWindowInstance[]>;
}

export function useExternalWindows(host: UseExternalWindowsHost) {
  const {
    piloti,
    browserWindows,
    waylandWindows,
    settings,
    updateSettings,
    screenWidth,
    screenHeight,
    clearLaunchOverlays,
    ensureWaylandIcons,
    markWindowUnready,
    installedXdgAppsRef,
    windowDecorationModeRef,
    browserMetaRef,
    waylandMetaRef,
    setBrowserMeta,
    setWaylandMeta,
    frameRootsRef,
    setFrameRoots,
    setBrowserFavicons,
    setBrowserTitles,
    setFocusedWindowId,
    setMruIds,
    pendingBrowserAppRef,
    pendingModuleTabsRef,
    pendingRestoreTabsRef,
    pendingSession,
    pendingTabGroupsRef,
    reopenTabsRef,
    openWindowsRef,
  } = host;

  // Sync Domicile `<webview>` browser windows
  const knownBrowserIdsRef = React.useRef<Set<string>>(new Set());

  React.useLayoutEffect(() => {
    const activeIds = new Set(browserWindows.map((bw) => bw.id));
    const newEntries = new Map<string, ExternalWindowMeta>();
    let newlyFocused: {
      id: string;
      workspace: number;
      pinned: boolean;
    } | null = null;

    const prevGroups = frameRootsRef.current;
    const tabAdds: Array<[group: string, tab: string]> = [];

    const stillOpen = tabsStillOpen(
      pendingSession.all(),
      browserWindows.filter((w) => !knownBrowserIdsRef.current.has(w.id)),
    );
    for (const bw of browserWindows) {
      if (!knownBrowserIdsRef.current.has(bw.id)) {
        const main = stillOpen.get(bw.id);
        if (main) {
          tabAdds.push([`browser:${main}`, `browser:${bw.id}`]);
          continue;
        }
        // A page asked for as a tab joins its window instead of opening one.
        const appModule = resolveAppModuleByUrl(bw.url);
        const isModule = Boolean(appModule);
        if (appModule) {
          const now = Date.now();
          pendingModuleTabsRef.current = pendingModuleTabsRef.current.filter((p) => p.until > now);
          const wanted = pendingModuleTabsRef.current.findIndex((p) => p.moduleId === appModule.id);
          const group = wanted >= 0 ? pendingModuleTabsRef.current[wanted]!.group : undefined;
          if (group !== undefined) {
            pendingModuleTabsRef.current.splice(wanted, 1);
            if (activeIds.has(group) || prevGroups[`browser:${group}`]) {
              tabAdds.push([`browser:${group}`, `browser:${bw.id}`]);
              continue;
            }
          }
        }
        if (!bw.isApp && !isModule && pendingTabGroupsRef.current.length > 0) {
          const group = pendingTabGroupsRef.current.shift()!;
          if (activeIds.has(group) || prevGroups[`browser:${group}`]) {
            tabAdds.push([`browser:${group}`, `browser:${bw.id}`]);
            continue;
          }
        }
        // Hidden until the page says it has drawn (`ready` of a module, or the
        // view's load); this timeout is only the fallback for a page that never does.
        markWindowUnready(`browser:${bw.id}`, 2500);
        const restored = bw.url ? pendingSession.takePage(bw.url) : undefined;
        const remembered = lookupSpatialWindowBounds(settings.savedWindowBounds, {
          appId: bw.appId || "webview",
          browserUrl: bw.url,
        });
        const size = {
          width:
            appModule?.size?.width ??
            (bw.width > 200 ? bw.width : Math.min(720, Math.max(520, screenWidth - 220))),
          height:
            appModule?.size?.height ??
            (bw.height > 150 ? bw.height : Math.min(520, Math.max(380, screenHeight - 180))),
        };
        const siblings: Array<{ x: number; y: number }> = [];
        for (const prevBw of browserWindows) {
          if (prevBw.id === bw.id) continue;
          if ((prevBw.appId || prevBw.url) !== (bw.appId || bw.url)) continue;
          const existing = newEntries.get(prevBw.id) ?? browserMetaRef.current[prevBw.id];
          if (existing && !existing.minimized) siblings.push(existing.position);
        }
        const placement = placeNewWindow({
          screen: { width: screenWidth, height: screenHeight },
          restored,
          remembered,
          size,
          siblings,
          occupied: occupiedBy(openWindowsRef.current, settings.activeWorkspace),
          bottomInset: getDockInset(screenHeight),
          limits: {
            minWidth: appModule?.size?.width ?? 420,
            minHeight: appModule?.size?.height ?? 300,
          },
          workspaces: { active: settings.activeWorkspace, count: settings.workspaceCount },
        });
        const restoredAsBrowser = restored?.payload === "browser";
        if (restoredAsBrowser && restored?.tabs && restored.tabs.length > 1) {
          // The window's own page is the active tab; the others follow it.
          const others = otherTabs(restored);
          for (const [tab, main] of stillOpen) {
            const at = main === bw.id ? others.indexOf(browserWindows.find((w) => w.id === tab)?.url ?? "") : -1;
            if (at >= 0) others.splice(at, 1);
          }
          if (others.length > 0) pendingRestoreTabsRef.current.set(bw.id, others);
        }
        const browserApp =
          !bw.isApp && !isModule && (restoredAsBrowser || pendingBrowserAppRef.current > 0);
        if (browserApp && !restoredAsBrowser) {
          pendingBrowserAppRef.current -= 1;
          if (reopenTabsRef.current) {
            pendingRestoreTabsRef.current.set(bw.id, reopenTabsRef.current);
            reopenTabsRef.current = null;
          }
        }
        newEntries.set(bw.id, { ...placement, browserApp, zIndex: nextZ() });
        newlyFocused = {
          id: `browser:${bw.id}`,
          workspace: placement.workspace,
          pinned: Boolean(placement.pinned),
        };
      }
    }
    knownBrowserIdsRef.current = activeIds;

    // Drop closed tabs; a closed active tab hands over to its neighbour.
    const synced = syncFrames(
      prevGroups,
      (id) => !id.startsWith("browser:") || activeIds.has(id.slice("browser:".length)),
      tabAdds,
    );
    let nextGroups = synced.roots;
    // The last tab added shows: back to the one that did before the reload.
    for (const id of new Set(stillOpen.values())) {
      const main = `browser:${id}`;
      nextGroups = updateFrameStack(nextGroups, main, main, (stack) => selectTab(stack, main)) ?? nextGroups;
    }
    if (synced.changed) {
      frameRootsRef.current = nextGroups;
      setFrameRoots(nextGroups);
    }

    setBrowserFavicons((prev) => pruneBrowserRecord(prev, activeIds));
    setBrowserTitles((prev) => pruneBrowserRecord(prev, activeIds));

    setBrowserMeta((prev) => {
      let changed = false;
      const next: Record<string, ExternalWindowMeta> = {};
      for (const [id, meta] of Object.entries(prev)) {
        if (activeIds.has(id) || nextGroups[`browser:${id}`]) next[id] = meta;
        else changed = true;
      }
      for (const [id, entry] of newEntries) {
        if (!next[id]) {
          next[id] = entry;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    if (newlyFocused) {
      const target = newlyFocused;
      clearLaunchOverlays();
      if (!target.pinned && target.workspace !== settings.activeWorkspace) {
        updateSettings({ activeWorkspace: target.workspace });
      }
      setFocusedWindowId(target.id);
      setMruIds((prev) => mruRaise(prev, target.id));
      piloti.windows.focusShell();
    }
  }, [
    openWindowsRef,
    browserWindows,
    clearLaunchOverlays,
    piloti.windows,
    markWindowUnready,
    setBrowserMeta,
    screenHeight,
    screenWidth,
    settings.activeWorkspace,
    settings.savedWindowBounds,
    settings.workspaceCount,
    updateSettings, browserMetaRef, frameRootsRef, pendingBrowserAppRef, pendingModuleTabsRef, pendingRestoreTabsRef, pendingSession, pendingTabGroupsRef, reopenTabsRef, setBrowserFavicons, setBrowserTitles, setFocusedWindowId, setFrameRoots, setMruIds]);

  // Sync new Wayland windows and restore remembered geometry per desktopId
  const knownWaylandIdsRef = React.useRef<Set<string>>(new Set());

  React.useLayoutEffect(() => {
    const toplevels = waylandWindows.filter((w) => w.parent === undefined);
    const idsToResolve: string[] = [];
    const currentIds = new Set(toplevels.map((w) => w.appId));
    const newEntries = new Map<string, ExternalWindowMeta>();
    let newlyMapped: {
      appId: string;
      workspace: number;
      pinned: boolean;
    } | null = null;

    for (const w of toplevels) {
      if (w.desktopId) idsToResolve.push(w.desktopId);
      if (!knownWaylandIdsRef.current.has(w.appId)) {
        const shortId = w.desktopId.replace(/\.desktop$/i, "");
        const restored = pendingSession.take(w.desktopId, shortId);
        const remembered = w.dialog
          ? undefined
          : lookupSpatialWindowBounds(settings.savedWindowBounds, {
              appId: shortId || w.appId,
              desktopId: w.desktopId,
              shortId,
            });
        const xdgMatch = matchXdgEntryForWaylandWindow(
          installedXdgAppsRef.current,
          w.desktopId
        );
        const decoMode = windowDecorationModeRef.current;
        const isCsdWindow =
          decoMode === "csd" ||
          (decoMode === "auto" &&
            resolveWaylandClientFrame(w, xdgMatch));
        const constraints = resolveWaylandOuterConstraints(w, isCsdWindow, {
          width: 640,
          height: 440,
        });
        const parentMeta = w.transientFor
          ? (newEntries.get(w.transientFor) ?? waylandMetaRef.current[w.transientFor])
          : undefined;
        const siblings: Array<{ x: number; y: number }> = [];
        for (const prevW of toplevels) {
          if (prevW.appId === w.appId) continue;
          if ((prevW.desktopId || prevW.appId) !== (w.desktopId || w.appId)) continue;
          const existing = newEntries.get(prevW.appId) ?? waylandMetaRef.current[prevW.appId];
          if (existing && !existing.minimized) siblings.push(existing.position);
        }
        // New windows open a few pixels under the top bar and above the dock.
        const dockInset = getDockInset(screenHeight);
        const placement = placeNewWindow({
          screen: { width: screenWidth, height: screenHeight },
          restored,
          remembered,
          size: constraints.defaultSize,
          siblings,
          occupied: occupiedBy(openWindowsRef.current, settings.activeWorkspace),
          parent: parentMeta,
          bottomInset: dockInset + 8,
          limits: {
            topMargin: 8,
            bottomInset: dockInset + 8,
            minWidth: constraints.minSize.width,
            minHeight: constraints.minSize.height,
            maxWidth: constraints.maxWidth,
            maxHeight: constraints.maxHeight,
          },
          workspaces: { active: settings.activeWorkspace, count: settings.workspaceCount },
        });

        newEntries.set(w.appId, { ...placement, zIndex: nextZ() });
        newlyMapped = {
          appId: w.appId,
          workspace: placement.workspace,
          pinned: Boolean(placement.pinned),
        };
      }
    }
    knownWaylandIdsRef.current = currentIds;

    setWaylandMeta((prev) => {
      let changed = false;
      const next: Record<string, ExternalWindowMeta> = {};
      for (const [id, meta] of Object.entries(prev)) {
        if (currentIds.has(id)) next[id] = meta;
        else changed = true;
      }
      for (const [id, entry] of newEntries) {
        if (!next[id]) {
          next[id] = entry;
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    if (idsToResolve.length > 0) {
      ensureWaylandIcons(idsToResolve);
    }

    if (newlyMapped) {
      const target = newlyMapped;
      const wid = `wayland:${target.appId}`;
      clearLaunchOverlays();
      if (!target.pinned && target.workspace !== settings.activeWorkspace) {
        updateSettings({ activeWorkspace: target.workspace });
      }
      setFocusedWindowId(wid);
      setMruIds((prev) => mruRaise(prev, wid));
      const frame = requestAnimationFrame(() => {
        piloti.windows.focus(target.appId);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [
    openWindowsRef,
    clearLaunchOverlays,
    piloti.windows,
    ensureWaylandIcons,
    setWaylandMeta,
    screenHeight,
    screenWidth,
    settings.activeWorkspace,
    settings.savedWindowBounds,
    settings.workspaceCount,
    updateSettings,
    waylandWindows, installedXdgAppsRef, pendingSession, setFocusedWindowId, setMruIds, waylandMetaRef, windowDecorationModeRef]);
}
