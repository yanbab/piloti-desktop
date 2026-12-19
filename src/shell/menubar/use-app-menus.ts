import * as React from "react";
import { useWatch } from "@domicile-desktop/react/use-watch";
import { matchXdgEntryForWaylandWindow } from "xdg-desktop-entry";
import type { AppMenuSection } from "@/core/data/catalog";
import { planMenuBar, withShortcutMenus, type MenuBarPlan } from "@/core/menubar/app-menus";
import { toKeyChord } from "@/core/windows/shortcut-menus";
import {
  buildRemoteMenuFromBrowserAppMenu,
  discoverRemoteGlobalMenu,
  type RemoteGlobalMenu,
} from "@/core/xdg/xdg-app-menu";
import { usePiloti } from "@/platform/shared/piloti";
import {
  ensureAppMenuRegistrar,
  inspectActiveX11WindowMenu,
  typeKeyChord,
} from "@/platform/shared/system-commands";
import { useApps } from "@/ui/context/DesktopStateContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import type { MenuBarWindow } from "./menubar-state";

// One array while there is nothing, so memos and effects keep still.
const NO_CLIENTS: NonNullable<ReturnType<typeof usePiloti>["windows"]["list"]> = [];
const NO_BROWSER_WINDOWS: NonNullable<ReturnType<typeof usePiloti>["browser"]["windows"]> = [];

export interface AppMenus {
  /** The menus the focused app exports, or made of its shortcuts. */
  remoteMenu: RemoteGlobalMenu | null;
  plan: MenuBarPlan;
  /** The focused window, when it is a native one. */
  nativeAppId?: string;
  /** Types a shortcut into the native window. */
  typeShortcut: (shortcut: string) => void;
}

/** The menus of the focused window's app; a native one is asked over D-Bus. */
export function useAppMenus(focusedWindow: MenuBarWindow | undefined, catalogMenus: AppMenuSection[]): AppMenus {
  const piloti = usePiloti();
  const { compositor } = useCapabilities();
  const { installedXdgApps, launchXdgEntry } = useApps();
  const waylandClients =
    useWatch(piloti.windows, "change", () => piloti.windows.list) ?? NO_CLIENTS;
  const browserWindows =
    useWatch(piloti.browser, "change", () => piloti.browser.windows) ?? NO_BROWSER_WINDOWS;
  const [exportedMenu, setExportedMenu] = React.useState<RemoteGlobalMenu | null>(null);

  React.useEffect(() => {
    if (compositor) void ensureAppMenuRegistrar(piloti);
  }, [compositor, piloti]);

  const browserWindow = React.useMemo(
    () =>
      focusedWindow?.browserWindowId
        ? browserWindows.find((bw) => bw.id === focusedWindow.browserWindowId)
        : undefined,
    [focusedWindow?.browserWindowId, browserWindows],
  );

  const browserAppMenu = React.useMemo(
    () =>
      browserWindow?.menu
        ? buildRemoteMenuFromBrowserAppMenu(browserWindow.menu, (itemId) => {
            piloti.browser.clickMenu(browserWindow.id, itemId);
          })
        : null,
    [browserWindow?.id, browserWindow?.menu, piloti],
  );

  const client = React.useMemo(
    () =>
      focusedWindow?.waylandAppId
        ? waylandClients.find((w) => w.appId === focusedWindow.waylandAppId)
        : undefined,
    [focusedWindow?.waylandAppId, waylandClients],
  );

  const desktopEntry = React.useMemo(() => {
    const targetId = client?.desktopId ?? focusedWindow?.appId ?? "";
    if (!targetId) return undefined;
    return matchXdgEntryForWaylandWindow(installedXdgApps, targetId);
  }, [client?.desktopId, focusedWindow?.appId, installedXdgApps]);

  React.useEffect(() => {
    if (!focusedWindow?.waylandAppId || !compositor) {
      setExportedMenu(null);
      return;
    }

    let cancelled = false;
    let cleanupFn: (() => void) | undefined;

    void discoverRemoteGlobalMenu(
      piloti,
      {
        desktopId: client?.desktopId ?? focusedWindow.appId,
        sandboxAppId: client?.sandboxAppId,
        pid: client?.pid,
        desktopEntry,
        onDesktopAction: (actionId) => {
          if (desktopEntry) launchXdgEntry(desktopEntry, actionId);
        },
        inspectX11Window: () => inspectActiveX11WindowMenu(piloti, client?.pid),
        onUpdate: (menu) => {
          if (!cancelled) setExportedMenu(menu);
        },
      },
      () => cancelled,
    ).then((stop) => {
      if (cancelled) {
        stop();
      } else {
        cleanupFn = stop;
      }
    });

    return () => {
      cancelled = true;
      cleanupFn?.();
      setExportedMenu(null);
    };
  }, [
    piloti,
    desktopEntry,
    client?.desktopId,
    client?.sandboxAppId,
    client?.pid,
    focusedWindow?.appId,
    focusedWindow?.waylandAppId,
    compositor,
    launchXdgEntry,
  ]);

  const nativeAppId = compositor ? focusedWindow?.waylandAppId : undefined;
  // Once the closing menu has let go of the keyboard.
  const typeShortcut = React.useCallback(
    (shortcut: string) => {
      if (!nativeAppId) return;
      window.setTimeout(() => {
        piloti.windows.focus(nativeAppId);
        window.setTimeout(() => void typeKeyChord(piloti, toKeyChord(shortcut)), 50);
      }, 100);
    },
    [nativeAppId, piloti],
  );

  const remoteMenu = React.useMemo(
    () =>
      browserAppMenu ??
      (nativeAppId
        ? withShortcutMenus(exportedMenu, [client?.desktopId, focusedWindow?.appId], typeShortcut)
        : exportedMenu),
    [browserAppMenu, exportedMenu, nativeAppId, client?.desktopId, focusedWindow?.appId, typeShortcut],
  );
  const plan = React.useMemo(() => planMenuBar(remoteMenu, catalogMenus), [remoteMenu, catalogMenus]);

  return { remoteMenu, plan, nativeAppId, typeShortcut };
}
