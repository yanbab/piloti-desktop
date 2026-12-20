import { emitShellEvent, onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import * as React from "react";
import { selectAll } from "@/core/windows/select-all";
import { APP_CATALOG, type AppDefinition } from "@/core/data/catalog";
import { type InstalledWebApp, resolveWebAppTitle } from "@/core/data/web-apps";
import type { XdgDesktopEntry } from "xdg-desktop-entry";
import { getEngine } from "@/core/ports/engine";
import { describeNativeApp } from "@/ui/context/AppsContext";
import type { SystemBackendsContextValue } from "@/ui/context/SystemBackendsContext";
import type { DesktopWindowInstance } from "@/ui/context/WindowsContext";
import { APP_MODULES } from "@/core/data/app-modules";
import { windowShortcutLabel } from "@/core/windows/window-shortcuts";
import type { WindowAction } from "@/core/apps/module-channel";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { mergeableWindows, tabToShow } from "@/core/windows/browser-tabs";

export interface UseGlobalAppMenuParams {
  focusedWindow: DesktopWindowInstance | undefined;
  focusedWindowId: string | null;
  installedWebApps: InstalledWebApp[];
  installedXdgApps: XdgDesktopEntry[];
  backendsCtx: SystemBackendsContextValue;
  closeWindow: (id: string) => void;
  toggleMinimizeWindow: (id: string) => void;
  toggleMaximizeWindow: (id: string) => void;
  tileWindow: (id: string, side: "left" | "right") => void;
  launchApp: (
    appId: string,
    options?: { payload?: string; forceNew?: boolean; forceCsd?: boolean },
  ) => void;
  openModuleTab?: (windowId: string, moduleId: string) => void;
  closeBrowserTab?: (windowId: string, tabId: string) => void;
  reopenClosedBrowserTab?: (windowId: string) => boolean;
  /** Every window of the app closes. */
  quitApp?: (appId: string) => void;
  selectBrowserTab?: (windowId: string, tabId: string) => void;
  detachBrowserTab?: (windowId: string, tabId: string) => string | undefined;
  moveBrowserTab?: (fromWindowId: string, tabId: string, toWindowId: string, index: number) => void;
  /** All windows, read when a menu entry runs (Merge All Windows). */
  windowsRef?: React.RefObject<readonly DesktopWindowInstance[]>;
  setLauncherOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setControlPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useGlobalAppMenu({
  focusedWindow,
  focusedWindowId,
  installedWebApps,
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
  windowsRef,
  setLauncherOpen,
  setControlPanelOpen,
}: UseGlobalAppMenuParams) {
  const hasFocused = Boolean(focusedWindow);
  const fwAppId = focusedWindow?.appId;
  const fwNative = Boolean(focusedWindow?.waylandAppId);
  const fwBrowserWindowId = focusedWindow?.browserWindowId;
  const fwBrowserUrl = focusedWindow?.browserUrl;
  const fwTitle = focusedWindow?.title;
  const fwIconUrl = focusedWindow?.iconUrl;

  const baseAppDef = React.useMemo<AppDefinition>(() => {
    if (hasFocused && fwAppId) {
      // Our app modules are web views too, but they are our apps, not web pages:
      // their whole menus, whose actions reach them as `piloti:app-action`
      // (`use-module-channel.ts`) and whose checks come back in their state.
      const moduleDef =
        resolveAppModuleByUrl(fwBrowserUrl) &&
        APP_CATALOG.find((a) => a.id === fwAppId);
      if (moduleDef) return moduleDef;
      // The Browser itself is named as an app, not after the page it shows.
      const browserDef = fwAppId === "browser" && APP_CATALOG.find((a) => a.id === "browser");
      if (browserDef) return browserDef;
      if (fwBrowserWindowId) {
        const safeLabel = resolveWebAppTitle({
          rawUrl: fwBrowserUrl,
          hostTitle: fwTitle,
          installedApps: installedWebApps,
          fallback: "Web",
        });
        return {
          ...(APP_CATALOG.find((a) => a.id === "browser") ?? {
            category: "Internet" as const,
            iconName: "globe" as const,
            pinnedByDefault: false,
            defaultSize: { width: 880, height: 560 },
            menus: [],
          }),
          id: fwAppId,
          name: safeLabel,
          shortName: safeLabel,
          description: fwBrowserUrl || "Web Application",
          iconUrl: fwIconUrl,
        };
      }
      const def = !fwNative && APP_CATALOG.find((a) => a.id === fwAppId);
      if (def) return def;
      const xdgMatch = installedXdgApps.find(
        (e) =>
          e.appId === fwAppId ||
          e.desktopId === fwAppId ||
          e.appId.toLowerCase() === fwAppId.toLowerCase() ||
          e.desktopId.replace(/\.desktop$/i, "").toLowerCase() ===
            fwAppId.toLowerCase(),
      );
      const matched = describeNativeApp(fwAppId, fwTitle ?? "");
      if (xdgMatch) {
        return {
          ...matched,
          id: xdgMatch.appId,
          name: xdgMatch.name,
          shortName: xdgMatch.name,
          description: xdgMatch.comment ?? "",
          iconUrl: xdgMatch.iconUrl ?? matched.iconUrl,
        };
      }
      return matched;
    }
    return {
      id: "desktop",
      name: "Desktop",
      shortName: "Desktop",
      description: "Piloti Desktop Shell",
      category: "System",
      iconName: "sparkles",
      pinnedByDefault: false,
      defaultSize: { width: 800, height: 500 },
      menus: [
        {
          title: "File",
          items: [
            {
              label: "New Folder",
              actionId: "desktop:new-folder",
            },
            {
              label: "New Text File",
              actionId: "desktop:new-text-file",
            },
          ],
        },
        {
          title: "View",
          items: [
            ...(!getEngine().capabilities.compositor
              ? [
                  {
                    label: "Full Screen",
                    actionId: "shell:fullscreen",
                    separatorAfter: true,
                  },
                ]
              : []),
            {
              label: "Arrange Icons",
              actionId: "desktop:align-icons",
            },
            {
              label: "Change Wallpaper",
              actionId: "launch:wallpaper",
              separatorAfter: true,
            },
            {
              label: "Launcher",
              actionId: "shell:launcher",
            },
            {
              label: "Control Panel",
              actionId: "shell:control-panel",
            },
          ],
        },
      ],
    };
  }, [
    hasFocused,
    fwAppId,
    fwNative,
    fwBrowserWindowId,
    fwBrowserUrl,
    fwTitle,
    fwIconUrl,
    installedWebApps,
    installedXdgApps,
  ]);

  // Multi-window apps (Editor, Viewer, Terminal, Folders) all get File ▸ New
  // Window / New Tab, whatever their own menus hold.
  const activeAppDef = React.useMemo<AppDefinition>(() => {
    if (!fwAppId || fwAppId === "browser" || isSingleWindowApp(fwAppId)) return baseAppDef;
    if (!APP_MODULES.some((m) => (m.appId ?? m.id) === fwAppId)) return baseAppDef;
    const terminal = fwAppId === "terminal";
    const key = (action: WindowAction) => windowShortcutLabel(action, terminal);
    // New first, Close last, as in every File menu; Quit is in the app's own menu.
    const opening = [
      { label: "New Window", shortcut: key("new-window"), actionId: "app:new-window" },
      { label: "New Tab", shortcut: key("new-tab"), actionId: "app:new-tab", separatorAfter: true },
    ];
    const closing = [
      { label: "Close Tab", shortcut: key("close-tab"), actionId: "app:close-tab" },
      // The terminal's Ctrl+Shift+T is its new tab.
      ...(terminal
        ? []
        : [{ label: "Reopen Closed Tab", shortcut: key("reopen-tab"), actionId: "app:reopen-tab" }]),
    ];
    type Item = AppDefinition["menus"][number]["items"][number];
    const fileItems = (own: readonly Item[]): Item[] =>
      own.length === 0
        ? [...opening, ...closing]
        : [...opening, ...own.slice(0, -1), { ...own[own.length - 1]!, separatorAfter: true }, ...closing];
    const menus = baseAppDef.menus.some((m) => m.title === "File")
      ? baseAppDef.menus.map((m) => (m.title === "File" ? { ...m, items: fileItems(m.items) } : m))
      : [{ title: "File", items: fileItems([]) }, ...baseAppDef.menus];
    return { ...baseAppDef, menus };
  }, [baseAppDef, fwAppId]);

  const handleMenuAction = React.useCallback(
    (actionId: string) => {
      if (actionId === "window:close" && focusedWindowId) {
        closeWindow(focusedWindowId);
      } else if (actionId === "window:minimize" && focusedWindowId) {
        toggleMinimizeWindow(focusedWindowId);
      } else if (actionId === "window:zoom" && focusedWindowId) {
        toggleMaximizeWindow(focusedWindowId);
      } else if (actionId === "window:tile-left" && focusedWindowId) {
        tileWindow(focusedWindowId, "left");
      } else if (actionId === "window:tile-right" && focusedWindowId) {
        tileWindow(focusedWindowId, "right");
      } else if (actionId === "app:new-window" && focusedWindow) {
        launchApp(focusedWindow.appId, { forceNew: true });
      } else if (actionId === "app:new-tab" && focusedWindow) {
        const mod = APP_MODULES.find(
          (m) => (m.appId ?? m.id) === focusedWindow.appId,
        );
        if (mod) openModuleTab?.(focusedWindow.id, mod.id);
      } else if (actionId === "app:close-tab" && focusedWindow) {
        if (focusedWindow.browserWindowId && closeBrowserTab) {
          closeBrowserTab(focusedWindow.id, focusedWindow.browserWindowId);
        } else {
          closeWindow(focusedWindow.id);
        }
      } else if (actionId === "app:reopen-tab" && focusedWindow) {
        reopenClosedBrowserTab?.(focusedWindow.id);
      } else if (actionId.startsWith("tab:") && focusedWindow?.browserWindowId) {
        const ids = (focusedWindow.browserTabs ?? []).map((t) => t.id);
        const active = focusedWindow.browserWindowId;
        const step = actionId.slice("tab:".length);
        if (step === "move-to-new-window") {
          if (ids.length > 1) detachBrowserTab?.(focusedWindow.id, active);
        } else {
          const target = tabToShow(ids, active, step === "next" || step === "previous" ? step : Number(step));
          if (target) selectBrowserTab?.(focusedWindow.id, target);
        }
      } else if (actionId === "window:merge-all" && focusedWindow) {
        const into = focusedWindow.id;
        const active = focusedWindow.browserWindowId;
        let at = focusedWindow.browserTabs?.length ?? 1;
        for (const other of mergeableWindows(windowsRef?.current ?? [], focusedWindow)) {
          const tabs = other.browserTabs?.map((t) => t.id) ?? (other.browserWindowId ? [other.browserWindowId] : []);
          for (const tab of tabs) moveBrowserTab?.(other.id, tab, into, at++);
        }
        // The tab that was showing stays in front.
        if (active) selectBrowserTab?.(into, active);
      } else if (actionId === "app:quit" && focusedWindow) {
        quitApp?.(focusedWindow.appId);
      } else if (actionId === "app:force-quit" && focusedWindow) {
        emitShellEvent("piloti:confirm-force-quit", {
          appId: focusedWindow.appId,
          name: baseAppDef.shortName,
        });
      } else if (actionId === "edit:select-all") {
        // Once the menu has closed and given focus back.
        window.setTimeout(() => {
          selectAll(focusedWindowId);
          // An app in its own process selects for itself.
          emitShellEvent("piloti:app-action", { windowId: focusedWindowId, actionId });
        }, 0);
      } else if (actionId === "desktop:new-folder") {
        emitShellEvent("piloti:desktop-new-folder");
      } else if (actionId === "desktop:new-text-file") {
        emitShellEvent("piloti:desktop-new-file");
      } else if (actionId === "desktop:align-icons") {
        emitShellEvent("piloti:desktop-align-icons");
      } else if (actionId === "shell:fullscreen") {
        if (typeof document !== "undefined") {
          if (document.fullscreenElement) {
            void document.exitFullscreen?.();
          } else {
            void document.documentElement.requestFullscreen?.();
          }
        }
      } else if (actionId === "launch:wallpaper") {
        launchApp("settings", { payload: "wallpaper" });
      } else if (actionId === "files:new-folder") {
        emitShellEvent("piloti:files-new-folder");
      } else if (actionId === "files:new-text-file") {
        emitShellEvent("piloti:files-new-file");
      } else if (actionId === "shell:screenshot") {
        void backendsCtx.takeScreenshot();
      } else if (actionId === "shell:record") {
        void backendsCtx.startScreenRecording();
      } else if (actionId === "shell:reload") {
        window.location.reload();
      } else if (actionId.startsWith("settings:")) {
        const section = actionId.split(":")[1];
        launchApp("settings", { payload: section });
      } else if (actionId.startsWith("console:")) {
        const mod = actionId.split(":")[1];
        launchApp("console", { payload: mod });
      } else if (actionId.startsWith("launch:")) {
        const target = actionId.split(":")[1];
        if (target) launchApp(target);
      } else if (
        actionId === "shell:launcher" ||
        actionId === "shell:palette"
      ) {
        setLauncherOpen(true);
      } else if (
        actionId === "shell:control-panel" ||
        actionId === "shell:control-center"
      ) {
        setControlPanelOpen((v) => !v);
      } else if (focusedWindowId) {
        // Anything else is the app's own.
        emitShellEvent("piloti:app-action", { windowId: focusedWindowId, actionId });
      }
    },
    [
      backendsCtx,
      baseAppDef.shortName,
      closeBrowserTab,
      closeWindow,
      focusedWindow,
      focusedWindowId,
      launchApp,
      openModuleTab,
      quitApp,
      selectBrowserTab,
      detachBrowserTab,
      moveBrowserTab,
      windowsRef,
      reopenClosedBrowserTab,
      setControlPanelOpen,
      setLauncherOpen,
      tileWindow,
      toggleMaximizeWindow,
      toggleMinimizeWindow,
    ],
  );

  // The shortcuts of a module window reach the same two actions.
  const handleRef = React.useRef(handleMenuAction);
  handleRef.current = handleMenuAction;
  React.useEffect(() => {
    const on = (detail: ShellEventMap["piloti:module-window-action"]) => {
      const action = detail?.action;
      if (action === "new-window") handleRef.current("app:new-window");
      else if (action === "new-tab") handleRef.current("app:new-tab");
      else if (action === "reopen-tab") handleRef.current("app:reopen-tab");
      else if (action === "close-tab") handleRef.current("app:close-tab");
      else if (action === "quit") handleRef.current("app:quit");
      else if (action === "force-quit") handleRef.current("app:force-quit");
      else if (action === "next-tab" || action === "previous-tab") {
        handleRef.current(`tab:${action.slice(0, -"-tab".length)}`);
      } else if (action === "last-tab") handleRef.current("tab:-1");
      else if (action?.startsWith("tab-")) handleRef.current(`tab:${Number(action.slice(4)) - 1}`);
      // The double-clicked window is the focused one.
      else if (action === "zoom") handleRef.current("window:zoom");
    };
    const off = onShellEvent("piloti:module-window-action", on);
    return off;
  }, []);

  return { activeAppDef, handleMenuAction };
}

