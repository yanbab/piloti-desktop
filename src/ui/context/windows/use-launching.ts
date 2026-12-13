/** Opening apps, web addresses and files. */
import { nextShellWindowNumber } from "./shell-window-id";
import { entryCommand } from "@/core/apps/entry-command";
import { launchDesktopCommand } from "@/platform/shared/system-commands";
import { logAppLaunch } from "@/core/util/perf-log";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { AppReuse } from "@domicile-desktop/sdk/desktop/browser";
import { APP_CATALOG } from "@/core/data/catalog";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import { DOCUMENT_SCOPED_APP_IDS, lookupSpatialWindowBounds } from "@/core/windows/spatial-window-bounds";
import { openAppModule, sendToAppModule } from "@/platform/shared/desktop-integration";
import { getRunIn } from "@/core/windows/run-mode";
import { BUILTIN_BY_COMMAND, createRepeatGuard, planLaunch } from "@/core/windows/launch-plan";
import { reopenOptions, type ClosedWindow } from "@/core/windows/closed-windows";
import { commandInTerminal, shellLine } from "@/core/windows/command-line";
import { planOpenUrl } from "@/core/windows/open-url";
import { newShellWindow } from "@/core/windows/new-shell-window";
import { type XdgDesktopEntry } from "xdg-desktop-entry";
import { type AppsContextValue } from "../AppsContext";
import { type SettingsContextValue } from "../SettingsContext";
import { getEngine } from "@/core/ports/engine";
import type { DesktopWindowInstance } from "./types";
import { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";
import { useStartupNotifications } from "./use-startup-notifications";
import { nextZ } from "./z-order";
import type { LaunchApp } from "./use-browser-tabs";

/** What the window manager lends this hook. Its refs and setters never change. */
export interface UseLaunchingHost {
  piloti: ReturnType<typeof usePiloti>;
  compositor: boolean;
  systemServices: boolean;
  settings: SettingsContextValue["settings"];
  updateSettings: SettingsContextValue["updateSettings"];
  screenWidth: number;
  screenHeight: number;
  installedXdgApps: AppsContextValue["installedXdgApps"];
  launchXdgEntry: AppsContextValue["launchXdgEntry"];
  clearLaunchOverlays: () => void;
  beginStartupNotification: ReturnType<typeof useStartupNotifications>["beginStartupNotification"];
  focusWindow: (windowId: string) => void;
  openBrowserTab: (windowId: string, rawUrl?: string) => void;
  combinedWindows: DesktopWindowInstance[];
  combinedWindowsRef: React.MutableRefObject<DesktopWindowInstance[]>;
  setShellWindows: React.Dispatch<React.SetStateAction<DesktopWindowInstance[]>>;
  setFocusedWindowId: React.Dispatch<React.SetStateAction<string | null>>;
  setMruIds: React.Dispatch<React.SetStateAction<string[]>>;
  launchAppRef: React.MutableRefObject<LaunchApp | null>;
  closedWindowsRef: React.MutableRefObject<ClosedWindow[]>;
  pendingBrowserAppRef: React.MutableRefObject<number>;
  pendingWebTitlesRef: React.MutableRefObject<Map<string, string>>;
  reopenTabsRef: React.MutableRefObject<string[] | null>;
}

export function useLaunching(host: UseLaunchingHost) {
  const {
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
    combinedWindows,
    combinedWindowsRef,
    setShellWindows,
    setFocusedWindowId,
    setMruIds,
    launchAppRef,
    closedWindowsRef,
    pendingBrowserAppRef,
    pendingWebTitlesRef,
    reopenTabsRef,
  } = host;

  const repeatedRef = React.useRef(createRepeatGuard());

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
            id: `shell:${plan.builtin}-${nextShellWindowNumber()}`,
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
            launchApp("terminal", { payload: `exec:${shellLine(plan.argv.slice(2))}`, forceNew: true });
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
      updateSettings, combinedWindowsRef, launchAppRef, pendingBrowserAppRef, setFocusedWindowId, setMruIds, setShellWindows]
  );

  launchAppRef.current = launchApp;

  const reopenLastClosedWindow = React.useCallback((): boolean => {
    const last = closedWindowsRef.current.pop();
    if (!last) return false;
    if (last.appId === "browser") reopenTabsRef.current = last.otherTabs ?? null;
    launchApp(last.appId, reopenOptions(last));
    return true;
  }, [launchApp, closedWindowsRef, reopenTabsRef]);

  const openWebUrl = React.useCallback(
    (
      rawUrl: string,
      options?: { asApp?: boolean; appId?: string; title?: string }
    ) => {
      const normalized = normalizeWebUrl(rawUrl);
      if (!normalized) return;
      clearLaunchOverlays();
      const plan = planOpenUrl(normalized, options ?? {}, {
        windows: combinedWindows,
        webApps: settings.installedWebApps,
      });
      if (plan.kind === "focus") {
        focusWindow(plan.windowId);
        return;
      }
      console.info("[Piloti] openWebUrl", normalized);
      beginStartupNotification(plan.notify);
      if (plan.title) {
        pendingWebTitlesRef.current.set(plan.appId ?? normalized, plan.title);
        pendingWebTitlesRef.current.set(normalized, plan.title);
      }
      if (plan.kind === "app") {
        piloti.browser.openApp(normalized, { id: plan.appId ?? normalized, reuse: AppReuse.Focus });
      } else if (plan.kind === "tab") {
        openBrowserTab(plan.windowId, normalized);
        focusWindow(plan.windowId);
      } else {
        if (!plan.appId) pendingBrowserAppRef.current += 1;
        piloti.browser.open(normalized);
      }
    },
    [
      openBrowserTab,
      beginStartupNotification,
      clearLaunchOverlays,
      combinedWindows,
      piloti.browser,
      focusWindow,
      settings.installedWebApps, pendingBrowserAppRef, pendingWebTitlesRef]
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
      if (execCmd && BUILTIN_BY_COMMAND[execCmd]) {
        launchApp(BUILTIN_BY_COMMAND[execCmd]);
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
        const inner = cmd && commandInTerminal(cmd.argv);
        if (inner && inner.length > 0) {
          launchApp("terminal", { payload: `exec:${shellLine(inner)}`, forceNew: true });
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
        const inner = cmd && commandInTerminal(cmd.argv);
        if (inner && inner.length > 0) {
          launchApp("terminal", { payload: `exec:${shellLine(inner)}`, forceNew: true });
          return;
        }
      }
      launchXdgEntry(entry, undefined, [path]);
    },
    [clearLaunchOverlays, launchApp, launchXdgEntry]
  );

  return { launchApp, launchXdgApp, openFileWithXdgApp, openWebUrl, reopenLastClosedWindow };
}
