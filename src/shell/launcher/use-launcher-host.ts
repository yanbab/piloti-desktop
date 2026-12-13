/** What the desktop does for the Launcher's results, and the window layouts it keeps. */
import * as React from "react";
import type { LauncherHost } from "@/core/launcher/items";
import { loadWorkspaceSnapshots, saveWorkspaceSnapshot, type WorkspaceSnapshot } from "@/core/launcher/workspace-snapshots";
import { _ } from "@/core/util/i18n";
import { emitShellEvent } from "@/core/windows/shell-events";
import { useApps, useSystemBackends, useUpdateSettings, useWindowActions } from "@/ui/context/DesktopStateContext";
import type { useOpenPath } from "@/ui/hooks/use-open-path";

export function useLauncherHost(openPath: ReturnType<typeof useOpenPath>["openPath"]): {
  host: LauncherHost;
  layouts: WorkspaceSnapshot[];
} {
  const updateSettings = useUpdateSettings();
  const { pushNotification, lockSession, takeScreenshot, startScreenRecording } = useSystemBackends();
  const { openXdgFolder } = useApps();
  const {
    launchApp,
    launchXdgApp,
    openWebUrl,
    focusWindow,
    tileWindow,
    toggleMaximizeWindow,
    openAltTab,
    toggleOverview,
    toggleMinimizeWindow,
    toggleFullscreenWindow,
    closeWindow,
  } = useWindowActions();
  const [layouts, setLayouts] = React.useState<WorkspaceSnapshot[]>(loadWorkspaceSnapshots);

  const host = React.useMemo<LauncherHost>(() => {
    const notify = (summary: string, body: string) => pushNotification({ appName: "Launcher", summary, body });
    return {
      launchApp,
      launchXdgApp,
      openWebUrl,
      openPath: (path, kind) => void openPath(path, { kind }),
      openXdgFolder,
      copyText: (text) => void navigator.clipboard?.writeText(text),
      focusWindow,
      closeWindow,
      tileWindow,
      toggleMaximizeWindow,
      toggleMinimizeWindow,
      toggleFullscreenWindow,
      openAltTab,
      toggleOverview,
      updateSettings,
      takeScreenshot: () => void takeScreenshot(),
      startScreenRecording: () => void startScreenRecording(),
      lockSession,
      openClipboardHistory: () => emitShellEvent("piloti:open-clipboard-history"),
      notify,
      saveLayout: (name, windows) => {
        setLayouts(saveWorkspaceSnapshot(name, windows));
        notify(_("Saved layout “%s”", name), _("Windows saved: %d", windows.length));
      },
    };
  }, [
    closeWindow,
    focusWindow,
    launchApp,
    launchXdgApp,
    lockSession,
    openAltTab,
    openPath,
    openWebUrl,
    openXdgFolder,
    pushNotification,
    startScreenRecording,
    takeScreenshot,
    tileWindow,
    toggleFullscreenWindow,
    toggleMaximizeWindow,
    toggleMinimizeWindow,
    toggleOverview,
    updateSettings,
  ]);
  return { host, layouts };
}
