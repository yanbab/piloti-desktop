/** Monitor in a shell window, or in the demo's iframe. */
import * as React from "react";
import type { StorageUsage } from "@/core/system/storage-usage";
import type { ShellHost } from "@/core/ports/shell-host";
import { getEngine } from "@/core/ports/engine";
import { appIconThemes, createAppDescriber } from "@/core/apps/describe-apps";
import { hostFiles } from "@/core/files/host-files";
import { DEFAULT_SETTINGS } from "@/core/config/desktop-settings";
import { parseDesktopSettingsRaw } from "@/core/config/piloti-settings-ini";
import { SHELL_SETTINGS_PATH } from "@/core/state/settings";
import { readVfsStateText } from "@/core/state/vfs-state";
import { setAppLiveIcon } from "@/core/apps/dock-live-icon";
import { createShellAppHost } from "@/platform/shared/app-shell-host";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { createFrameShellHost } from "@/platform/shared/app-frame-shell";
import { useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { usePiloti, type Piloti } from "@/platform/shared/piloti";
import { readStorageUsage, readSystemSample } from "@/platform/shared/system-commands";
import { type MonitorAppInfo, type MonitorHost } from "@/apps/monitor/host";
import { MonitorApp } from "@/apps/monitor/MonitorApp";
import { useOptionalApps } from "@/ui/context/AppsContext";
import { useShellHost } from "@/ui/hooks/use-shell-host";

/** The demo has no disk. */
const DEMO_STORAGE: StorageUsage = {
  size: 250e9,
  used: 168e9,
  categories: { documents: 74e9, packages: 11e9, flatpak: 24e9, appData: 9e9, var: 14e9, cache: 6e9, trash: 2e9, other: 28e9 },
};

const setShellDockIcon = (svg: string | null) => setAppLiveIcon("monitor", svg);

type Describe = MonitorHost["describeApps"];

function createHost(
  piloti: Piloti,
  shell: ShellHost,
  apps: Pick<MonitorHost, "describeApps" | "onAppsChanged">,
  setDockIcon: MonitorHost["setDockIcon"],
): MonitorHost {
  return {
    shell,
    readSample: (options) => readSystemSample(piloti, options),
    readStorage: getEngine().capabilities.systemServices
      ? (onUsage) => readStorageUsage(piloti, onUsage)
      : async (onUsage) => onUsage(DEMO_STORAGE),
    ...apps,
    setDockIcon,
    simulatedProcesses: !getEngine().capabilities.systemServices,
  };
}

/** In the shell: its window manager, and the icons it already has. */
export const ShellMonitorApp = () => {
  const piloti = usePiloti();
  const shell = useShellHost();
  const apps = useOptionalApps();
  // Read through a ref: the icons arrive one by one and must not restart sampling.
  const appsRef = React.useRef(apps);
  appsRef.current = apps;
  const changed = React.useRef(new Set<() => void>());
  React.useEffect(() => changed.current.forEach((l) => l()), [apps?.installedXdgApps, apps?.getAppIconUrl]);
  const describeApps = React.useCallback<Describe>(async (appIds) => {
    const current = appsRef.current;
    // Also names that are no installed app (an icon theme's "computer").
    current?.ensureWaylandIcons(appIds);
    const info: Record<string, MonitorAppInfo> = {};
    for (const appId of appIds) {
      info[appId] = {
        name: current?.installedXdgApps.find((e) => e.appId === appId)?.name,
        iconUrl: current?.getAppIconUrl(appId),
      };
    }
    return info;
  }, []);
  const host = React.useMemo(
    () =>
      createHost(piloti, shell, {
        describeApps,
        onAppsChanged(listener) {
          changed.current.add(listener);
          return () => void changed.current.delete(listener);
        },
      }, setShellDockIcon),
    [piloti, shell, describeApps],
  );
  return <MonitorApp host={host} />;
};

/** The look the demo's desktop has, for its icons. */
const readDesktopLook = () => {
  const raw = readVfsStateText(SHELL_SETTINGS_PATH);
  return { ...DEFAULT_SETTINGS, ...(raw ? parseDesktopSettingsRaw(raw) : null) };
};

/** In the demo's iframe: the page around it holds the windows. */
export const FrameMonitorApp = ({ windowId }: { windowId: string }) => {
  const piloti = usePiloti();
  // Says it is ready, takes the desktop's theme, and focuses its window on a click.
  useIsolatedAppBridge(windowId, false);
  const host = React.useMemo(() => {
    const apps = createShellAppHost(piloti).apps;
    const files = hostFiles(piloti);
    return createHost(piloti, createFrameShellHost(windowId), {
      describeApps: createAppDescriber({ files }, apps, appIconThemes(readDesktopLook())),
    }, (svg) => void createFrameShellCalls(windowId).apps.setIcon("monitor", svg).catch(() => undefined));
  }, [piloti, windowId]);
  return <MonitorApp host={host} />;
};
