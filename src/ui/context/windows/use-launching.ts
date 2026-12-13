/** Opening apps, web addresses and files: what `core/windows/launcher.ts` needs, from React and the engine. */
import * as React from "react";
import { AppReuse } from "@domicile-desktop/sdk/desktop/browser";
import { emitShellEvent } from "@/core/windows/shell-events";
import { createLauncher, withNewWindow, type LaunchHost } from "@/core/windows/launcher";
import { getRunIn } from "@/core/windows/run-mode";
import type { ClosedWindow } from "@/core/windows/closed-windows";
import { launchDesktopCommand } from "@/platform/shared/system-commands";
import { openAppModule, sendToAppModule } from "@/platform/shared/desktop-integration";
import { usePiloti } from "@/platform/shared/piloti";
import { type AppsContextValue } from "../AppsContext";
import { type SettingsContextValue } from "../SettingsContext";
import { nextShellWindowNumber } from "./shell-window-id";
import type { DesktopWindowInstance } from "./types";
import type { LaunchApp } from "./use-browser-tabs";
import { useStartupNotifications } from "./use-startup-notifications";
import { nextZ } from "./z-order";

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
  const { piloti } = host;
  const launchHost: LaunchHost = {
    windows: () => host.combinedWindowsRef.current,
    settings: host.settings,
    screen: { width: host.screenWidth, height: host.screenHeight },
    programs: host.installedXdgApps,
    runIn: getRunIn,
    compositor: host.compositor,
    systemServices: host.systemServices,

    clearOverlays: host.clearLaunchOverlays,
    notifyStart: host.beginStartupNotification,
    nextWindowNumber: nextShellWindowNumber,
    nextZ,
    goToWorkspace: (workspace) => host.updateSettings({ activeWorkspace: workspace }),

    focusWindow: host.focusWindow,
    patchWindow: (windowId, patch) =>
      host.setShellWindows((prev) => prev.map((w) => (w.id === windowId ? { ...w, ...patch } : w))),
    addWindow: (added, request) => {
      host.combinedWindowsRef.current = [...host.combinedWindowsRef.current, added];
      host.setShellWindows((prev) => withNewWindow(prev, added, request));
      host.setFocusedWindowId(added.id);
      host.setMruIds((prev) => [added.id, ...prev]);
      piloti.windows.focusShell();
    },
    openTab: host.openBrowserTab,
    openWebWindow: (url, { browser }) => {
      if (browser) host.pendingBrowserAppRef.current += 1;
      piloti.browser.open(url);
    },
    openWebApp: (url, id) => piloti.browser.openApp(url, { id, reuse: AppReuse.Focus }),
    expectTitle: (key, title) => void host.pendingWebTitlesRef.current.set(key, title),
    expectTabs: (tabs) => {
      host.reopenTabsRef.current = tabs;
    },

    openModule: (app, payload) => openAppModule(piloti, app, payload),
    sendLink: (window, appId, link) => {
      if (window.isModule) {
        void sendToAppModule(piloti, appId, link).catch((error) =>
          console.warn("[Piloti] link not given to the running app", error),
        );
      } else {
        emitShellEvent("piloti:app-action", { windowId: window.id, actionId: `piloti:open-path:${link}` });
      }
    },
    runProgram: (argv) => launchDesktopCommand(piloti, argv),
    runEntry: host.launchXdgEntry,
    takeClosedWindow: () => host.closedWindowsRef.current.pop(),
  };
  const hostRef = React.useRef(launchHost);
  hostRef.current = launchHost;

  const [launcher] = React.useState(() => createLauncher(() => hostRef.current));
  host.launchAppRef.current = launcher.launchApp;
  return launcher;
}
