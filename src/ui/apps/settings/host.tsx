/**
 * What Settings needs from whoever runs it: the shell's contexts, or (in its
 * own process) what it keeps itself and asks of the shell. Panes call these
 * hooks as they would the shell's; they read the host given to `<SettingsApp>`.
 */
import * as React from "react";
import type * as State from "@/ui/context/DesktopStateContext";
import type * as PluginState from "@/ui/context/PluginsContext";

type Apps = ReturnType<typeof State.useApps>;
type Backends = ReturnType<typeof State.useSystemBackends>;
type Actions = ReturnType<typeof State.useWindowActions>;
type Plugins = ReturnType<typeof PluginState.usePlugins>;

export interface SettingsHost {
  useDesktopSettings: typeof State.useDesktopSettings;
  useUpdateSettings: typeof State.useUpdateSettings;
  /** `light` or `dark`, as the desktop shows it. */
  useResolvedTheme(): "light" | "dark";
  useApps(): Pick<Apps, "xdgUserDirs" | "installedXdgApps" | "getAppIconUrl">;
  useSystemBackends(): Pick<
    Backends,
    "pushNotification" | "notifications" | "clearAllNotifications" | "gnomeCapabilities"
  >;
  useWindowActions(): Pick<Actions, "launchApp" | "openWebUrl" | "openGnomeSettings">;
  /** The plugins; `null` where there are none to manage. */
  usePlugins(): Pick<
    Plugins,
    | "plugins"
    | "pluginWallpapers"
    | "safeMode"
    | "loading"
    | "ready"
    | "togglePlugin"
    | "reloadPlugin"
    | "refreshPlugins"
    | "createSamplePlugin"
  > | null;
}

const SettingsHostContext = React.createContext<SettingsHost | null>(null);

export const SettingsHostProvider = SettingsHostContext.Provider;

function useHost(name: string): SettingsHost {
  const host = React.useContext(SettingsHostContext);
  if (!host) throw new Error(`${name}() needs a SettingsHostProvider`);
  return host;
}

/** The same hooks the shell's contexts offer, served by the host. */
export const useDesktopSettings: SettingsHost["useDesktopSettings"] = (keys) =>
  useHost("useDesktopSettings").useDesktopSettings(keys);
export const useUpdateSettings: SettingsHost["useUpdateSettings"] = () =>
  useHost("useUpdateSettings").useUpdateSettings();
export const useResolvedTheme = (): ReturnType<SettingsHost["useResolvedTheme"]> =>
  useHost("useResolvedTheme").useResolvedTheme();
export const useApps = (): ReturnType<SettingsHost["useApps"]> => useHost("useApps").useApps();
export const useSystemBackends = (): ReturnType<SettingsHost["useSystemBackends"]> =>
  useHost("useSystemBackends").useSystemBackends();
export const useWindowActions = (): ReturnType<SettingsHost["useWindowActions"]> =>
  useHost("useWindowActions").useWindowActions();
/** Where there are no plugins to manage, `null`. */
export const useOptionalPlugins = (): ReturnType<SettingsHost["usePlugins"]> =>
  useHost("useOptionalPlugins").usePlugins();
export function usePlugins(): NonNullable<ReturnType<SettingsHost["usePlugins"]>> {
  const plugins = useOptionalPlugins();
  if (!plugins) throw new Error("usePlugins() needs plugins");
  return plugins;
}
