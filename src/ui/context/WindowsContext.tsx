import { killAppProcesses, launchDesktopCommand } from "@/platform/shared/system-commands";
import { nextShellWindowNumber } from "./windows/shell-window-id";
import * as React from "react";
import { useDisplays } from "@domicile-desktop/react/displays";
import { usePiloti } from "@/platform/shared/piloti";
import { useWatch } from "@domicile-desktop/react/use-watch";
import { useFocusedWindow, useWindows } from "@domicile-desktop/react/windows";
import { type WindowRequest } from "@domicile-desktop/sdk/window-state";
import { APP_CATALOG } from "@/core/data/catalog";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import { useSpareModule } from "@/ui/context/windows/use-spare-module";
import { restoreModuleWindows } from "@/ui/context/windows/restore-modules";
import { DOCUMENT_SCOPED_APP_IDS } from "@/core/windows/spatial-window-bounds";
import { tellModulesMoved } from "@/platform/shared/desktop-integration";
import { getRunIn } from "@/core/windows/run-mode";
import { closedWindow, type ClosedWindow } from "@/core/windows/closed-windows";
import { focusAfterChange, focusOnWorkspace, rootSurface } from "@/core/windows/focus";
import { mruForget, mruRaise } from "@/core/windows/mru";
import { rememberBounds } from "@/core/windows/remember-bounds";
import type { WindowPlacement } from "@/core/windows/types";
import { moveToWorkspace, removeWorkspace as planWorkspaceRemoval, workspaceAt } from "@/core/windows/workspaces";
import { canResize, createUntiledSizes, tiled, toggledFullscreen, toggledMaximize, linkedResize, tiledNeighbor } from "@/core/windows/tiling";
import { allowedChange, changedGeometry, createGeometryLog } from "@/core/windows/geometry";
import { matchXdgEntryForWaylandWindow } from "xdg-desktop-entry";
import { useAltTab } from "@/ui/context/windows/use-alt-tab";
import { useSessionPersistence } from "@/ui/context/windows/use-session-persistence";
import { createSessionRestore } from "@/core/windows/session-restore";
import { clearXdgSession, loadXdgSession } from "@/core/xdg/xdg-session-management";
import { clampWindowBounds, clampWorkspace } from "@/core/windows/window-bounds";
import { subscribeRenames } from "@/platform/shared/renames";
import { demoFiles } from "@/core/ports/demo-files";
import { pathAfterRename } from "@/core/ports/vfs";
import { isImageVfsFile } from "@/core/files/vfs-media";
import { type AppsContextValue } from "./AppsContext";
import { type SettingsContextValue } from "./SettingsContext";
import { type SystemBackendsContextValue } from "./SystemBackendsContext";
import { useGlobalAppMenu } from "./windows/useGlobalAppMenu";
import { useModuleChannel } from "./windows/use-module-channel";
import { useNativeItemDrop } from "@/ui/dnd/native-items";
import { useAppMemory } from "./windows/use-app-memory";
import { useGlobalShortcuts } from "./windows/useGlobalShortcuts";
import { useDragEscape } from "@/ui/dnd/use-drag-escape";
import { getEngine } from "@/core/ports/engine";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import type { DesktopWindowInstance, WindowsContextValue, WindowActionsValue, ExternalWindowMeta } from "./windows/types";
import { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";
import { placementOf, scopedSetter, syncShellMeta, useScopedMeta, type FrameMeta } from "./windows/frame-meta";
import { rootOf, type FrameRoots } from "@/core/windows/layout/frames";
import { surfacesOf } from "@/core/windows/layout/tree";
import { patchExternalMeta, upsertBrowserRecord } from "./windows/window-meta";
import { resolvePopupWindows, resolveSyncedParentFrames } from "@/core/windows/popups";
import { combineWindows } from "./windows/combine-windows";
import { getWindowTitle, getWindowTitlesVersion, subscribeWindowTitles } from "@/core/windows/window-titles";
import { useWindowReadiness } from "./windows/use-window-readiness";
import { useStartupNotifications } from "./windows/use-startup-notifications";
import { useDockRefs } from "./windows/use-dock-refs";
import { nextZ } from "./windows/z-order";
import { shareWindows } from "@/core/windows/share-windows";
import { useExternalWindows } from "./windows/use-external-windows";
import { useWaylandClient } from "./windows/use-wayland-client";
import { useBrowserTabs } from "./windows/use-browser-tabs";
import { useLaunching } from "./windows/use-launching";
import type { LaunchApp } from "./windows/use-browser-tabs";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";

export type { DesktopWindowInstance, BrowserTab, ResolvedPopupWindow, WindowsContextValue, WindowActionsValue } from "./windows/types";
export { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";

// One array while there is nothing, so memos and effects keep still.
const NO_BROWSER_WINDOWS: NonNullable<ReturnType<typeof usePiloti>["browser"]["windows"]> = [];

export const WindowsContext = React.createContext<WindowsContextValue | null>(null);
export const WindowActionsContext =
  React.createContext<WindowActionsValue | null>(null);

export function useWindowsValue(
  settingsCtx: SettingsContextValue,
  backendsCtx: SystemBackendsContextValue,
  appsCtx: AppsContextValue
): WindowsContextValue {
  const piloti = usePiloti();
  const displays = useDisplays();
  const waylandWindows = useWindows();
  const waylandFocused = useFocusedWindow();
  const { settings, updateSettings } = settingsCtx;
  const { systemServices, realFilesystem, compositor } = useCapabilities();
  const browserWindows = useSpareModule(
    piloti,
    useWatch(piloti.browser, "change", () => piloti.browser.windows) ?? NO_BROWSER_WINDOWS,
    systemServices,
  );
  const { takeScreenshot } = backendsCtx;
  const {
    installedXdgApps,
    getAppIconUrl,
    ensureWaylandIcons,
    launchXdgEntry,
  } = appsCtx;

  const primaryDisplay = displays?.[0];
  const primaryMonitorName = primaryDisplay?.name ?? "primary";
  const screenWidth =
    primaryDisplay?.width ??
    (typeof window !== "undefined" ? window.innerWidth : 1440);
  const screenHeight =
    primaryDisplay?.height ??
    (typeof window !== "undefined" ? window.innerHeight : 900);

  const [pendingSession] = React.useState(() => createSessionRestore());
  const sessionHydratedRef = React.useRef(false);
  /** Tabs of a restored Browser window still to open, by its first tab's id. */
  const pendingRestoreTabsRef = React.useRef<Map<string, string[]>>(new Map());
  /** Tabs of a reopened Browser window, for the next Browser window to appear. */
  const reopenTabsRef = React.useRef<string[] | null>(null);
  const clientWindowRequestListenersRef = React.useRef(
    new Set<(req: WindowRequest) => void>()
  );
  const subscribeClientWindowRequest = React.useCallback(
    (listener: (req: WindowRequest) => void) => {
      clientWindowRequestListenersRef.current.add(listener);
      return () => {
        clientWindowRequestListenersRef.current.delete(listener);
      };
    },
    []
  );

  const pendingWebTitlesRef = React.useRef<Map<string, string>>(new Map());
  const [launcherOpen, setLauncherOpen] = React.useState(false);

  React.useEffect(() => {
    const onOpenLauncher = () => setLauncherOpen(true);
    return onShellEvent("piloti:open-launcher", onOpenLauncher);
  }, []);
  const [controlPanelOpen, setControlPanelOpen] = React.useState(false);
  const [aboutOpen, setAboutOpen] = React.useState(0);
  const [overviewOpen, setOverviewOpen] = React.useState(false);
  const overviewOpenRef = React.useRef(overviewOpen);
  overviewOpenRef.current = overviewOpen;
  const resetAltTabRef = React.useRef(() => {});

  const clearLaunchOverlays = React.useCallback((keepOverview = false) => {
    resetAltTabRef.current();
    if (!keepOverview) setOverviewOpen(false);
    setLauncherOpen(false);
    setControlPanelOpen(false);
  }, []);

  // Restore built-in shell windows from xdg-session-management-v1 (or default Browser Dev Mode window on first run)
  const [shellWindows, setShellWindows] = React.useState<
    DesktopWindowInstance[]
  >(() => {
    if (!settings.restoreWindowsOnLogin) {
      clearXdgSession();
    } else {
      const savedSession = loadXdgSession();
      if (savedSession !== null) {
        const restoredShell: DesktopWindowInstance[] = [];
        for (const rec of savedSession) {
          const def = APP_CATALOG.find((a) => a.id === rec.id);
          if (def?.builtinComponent) {
            const count = nextShellWindowNumber();
            const minSize = def.minSize ?? { width: 320, height: 240 };
            const clamped = clampWindowBounds(
              { x: rec.x, y: rec.y },
              { width: rec.width, height: rec.height },
              screenWidth,
              screenHeight,
              { minWidth: minSize.width, minHeight: minSize.height }
            );
            restoredShell.push({
              id: `shell:${rec.id}-${count}`,
              appId: rec.id,
              title: rec.title || def.name,
              iconName: def.iconName,
              builtinComponent: def.builtinComponent,
              isolated:
                !getEngine().capabilities.systemServices && getRunIn(rec.id) === "isolated",
              clientFrame: def.builtinComponent !== "terminal",
              workspace: clampWorkspace(rec.workspace, settings.workspaceCount),
              position: clamped.position,
              size: clamped.size,
              minSize,
              minimized: false,
              maximized: rec.maximized,
              fullscreen: rec.fullscreen,
              pinned: rec.pinned,
              zIndex: nextZ(),
              payload: rec.payload,
            });
          } else {
            pendingSession.add(rec);
          }
        }
        return restoredShell;
      }
    }

    if (getEngine().capabilities.simulatedHardware) {
      const settingsDef = APP_CATALOG.find((a) => a.id === "settings")!;
      const minSize = settingsDef.minSize ?? { width: 620, height: 400 };
      const saved = settings.savedWindowBounds?.settings;
      const clamped = clampWindowBounds(
        saved?.position ?? {
          x: Math.max(80, Math.round(screenWidth * 0.22)),
          y: Math.max(48, Math.round(screenHeight * 0.1)),
        },
        saved?.size ?? { width: 820, height: 540 },
        screenWidth,
        screenHeight,
        { minWidth: minSize.width, minHeight: minSize.height }
      );
      return [
        {
          id: "shell:settings-1",
          appId: "settings",
          title: "Settings",
          iconName: settingsDef.iconName,
          builtinComponent: "settings",
          clientFrame: true,
          workspace: 1,
          position: clamped.position,
          size: clamped.size,
          minSize,
          minimized: false,
          maximized: saved?.maximized ?? false,
          zIndex: nextZ(),
          payload: "appearance",
        },
      ];
    }
    return [];
  });

  // Restore external (webview / Wayland) windows queued from xdg-session-management-v1
  React.useEffect(() => {
    if (sessionHydratedRef.current) return;
    sessionHydratedRef.current = true;
    if (!settings.restoreWindowsOnLogin) {
      pendingSession.clear();
      return;
    }

    const moduleUrls: string[] = [];
    for (const rec of pendingSession.all()) {
      if (rec.id.startsWith("web:domicile://app-")) {
        moduleUrls.push(rec.id.slice(4));
      } else if (rec.id.startsWith("web:")) {
        const url = rec.id.slice(4);
        if (url) piloti.browser.open(url);
      } else if (systemServices) {
        const def = APP_CATALOG.find((a) => a.id === rec.id);
        launchDesktopCommand(piloti, def?.linuxCommand ?? [rec.id]);
      }
    }
    void restoreModuleWindows(piloti, moduleUrls);
  }, [piloti, systemServices, settings.restoreWindowsOnLogin, pendingSession]);

  // Where every window stands, keyed by window id (`windows/frame-meta.ts`).
  // Code for one kind of window sees its own records, by raw id.
  const [frameMeta, setFrameMeta] = React.useState<FrameMeta>({});
  const shellWindowsRef = React.useRef(shellWindows);
  shellWindowsRef.current = shellWindows;
  const waylandMeta = useScopedMeta(frameMeta, "wayland:");
  const setWaylandMeta = React.useMemo(() => scopedSetter(setFrameMeta, "wayland:"), []);
  const browserMeta = useScopedMeta(frameMeta, "browser:");
  const setBrowserMeta = React.useMemo(() => scopedSetter(setFrameMeta, "browser:"), []);
  const browserMetaRef = React.useRef(browserMeta);
  browserMetaRef.current = browserMeta;
  const waylandMetaRef = React.useRef(waylandMeta);
  waylandMetaRef.current = waylandMeta;
  const installedXdgAppsRef = React.useRef(installedXdgApps);
  installedXdgAppsRef.current = installedXdgApps;
  const windowDecorationModeRef = React.useRef(settings.windowDecorationMode);
  windowDecorationModeRef.current = settings.windowDecorationMode;


  const [browserFavicons, setBrowserFavicons] = React.useState<
    Record<string, string>
  >({});
  const [browserTitles, setBrowserTitles] = React.useState<
    Record<string, string>
  >({});

  const setBrowserFavicon = React.useCallback(
    (browserWindowId: string, favicon: string) => {
      setBrowserFavicons((prev) =>
        upsertBrowserRecord(prev, browserWindowId, favicon)
      );
    },
    []
  );

  const setBrowserTitle = React.useCallback(
    (browserWindowId: string, title: string) => {
      setBrowserTitles((prev) =>
        upsertBrowserRecord(prev, browserWindowId, title.trim())
      );
    },
    []
  );

  // The views of each frame, keyed by window id, views by window id too
  // (`core/windows/layout/frames.ts`). For now only Browser windows hold
  // several (tabs, each a Domicile browser window): a frame is keyed by its
  // first view and keeps its place in frameMeta under that key, even after
  // that tab closes; only the active tab is shown. A frame holding only the
  // view it is named after has no record.
  const [frameRoots, setFrameRoots] = React.useState<FrameRoots>({});
  const frameRootsRef = React.useRef(frameRoots);
  frameRootsRef.current = frameRoots;

  // Shell windows' records follow the windows (a new one starts where it opened).
  React.useLayoutEffect(() => {
    setFrameMeta((prev) => syncShellMeta(prev, shellWindows, (id) => Boolean(frameRootsRef.current[id])));
  }, [shellWindows]);
  /** Groups waiting for the browser window they asked for, oldest first. */
  const pendingTabGroupsRef = React.useRef<string[]>([]);
  /** App modules asked for as tabs: the first window of that module joins `group`. */
  const pendingModuleTabsRef = React.useRef<Array<{ group: string; moduleId: string; until: number }>>([]);
  /** Browser windows asked for and not yet listed by Domicile. */
  const pendingBrowserAppRef = React.useRef(0);

  const { unreadyWindowIds, markWindowReady, markWindowUnready } = useWindowReadiness();

  const [focusedWindowId, setFocusedWindowId] = React.useState<string | null>(
    () =>
      getEngine().capabilities.simulatedHardware
        ? "shell:settings-1"
        : null
  );
  const [mruIds, setMruIds] = React.useState<string[]>(() =>
    getEngine().capabilities.simulatedHardware
      ? ["shell:settings-1"]
      : []
  );

  // Filled once the windows are combined, below.
  const openWindowsRef = React.useRef<readonly DesktopWindowInstance[]>([]);
  useExternalWindows({
    openWindowsRef,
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
  });

  useWaylandClient({
    piloti,
    waylandWindows,
    waylandMeta,
    waylandMetaRef,
    setWaylandMeta,
    installedXdgAppsRef,
    windowDecorationModeRef,
    clientWindowRequestListenersRef,
    screenWidth,
    screenHeight,
  });

  const syncedParentFrames = React.useMemo(
    () => resolveSyncedParentFrames(waylandWindows),
    [waylandWindows],
  );

  const untitledWindows = React.useMemo(
    () =>
      combineWindows({
        shellWindows,
        browserWindows,
        browserFavicons,
        browserTitles,
        frameMeta,
        frameRoots,
        waylandWindows,
        waylandMeta,
        syncedParentFrames,
        installedXdgApps,
        getAppIconUrl,
        unreadyWindowIds,
        screenWidth,
        screenHeight,
        settings: {
          installedWebApps: settings.installedWebApps,
          windowDecorationMode: settings.windowDecorationMode,
        },
        pendingWebTitles: pendingWebTitlesRef.current,
      }),
    // Only the settings it reads, so other changes don't rebuild the list.
    [
      shellWindows,
      browserWindows,
      browserFavicons,
      browserTitles,
      frameMeta,
      frameRoots,
      waylandWindows,
      waylandMeta,
      syncedParentFrames,
      installedXdgApps,
      getAppIconUrl,
      unreadyWindowIds,
      screenWidth,
      screenHeight,
      settings.installedWebApps,
      settings.windowDecorationMode,
    ],
  );
  // Shell windows go by what their app says it shows (`useWindowTitle`).
  const titlesVersion = React.useSyncExternalStore(
    subscribeWindowTitles,
    getWindowTitlesVersion,
    getWindowTitlesVersion,
  );
  const sharedWindowsRef = React.useRef<DesktopWindowInstance[]>([]);
  const combinedWindows = React.useMemo(
    () => {
      const titled = untitledWindows.map((win) => {
        const title = win.builtinComponent ? getWindowTitle(win.id) : undefined;
        return title && title !== win.title ? { ...win, title } : win;
      });
      // A window that did not change keeps its object: only the others draw again.
      sharedWindowsRef.current = shareWindows(sharedWindowsRef.current, titled);
      return sharedWindowsRef.current;
    },
    // The version stands for the titles' content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [untitledWindows, titlesVersion],
  );
  const combinedWindowsRef = React.useRef<DesktopWindowInstance[]>(combinedWindows);
  combinedWindowsRef.current = combinedWindows;
  openWindowsRef.current = combinedWindows;

  const waylandPopups = React.useMemo(
    () =>
      resolvePopupWindows(waylandWindows, combinedWindows, syncedParentFrames, {
        activeWorkspace: settings.activeWorkspace,
        windowDecorationMode: settings.windowDecorationMode,
      }),
    [
      waylandWindows,
      combinedWindows,
      settings.activeWorkspace,
      settings.windowDecorationMode,
      syncedParentFrames,
    ],
  );

  React.useEffect(() => {
    if (waylandFocused) {
      const wid = `wayland:${waylandFocused}`;
      setFocusedWindowId(wid);
      setMruIds((prev) => mruRaise(prev, wid));
    }
  }, [waylandFocused]);

  React.useEffect(() => {
    const next = focusAfterChange(focusedWindowId, combinedWindows, settings.activeWorkspace);
    if (next !== focusedWindowId) setFocusedWindowId(next);
  }, [combinedWindows, focusedWindowId, settings.activeWorkspace]);

  const clearFocusedWindow = React.useCallback(() => {
    setFocusedWindowId(null);
    piloti.windows.focusShell();
  }, [piloti.windows]);

  /** Changes where a window stands, whether the shell, Linux or the web draws it. */
  const patchWindow = React.useCallback(
    (windowId: string, change: (current: WindowPlacement) => Partial<WindowPlacement>) => {
      const patch = <T extends WindowPlacement>(w: T): T => ({ ...w, ...change(w) });
      if (windowId.startsWith("wayland:")) {
        patchExternalMeta(setWaylandMeta, windowId.slice("wayland:".length), patch);
      } else if (windowId.startsWith("browser:")) {
        patchExternalMeta(setBrowserMeta, windowId.slice("browser:".length), patch);
      } else {
        setFrameMeta((prev) => {
          // A shell window opened this render has no record yet.
          const cur = prev[windowId] ?? shellWindowsRef.current.find((w) => w.id === windowId);
          return cur ? { ...prev, [windowId]: patch(placementOf(cur)) } : prev;
        });
      }
    },
    [setBrowserMeta, setWaylandMeta],
  );

  // Read at call time: `focusWindow` keeps its identity while windows change.
  const focusInputsRef = React.useRef({ settings, screenWidth, screenHeight });
  focusInputsRef.current = { settings, screenWidth, screenHeight };

  /**
   * Focuses a window; `below` come up right under it (the app's other windows), oldest first.
   * `keepOverview`: the Overview stays open (a workspace switch made in it).
   */
  const focusWindow = React.useCallback(
    (windowId: string, below: readonly string[] = [], keepOverview = false) => {
      const { settings, screenWidth, screenHeight } = focusInputsRef.current;
      const windows = combinedWindowsRef.current;
      // Ask the compositor first: it is another process, and runs meanwhile.
      // In the Overview the shell keeps the keyboard (its arrows, Escape).
      if (!keepOverview) {
        if (windowId.startsWith("wayland:")) piloti.windows.focus(windowId.slice("wayland:".length));
        else piloti.windows.focusShell();
      }
      clearLaunchOverlays(keepOverview);
      setFocusedWindowId(windowId);
      const raised = [...below, windowId];
      setMruIds((prev) => mruRaise(prev, ...[...raised].reverse()));

      for (const id of raised) {
        const newZ = nextZ();
        const existing = windows.find((w) => w.id === id);
        patchWindow(id, (cur) => {
          const clamped =
            !cur.maximized && !cur.fullscreen
              ? clampWindowBounds(cur.position, cur.size, screenWidth, screenHeight, {
                  minWidth: existing?.minSize?.width,
                  minHeight: existing?.minSize?.height,
                })
              : null;
          return {
            ...(clamped ? { position: clamped.position, size: clamped.size } : {}),
            workspace: clampWorkspace(cur.workspace, settings.workspaceCount),
            minimized: false,
            zIndex: newZ,
          };
        });
        for (const child of windows) {
          if (child.transientFor === id && !child.minimized) {
            patchWindow(child.id, () => ({ zIndex: nextZ() }));
          }
        }
      }

      const target = windows.find((w) => w.id === windowId);
      if (target && !target.pinned) {
        const workspace = clampWorkspace(target.workspace, settings.workspaceCount);
        if (workspace !== settings.activeWorkspace) updateSettings({ activeWorkspace: workspace });
      }
    },
    [clearLaunchOverlays, patchWindow, piloti.windows, updateSettings],
  );

  const focusWindowRef = React.useRef(focusWindow);
  focusWindowRef.current = focusWindow;

  React.useEffect(() => {
    return piloti.windows.on("focusrequest", (appId) => {
      focusWindowRef.current(`wayland:${rootSurface(piloti.windows.list, appId)}`);
    });
  }, [piloti.windows]);

  const closedWindowsRef = React.useRef<ClosedWindow[]>([]);

  const closeWindow = React.useCallback(
    (windowId: string) => {
      console.info("[Piloti] closeWindow", windowId);
      markWindowReady(windowId);
      const targetWin = combinedWindowsRef.current.find((w) => w.id === windowId);
      const closed = targetWin && closedWindow(targetWin);
      if (closed) closedWindowsRef.current = [...closedWindowsRef.current.slice(-9), closed];
      if (windowId.startsWith("wayland:")) {
        const rawId = windowId.slice("wayland:".length);
        piloti.windows.close(rawId);
      } else if (windowId.startsWith("browser:")) {
        const rawId = windowId.slice("browser:".length);
        const tabs = surfacesOf(rootOf(frameRootsRef.current, windowId)).map((id) => id.slice("browser:".length));
        for (const tab of tabs) piloti.browser.close(tab);
      } else {
        setShellWindows((prev) => prev.filter((w) => w.id !== windowId));
      }
      setMruIds((prev) => mruForget(prev, windowId));
    },
    [piloti.browser, piloti.windows, markWindowReady]
  );

  // For the fallback when an app module cannot be started.
  const launchAppRef = React.useRef<LaunchApp | null>(null);

  const { closeBrowserTab, detachBrowserTab, moveBrowserTab, openBrowserTab, openModuleTab, pinBrowserTab, reopenClosedBrowserTab, reorderBrowserTabs, selectBrowserTab } =
    useBrowserTabs({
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
    });

  const minimizeWindow = React.useCallback(
    (windowId: string) => {
      console.info("[Piloti] minimizeWindow", windowId);
      patchWindow(windowId, () => ({ minimized: true }));
      if (windowId.startsWith("wayland:")) {
        piloti.windows.setBounds(windowId.slice("wayland:".length), { x: 0, y: 0, width: 0, height: 0 });
      }
    },
    [patchWindow, piloti.windows]
  );

  const toggleMinimizeWindow = React.useCallback(
    (windowId: string) => {
      const target = combinedWindows.find((w) => w.id === windowId);
      if (!target) return;
      if (target.minimized) {
        focusWindow(windowId);
      } else {
        minimizeWindow(windowId);
      }
    },
    [combinedWindows, focusWindow, minimizeWindow]
  );

  const toggleMaximizeWindow = React.useCallback(
    (windowId: string) => {
      console.info("[Piloti] toggleMaximizeWindow", windowId);
      const targetWin = combinedWindows.find((w) => w.id === windowId);
      if (!canResize(targetWin?.appId)) {
        return;
      }
      if (targetWin) {
        updateSettings({
          savedWindowBounds: rememberBounds(settings.savedWindowBounds, targetWin, primaryMonitorName, {
            maximized: !targetWin.maximized,
          }),
        });
      }
      const newZ = nextZ();
      patchWindow(windowId, (cur) => ({ ...toggledMaximize(cur), zIndex: newZ }));
      setFocusedWindowId(windowId);
    },
    [combinedWindows, patchWindow, primaryMonitorName, settings.savedWindowBounds, updateSettings]
  );

  const toggleFullscreenWindow = React.useCallback(
    (windowId: string) => {
      console.info("[Piloti] toggleFullscreenWindow", windowId);
      const newZ = nextZ();
      patchWindow(windowId, (cur) => ({ ...toggledFullscreen(cur), zIndex: newZ }));
      setFocusedWindowId(windowId);
    },
    [patchWindow]
  );

  const togglePinWindow = React.useCallback(
    (windowId: string) => {
      patchWindow(windowId, (cur) => ({ pinned: !cur.pinned }));
    },
    [patchWindow]
  );

  const toggleAlwaysOnTopWindow = React.useCallback(
    (windowId: string) => {
      const newZ = nextZ();
      patchWindow(windowId, (cur) => ({ alwaysOnTop: !cur.alwaysOnTop, zIndex: newZ }));
    },
    [patchWindow]
  );

  const geometryLogRef = React.useRef(createGeometryLog((line) => console.info(line)));
  React.useEffect(() => {
    const log = geometryLogRef.current;
    return () => log.stop();
  }, []);

  const untiledSizesRef = React.useRef(createUntiledSizes());

  const updateWindowGeometry = React.useCallback(
    (
      windowId: string,
      patch: {
        position?: { x: number; y: number };
        size?: { width: number; height: number };
      }
    ) => {
      const targetWin = combinedWindows.find((w) => w.id === windowId);
      const untileRestoredSize = untiledSizesRef.current.takeOnMove(windowId, targetWin, patch);
      const size = patch.size ?? untileRestoredSize;
      const change = allowedChange(
        { position: patch.position, size },
        size?.width ?? targetWin?.size.width ?? 240,
        { width: screenWidth, height: screenHeight },
      );

      // Two windows side by side share a border: moving it resizes both. Not when
      // one is dragged out, which gives it its first size back.
      const neighbor =
        targetWin?.tiled && patch.size
          ? tiledNeighbor(targetWin.tiled, targetWin.workspace, combinedWindows)
          : undefined;
      const linked = targetWin?.tiled && neighbor && linkedResize(targetWin.tiled, targetWin, change, neighbor);

      if (targetWin) {
        const saved = rememberBounds(settings.savedWindowBounds, targetWin, primaryMonitorName, {
          position: change.position ?? targetWin.position,
          size: change.size ?? targetWin.size,
        });
        updateSettings({
          savedWindowBounds:
            neighbor && linked ? rememberBounds(saved, neighbor, primaryMonitorName, linked) : saved,
        });
      }
      geometryLogRef.current.add(windowId, targetWin?.appId || windowId, change);
      patchWindow(windowId, (cur) => changedGeometry(cur, change, Boolean(patch.size)));
      if (neighbor && linked) patchWindow(neighbor.id, (cur) => changedGeometry(cur, linked, true));
    },
    [
      combinedWindows,
      patchWindow,
      primaryMonitorName,
      screenHeight,
      screenWidth,
      settings.savedWindowBounds,
      updateSettings,
    ]
  );

  const tileWindow = React.useCallback(
    (windowId: string, side: "left" | "right" | "full") => {
      console.info("[Piloti] tileWindow", windowId, side);
      const existingWin = combinedWindows.find((w) => w.id === windowId);
      if (!canResize(existingWin?.appId)) {
        return;
      }
      if (side === "full") {
        toggleMaximizeWindow(windowId);
        return;
      }
      if (existingWin) untiledSizesRef.current.keep(windowId, existingWin);
      const placement = tiled(side, {
        screen: { width: screenWidth, height: screenHeight },
        dock: { position: settings.dockPosition, size: settings.dockSize, autoHide: settings.dockAutoHide },
      });
      const newZ = nextZ();
      patchWindow(windowId, () => ({ ...placement, zIndex: newZ }));
      clearLaunchOverlays();
      setFocusedWindowId(windowId);
      setMruIds((prev) => mruRaise(prev, windowId));
      if (windowId.startsWith("wayland:")) {
        piloti.windows.focus(windowId.slice("wayland:".length));
      } else {
        piloti.windows.focusShell();
      }
    },
    [
      clearLaunchOverlays,
      combinedWindows,
      patchWindow,
      piloti.windows,
      screenHeight,
      screenWidth,
      settings.dockAutoHide,
      settings.dockPosition,
      settings.dockSize,
      toggleMaximizeWindow,
    ]
  );

  const { launchingApps, beginStartupNotification, endStartupNotification } =
    useStartupNotifications(combinedWindows);

  const forceQuitApp = React.useCallback(
    (appId: string) => {
      console.info("[Piloti] forceQuitApp", appId);
      const appWins = combinedWindows.filter((w) => w.appId === appId);
      const killNativeAppProcess = (desktopId?: string, waylandAppId?: string, pid?: number | null) => {
        if (!systemServices) return;
        const xdgMatch = matchXdgEntryForWaylandWindow(
          installedXdgApps,
          desktopId ?? appId
        );
        killAppProcesses(piloti, {
          pid,
          flatpakId: (desktopId ?? appId).replace(/\.desktop$/i, ""),
          execName: xdgMatch?.execArgv?.[0]?.split("/").pop(),
          processName: (waylandAppId || appId).replace(/\.desktop$/i, "").split(".").pop(),
          appId,
        });
      };

      if (appWins.length === 0) {
        killNativeAppProcess(appId);
      } else {
        for (const win of appWins) {
          if (win.id.startsWith("wayland:")) {
            const rawId = win.waylandAppId ?? win.id.slice("wayland:".length);
            piloti.windows.close(rawId);
            killNativeAppProcess(win.waylandDesktopId, win.waylandAppId, win.pid);
          } else {
            closeWindow(win.id);
          }
        }
      }
      endStartupNotification(appId);
    },
    [
      endStartupNotification,
      closeWindow,
      combinedWindows,
      piloti,
      installedXdgApps,
      systemServices,
    ]
  );


  const quitApp = React.useCallback(
    (appId: string) => {
      for (const win of combinedWindows) if (win.appId === appId) closeWindow(win.id);
    },
    [closeWindow, combinedWindows],
  );

  // A document window follows its file, so opening it again finds the window.
  React.useEffect(
    () =>
      subscribeRenames(({ oldPath, newPath }) => {
        if (combinedWindowsRef.current.some((w) => resolveAppModuleByUrl(w.browserUrl))) {
          void tellModulesMoved(piloti, oldPath, newPath).catch((error) =>
            console.warn("[Piloti] could not tell app modules about a move", error),
          );
        }
        setShellWindows((prev) => {
          let changed = false;
          const next = prev.map((w) => {
            if (!DOCUMENT_SCOPED_APP_IDS.has(w.appId) || !w.payload) return w;
            const payload = pathAfterRename(w.payload, oldPath, newPath);
            if (!payload) return w;
            changed = true;
            return { ...w, payload };
          });
          return changed ? next : prev;
        });
      }),
    [piloti],
  );

  const { launchApp, launchXdgApp, openFileWithXdgApp, openWebUrl, reopenLastClosedWindow } =
    useLaunching({
      piloti,
      compositor,
      systemServices,
      settings,
      updateSettings,
      screenWidth,
      screenHeight,
      installedXdgApps,
      launchXdgEntry,
      clearLaunchOverlays,
      beginStartupNotification,
      focusWindow,
      openBrowserTab,
      combinedWindowsRef,
      setShellWindows,
      setFocusedWindowId,
      setMruIds,
      launchAppRef,
      closedWindowsRef,
      pendingBrowserAppRef,
      pendingWebTitlesRef,
      reopenTabsRef,
    });

  const toggleOverview = React.useCallback(() => {
    resetAltTabRef.current();
    setOverviewOpen((prev) => {
      const next = !prev;
      if (next) piloti.windows.focusShell();
      return next;
    });
  }, [piloti.windows]);

  const moveWindowToWorkspace = React.useCallback(
    (windowId: string, targetWorkspace: number) => {
      const { workspace, count } = moveToWorkspace(targetWorkspace, settings.workspaceCount);
      const targetWin = combinedWindows.find((w) => w.id === windowId);
      console.info(`[Piloti] moved ${targetWin?.appId || windowId} to workspace ${workspace}`);
      const settingsPatch = {
        ...(count !== settings.workspaceCount ? { workspaceCount: count } : {}),
        ...(targetWin
          ? {
              savedWindowBounds: rememberBounds(settings.savedWindowBounds, targetWin, primaryMonitorName, {
                workspace,
              }),
            }
          : {}),
      };
      if (Object.keys(settingsPatch).length > 0) updateSettings(settingsPatch);
      patchWindow(windowId, () => ({ workspace }));
      for (const child of combinedWindows) {
        if (child.transientFor === windowId) {
          patchWindow(child.id, () => ({ workspace }));
        }
      }
    },
    [
      combinedWindows,
      patchWindow,
      primaryMonitorName,
      settings.savedWindowBounds,
      settings.workspaceCount,
      updateSettings,
    ]
  );

  const removeWorkspace = React.useCallback(
    (workspace: number) => {
      const removal = planWorkspaceRemoval(workspace, {
        count: settings.workspaceCount,
        active: settings.activeWorkspace,
      });
      if (!removal) return;
      const move = <T extends WindowPlacement>(w: T): T => ({ ...w, workspace: removal.remap(w.workspace) });
      const moveAll = (prev: Record<string, ExternalWindowMeta>) =>
        Object.fromEntries(Object.entries(prev).map(([id, w]) => [id, move(w)]));
      setFrameMeta(moveAll);
      updateSettings({ workspaceCount: removal.count, activeWorkspace: removal.active });
    },
    [settings.activeWorkspace, settings.workspaceCount, updateSettings]
  );

  const focusShellWindow = React.useCallback(() => piloti.windows.focusShell(), [piloti.windows]);
  const {
    altTabStore,
    setAltTabIndex,
    mruWindows,
    altTabWindows,
    openAltTab,
    cycleAltTab,
    cycleAppWindows,
    commitAltTab,
    closeAltTab,
    resetAltTab,
  } = useAltTab({
    combinedWindows,
    mruIds,
    focusShell: focusShellWindow,
    focusWindow,
  });
  resetAltTabRef.current = resetAltTab;

  // Focus follows a workspace switch: its top window, or none when it is empty.
  const focusWorkspaceRef = React.useRef(settings.activeWorkspace);
  React.useEffect(() => {
    if (focusWorkspaceRef.current === settings.activeWorkspace) return;
    focusWorkspaceRef.current = settings.activeWorkspace;
    const next = focusOnWorkspace(focusedWindowId, combinedWindows, settings.activeWorkspace);
    // In the Overview, moving left or right keeps it open on the new workspace.
    if (next.kind === "focus") focusWindow(next.id, [], overviewOpenRef.current);
    else if (next.kind === "clear") clearFocusedWindow();
  }, [
    clearFocusedWindow,
    combinedWindows,
    focusWindow,
    focusedWindowId,
    settings.activeWorkspace,
  ]);

  const switchWorkspace = React.useCallback(
    (delta: -1 | 1) => {
      const next = workspaceAt(settings.activeWorkspace + delta, settings.workspaceCount);
      if (next !== settings.activeWorkspace) {
        console.info(`[Piloti] switched to workspace ${next}`);
        updateSettings({ activeWorkspace: next });
      }
    },
    [settings.activeWorkspace, settings.workspaceCount, updateSettings]
  );

  const switchToWorkspace = React.useCallback(
    (workspace: number) => {
      const target = workspaceAt(workspace, settings.workspaceCount);
      if (target !== settings.activeWorkspace) {
        console.info(`[Piloti] switched to workspace ${target}`);
        updateSettings({ activeWorkspace: target });
      }
    },
    [settings.activeWorkspace, settings.workspaceCount, updateSettings]
  );

  const moveWindowByWorkspaceDelta = React.useCallback(
    (delta: -1 | 1) => {
      // In the Overview, the window its keyboard selection is on.
      const selected = overviewOpenRef.current
        ? document.activeElement?.closest<HTMLElement>("[data-overview-window]")?.dataset.overviewWindow
        : undefined;
      const windowId = selected ?? focusedWindowId;
      if (!windowId) return;
      const target = workspaceAt(settings.activeWorkspace + delta, settings.workspaceCount);
      if (target !== settings.activeWorkspace) {
        moveWindowToWorkspace(windowId, target);
        updateSettings({ activeWorkspace: target });
      }
    },
    [focusedWindowId, moveWindowToWorkspace, settings.activeWorkspace, settings.workspaceCount, updateSettings]
  );

  useDragEscape(piloti);
  useGlobalShortcuts({
    piloti,
    locked: backendsCtx.locked,
    lockSession: backendsCtx.lockSession,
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
  });

  const { registerDockRef, getDockRef } = useDockRefs();

  const focusedWindow = React.useMemo(
    () => combinedWindows.find((w) => w.id === focusedWindowId),
    [combinedWindows, focusedWindowId]
  );

  // Items dragged out of module windows, dropped on the shell.
  useNativeItemDrop(piloti);
  useModuleChannel(piloti, combinedWindows, {
    resize: updateWindowGeometry,
    close: closeWindow,
    focus: focusWindow,
  });
  const collectAppMemory =
    systemServices &&
    (Boolean(settings.debugMode) || combinedWindows.some((w) => w.appId === "console"));
  useAppMemory(piloti, collectAppMemory);

  const { activeAppDef, handleMenuAction } = useGlobalAppMenu({
    focusedWindow,
    focusedWindowId,
    installedWebApps: settings.installedWebApps,
    installedXdgApps,
    backendsCtx,
    closeWindow,
    toggleMinimizeWindow,
    toggleMaximizeWindow,
    tileWindow,
    launchApp,
    openModuleTab,
    closeBrowserTab,
    reopenClosedBrowserTab,
    quitApp,
    selectBrowserTab,
    detachBrowserTab,
    moveBrowserTab,
    windowsRef: combinedWindowsRef,
    setLauncherOpen,
    setControlPanelOpen,
  });

  useSessionPersistence({
    combinedWindows,
    primaryMonitorName,
    restoreWindowsOnLogin: settings.restoreWindowsOnLogin,
    sessionHydratedRef,
    pendingSession,
  });

  const workspaceWindows = React.useMemo(
    () =>
      combinedWindows.filter(
        (w) => w.pinned || w.workspace === settings.activeWorkspace
      ),
    [combinedWindows, settings.activeWorkspace]
  );

  React.useEffect(() => {
    const onOpenPath = (detail: ShellEventMap["piloti:open-path"]) => {
      const filePath = detail?.path;
      if (!filePath) return;
      if (!realFilesystem) {
        const entry = demoFiles().entry(filePath);
        if (entry && entry.kind === "file") {
          if (isImageVfsFile(entry.name, entry.content)) {
            launchApp("images", { payload: entry.path });
            return;
          }
          if (demoFiles().isTextEditable(entry.name)) {
            launchApp("texts", { payload: entry.path });
            return;
          }
          openWebUrl(demoFiles().pageUrl(entry), {
            asApp: true,
            appId: `file:${entry.path}`,
            title: entry.name,
          });
        }
        return;
      }
      launchDesktopCommand(piloti, ["xdg-open", filePath]);
    };
    return onShellEvent("piloti:open-path", onOpenPath);
  }, [piloti, realFilesystem, launchApp, openWebUrl]);

  const value = React.useMemo<WindowsContextValue>(
    () => ({
      windows: combinedWindows,
      workspaceWindows,
      waylandPopups,
      focusedWindowId,
      focusedWindow,
      clearFocusedWindow,
      activeAppDef,
      mruWindows,
      altTabWindows,
      launchingApps,
      markWindowReady,
      launchApp,
      launchXdgApp,
      openFileWithXdgApp,
      openWebUrl,
      setBrowserFavicon,
      setBrowserTitle,
      openBrowserTab,
      openModuleTab,
      selectBrowserTab,
      closeBrowserTab,
      reorderBrowserTabs,
      detachBrowserTab,
      moveBrowserTab,
      pinBrowserTab,
      reopenClosedBrowserTab,
      reopenLastClosedWindow,
      focusWindow,
      closeWindow,
      forceQuitApp,
      toggleMinimizeWindow,
      minimizeWindow,
      toggleMaximizeWindow,
      toggleFullscreenWindow,
      togglePinWindow,
      toggleAlwaysOnTopWindow,
      tileWindow,
      updateWindowGeometry,
      handleMenuAction,
      launcherOpen,
      setLauncherOpen,
      controlPanelOpen,
      setControlPanelOpen,
      aboutOpen,
      setAboutOpen,
      altTabStore,
      setAltTabIndex,
      openAltTab,
      cycleAltTab,
      commitAltTab,
      closeAltTab,
      overviewOpen,
      setOverviewOpen,
      toggleOverview,
      moveWindowToWorkspace,
      removeWorkspace,
      registerDockRef,
      getDockRef,
      subscribeClientWindowRequest,
    }),
    [
      aboutOpen,
      activeAppDef,
      altTabStore,
      closeAltTab,
      closeWindow,
      clearFocusedWindow,
      combinedWindows,
      launcherOpen,
      commitAltTab,
      controlPanelOpen,
      cycleAltTab,
      overviewOpen,
      focusWindow,
      focusedWindow,
      focusedWindowId,
      forceQuitApp,
      getDockRef,
      handleMenuAction,
      launchApp,
      launchXdgApp,
      openFileWithXdgApp,
      launchingApps,
      markWindowReady,
      minimizeWindow,
      moveWindowToWorkspace,
      mruWindows,
      altTabWindows,
      openAltTab,
      openWebUrl,
      registerDockRef,
      removeWorkspace,
      setAltTabIndex,
      setBrowserFavicon,
      setBrowserTitle,
      openBrowserTab,
      openModuleTab,
      selectBrowserTab,
      closeBrowserTab,
      reorderBrowserTabs,
      detachBrowserTab,
      moveBrowserTab,
      pinBrowserTab,
      reopenClosedBrowserTab,
      reopenLastClosedWindow,
      subscribeClientWindowRequest,
      tileWindow,
      toggleOverview,
      toggleFullscreenWindow,
      toggleMaximizeWindow,
      toggleMinimizeWindow,
      togglePinWindow,
      toggleAlwaysOnTopWindow,
      updateWindowGeometry,
      waylandPopups,
      workspaceWindows,
    ]
  );

  return value;
}

export function useWindowManager() {
  const ctx = React.useContext(WindowsContext);
  if (!ctx) {
    throw new Error("useWindowManager must be used within DesktopStateProvider");
  }
  return ctx;
}

export function useWindowActions(): WindowActionsValue {
  const actions = React.useContext(WindowActionsContext);
  if (!actions) {
    throw new Error("useWindowActions must be used within DesktopStateProvider");
  }
  return actions;
}

