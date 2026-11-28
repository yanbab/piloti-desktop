/** Settings in a shell window: the shell's contexts. */
import * as React from "react";
import {
  useApps,
  useDesktopSettings,
  useSettingsSelector,
  useSystemBackends,
  useUpdateSettings,
  useWindowActions,
} from "@/ui/context/DesktopStateContext";
import { useOptionalPlugins } from "@/ui/context/PluginsContext";
import { SettingsApp } from "@/ui/apps/settings/SettingsApp";
import { type SettingsHost, SettingsHostProvider } from "@/ui/apps/settings/host";

const SHELL_SETTINGS_HOST: SettingsHost = {
  useDesktopSettings,
  useUpdateSettings,
  useResolvedTheme: () => useSettingsSelector((v) => v.resolvedTheme),
  useApps,
  useSystemBackends,
  useWindowActions,
  usePlugins: useOptionalPlugins,
};

export const ShellSettingsApp = (props: React.ComponentProps<typeof SettingsApp>) => (
  <SettingsHostProvider value={SHELL_SETTINGS_HOST}>
    <SettingsApp {...props} />
  </SettingsHostProvider>
);
