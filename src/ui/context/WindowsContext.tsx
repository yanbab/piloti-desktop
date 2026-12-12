import { STARTUP_TIMEOUT_MS } from "@/core/apps/startup-notification";
import { getWorkArea } from "@/core/windows/window-presentation";
import { entryCommand } from "@/core/apps/entry-command";
import { killAppProcesses, launchDesktopCommand } from "@/platform/shared/system-commands";
import { readVfsStateJson, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import { logAppLaunch } from "@/core/util/perf-log";
import * as React from "react";
import { useDisplays } from "@domicile-desktop/react/displays";
import { usePiloti } from "@/platform/shared/piloti";
import { AppReuse } from "@domicile-desktop/sdk/desktop/browser";
import { useWatch } from "@domicile-desktop/react/use-watch";
import { useFocusedWindow, useWindows } from "@domicile-desktop/react/windows";
import {
  type WindowRequest,
  WindowRequestKind,
  WindowState,
} from "@domicile-desktop/sdk/window-state";
import {
  APP_CATALOG,
} from "@/core/data/catalog";
import {
  canonicalizeWebUrl,
  findMatchingWebApp,
} from "@/core/data/web-apps";
import { APP_MODULES, demoAppModuleUrl, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { restoreModuleWindows } from "@/ui/context/windows/restore-modules";
import {
  DOCUMENT_SCOPED_APP_IDS,
  lookupSpatialWindowBounds,
} from "@/core/windows/spatial-window-bounds";
import {
  openAppModule, sendToAppModule, tellModulesMoved,
} from "@/platform/shared/desktop-integration";
import { getRunIn } from "@/core/windows/run-mode";
import { createRepeatGuard, planLaunch } from "@/core/windows/launch-plan";
import { newShellWindow } from "@/core/windows/new-shell-window";
import { rememberBounds } from "@/core/windows/remember-bounds";
import type { WindowPlacement } from "@/core/windows/types";
import { moveToWorkspace, removeWorkspace as planWorkspaceRemoval } from "@/core/windows/workspaces";
import {
  canResize,
  createUntiledSizes,
  tiled,
  toggledFullscreen,
  toggledMaximize,
  linkedResize,
} from "@/core/windows/tiling";
import { allowedChange, changedGeometry, createGeometryLog } from "@/core/windows/geometry";
import {
  matchXdgEntryForWaylandWindow,
  resolveWaylandClientFrame,
  type XdgDesktopEntry,
} from "xdg-desktop-entry";
import { useAltTab } from "@/ui/context/windows/use-alt-tab";
import { useSessionPersistence } from "@/ui/context/windows/use-session-persistence";
import {
  clearXdgSession,
  loadXdgSession,
  type XdgSessionWindow,
} from "@/core/xdg/xdg-session-management";
import {
  clampWindowBounds,
  clampWorkspace,
  followClientSize,
  resolveWaylandOuterConstraints,
} from "@/core/windows/window-bounds";
import { subscribeRenames } from "@/platform/shared/renames";
import { demoFiles } from "@/core/ports/demo-files";
import { pathAfterRename } from "@/core/ports/vfs";
import { isImageVfsFile } from "@/core/files/vfs-media";
import { type AppsContextValue, matchAppFromWayland } from "./AppsContext";
import { type SettingsContextValue } from "./SettingsContext";
import { type SystemBackendsContextValue } from "./SystemBackendsContext";
import { useGlobalAppMenu } from "./windows/useGlobalAppMenu";
import { useModuleChannel } from "./windows/use-module-channel";
import { useAppMemory } from "./windows/use-app-memory";
import { useGlobalShortcuts } from "./windows/useGlobalShortcuts";
import { useDragEscape } from "@/ui/dnd/use-drag-escape";
import { getEngine } from "@/core/ports/engine";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import type { DesktopWindowInstance, WindowsContextValue, WindowActionsValue, ExternalWindowMeta } from "./windows/types";
export type { DesktopWindowInstance, BrowserTab, ResolvedPopupWindow, WindowsContextValue, WindowActionsValue } from "./windows/types";
export { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";
import { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";
import { placementOf, scopedSetter, syncShellMeta, useScopedMeta, type FrameMeta } from "./windows/frame-meta";
import { detachToFrame, moveToFrame, rootOf, syncFrames, updateFrameStack, type FrameRoots } from "@/core/windows/layout/frames";
import { pinTab, reorderTabs, selectTab } from "@/core/windows/layout/stack";
import { surfacesOf } from "@/core/windows/layout/tree";
import { patchExternalMeta, upsertBrowserRecord, pruneBrowserRecord } from "./windows/window-meta";
import { computeCenteredOrCascadedPosition } from "@/core/windows/cascade-position";
import { resolvePopupWindows, resolveSyncedParentFrames } from "@/core/windows/popups";
import { combineWindows } from "./windows/combine-windows";
import { getWindowTitle, getWindowTitlesVersion, subscribeWindowTitles } from "@/core/windows/window-titles";
import { useWindowReadiness } from "./windows/use-window-readiness";
import { useStartupNotifications } from "./windows/use-startup-notifications";
import { useDockRefs } from "./windows/use-dock-refs";
import { nextZ } from "./windows/z-order";
import { shareWindows } from "@/core/windows/share-windows";

// One array while there is nothing, so memos and effects keep still.
const NO_BROWSER_WINDOWS: NonNullable<ReturnType<typeof usePiloti>["browser"]["windows"]> = [];

export const WindowsContext = React.createContext<WindowsContextValue | null>(null);
export const WindowActionsContext =
  React.createContext<WindowActionsValue | null>(null);

let nextShellWinCounter = 1;

export function useWindowsValue(
  settingsCtx: SettingsContextValue,
  backendsCtx: SystemBackendsContextValue,
  appsCtx: AppsContextValue
): WindowsContextValue {
  const piloti = usePiloti();
  const displays = useDisplays();
  const waylandWindows = useWindows();
  const waylandFocused = useFocusedWindow();
  const browserWindows =
    useWatch(piloti.browser, "change", () => piloti.browser.windows) ?? NO_BROWSER_WINDOWS;

  const { settings, updateSettings } = settingsCtx;
  const { systemServices, realFilesystem, compositor } = useCapabilities();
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

  const pendingSessionRestoreRef = React.useRef<Map<string, XdgSessionWindow>>(
    new Map()
  );
  const sessionHydratedRef = React.useRef(false);
  /** Tabs of a restored Browser window still to open, by its first tab's id. */
  const pendingRestoreTabsRef = React.useRef<Map<string, string[]>>(new Map());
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
    window.addEventListener("piloti:open-launcher", onOpenLauncher);
    return () =>
      window.removeEventListener("piloti:open-launcher", onOpenLauncher);
  }, []);
  const [controlPanelOpen, setControlPanelOpen] = React.useState(false);
  const [aboutOpen, setAboutOpen] = React.useState(false);
  const [overviewOpen, setOverviewOpen] = React.useState(false);
  const resetAltTabRef = React.useRef(() => {});

  const clearLaunchOverlays = React.useCallback(() => {
    resetAltTabRef.current();
    setOverviewOpen(false);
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
            const count = ++nextShellWinCounter;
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
            pendingSessionRestoreRef.current.set(rec.id, rec);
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
          workspace: saved?.workspace ?? 1,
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
      pendingSessionRestoreRef.current.clear();
      return;
    }

    const moduleUrls: string[] = [];
    for (const rec of pendingSessionRestoreRef.current.values()) {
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
  }, [piloti, systemServices, settings.restoreWindowsOnLogin]);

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

    for (const [idx, bw] of browserWindows.entries()) {
      if (!knownBrowserIdsRef.current.has(bw.id)) {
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
        markWindowUnready(`browser:${bw.id}`, 180);
        const sessionKey = bw.url ? `web:${bw.url}` : undefined;
        const restored = sessionKey
          ? pendingSessionRestoreRef.current.get(sessionKey)
          : undefined;
        if (sessionKey && restored) {
          pendingSessionRestoreRef.current.delete(sessionKey);
        }
        const remembered = lookupSpatialWindowBounds(settings.savedWindowBounds, {
          appId: bw.appId || "webview",
          browserUrl: bw.url,
        });
        const defaultW =
          restored?.width ??
          remembered?.size.width ??
          appModule?.size?.width ??
          (bw.width > 200
            ? bw.width
            : Math.min(720, Math.max(520, screenWidth - 220)));
        const defaultH =
          restored?.height ??
          remembered?.size.height ??
          appModule?.size?.height ??
          (bw.height > 150
            ? bw.height
            : Math.min(520, Math.max(380, screenHeight - 180)));
        const sameAppPositions: Array<{ x: number; y: number }> = [];
        for (const prevBw of browserWindows) {
          if (prevBw.id === bw.id) continue;
          const prevKey = prevBw.appId || prevBw.url;
          const curKey = bw.appId || bw.url;
          if (prevKey !== curKey) continue;
          const existingMeta =
            newEntries.get(prevBw.id) ?? browserMetaRef.current[prevBw.id];
          if (existingMeta && !existingMeta.minimized) {
            sameAppPositions.push(existingMeta.position);
          }
        }
        const clamped = clampWindowBounds(
          restored
            ? { x: restored.x, y: restored.y }
            : computeCenteredOrCascadedPosition(
                sameAppPositions,
                { width: defaultW, height: defaultH },
                screenWidth,
                screenHeight,
                remembered?.position
              ),
          { width: defaultW, height: defaultH },
          screenWidth,
          screenHeight,
          {
            minWidth: appModule?.size?.width ?? 420,
            minHeight: appModule?.size?.height ?? 300,
          }
        );
        const workspace = restored
          ? clampWorkspace(restored.workspace, settings.workspaceCount)
          : remembered?.workspace !== undefined
            ? clampWorkspace(remembered.workspace, settings.workspaceCount)
            : clampWorkspace(settings.activeWorkspace, settings.workspaceCount);
        const pinned = restored?.pinned ?? false;
        const restoredAsBrowser = restored?.payload === "browser";
        if (restoredAsBrowser && restored?.tabs && restored.tabs.length > 1) {
          // The window's own page is the active tab; the others follow it.
          const others = restored.tabs.map((t) => t.url);
          const at = others.indexOf(bw.url);
          if (at >= 0) others.splice(at, 1);
          pendingRestoreTabsRef.current.set(bw.id, others);
        }
        const browserApp =
          !bw.isApp && !isModule && (restoredAsBrowser || pendingBrowserAppRef.current > 0);
        if (browserApp && !restoredAsBrowser) pendingBrowserAppRef.current -= 1;
        newEntries.set(bw.id, {
          browserApp,
          position: clamped.position,
          size: clamped.size,
          minimized: false,
          maximized: restored?.maximized ?? remembered?.maximized ?? false,
          fullscreen: restored?.fullscreen ?? false,
          pinned,
          tiled: null,
          zIndex: nextZ(),
          workspace,
        });
        newlyFocused = {
          id: `browser:${bw.id}`,
          workspace,
          pinned,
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
    const nextGroups = synced.roots;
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
      setMruIds((prev) => [target.id, ...prev.filter((id) => id !== target.id)]);
      piloti.windows.focusShell();
    }
  }, [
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
    updateSettings,
  ]);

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

    for (const [idx, w] of toplevels.entries()) {
      if (w.desktopId) idsToResolve.push(w.desktopId);
      if (!knownWaylandIdsRef.current.has(w.appId)) {
        const shortId = w.desktopId.replace(/\.desktop$/i, "");
        const restored =
          pendingSessionRestoreRef.current.get(w.desktopId) ??
          pendingSessionRestoreRef.current.get(shortId);
        if (restored) {
          pendingSessionRestoreRef.current.delete(w.desktopId);
          pendingSessionRestoreRef.current.delete(shortId);
        }
        const remembered = w.dialog
          ? undefined
          : lookupSpatialWindowBounds(settings.savedWindowBounds, {
              appId: shortId || w.appId,
              desktopId: w.desktopId,
              shortId,
            });
        const matched = matchAppFromWayland(w.desktopId, w.title);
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
        const rawSize = restored
          ? { width: restored.width, height: restored.height }
          : remembered?.size ?? constraints.defaultSize;
        const parentMeta = w.transientFor
          ? (newEntries.get(w.transientFor) ?? waylandMetaRef.current[w.transientFor])
          : undefined;
        const sameAppPositions: Array<{ x: number; y: number }> = [];
        for (const prevW of toplevels) {
          if (prevW.appId === w.appId) continue;
          if ((prevW.desktopId || prevW.appId) !== (w.desktopId || w.appId)) {
            continue;
          }
          const existingMeta =
            newEntries.get(prevW.appId) ?? waylandMetaRef.current[prevW.appId];
          if (existingMeta && !existingMeta.minimized) {
            sameAppPositions.push(existingMeta.position);
          }
        }
        const rawPos = restored
          ? { x: restored.x, y: restored.y }
          : parentMeta
            ? {
                x: Math.round(
                  parentMeta.position.x +
                    (parentMeta.size.width - rawSize.width) / 2
                ),
                y: Math.round(
                  parentMeta.position.y +
                    (parentMeta.size.height - rawSize.height) / 2
                ),
              }
            : computeCenteredOrCascadedPosition(
                sameAppPositions,
                rawSize,
                screenWidth,
                screenHeight,
                remembered?.position
              );
        // New windows open a few pixels under the top bar and above the dock.
        const area = getWorkArea();
        const dockInset =
          area.height > 0 ? Math.max(0, screenHeight - 30 - area.height) : 0;
        const clamped = clampWindowBounds(
          rawPos,
          rawSize,
          screenWidth,
          screenHeight,
          {
            topMargin: 8,
            bottomInset: dockInset + 8,
            minWidth: constraints.minSize.width,
            minHeight: constraints.minSize.height,
            maxWidth: constraints.maxWidth,
            maxHeight: constraints.maxHeight,
          }
        );
        const workspace = restored
          ? clampWorkspace(restored.workspace, settings.workspaceCount)
          : remembered?.workspace !== undefined
            ? clampWorkspace(remembered.workspace, settings.workspaceCount)
            : clampWorkspace(settings.activeWorkspace, settings.workspaceCount);
        const pinned = restored?.pinned ?? false;

        newEntries.set(w.appId, {
          position: clamped.position,
          size: clamped.size,
          minimized: false,
          maximized: restored?.maximized ?? remembered?.maximized ?? false,
          fullscreen: restored?.fullscreen ?? false,
          pinned,
          tiled: null,
          zIndex: nextZ(),
          workspace,
        });
        newlyMapped = {
          appId: w.appId,
          workspace,
          pinned,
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
      setMruIds((prev) => [wid, ...prev.filter((id) => id !== wid)]);
      const frame = requestAnimationFrame(() => {
        piloti.windows.focus(target.appId);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [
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
    waylandWindows,
  ]);

  // A client that changes its size hints after mapping (GTK/Qt dialogs that lay
  // out late, polkit "Details") must not stay clipped in its first frame.
  const askedSizeRef = React.useRef<Map<string, { width: number; height: number }>>(new Map());
  React.useEffect(() => {
    const updates: Array<[string, { width: number; height: number }]> = [];
    for (const w of waylandWindows) {
      if (w.parent !== undefined) continue;
      const meta = waylandMetaRef.current[w.appId];
      if (!meta || meta.maximized || meta.fullscreen || meta.tiled) continue;
      const xdgMatch = matchXdgEntryForWaylandWindow(installedXdgAppsRef.current, w.desktopId);
      const decoMode = windowDecorationModeRef.current;
      const isCsd =
        decoMode === "csd" || (decoMode === "auto" && resolveWaylandClientFrame(w, xdgMatch));
      const asked = resolveWaylandOuterConstraints(w, isCsd, meta.size).defaultSize;
      const previous = askedSizeRef.current.get(w.appId) ?? null;
      askedSizeRef.current.set(w.appId, asked);
      const next = followClientSize(w, isCsd, meta.size, previous ?? asked);
      if (next) updates.push([w.appId, next]);
    }
    for (const id of Array.from(askedSizeRef.current.keys())) {
      if (!waylandWindows.some((w) => w.appId === id)) askedSizeRef.current.delete(id);
    }
    if (updates.length === 0) return;
    const area = getWorkArea();
    const dockInset = area.height > 0 ? Math.max(0, screenHeight - 30 - area.height) : 0;
    setWaylandMeta((prev) => {
      const out = { ...prev };
      for (const [id, size] of updates) {
        const cur = out[id];
        if (!cur) continue;
        const clamped = clampWindowBounds(cur.position, size, screenWidth, screenHeight, {
          topMargin: 8,
          bottomInset: dockInset + 8,
        });
        out[id] = { ...cur, size: clamped.size, position: clamped.position };
      }
      return out;
    });
  }, [waylandWindows, screenWidth, screenHeight, setWaylandMeta]);

  // Listen to Wayland client window requests (Maximize / Fullscreen)
  React.useEffect(() => {
    let cancelled = false;
    let stopListening: (() => void) | undefined;

    (async () => {
      try {
        const res = await piloti.windows.requests();
        const listening = res.match({
          Ok: (v) => v,
          Err: (err) => {
            console.warn("[Piloti] windowRequests subscribe Err", err);
            return undefined;
          },
        });
        if (cancelled || !listening) return;
        stopListening = () => listening.stop();
        const reader = listening.items.getReader();

        while (!cancelled) {
          const { done, value: req } = await reader.read();
          if (done || !req || cancelled) break;
          console.info(
            "[Piloti] windowRequest",
            WindowRequestKind[req.kind] ?? req.kind,
            req
          );
          if (req.kind === WindowRequestKind.Maximize) {
            setWaylandMeta((prev) => {
              const cur = prev[req.appId];
              if (!cur) return prev;
              return {
                ...prev,
                [req.appId]: {
                  ...cur,
                  maximized: true,
                  fullscreen: false,
                  minimized: false,
                  zIndex: nextZ(),
                },
              };
            });
          } else if (req.kind === WindowRequestKind.Fullscreen) {
            setWaylandMeta((prev) => {
              const cur = prev[req.appId];
              if (!cur) return prev;
              return {
                ...prev,
                [req.appId]: {
                  ...cur,
                  fullscreen: true,
                  minimized: false,
                  zIndex: nextZ(),
                },
              };
            });
          } else if (
            req.kind === WindowRequestKind.Unmaximize
          ) {
            setWaylandMeta((prev) => {
              const cur = prev[req.appId];
              if (!cur) return prev;
              return {
                ...prev,
                [req.appId]: {
                  ...cur,
                  maximized: false,
                  zIndex: nextZ(),
                },
              };
            });
          } else if (req.kind === WindowRequestKind.Unfullscreen) {
            setWaylandMeta((prev) => {
              const cur = prev[req.appId];
              if (!cur || !cur.fullscreen) return prev;
              return {
                ...prev,
                [req.appId]: {
                  ...cur,
                  fullscreen: false,
                  zIndex: nextZ(),
                },
              };
            });
            for (const listener of clientWindowRequestListenersRef.current) {
              listener(req);
            }
          } else if ((req as { kind: number }).kind === 4) {
            setWaylandMeta((prev) => {
              const cur = prev[req.appId];
              if (!cur) return prev;
              return {
                ...prev,
                [req.appId]: {
                  ...cur,
                  minimized: true,
                },
              };
            });
          } else if (
            (req as { kind: number }).kind === 5 ||
            (req as { kind: number }).kind === 6
          ) {
            for (const listener of clientWindowRequestListenersRef.current) {
              listener(req);
            }
          }
        }
      } catch (err) {
        console.warn("[Piloti] windowRequests stream error", err);
      }
    })();

    return () => {
      cancelled = true;
      stopListening?.();
    };
  }, [piloti.windows, setWaylandMeta]);

  const lastWaylandStateRef = React.useRef<Map<string, string>>(new Map());

  // Synchronize xdg_toplevel Tiled / Maximized / Fullscreen states so GTK4/Libadwaita CSD apps adapt cleanly
  React.useEffect(() => {
    const toplevels = waylandWindows.filter((w) => w.parent === undefined);
    const activeIds = new Set(toplevels.map((w) => w.appId));
    for (const id of Array.from(lastWaylandStateRef.current.keys())) {
      if (!activeIds.has(id)) lastWaylandStateRef.current.delete(id);
    }
    for (const w of toplevels) {
      const meta = waylandMeta[w.appId];
      const maximized = Boolean(meta?.maximized);
      const fullscreen = Boolean(meta?.fullscreen);
      const stateKey = `${maximized ? 1 : 0}:${fullscreen ? 1 : 0}`;
      if (lastWaylandStateRef.current.get(w.appId) === stateKey) continue;
      const states: WindowState[] = [
        WindowState.TiledLeft,
        WindowState.TiledRight,
        WindowState.TiledTop,
        WindowState.TiledBottom,
      ];
      if (fullscreen) {
        states.unshift(WindowState.Fullscreen);
      } else if (maximized) {
        states.unshift(WindowState.Maximized);
      }
      try {
        piloti.windows.setStates(w.appId, states);
        lastWaylandStateRef.current.set(w.appId, stateKey);
      } catch {
        // ignore
      }
    }
  }, [piloti.windows, waylandMeta, waylandWindows]);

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

  React.useEffect(() => {
    if (waylandFocused) {
      const wid = `wayland:${waylandFocused}`;
      setFocusedWindowId(wid);
      setMruIds((prev) => [wid, ...prev.filter((id) => id !== wid)]);
    }
  }, [waylandFocused]);

  React.useEffect(() => {
    if (
      focusedWindowId &&
      !combinedWindows.some((w) => w.id === focusedWindowId && !w.minimized)
    ) {
      const topVisible = [...combinedWindows]
        .filter((w) => !w.minimized && w.workspace === settings.activeWorkspace)
        .sort((a, b) => b.zIndex - a.zIndex)[0];
      setFocusedWindowId(topVisible?.id ?? null);
    }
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

  /** Focuses a window; `below` come up right under it (the app's other windows), oldest first. */
  const focusWindow = React.useCallback(
    (windowId: string, below: readonly string[] = []) => {
      const { settings, screenWidth, screenHeight } = focusInputsRef.current;
      const windows = combinedWindowsRef.current;
      // Ask the compositor first: it is another process, and runs meanwhile.
      if (windowId.startsWith("wayland:")) {
        piloti.windows.focus(windowId.slice("wayland:".length));
      } else {
        piloti.windows.focusShell();
      }
      clearLaunchOverlays();
      setFocusedWindowId(windowId);
      const raised = [...below, windowId];
      setMruIds((prev) => [...[...raised].reverse(), ...prev.filter((id) => !raised.includes(id))]);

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
      const byId = new Map(piloti.windows.list.map((w) => [w.appId, w]));
      let cur = byId.get(appId);
      while (cur?.parent !== undefined) {
        cur = byId.get(cur.parent);
      }
      const rootAppId = cur?.appId ?? appId;
      focusWindowRef.current(`wayland:${rootAppId}`);
    });
  }, [piloti.windows]);

  const closedWindowsRef = React.useRef<Array<{
    appId: string;
    payload?: string;
    browserUrl?: string;
    extraUrls?: string[];
    waylandAppId?: string;
  }>>([]);

  const closeWindow = React.useCallback(
    (windowId: string) => {
      console.info("[Piloti] closeWindow", windowId);
      markWindowReady(windowId);
      const targetWin = combinedWindowsRef.current.find((w) => w.id === windowId);
      if (targetWin && !targetWin.waylandAppId) {
        const tabs = targetWin.browserTabs ?? [];
        const urls = tabs.map((t) => t.url).filter((u): u is string => Boolean(u));
        closedWindowsRef.current = [
          ...closedWindowsRef.current.slice(-9),
          {
            appId: targetWin.appId,
            payload: targetWin.payload,
            browserUrl: targetWin.browserUrl ?? urls[0],
            extraUrls: urls.length > 1 ? urls.slice(1) : undefined,
          },
        ];
      }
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
      setMruIds((prev) => prev.filter((id) => id !== windowId));
    },
    [piloti.browser, piloti.windows, markWindowReady]
  );

  const openBrowserTab = React.useCallback(
    (windowId: string, rawUrl?: string) => {
      if (!windowId.startsWith("browser:")) return;
      const url =
        normalizeWebUrl(rawUrl ?? "") ??
        (!compositor ? BROWSER_DEMO_HOME_URL : BROWSER_HOME_URL);
      pendingTabGroupsRef.current.push(windowId.slice("browser:".length));
      piloti.browser.open(url);
    },
    [piloti.browser, compositor]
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
    [piloti, compositor]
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
  }, [browserWindows, openBrowserTab, openModuleTab]);

  const selectBrowserTab = React.useCallback((windowId: string, tabId: string) => {
    const tab = `browser:${tabId}`;
    setFrameRoots((prev) => updateFrameStack(prev, windowId, tab, (stack) => selectTab(stack, tab)) ?? prev);
  }, []);

  const reorderBrowserTabs = React.useCallback((windowId: string, tabIds: string[]) => {
    const tabs = tabIds.map((id) => `browser:${id}`);
    setFrameRoots((prev) => updateFrameStack(prev, windowId, tabs[0], (stack) => reorderTabs(stack, tabs)) ?? prev);
  }, []);

  const pinBrowserTab = React.useCallback((windowId: string, tabId: string, pinned: boolean) => {
    const tab = `browser:${tabId}`;
    setFrameRoots((prev) => updateFrameStack(prev, windowId, tab, (stack) => pinTab(stack, tab, pinned)) ?? prev);
  }, []);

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
    [setBrowserMeta, screenWidth, screenHeight]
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
    [setBrowserMeta]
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
    [closeWindow, closedTabs, piloti.browser, saveClosedTabs]
  );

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

      if (targetWin) {
        updateSettings({
          savedWindowBounds: rememberBounds(settings.savedWindowBounds, targetWin, primaryMonitorName, {
            position: change.position ?? targetWin.position,
            size: change.size ?? targetWin.size,
          }),
        });
      }
      geometryLogRef.current.add(windowId, targetWin?.appId || windowId, change);
      patchWindow(windowId, (cur) => changedGeometry(cur, change));

      // Two windows side by side share a border: moving it resizes both.
      if (targetWin?.tiled && change.size) {
        const other = targetWin.tiled === "left" ? "right" : "left";
        const neighbor = combinedWindows
          .filter((w) => w.tiled === other && !w.minimized && !w.maximized && w.workspace === targetWin.workspace)
          .sort((a, b) => b.zIndex - a.zIndex)[0];
        const linked = neighbor && linkedResize(targetWin.tiled, targetWin, change, neighbor);
        if (neighbor && linked) patchWindow(neighbor.id, (cur) => changedGeometry(cur, linked));
      }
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
      setMruIds((prev) => [windowId, ...prev.filter((id) => id !== windowId)]);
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

  const repeatedRef = React.useRef(createRepeatGuard());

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

  // For the fallback when an app module cannot be started.
  const launchAppRef = React.useRef<
    ((appId: string, options?: { payload?: string; forceNew?: boolean; forceCsd?: boolean; inShell?: boolean }) => void) | null
  >(null);
  const launchApp = React.useCallback(
    (
      appId: string,
      options?: { payload?: string; forceNew?: boolean; forceCsd?: boolean; inShell?: boolean }
    ) => {
      const definition = APP_CATALOG.find((a) => a.id === appId);
      const plan = planLaunch(appId, options ?? {}, {
        windows: combinedWindowsRef.current,
        definition,
        programs: installedXdgApps,
        runIn: getRunIn,
        systemServices: getEngine().capabilities.systemServices,
        browserUrl:
          normalizeWebUrl(options?.payload ?? "") ??
          (!compositor ? BROWSER_DEMO_HOME_URL : BROWSER_HOME_URL),
      });
      if (plan.kind === "instead") {
        launchAppRef.current?.(plan.appId, plan.options);
        return;
      }
      clearLaunchOverlays();
      logAppLaunch(appId, options?.payload);

      switch (plan.kind) {
        case "focus": {
          // Applications is told about a link by message, not through the payload read at start.
          const link = appId === "applications" ? options?.payload : undefined;
          const { patch } = plan;
          if (patch && !link) {
            setShellWindows((prev) =>
              prev.map((w) => (w.id === plan.windowId ? { ...w, ...patch } : w))
            );
          }
          if (plan.openTab) openBrowserTab(plan.windowId, plan.openTab);
          focusWindow(plan.windowId);
          if (link) {
            const open = combinedWindowsRef.current.find((w) => w.id === plan.windowId);
            if (resolveAppModuleByUrl(open?.browserUrl)) {
              void sendToAppModule(piloti, appId, link).catch(() => {});
            } else {
              window.dispatchEvent(
                new CustomEvent("piloti:app-action", {
                  detail: { windowId: plan.windowId, actionId: `piloti:open-path:${link}` },
                }),
              );
            }
          }
          return;
        }
        case "browser":
          // Our own browser window (the web view used by web apps, with its
          // address bar and extensions), not an external browser.
          beginStartupNotification("browser");
          pendingBrowserAppRef.current += 1;
          piloti.browser.open(plan.url);
          return;
        case "module":
          if (repeatedRef.current(`module:${plan.builtin}::${options?.payload ?? ""}`)) return;
          beginStartupNotification(appId);
          void openAppModule(piloti, plan.builtin, options?.payload)
            .catch(() => false)
            .then((opened) => {
              // No module installed: open it in the shell after all.
              if (!opened) launchAppRef.current?.(appId, { ...options, inShell: true });
            });
          return;
        case "shell": {
          const catalogEntry =
            definition ?? APP_CATALOG.find((a) => a.id === plan.builtin) ?? APP_CATALOG[0];
          const resolvedAppId = definition?.id ?? plan.builtin;
          const newWin = newShellWindow({
            id: `shell:${plan.builtin}-${++nextShellWinCounter}`,
            appId: resolvedAppId,
            builtin: plan.builtin,
            definition: catalogEntry,
            payload: options?.payload,
            isolated: plan.isolated,
            forceCsd: options?.forceCsd,
            remembered: lookupSpatialWindowBounds(settings.savedWindowBounds, {
              appId: resolvedAppId,
              payload: options?.payload,
            }),
            windows: combinedWindowsRef.current,
            screen: { width: screenWidth, height: screenHeight },
            workspaces: { active: settings.activeWorkspace, count: settings.workspaceCount },
            zIndex: nextZ(),
          });
          beginStartupNotification(resolvedAppId);
          if (newWin.workspace !== settings.activeWorkspace) {
            updateSettings({ activeWorkspace: newWin.workspace });
          }
          combinedWindowsRef.current = [...combinedWindowsRef.current, newWin];
          setShellWindows((prev) => {
            if (
              !options?.forceNew &&
              prev.some((w) => w.appId === resolvedAppId && (!DOCUMENT_SCOPED_APP_IDS.has(appId) || !options?.payload || w.payload === options.payload))
            ) {
              return prev;
            }
            return [...prev, newWin];
          });
          setFocusedWindowId(newWin.id);
          setMruIds((prev) => [newWin.id, ...prev]);
          piloti.windows.focusShell();
          return;
        }
        case "program": {
          if (plan.argv[0] === "kitty" && plan.argv[1] === "-e" && plan.argv.length > 2) {
            const cmd = plan.argv
              .slice(2)
              .map((a) => (/^[A-Za-z0-9_./:=+-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`))
              .join(" ");
            launchApp("terminal", { payload: `exec:${cmd}`, forceNew: true });
            return;
          }
          // A Linux process, with XDG startup notification.
          if (!options?.forceNew && repeatedRef.current(`${appId.toLowerCase()}::${options?.payload ?? ""}`)) {
            return;
          }
          beginStartupNotification(appId);
          launchDesktopCommand(piloti, plan.argv);
        }
      }
    },
    [
      beginStartupNotification,
      clearLaunchOverlays,
      piloti,
      focusWindow,
      installedXdgApps,
      compositor,
      openBrowserTab,
      screenHeight,
      screenWidth,
      settings.activeWorkspace,
      settings.savedWindowBounds,
      settings.workspaceCount,
      updateSettings,
    ]
  );

  launchAppRef.current = launchApp;

  const reopenLastClosedWindow = React.useCallback((): boolean => {
    const last = closedWindowsRef.current.pop();
    if (!last) return false;
    launchApp(last.appId, {
      forceNew: true,
      ...(last.payload ? { payload: last.payload } : {}),
      ...(last.browserUrl ? { url: last.browserUrl } : {}),
    });
    return true;
  }, [launchApp]);

  const openWebUrl = React.useCallback(
    (
      rawUrl: string,
      options?: { asApp?: boolean; appId?: string; title?: string }
    ) => {
      const normalized = normalizeWebUrl(rawUrl);
      if (!normalized) return;
      clearLaunchOverlays();
      const matchedWebApp = findMatchingWebApp(
        normalized,
        settings.installedWebApps
      );
      const resolvedAppId = options?.appId ?? matchedWebApp?.id;
      const resolvedTitle = options?.title ?? matchedWebApp?.title;
      const canonical = canonicalizeWebUrl(normalized);
      if (canonical) {
        const existing = combinedWindows.find(
          (w) =>
            w.browserUrl &&
            canonicalizeWebUrl(w.browserUrl) === canonical &&
            (!resolvedAppId || w.appId === resolvedAppId)
        );
        if (existing) {
          focusWindow(existing.id);
          return;
        }
      }
      console.info("[Piloti] openWebUrl", normalized);
      beginStartupNotification(
        resolvedAppId ??
          (options?.asApp && canonical ? `webview:${canonical}` : "browser")
      );
      if (resolvedTitle) {
        pendingWebTitlesRef.current.set(
          resolvedAppId ?? normalized,
          resolvedTitle
        );
        pendingWebTitlesRef.current.set(normalized, resolvedTitle);
      }
      if (options?.asApp) {
        piloti.browser.openApp(normalized, {
          id: resolvedAppId ?? normalized,
          reuse: AppReuse.Focus,
        });
      } else {
        const browserWin = resolvedAppId
          ? undefined
          : combinedWindows.find((w) => w.appId === "browser" && w.browserWindowId);
        if (browserWin) {
          openBrowserTab(browserWin.id, normalized);
          focusWindow(browserWin.id);
        } else {
          if (!resolvedAppId) pendingBrowserAppRef.current += 1;
          piloti.browser.open(normalized);
        }
      }
    },
    [
      openBrowserTab,
      beginStartupNotification,
      clearLaunchOverlays,
      combinedWindows,
      piloti.browser,
      focusWindow,
      settings.installedWebApps,
    ]
  );

  const launchXdgApp = React.useCallback(
    (entry: XdgDesktopEntry, actionId?: string) => {
      clearLaunchOverlays();
      logAppLaunch(entry.desktopId, actionId);
      const execCmd = entry.execArgv[0];
      if (execCmd === "piloti-webapp" && entry.execArgv[1]) {
        openWebUrl(entry.execArgv[1], {
          asApp: true,
          title: entry.name,
        });
        return;
      }
      const builtinExecMap: Record<string, string> = {
        "piloti-files": "nautilus",
        "piloti-shell": "terminal",
        "piloti-terminal": "terminal",
        "piloti-texts": "texts",
        "piloti-calculator": "calculator",
        "piloti-selfies": "selfies",
        "piloti-monitor": "monitor",
        "piloti-logs": "logs",
        "piloti-browser": "browser",
        "piloti-images": "images",
        "piloti-login": "login-screen",
        "piloti-appstore": "applications",
        "piloti-applications": "applications",
        "piloti-app-store": "applications",
        "piloti-console": "console",
        "piloti-desktop": "console",
        "piloti-devtools": "console",
        "piloti-settings": "settings",
      };
      if (execCmd && builtinExecMap[execCmd]) {
        launchApp(builtinExecMap[execCmd]);
        return;
      }
      if (!systemServices) {
        const lower = `${entry.desktopId} ${entry.appId}`.toLowerCase();
        if (lower.includes("settings") || lower.includes("controlcenter")) {
          launchApp("settings", { forceCsd: true });
          return;
        }
      }
      if (entry.terminal || (execCmd === "kitty" && entry.execArgv[1] === "-e")) {
        const cmd = entryCommand(entry, actionId);
        const inner = cmd?.argv[0] === "kitty" && cmd.argv[1] === "-e" ? cmd.argv.slice(2) : cmd?.argv;
        if (inner && inner.length > 0) {
          const line = inner
            .map((a) => (/^[A-Za-z0-9_./:=+-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`))
            .join(" ");
          launchApp("terminal", { payload: `exec:${line}`, forceNew: true });
          return;
        }
      }
      // `launchXdgEntry` begins the startup notification, and ends it if the app fails.
      launchXdgEntry(entry, actionId);
    },
    [
      clearLaunchOverlays,
      systemServices,
      launchApp,
      launchXdgEntry,
      openWebUrl,
    ]
  );

  const openFileWithXdgApp = React.useCallback(
    (entry: XdgDesktopEntry, path: string) => {
      clearLaunchOverlays();
      logAppLaunch(entry.desktopId);
      if (entry.terminal) {
        const cmd = entryCommand(entry, undefined, [path]);
        const inner = cmd?.argv[0] === "kitty" && cmd.argv[1] === "-e" ? cmd.argv.slice(2) : cmd?.argv;
        if (inner && inner.length > 0) {
          const line = inner
            .map((a) => (/^[A-Za-z0-9_./:=+-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`))
            .join(" ");
          launchApp("terminal", { payload: `exec:${line}`, forceNew: true });
          return;
        }
      }
      launchXdgEntry(entry, undefined, [path]);
    },
    [clearLaunchOverlays, launchApp, launchXdgEntry]
  );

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
    const shown = combinedWindows.filter(
      (w) => !w.minimized && (w.pinned || w.workspace === settings.activeWorkspace)
    );
    if (shown.some((w) => w.id === focusedWindowId)) return;
    const top = shown.sort((a, b) => b.zIndex - a.zIndex)[0];
    if (top) focusWindow(top.id);
    else clearFocusedWindow();
  }, [
    clearFocusedWindow,
    combinedWindows,
    focusWindow,
    focusedWindowId,
    settings.activeWorkspace,
  ]);

  const switchWorkspace = React.useCallback(
    (delta: -1 | 1) => {
      const next = Math.max(
        1,
        Math.min(settings.workspaceCount, settings.activeWorkspace + delta)
      );
      if (next !== settings.activeWorkspace) {
        console.info(`[Piloti] switched to workspace ${next}`);
        updateSettings({ activeWorkspace: next });
      }
    },
    [settings.activeWorkspace, settings.workspaceCount, updateSettings]
  );

  const switchToWorkspace = React.useCallback(
    (workspace: number) => {
      const target = Math.max(1, Math.min(settings.workspaceCount, workspace));
      if (target !== settings.activeWorkspace) {
        console.info(`[Piloti] switched to workspace ${target}`);
        updateSettings({ activeWorkspace: target });
      }
    },
    [settings.activeWorkspace, settings.workspaceCount, updateSettings]
  );

  const moveWindowByWorkspaceDelta = React.useCallback(
    (delta: -1 | 1) => {
      if (!focusedWindowId) return;
      const target = Math.max(
        1,
        Math.min(settings.workspaceCount, settings.activeWorkspace + delta)
      );
      if (target !== settings.activeWorkspace) {
        moveWindowToWorkspace(focusedWindowId, target);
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
    setLauncherOpen,
    setControlPanelOpen,
  });

  useSessionPersistence({
    combinedWindows,
    primaryMonitorName,
    restoreWindowsOnLogin: settings.restoreWindowsOnLogin,
    sessionHydratedRef,
  });

  const workspaceWindows = React.useMemo(
    () =>
      combinedWindows.filter(
        (w) => w.pinned || w.workspace === settings.activeWorkspace
      ),
    [combinedWindows, settings.activeWorkspace]
  );

  React.useEffect(() => {
    const onOpenPath = (e: Event) => {
      const filePath = (e as CustomEvent<{ path?: string }>).detail?.path;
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
    window.addEventListener("piloti:open-path", onOpenPath);
    return () => window.removeEventListener("piloti:open-path", onOpenPath);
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

