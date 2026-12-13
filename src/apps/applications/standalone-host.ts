/**
 * Lightweight standalone host for Applications (module process or demo iframe):
 * resolves app icons and delegates app launching + notifications to the shell.
 */
import * as React from "react";
import type { ApplicationsHost, ApplicationsNotification } from "@/apps/applications/host";
import { appIconThemes } from "@/core/apps/describe-apps";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { Apps } from "@/core/ports/apps";
import {
  openXdgIconThemeIndex,
  loadXdgIconDataUrl,
  lookupXdgIconPath,
} from "@/core/xdg/xdg-icon-theme";

type IconFiles = Parameters<typeof openXdgIconThemeIndex>[0];

export interface StandaloneApplicationsPort {
  desktop: {
    current(): DesktopSettings;
  };
  apps: Pick<Apps, "list">;
  iconFiles: IconFiles;
  launch(appId: string, payload?: string): void;
  notify(notification: Omit<ApplicationsNotification, "appName">): void;
  setBadgeCount?: (count: number) => void;
  setProgress?: (progress: number | null | undefined) => void;
}

function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function createStandaloneApplicationsHost(
  port: StandaloneApplicationsPort,
): ApplicationsHost {
  const iconVersion = store(0);
  let index: ReturnType<typeof openXdgIconThemeIndex> | null = null;
  const icons = new Map<string, string | null>();

  const getAppIconUrl = (name: string | undefined) => {
    if (!name) return undefined;
    if (!icons.has(name)) {
      icons.set(name, null);
      void (async () => {
        const themes = await (index ??= openXdgIconThemeIndex(
          port.iconFiles,
          port.desktop.current().iconTheme || "Adwaita",
        ));
        const path = lookupXdgIconPath(themes, name, 64, 1);
        const url = path ? await loadXdgIconDataUrl(port.iconFiles, path) : undefined;
        if (!url) return;
        icons.set(name, url);
        iconVersion.set(iconVersion.get() + 1);
      })().catch(() => undefined);
    }
    return icons.get(name) ?? undefined;
  };

  const refreshApps = () => {
    index = null;
    void port.apps.list().then(() => iconVersion.set(iconVersion.get() + 1)).catch(() => undefined);
  };

  const actions = {
    launchApp: (appId: string, options?: { payload?: string }) =>
      port.launch(appId, options?.payload),
    notify: ({ summary, body, urgency, launch }: ApplicationsNotification) =>
      port.notify({ summary, body, ...(urgency ? { urgency } : {}), ...(launch ? { launch } : {}) }),
    setBadgeCount: (count: number) => port.setBadgeCount?.(count),
    setProgress: (progress: number | null | undefined) => port.setProgress?.(progress),
  };

  return {
    useApps() {
      const version = React.useSyncExternalStore(iconVersion.subscribe, iconVersion.get);
      return React.useMemo(
        () => ({
          getAppIconUrl: (name) => (version >= 0 ? getAppIconUrl(name) : undefined),
          refreshApps,
        }),
        [version],
      );
    },
    useActions: () => actions,
  };
}

