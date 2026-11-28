/** The App Store in a shell window: the shell's contexts. */
import * as React from "react";
import { AppStoreApp } from "@/ui/apps/app-store/AppStoreApp";
import type { AppStoreHost } from "@/ui/apps/app-store/host";
import { useApps } from "@/ui/context/AppsContext";
import {
  useDesktopSettings,
  useSystemBackends,
  useUpdateSettings,
  useWindowActions,
} from "@/ui/context/DesktopStateContext";
import { usePlugins } from "@/ui/context/PluginsContext";

const SHELL_APP_STORE_HOST: AppStoreHost = {
  useStoreSettings: () => useDesktopSettings(["enabledPluginIds", "installedWebApps", "pinnedAppIds"]),
  useUpdateSettings,
  useApps: () => {
    const { getAppIconUrl, refreshXdgApps } = useApps();
    return React.useMemo(() => ({ getAppIconUrl, refreshApps: refreshXdgApps }), [getAppIconUrl, refreshXdgApps]);
  },
  useActions: () => {
    const { launchApp, openWebUrl } = useWindowActions();
    const { pushNotification } = useSystemBackends();
    return React.useMemo(
      () => ({ launchApp, openWebUrl, notify: pushNotification }),
      [launchApp, openWebUrl, pushNotification],
    );
  },
  usePlugins: () => {
    const { plugins, togglePlugin } = usePlugins();
    return React.useMemo(() => ({ plugins, togglePlugin }), [plugins, togglePlugin]);
  },
};

export const ShellAppStoreApp = (props: { windowId?: string; initialPayload?: string }) => (
  <AppStoreApp host={SHELL_APP_STORE_HOST} {...props} />
);
