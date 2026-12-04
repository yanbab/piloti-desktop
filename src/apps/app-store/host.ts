/**
 * What the App Store needs from whoever runs it: the shell's contexts, or (in
 * its own process) what it asks of the shell over the module channel. Members
 * are hooks, as in `FilesHost`.
 */
import type { DiscoveredPlugin } from "@/core/plugins/types";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { InstalledWebApp } from "@/core/data/web-apps";

export interface StoreNotification {
  appName: string;
  summary: string;
  body: string;
  urgency?: string;
  icon?: string;
  timeoutMs?: number;
}

/** The settings the Store reads. */
export type StoreSettings = {
  enabledPluginIds: string[];
  installedWebApps: InstalledWebApp[];
  pinnedAppIds: string[];
};

export interface AppStoreHost {
  useStoreSettings(): StoreSettings;
  useUpdateSettings(): (patch: Partial<DesktopSettings>) => void;
  useApps(): {
    getAppIconUrl: (appIdOrName: string | undefined) => string | undefined;
    refreshApps: () => void;
  };
  useActions(): {
    launchApp: (appId: string, options?: { payload?: string }) => void;
    openWebUrl: (url: string, options?: { asApp?: boolean; appId?: string; title?: string }) => void;
    notify: (n: StoreNotification) => void;
  };
  usePlugins(): {
    plugins: DiscoveredPlugin[];
    togglePlugin: (id: string, enabled?: boolean) => void;
  };
}
