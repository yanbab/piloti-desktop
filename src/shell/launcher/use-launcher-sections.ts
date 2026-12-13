/** The Launcher's list, built from the desktop's state (`core/launcher/sections.ts`) and ahead of its first opening. */
import * as React from "react";
import type { LauncherSection, LauncherWindow } from "@/core/launcher/items";
import { buildLauncherSections } from "@/core/launcher/sections";
import type { LauncherSourceId } from "@/core/system/launcher-sources";
import { useApps, useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { usePlugins } from "@/ui/context/PluginsContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import { useLauncherHost } from "./use-launcher-host";
import { useLauncherMatches } from "./use-launcher-matches";

/** After the desktop's own start, the list is built before it is asked for. */
const PREPARE_AFTER_MS = 5000;

export function useLauncherSections({
  launcherOpen,
  query,
  recentLaunches,
  windows,
  mruWindows,
  focusedWindowId,
}: {
  launcherOpen: boolean;
  query: string;
  recentLaunches: readonly string[];
  windows: readonly LauncherWindow[];
  mruWindows: readonly LauncherWindow[];
  focusedWindowId: string | null;
}): LauncherSection[] {
  const settings = useDesktopSettings(["doNotDisturb", "installedWebApps", "launcherHiddenSources", "muted", "nightLight", "themeMode"]);
  const { doNotDisturb, installedWebApps, launcherHiddenSources, muted, nightLight, themeMode } = settings;
  const { compositor } = useCapabilities();
  const { pluginCommands } = usePlugins();
  const { installedXdgApps, xdgUserDirs, getAppIconUrl } = useApps();
  const { openPath, getOpenWithApps } = useOpenPath();
  const { host, layouts } = useLauncherHost(openPath);

  const searches = React.useCallback(
    (source: LauncherSourceId) => !launcherHiddenSources?.includes(source),
    [launcherHiddenSources],
  );
  const matches = useLauncherMatches({ launcherOpen, query, searches, getOpenWithApps });

  // Built in slices while nothing happens: the first opening only shows it.
  const [prepared, setPrepared] = React.useState(false);
  const appsKnown = installedXdgApps.length > 0;
  React.useEffect(() => {
    if (!appsKnown) return;
    const timer = setTimeout(
      () => requestIdleCallback(() => React.startTransition(() => setPrepared(true)), { timeout: 10_000 }),
      PREPARE_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [appsKnown]);

  // While it fades out the launcher keeps what it showed.
  const shown = React.useRef<LauncherSection[]>([]);
  return React.useMemo(() => {
    if (!launcherOpen && (!prepared || shown.current.length > 0)) return shown.current;
    shown.current = buildLauncherSections(
      {
        query,
        matches,
        searches,
        settings: { doNotDisturb, installedWebApps, muted, nightLight, themeMode },
        installedApps: installedXdgApps,
        userFolders: xdgUserDirs,
        pluginCommands,
        layouts,
        recentLaunches,
        windows,
        mruWindows,
        focusedWindowId,
        iconUrl: getAppIconUrl,
        compositor,
      },
      host,
    );
    return shown.current;
  }, [
    launcherOpen,
    prepared,
    query,
    matches,
    searches,
    doNotDisturb,
    installedWebApps,
    muted,
    nightLight,
    themeMode,
    installedXdgApps,
    xdgUserDirs,
    pluginCommands,
    layouts,
    recentLaunches,
    windows,
    mruWindows,
    focusedWindowId,
    getAppIconUrl,
    compositor,
    host,
  ]);
}
