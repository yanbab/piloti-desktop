/// <reference types="@domicile-desktop/react/elements" />
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";
import { dockReach, resolveEffectiveZIndices } from "@/core/windows/tiling";
import { WorkspaceTransition, useWorkspaceSwitch } from "@/shell/windows/WorkspaceTransition";
import { useWorkspaceReveal } from "@/shell/windows/use-workspace-reveal";
import { logAppEvent, recordAppReady } from "@/core/util/perf-log";
import * as React from "react";
import { createPortal } from "react-dom";
import { currentTopZ } from "@/ui/context/windows/z-order";
import { emitShellEvent, onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";
import { usePiloti } from "@/platform/shared/piloti";
import { WindowRequestKind } from "@domicile-desktop/sdk/window-state";
import { moduleInstance, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { WindowMenuItems } from "@/ui/components/elements/WindowMenuButton";
import {
  getAppSetting,
  getAppSettingsVersion,
  subscribeAppSettings,
} from "@/core/config/app-settings";
import { WindowFrame, WindowView, type WindowFrameApi } from "@/shell/windows/WindowFrame";
import { useStoreSelector } from "@/ui/context/windows/window-manager-store";
import {
  consumeLaunchOriginRect,
  type LaunchOriginRect,
} from "@/core/windows/launch-origin";
import { computeOverviewWindowLayouts, overviewFrameOf } from "@/shell/overview/overview-layout";
import {
  getWindowPresentations,
  presentationTransform,
  pruneWindowPresentations,
  setWorkArea,
  subscribeWindowPresentation,
} from "@/core/windows/window-presentation";
import { DesktopIconsApp } from "@/shell/desktop/DesktopIconsApp";
import { DropdownMenu, DropdownMenuContent } from "@/ui/components/ui/dropdown-menu";
import {
  type WindowContextValue,
  type WindowHandle,
  type SnapPreview, type WindowResizeEdge
} from "@/ui/components/ui/window";
import {
  useWindowActions,
  useWindowManagerSelector,
  type DesktopWindowInstance, useDesktopSettings,
  useSettingsSelector
} from "@/ui/context/DesktopStateContext";
import { shallowEqual } from "@/ui/context/windows/window-manager-store";
import { cn } from "@/core/util/utils";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { showsBrowserTabs } from "@/shell/windows/WindowBody";
import { createTabDock } from "@/shell/windows/browser-tab-drop";
import { browserTabSurfaceId, browserTabsOf } from "@/shell/windows/BrowserTabsSurface";
import { dismissOpenPopups } from "@/shell/windows/dismiss-popups";

const DOMICILE_RESIZE_EDGE_MAP: Record<number, WindowResizeEdge> = {
  1: "n",
  2: "s",
  4: "w",
  5: "nw",
  6: "sw",
  8: "e",
  9: "ne",
  10: "se",
};

/** Frames a restored window has to become able to take the keyboard (about half a second). */
const FOCUS_TRIES = 30;

export function WindowManager() {
  const piloti = usePiloti();
  const { compositor } = useCapabilities();
  const settings = useDesktopSettings(["activeWorkspace", "darkReaderWebEnabled", "debugMode", "demoExtensionEnabled", "dockAutoHide", "dockPosition", "dockSize", "installedWebApps", "pinnedAppIds", "pinnedExtensionIds", "windowButtonLayout", "windowDecorationMode"]);
  const reducedMotion = useSettingsSelector((v) => v.reducedMotion);
  const {
    windows,
    workspaceWindows,
    waylandPopups,
    focusedWindowId,
    altTabStore,
    overviewOpen,
    launcherOpen,
    controlPanelOpen,
    clearFocusedWindow,
    getDockRef,
    subscribeClientWindowRequest,
    moveBrowserTab,
  } = useWindowManagerSelector(
    (wm) => ({
      windows: wm.windows,
      workspaceWindows: wm.workspaceWindows,
      waylandPopups: wm.waylandPopups,
      focusedWindowId: wm.focusedWindowId,
      altTabStore: wm.altTabStore,
      overviewOpen: wm.overviewOpen,
      launcherOpen: wm.launcherOpen,
      controlPanelOpen: wm.controlPanelOpen,
      clearFocusedWindow: wm.clearFocusedWindow,
      getDockRef: wm.getDockRef,
      subscribeClientWindowRequest: wm.subscribeClientWindowRequest,
      moveBrowserTab: wm.moveBrowserTab,
    }),
    shallowEqual,
  );
  const altTabOpen = useStoreSelector(altTabStore, (s) => s.open);
  const {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    tileWindow,
    updateWindowGeometry,
  } = useWindowActions();
  // A window with a single tab docks into another's tabs when carried onto its tab bar.
  const moveTabRef = React.useRef(moveBrowserTab);
  moveTabRef.current = moveBrowserTab;
  const docksRef = React.useRef(new Map<string, ReturnType<typeof createTabDock>>());
  const dockOf = (win: DesktopWindowInstance) => {
    if (!win.id.startsWith("browser:") || browserTabsOf(win).length !== 1) return undefined;
    let dock = docksRef.current.get(win.id);
    if (!dock) {
      dock = createTabDock(
        win.id,
        ({ windowId, index }) => {
          const tabId = win.browserWindowId;
          if (tabId) moveTabRef.current(win.id, tabId, windowId, index);
        },
        win.appId,
      );
      docksRef.current.set(win.id, dock);
    }
    return dock;
  };

  // The window area's box: popups are drawn on the page's top layer, above the dock.
  const stageBoxRef = React.useRef<HTMLDivElement | null>(null);
  const lastPointerRef = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const windowHandlesRef = React.useRef<Map<string, WindowHandle>>(new Map());
  const windowElementsRef = React.useRef<Map<string, HTMLDivElement>>(
    new Map()
  );
  const windowOriginsRef = React.useRef<Map<string, LaunchOriginRect>>(
    new Map()
  );
  const animatedOpenedRef = React.useRef<Set<string>>(new Set());
  const [domReadyIds, setDomReadyIds] = React.useState<Set<string>>(
    () => new Set()
  );
  // Log each window's life, to see how long apps take to show.
  const loggedWindowsRef = React.useRef<Map<string, string>>(new Map());
  const readyLoggedRef = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    const logged = loggedWindowsRef.current;
    for (const win of windows) {
      if (logged.has(win.id)) continue;
      logged.set(win.id, win.appId);
      logAppEvent(win.appId, "window created");
    }
    const open = new Set(windows.map((w) => w.id));
    for (const [id, appId] of logged) {
      if (open.has(id)) continue;
      logged.delete(id);
      readyLoggedRef.current.delete(id);
      logAppEvent(appId, "closed");
    }
  }, [windows]);
  const windowsRef = React.useRef(windows);
  windowsRef.current = windows;
  const handleDomReady = React.useCallback((id: string) => {
    const appId = loggedWindowsRef.current.get(id);
    if (appId && !readyLoggedRef.current.has(id)) {
      readyLoggedRef.current.add(id);
      // A frame says itself when its app is drawn (`IsolatedAppFrame`).
      if (!windowsRef.current.find((w) => w.id === id)?.isolated) recordAppReady(appId, false);
    }
    setDomReadyIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);
  const [closingWindowIds, setClosingWindowIds] = React.useState<Set<string>>(
    () => new Set()
  );
  const [darkReaderByWindowId, setDarkReaderByWindowId] = React.useState<
    Record<string, boolean>
  >({});
  const toggleDarkReaderForWindow = React.useCallback(
    (windowId: string) => {
      setDarkReaderByWindowId((prev) => ({
        ...prev,
        [windowId]: !(prev[windowId] ?? Boolean(settings.darkReaderWebEnabled)),
      }));
    },
    [settings.darkReaderWebEnabled]
  );

  React.useLayoutEffect(() => {
    const activeIds = new Set(windows.map((w) => w.id));
    for (const id of Array.from(animatedOpenedRef.current)) {
      if (!activeIds.has(id)) {
        animatedOpenedRef.current.delete(id);
        windowOriginsRef.current.delete(id);
      }
    }
    for (const id of Array.from(docksRef.current.keys())) {
      if (!activeIds.has(id)) docksRef.current.delete(id);
    }
    setDomReadyIds((prev) => {
      let changed = false;
      for (const id of prev) {
        if (!activeIds.has(id)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (activeIds.has(id)) next.add(id);
      }
      return next;
    });

    for (const win of windows) {
      if (win.ready === false) continue;
      if (win.builtinComponent && !domReadyIds.has(win.id)) continue;
      if (animatedOpenedRef.current.has(win.id)) continue;
      animatedOpenedRef.current.add(win.id);
      if (win.minimized || reducedMotion || settings.debugMode) continue;

      let origin =
        windowOriginsRef.current.get(win.id) ?? consumeLaunchOriginRect();
      if (!origin) {
        const dockEl = getDockRef(win.appId)?.current;
        if (dockEl) {
          const r = dockEl.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            origin = { left: r.left, top: r.top, width: r.width, height: r.height };
          }
        }
      }
      if (!origin) continue;
      windowOriginsRef.current.set(win.id, origin);

      const el = windowElementsRef.current.get(win.id);
      if (!el) continue;
      const originCx = origin.left + origin.width / 2;
      const originCy = origin.top + origin.height / 2;
      const winCx = win.position.x + win.size.width / 2;
      const winCy = win.position.y + win.size.height / 2;
      const dx = Math.round(originCx - winCx);
      const dy = Math.round(originCy - winCy);
      const scale = Math.max(
        0.12,
        Math.min(0.45, origin.width / Math.max(120, win.size.width))
      );

      el.style.transition = "none";
      el.style.transformOrigin = "center center";
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;
      void el.offsetWidth;
      el.style.transition = fxTransition(FX_DURATION.open, "settle", "transform");
      el.style.transform = "translate3d(0px, 0px, 0px) scale(1)";
      window.setTimeout(() => {
        if (windowElementsRef.current.get(win.id) === el) {
          el.style.transformOrigin = "top left";
          // React set this once and won't again: the open timing would stay.
          el.style.transition = fxTransition(FX_DURATION.scale, "settle", "transform");
        }
      }, FX_DURATION.open + 10);
    }
  }, [domReadyIds, getDockRef, reducedMotion, settings.debugMode, windows]);

  const handleAnimatedClose = React.useCallback(
    (win: DesktopWindowInstance) => {
      if (closingWindowIds.has(win.id)) return;
      const allowed = emitShellEvent(
        "piloti:before-close-window",
        { windowId: win.id },
        { cancelable: true },
      );
      if (!allowed) return;
      // A module may refuse: don't fade out a window that is going to stay.
      if (resolveAppModuleByUrl(win.browserUrl)) {
        closeWindow(win.id);
        return;
      }
      const el = windowElementsRef.current.get(win.id);
      if (!el || reducedMotion) {
        closeWindow(win.id);
        return;
      }

      setClosingWindowIds((prev) => new Set(prev).add(win.id));
      const fade = FX_DURATION.fade;
      el.style.transition = fxTransition(fade, "fade", "opacity");
      el.style.opacity = "0";
      window.setTimeout(() => {
        setClosingWindowIds((prev) => {
          const next = new Set(prev);
          next.delete(win.id);
          return next;
        });
        closeWindow(win.id);
      }, fade);
    },
    [closeWindow, closingWindowIds, reducedMotion]
  );

  React.useEffect(() => {
    const onRequestAnimatedClose = (detail: { windowId: string }) => {
      const windowId = detail?.windowId;
      if (!windowId) return;
      const win = windows.find((w) => w.id === windowId);
      if (win) {
        handleAnimatedClose(win);
      } else {
        closeWindow(windowId);
      }
    };
    return onShellEvent("piloti:request-animated-close", onRequestAnimatedClose);
  }, [closeWindow, handleAnimatedClose, windows]);
  const [windowContextMenu, setWindowContextMenu] = React.useState<{
    windowId: string;
    x: number;
    y: number;
  } | null>(null);

  const lastDomFocusedIdRef = React.useRef<string | null>(null);
  const workspaceWindowsRef = React.useRef(workspaceWindows);
  workspaceWindowsRef.current = workspaceWindows;
  const focusWindowRef = React.useRef(focusWindow);
  focusWindowRef.current = focusWindow;

  const heldPressRef = React.useRef<{
    pointerId: number;
    button: number;
    clientX: number;
    clientY: number;
    targetAppId: string | null;
  } | null>(null);

  React.useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      const targetAppId =
        e.target instanceof Element
          ? (e.target.closest("app")?.getAttribute("app-id") ?? null)
          : null;
      heldPressRef.current = {
        pointerId: e.pointerId,
        button: e.button,
        clientX: e.clientX,
        clientY: e.clientY,
        targetAppId,
      };
    };
    const onPointerMove = (e: PointerEvent) => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      if (heldPressRef.current && e.pointerId === heldPressRef.current.pointerId) {
        heldPressRef.current.clientX = e.clientX;
        heldPressRef.current.clientY = e.clientY;
      }
    };
    const onPointerEnd = (e: PointerEvent) => {
      if (heldPressRef.current && e.pointerId === heldPressRef.current.pointerId) {
        heldPressRef.current = null;
      }
    };
    window.addEventListener("pointerdown", onPointerDown, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointermove", onPointerMove, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointerup", onPointerEnd, {
      capture: true,
      passive: true,
    });
    window.addEventListener("pointercancel", onPointerEnd, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, {
        capture: true,
      });
      window.removeEventListener("pointermove", onPointerMove, {
        capture: true,
      });
      window.removeEventListener("pointerup", onPointerEnd, {
        capture: true,
      });
      window.removeEventListener("pointercancel", onPointerEnd, {
        capture: true,
      });
    };
  }, []);

  // A module's titlebar control dragged past the threshold: the window follows
  // the pointer (the page reports where it is, in its own coordinates).
  React.useEffect(() => {
    const onModuleDrag = (detail: ShellEventMap["piloti:module-drag-window"]) => {
      const d = detail;
      if (!d.on || d.x === undefined || d.y === undefined) return;
      const win = workspaceWindowsRef.current.find((w) => moduleInstance(w.browserUrl) === d.instance);
      const view = win && document.querySelector(`[data-module-view="${CSS.escape(win.id)}"]`);
      if (!win || !view) return;
      const rect = view.getBoundingClientRect();
      focusWindowRef.current(win.id);
      windowHandlesRef.current.get(win.id)?.startMove(rect.left + d.x, rect.top + d.y);
    };
    return onShellEvent("piloti:module-drag-window", onModuleDrag);
  }, []);

  React.useEffect(() => {
    return subscribeClientWindowRequest((req) => {
      const targetWin = workspaceWindowsRef.current.find(
        (w) => w.waylandAppId === req.appId
      );
      const handle = targetWin
        ? windowHandlesRef.current.get(targetWin.id)
        : undefined;
      if (!targetWin || !handle) return;
      focusWindowRef.current(targetWin.id);
      const rawReq = req as { kind: number; edges?: number };
      const held = heldPressRef.current;
      console.info(
        `[Piloti] client window request kind=${rawReq.kind} app=${req.appId} held=${held ? held.pointerId : "none"}`
      );
      if (!held) {
        // The button was already released before the async request arrived; drop it
        // so the window does not get stuck following the cursor.
        return;
      }
      if (held.targetAppId && held.targetAppId !== req.appId) {
        // Ignore stray startup/background requests (e.g. unset_fullscreen on launch)
        // when the active press belongs to a different window.
        return;
      }
      // On domicile 1.2.0-1 (pre-#2049), GTK4 apps (e.g. Nautilus, GNOME Flatpaks) emit
      // xdg_toplevel.unset_fullscreen (kind 3) right when a headerbar drag begins.
      // Because `held` guarantees a live pointer press on this window, accepting
      // Unfullscreen when not fullscreen enables GTK4 headerbar moves while still
      // ignoring startup/no-press unset_fullscreen events.
      // Omit `pointerId` so Wayland `<app>` drags use `window` capture listeners;
      // calling `setPointerCapture` from an async IPC callback after an `<app>`
      // pointerdown immediately triggers `lostpointercapture` in Chromium.
      if (
        rawReq.kind === 5 ||
        (req.kind === WindowRequestKind.Unfullscreen && !targetWin.fullscreen)
      ) {
        handle.startMove(held.clientX, held.clientY);
      } else if (rawReq.kind === 6 && typeof rawReq.edges === "number") {
        const edge = DOMICILE_RESIZE_EDGE_MAP[rawReq.edges];
        if (edge) handle.startResize(edge, held.clientX, held.clientY);
      }
    });
  }, [subscribeClientWindowRequest]);

  const [modifierGrabActive, setModifierGrabActive] = React.useState(false);
  const [snapPreview, setSnapPreview] = React.useState<
    SnapPreview | null
  >(null);

  React.useEffect(() => {
    const syncModifier = (e: KeyboardEvent) => {
      // With another key it is a shortcut (Alt+Tab, Alt+W), not a drag to come.
      const alone = e.type !== "keydown" || ["Alt", "AltGraph", "Meta", "Shift", "Control"].includes(e.key);
      setModifierGrabActive(alone && (e.altKey || e.metaKey));
    };
    const clearModifier = () => setModifierGrabActive(false);
    // A key released in an app's window never reaches the shell: the next
    // pointer event over the shell says whether it is still held.
    const checkPointer = (e: PointerEvent) => {
      if (!e.altKey && !e.metaKey) setModifierGrabActive(false);
    };
    window.addEventListener("pointermove", checkPointer, true);
    window.addEventListener("pointerdown", checkPointer, true);

    window.addEventListener("keydown", syncModifier);
    window.addEventListener(
      "domicile-guest-keydown",
      syncModifier as EventListener
    );
    window.addEventListener("keyup", syncModifier);
    window.addEventListener("blur", clearModifier);
    return () => {
      window.removeEventListener("keydown", syncModifier);
      window.removeEventListener(
        "domicile-guest-keydown",
        syncModifier as EventListener
      );
      window.removeEventListener("keyup", syncModifier);
      window.removeEventListener("blur", clearModifier);
      window.removeEventListener("pointermove", checkPointer, true);
      window.removeEventListener("pointerdown", checkPointer, true);
    };
  }, []);

  // Alt+W or Alt+1 pressed in an app: its release goes to the next window, so
  // the shell would still take the first click there for a drag.
  React.useEffect(() => setModifierGrabActive(false), [workspaceWindows.length, settings.activeWorkspace]);

  const [keyboardAsks, setKeyboardAsks] = React.useState(0);
  const keyboardGivenRef = React.useRef(0);
  React.useEffect(() => onShellEvent("piloti:keyboard-to-window", () => setKeyboardAsks((n) => n + 1)), []);

  React.useEffect(() => {
    const asked = keyboardGivenRef.current !== keyboardAsks;
    if (launcherOpen || controlPanelOpen || altTabOpen || overviewOpen) {
      // Allow re-focusing the active window once shell overlays close.
      lastDomFocusedIdRef.current = null;
      return;
    }
    if (!focusedWindowId) {
      lastDomFocusedIdRef.current = null;
      return;
    }
    if (!asked && lastDomFocusedIdRef.current === focusedWindowId) return;

    const targetWin = workspaceWindowsRef.current.find(
      (w) => w.id === focusedWindowId && !w.minimized
    );
    if (!targetWin) return;

    // Noted as done in the frame only: a window opening or closing before it
    // cancels it, and the next run must still give the keyboard.
    let tries = 0;
    const done = () => {
      lastDomFocusedIdRef.current = targetWin.id;
      keyboardGivenRef.current = keyboardAsks;
    };
    const give = () => {
      if (targetWin.waylandAppId && compositor) {
        done();
        if (piloti.windows.focused !== targetWin.waylandAppId) {
          piloti.windows.focus(targetWin.waylandAppId);
        }
        return;
      }

      if (piloti.windows.focused !== undefined) {
        piloti.windows.focusShell();
      }
      const el = windowElementsRef.current.get(targetWin.id);
      if (!el) return;
      const active = document.activeElement;
      if (el.contains(active)) {
        // A view can be the active element without passing the keys on: take it again.
        if (asked && active instanceof HTMLElement && active.matches("webview, iframe")) {
          active.blur();
          active.focus({ preventScroll: true });
        }
        done();
        return;
      }
      const preferred = el.querySelector<HTMLElement>(
        "webview, iframe, [autofocus], [data-window-autofocus]"
      );
      (preferred ?? el).focus({ preventScroll: true });
      // A window coming back from the Dock refuses it until it shows.
      if (!el.contains(document.activeElement) && ++tries < FOCUS_TRIES) {
        frame = requestAnimationFrame(give);
        return;
      }
      done();
    };
    let frame = requestAnimationFrame(give);

    return () => cancelAnimationFrame(frame);
  }, [
    altTabOpen,
    launcherOpen,
    controlPanelOpen,
    piloti.windows,
    overviewOpen,
    focusedWindowId,
    compositor,
    workspaceWindows.length,
    keyboardAsks,
  ]);

  /**
   * A press anywhere in a window raises it, even on content that stops the
   * event (icon views, info panes). Also when focused but under a shell window
   * (About Computer). The views are portalled (`SurfacePortal`), so their
   * events do not pass the window's own handler: both call this.
   */
  const raiseOnPress = (win: { id: string; zIndex: number; waylandAppId?: string }) => {
    if (focusedWindowId !== win.id || win.zIndex < currentTopZ()) focusWindow(win.id);
    if (win.waylandAppId && compositor) keyboardBackOnRelease(win.id, win.waylandAppId);
  };

  // A press on the header the shell draws gives the shell the keyboard, after
  // this handler has run: the native window takes it back on release. Not from
  // a button or a menu, which keep it or act on the window.
  const keyboardBackOnRelease = (windowId: string, appId: string) => {
    const stop = () => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointerdown", stop, true);
    };
    const release = (e: PointerEvent) => {
      stop();
      if ((e.target as Element).closest?.('button, [role="menu"]')) return;
      window.setTimeout(() => {
        if (windowsRef.current.some((w) => w.id === windowId && !w.minimized)) piloti.windows.focus(appId);
      }, 50);
    };
    window.addEventListener("pointerup", release, true);
    // A release the shell never hears of must not act on a later one.
    window.addEventListener("pointerdown", stop, true);
  };

  const dockPosition = settings.dockPosition ?? "bottom";
  const dockEdgeClearance = dockReach(settings.dockSize, settings.dockAutoHide);
  const bottomDockClearance = dockPosition === "bottom" ? dockEdgeClearance : 0;
  const leftDockClearance = dockPosition === "left" ? dockEdgeClearance : 0;
  const rightDockClearance = dockPosition === "right" ? dockEdgeClearance : 0;

  const workspaceStageRef = React.useRef<HTMLDivElement | null>(null);

  // Plugin presentations (Picture-in-Picture…): scaled like the overview,
  // without changing the window's real geometry.
  const windowPresentations = React.useSyncExternalStore(
    subscribeWindowPresentation,
    getWindowPresentations,
    getWindowPresentations,
  );
  const appSettingsVersion = React.useSyncExternalStore(
    subscribeAppSettings,
    getAppSettingsVersion,
    getAppSettingsVersion,
  );
  const [stageSize, setStageSize] = React.useState({ width: 0, height: 0 });
  React.useEffect(() => {
    const stage = workspaceStageRef.current;
    if (!stage) return;
    const update = () =>
      setStageSize({ width: stage.clientWidth, height: stage.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  // Same rectangle a maximized window fills.
  const workArea = React.useMemo(
    () => ({
      x: leftDockClearance,
      y: 0,
      width: Math.max(0, stageSize.width - leftDockClearance - rightDockClearance),
      height: Math.max(0, stageSize.height - bottomDockClearance),
    }),
    [stageSize, leftDockClearance, rightDockClearance, bottomDockClearance],
  );
  React.useEffect(() => {
    setWorkArea(workArea);
  }, [workArea]);
  const outgoingWorkspace = useWorkspaceSwitch(settings.activeWorkspace, workspaceStageRef);
  const overviewLayouts = React.useMemo(() => {
    if (!overviewOpen || typeof window === "undefined") return null;
    const stage = { width: window.innerWidth, height: window.innerHeight - 30 };
    const frame = overviewFrameOf(workArea, stage);
    const map = computeOverviewWindowLayouts(workspaceWindows, stage.width, stage.height, frame);
    if (outgoingWorkspace && outgoingWorkspace.workspace !== settings.activeWorkspace) {
      const outgoingWins = windows.filter((w) => !w.pinned && w.workspace === outgoingWorkspace.workspace);
      for (const [id, layout] of computeOverviewWindowLayouts(outgoingWins, stage.width, stage.height, frame)) {
        map.set(id, layout);
      }
    }
    return map;
  }, [overviewOpen, workspaceWindows, windows, outgoingWorkspace, settings.activeWorkspace, workArea]);
  React.useEffect(() => {
    pruneWindowPresentations(new Set(windows.map((w) => w.id)));
  }, [windows]);

  React.useEffect(() => {
    let cleanupTimer = 0;
    const onZoomFromThumb = (detail: ShellEventMap["piloti:workspace-zoom-from-thumb"]) => {
      const stage = workspaceStageRef.current;
      if (!stage || !detail || !detail.width || !detail.height) return;
      const stageRect = stage.getBoundingClientRect();
      if (stageRect.width <= 0 || stageRect.height <= 0) return;

      const scaleX = detail.width / stageRect.width;
      const scaleY = detail.height / stageRect.height;
      const dx = (detail.left ?? 0) - stageRect.left;
      const dy = (detail.top ?? 0) - stageRect.top;

      window.clearTimeout(cleanupTimer);
      stage.style.transition = "none";
      stage.style.transformOrigin = "top left";
      stage.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scaleX}, ${scaleY})`;
      // The workspace changes right after: no slide on top of the zoom.
      stage.dataset.zooming = "";
      void stage.offsetWidth;
      stage.style.transition = fxTransition(FX_DURATION.overview, "settle", "transform");
      stage.style.transform = "translate3d(0, 0, 0) scale(1, 1)";
      cleanupTimer = window.setTimeout(() => {
        stage.style.transition = "";
        stage.style.transformOrigin = "";
        stage.style.transform = "";
        delete stage.dataset.zooming;
      }, FX_DURATION.overview + 20);
    };
    const offZoomFromThumb = onShellEvent("piloti:workspace-zoom-from-thumb", onZoomFromThumb);
    return () => {
      window.clearTimeout(cleanupTimer);
      offZoomFromThumb();
    };
  }, []);

  React.useEffect(() => {
    const onWindowBlur = () => {
      const activeEl = document.activeElement;
      if (activeEl?.tagName === "IFRAME") {
        const winId = activeEl
          .closest("[data-window-id]")
          ?.getAttribute("data-window-id");
        if (winId) {
          focusWindowRef.current(winId);
        }
        dismissOpenPopups();
      }
    };
    window.addEventListener("blur", onWindowBlur);
    return () => window.removeEventListener("blur", onWindowBlur);
  }, []);

  const renderedWindows = windows;

  // The windows of the active workspace, topmost first, come back one after another.
  const activeWorkspaceIds = React.useMemo(
    () =>
      renderedWindows
        .filter((w) => w.pinned || w.workspace === settings.activeWorkspace)
        .sort((a, b) => b.zIndex - a.zIndex)
        .map((w) => w.id),
    [renderedWindows, settings.activeWorkspace],
  );
  const revealedIds = useWorkspaceReveal(settings.activeWorkspace, activeWorkspaceIds);

  const effectiveZById = React.useMemo(() => {
    const aboveIds = new Set<string>();
    for (const [id, pres] of windowPresentations) {
      if (pres.above) aboveIds.add(id);
    }
    return resolveEffectiveZIndices(renderedWindows, aboveIds);
  }, [renderedWindows, windowPresentations]);

  // What each window gives its content (controls, maximized…), for the views
  // rendered outside it.
  // Its handlers change every render: the views get stable ones that call the
  // latest, and a new value only when what they show changes.
  const [windowContexts, setWindowContexts] = React.useState<Record<string, WindowContextValue>>({});
  const latestWindowContexts = React.useRef(new Map<string, WindowContextValue>());
  const publishWindowContext = React.useCallback((windowId: string, value: WindowContextValue) => {
    latestWindowContexts.current.set(windowId, value);
    setWindowContexts((prev) => {
      const cur = prev[windowId];
      if (
        cur &&
        cur.maximized === value.maximized &&
        cur.resizing === value.resizing &&
        cur.buttonLayout === value.buttonLayout &&
        !cur.onClose === !value.onClose &&
        !cur.onMinimize === !value.onMinimize &&
        !cur.onZoom === !value.onZoom
      ) {
        return prev;
      }
      const latest = () => latestWindowContexts.current.get(windowId);
      return {
        ...prev,
        [windowId]: {
          maximized: value.maximized,
          resizing: value.resizing,
          buttonLayout: value.buttonLayout,
          onClose: value.onClose && (() => latest()?.onClose?.()),
          onMinimize: value.onMinimize && (() => latest()?.onMinimize?.()),
          onZoom: value.onZoom && (() => latest()?.onZoom?.()),
        },
      };
    });
  }, []);
  React.useEffect(() => {
    setWindowContexts((prev) => {
      const open = new Set(windows.map((w) => w.id));
      return Object.keys(prev).every((id) => open.has(id))
        ? prev
        : Object.fromEntries(Object.entries(prev).filter(([id]) => open.has(id)));
    });
    for (const id of latestWindowContexts.current.keys()) {
      if (!windows.some((w) => w.id === id)) latestWindowContexts.current.delete(id);
    }
  }, [windows]);

  const isClientFrame = (win: DesktopWindowInstance) =>
    settings.windowDecorationMode === "csd" ||
    (settings.windowDecorationMode === "auto" && Boolean(win.clientFrame));

  // Right-click on a titlebar or header: the window menu (same as the ⋮ button).
  const openTitlebarMenu = (windowId: string, e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    const isSidebarBody = Boolean(
      target?.closest('[data-slot="ui-sidebar"], aside') &&
      !target?.closest('[data-slot="window-titlebar"]'),
    );
    if (
      !isSidebarBody &&
      target?.closest(
        '[data-slot="window-titlebar"], [data-window-drag-region], [data-slot="ui-sidebar-header"]',
      )
    ) {
      e.preventDefault();
      focusWindow(windowId);
      setWindowContextMenu({ windowId, x: e.clientX, y: e.clientY });
    }
  };

  // The frames and views are memoised: they get one object for good, which
  // calls the handlers of the latest render.
  const latest = {
    publishContext: publishWindowContext,
    geometry: updateWindowGeometry,
    snapPreview: setSnapPreview,
    snapCommit: tileWindow,
    close: (id: string) => {
      const win = windowsRef.current.find((w) => w.id === id);
      if (win) handleAnimatedClose(win);
    },
    minimize: minimizeWindow,
    zoom: toggleMaximizeWindow,
    contextMenu: openTitlebarMenu,
    raise: (id: string) => {
      const win = windowsRef.current.find((w) => w.id === id);
      if (win) raiseOnPress(win);
    },
    toggleDarkReader: toggleDarkReaderForWindow,
  };
  const latestRef = React.useRef(latest);
  latestRef.current = latest;
  const [api] = React.useState<WindowFrameApi>(() => ({
    setElement: (id, node) => {
      if (node) windowElementsRef.current.set(id, node);
      else windowElementsRef.current.delete(id);
    },
    setHandle: (id, handle) => {
      if (handle) windowHandlesRef.current.set(id, handle);
      else windowHandlesRef.current.delete(id);
    },
    handle: (id) => windowHandlesRef.current.get(id),
    publishContext: (...a) => latestRef.current.publishContext(...a),
    geometry: (...a) => latestRef.current.geometry(...a),
    snapPreview: (zone) => latestRef.current.snapPreview(zone),
    snapCommit: (...a) => latestRef.current.snapCommit(...a),
    close: (id) => latestRef.current.close(id),
    minimize: (id) => latestRef.current.minimize(id),
    zoom: (id) => latestRef.current.zoom(id),
    contextMenu: (...a) => latestRef.current.contextMenu(...a),
    raise: (id) => latestRef.current.raise(id),
    toggleDarkReader: (id) => latestRef.current.toggleDarkReader(id),
  }));

  return (
    <div
      ref={stageBoxRef}
      className="relative isolate z-10 min-h-0 flex-1 overflow-clip"
      onPointerDown={(e) => {
        // Menus are portaled out of their window (React still bubbles their
        // presses here): using one, or dismissing it, keeps the focus.
        if (
          !(e.target as HTMLElement).closest(
            '[data-slot="window"], [data-wayland-popup], [data-slot="select-content"], [data-slot="dropdown-menu-content"], [data-slot="context-menu-content"], [role="menu"], [data-popup-backdrop]',
          )
        ) {
          clearFocusedWindow();
        }
      }}
      onScroll={(e) => {
        if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
        if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
      }}
    >
      {/* Transparent Desktop Icons App (below windows, above wallpaper) */}
      <div
        style={{
          transition: fxTransition(FX_DURATION.overview, "settle", "opacity"),
        }}
        className={cn(
          "pointer-events-none absolute inset-0 z-0",
          overviewOpen && "opacity-0",
        )}
      >
        <DesktopIconsApp bottomInset={bottomDockClearance} />
      </div>

      {/* Edge Snapping Drop Zone Preview */}
      {snapPreview && (
        <div
          aria-hidden="true"
          style={{
            bottom: `${bottomDockClearance + 6}px`,
            ...(typeof snapPreview === "object" ? snapPreview : null),
          }}
          className={cn(
            "pointer-events-none absolute top-1.5 z-[5] rounded-[14px] border-2 border-ui-accent/70 bg-ui-accent/18 backdrop-blur-sm transition-[left,right,margin] duration-[var(--fx-duration-fade)] ease-[var(--fx-ease-settle)]",
            snapPreview === "left" && "left-2 right-1/2 mr-1",
            snapPreview === "right" && "right-2 left-1/2 ml-1",
            snapPreview === "full" && "inset-x-2"
          )}
        />
      )}

      <div
        ref={workspaceStageRef}
        // Shell windows outside the window list (About Computer) join it here.
        data-window-stage=""
        style={outgoingWorkspace ? { willChange: "transform" } : undefined}
        className="pointer-events-none absolute inset-0 z-[1] [&>*]:pointer-events-auto"
      >
        {renderedWindows.map((win) => {
          const isPinned = Boolean(win.pinned);
          const isOutgoing =
            outgoingWorkspace !== null &&
            !isPinned &&
            win.workspace === outgoingWorkspace.workspace &&
            win.workspace !== settings.activeWorkspace;
          const isActiveWorkspace = isPinned || win.workspace === settings.activeWorkspace || isOutgoing;
          const isFocused = !isOutgoing && isActiveWorkspace && focusedWindowId === win.id;
          const isCsd = isClientFrame(win);
          const isWaylandSurface = Boolean(win.waylandAppId) && compositor;
          const ovLayout =
            overviewOpen && isActiveWorkspace
              ? overviewLayouts?.get(win.id)
              : undefined;
          const presentation = ovLayout
            ? undefined
            : windowPresentations.get(win.id);
          const presented = presentation
            ? presentationTransform(
              win.maximized
                ? { x: workArea.x, y: workArea.y, width: workArea.width }
                : { x: win.position.x, y: win.position.y, width: win.size.width },
              presentation,
            )
            : undefined;

          const frame = (
            <WindowFrame
              key={win.id}
              api={api}
              win={win}
              isActiveWorkspace={isActiveWorkspace}
              isFocused={isFocused}
              isCsd={isCsd}
              isWaylandSurface={isWaylandSurface}
              overview={ovLayout}
              overviewOpen={overviewOpen}
              presentation={presentation}
              presented={presented}
              workArea={workArea}
              zIndex={effectiveZById.get(win.id) ?? win.zIndex}
              dockRef={getDockRef(win.appId)}
              dock={dockOf(win)}
              buttonLayout={settings.windowButtonLayout}
              leftClearance={leftDockClearance}
              rightClearance={rightDockClearance}
              bottomClearance={bottomDockClearance}
              loading={
                // Debug mode shows a window while it is still loading.
                !settings.debugMode &&
                (win.ready === false || Boolean(win.builtinComponent && !domReadyIds.has(win.id)))
              }
              closing={closingWindowIds.has(win.id)}
              dark={appSettingsVersion >= 0 && getAppSetting(win.appId, "color-scheme") === "dark"}
              // Other workspaces, and windows still coming back: no style, layout or paint of the content.
              deferred={!isActiveWorkspace || (!isOutgoing && Boolean(revealedIds && !revealedIds.has(win.id)))}
              modifierGrab={modifierGrabActive && !altTabOpen}
            />
          );
          if (isOutgoing) {
            return (
              <div
                key={win.id}
                className="pointer-events-none! absolute inset-0 [&>*]:pointer-events-none"
                style={{ transform: `translateX(${outgoingWorkspace.offsetPercent}%)` }}
              >
                {frame}
              </div>
            );
          }
          return frame;
        })}
      </div>
      {/* Every window's view, and every web tab's, rendered once whatever
          window shows it (`surface-host.tsx`): one list, so a tab moving to
          another window keeps its place in React. */}
      {renderedWindows.flatMap((win) => [
        <WindowView
          key={win.id}
          api={api}
          surfaceId={win.id}
          win={win}
          context={windowContexts[win.id] ?? null}
          // The terminal never gets a server-side titlebar.
          isCsd={isClientFrame(win) || win.builtinComponent === "terminal"}
          onDomReady={handleDomReady}
          darkReaderEnabled={Boolean(darkReaderByWindowId[win.id] ?? settings.darkReaderWebEnabled)}
        />,
        ...(showsBrowserTabs(win, compositor) ? browserTabsOf(win) : []).map((tab) => (
          <WindowView
            key={browserTabSurfaceId(tab.id)}
            api={api}
            surfaceId={browserTabSurfaceId(tab.id)}
            win={win}
            tab={tab}
            context={windowContexts[win.id] ?? null}
            isCsd={isClientFrame(win)}
            darkReaderEnabled={Boolean(darkReaderByWindowId[win.id] ?? settings.darkReaderWebEnabled)}
          />
        )),
      ])}
      <WorkspaceTransition
        stageRef={workspaceStageRef}
        empty={!overviewOpen && !renderedWindows.some((w) => (w.pinned || w.workspace === settings.activeWorkspace) && !w.minimized)}
      />

      {/* Wayland Child Popups: portaled out of the window area (a stacking context below
          the dock) and placed from its box, so menus can cover the dock. */}
      {waylandPopups.length > 0 &&
        createPortal(
          waylandPopups.map((popup) => {
            const box = stageBoxRef.current?.getBoundingClientRect();
            return (
              <div
                key={popup.appId}
                data-wayland-popup=""
                onPointerDown={() => {
                  if (focusedWindowId !== popup.parentToplevelId) {
                    focusWindow(popup.parentToplevelId);
                  }
                }}
                style={{
                  position: "fixed",
                  left: `${(box?.left ?? 0) + popup.x}px`,
                  top: `${(box?.top ?? 0) + popup.y}px`,
                  width: `${popup.width}px`,
                  height: `${popup.height}px`,
                  zIndex: popup.zIndex,
                }}
                className="pointer-events-auto overflow-visible"
              >
                <app
                  app-id={popup.appId}
                  frame={String(popup.frame)}
                  style={popup.cursor ? { cursor: popup.cursor } : undefined}
                  className="block h-full w-full"
                />
              </div>
            );
          }),
          document.body,
        )}

      {/* Headerbar Right-Click Window Menu (same entries as the ⋮ button) */}
      {windowContextMenu && (
        <DropdownMenu
          open
          onOpenChange={(open) => {
            if (!open) setWindowContextMenu(null);
          }}
        >
          <DropdownMenuContent
            align="start"
            side="bottom"
            sideOffset={0}
            anchor={{
              getBoundingClientRect: () =>
                DOMRect.fromRect({
                  x: windowContextMenu.x,
                  y: windowContextMenu.y,
                  width: 0,
                  height: 0,
                }),
            }}
            className="min-w-44"
          >
            <WindowMenuItems
              windowId={windowContextMenu.windowId}
              onSelect={() => setWindowContextMenu(null)}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
