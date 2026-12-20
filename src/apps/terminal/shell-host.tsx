/** The Terminal in a shell window, or in the demo's iframe. */
import * as React from "react";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { hostFiles } from "@/core/files/host-files";
import { getEngine } from "@/core/ports/engine";
import { onShellEvent } from "@/core/windows/shell-events";
import { usePiloti } from "@/platform/shared/piloti";
import { probeComputerInfo } from "@/platform/shared/system-info";
import { readSystemSample } from "@/platform/shared/system-commands";
import type { TerminalHost } from "@/apps/terminal/host";
import { XtermTerminalApp } from "@/apps/terminal/XtermTerminalApp";
import {
  useApps,
  useSettingsSelector,
  useSystemBackends,
  useUpdateSettings,
  useWindowActions,
  useWindowManagerSelector,
} from "@/ui/context/DesktopStateContext";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import { createShellAppHost } from "@/platform/shared/app-shell-host";
import { createFrameShellHost } from "@/platform/shared/app-frame-shell";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { frameDesktop } from "@/platform/shared/app-frame-desktop";
import { type FrameRequest, postToShell, useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { watchDocumentFocus } from "@/apps/document-focus";
import { useShellHost } from "@/ui/hooks/use-shell-host";

/** A value React holds, offered to a host as `current` + `watch`. */
function useWatchable<T>(value: T) {
  const ref = React.useRef(value);
  const listeners = React.useRef(new Set<(value: T) => void>());
  React.useEffect(() => {
    ref.current = value;
    listeners.current.forEach((l) => l(value));
  }, [value]);
  return React.useMemo(
    () => ({
      current: () => ref.current,
      watch(listener: (value: T) => void) {
        listeners.current.add(listener);
        listener(ref.current);
        return () => void listeners.current.delete(listener);
      },
    }),
    [],
  );
}

export const ShellTerminalApp = ({
  windowId = "",
  initialPath,
  focused,
}: {
  windowId?: string;
  initialPath?: string;
  /** Outside a window (the back screen): whether it has the keyboard. */
  focused?: boolean;
}) => {
  const piloti = usePiloti();
  const shell = useShellHost();
  const settings = useSettingsSelector((v) => v.settings);
  const updateSettings = useUpdateSettings();
  const { pushNotification } = useSystemBackends();
  const { launchApp, openWebUrl } = useWindowActions();
  const { installedXdgApps } = useApps();
  const { openPath } = useOpenPath();
  const desktop = useWatchable<DesktopSettings>(settings);
  const windowFocused = useWindowManagerSelector((wm) => Boolean(windowId) && wm.focusedWindowId === windowId);
  const focus = useWatchable(focused ?? windowFocused);
  // Read through refs: the host stays the same, so the session does not restart.
  const live = React.useRef({ installedXdgApps, openPath, launchApp, openWebUrl, pushNotification, updateSettings });
  live.current = { installedXdgApps, openPath, launchApp, openWebUrl, pushNotification, updateSettings };

  const host = React.useMemo<TerminalHost>(
    () => ({
      vfs: piloti.vfs,
      initialPath,
      system: { files: hostFiles(piloti), processes: piloti.processes },
      shell,
      apps: { list: async () => live.current.installedXdgApps },
      launch: (appId, payload) => live.current.launchApp(appId, { payload }),
      open: (path, kind) => void live.current.openPath(path, { kind }),
      openUrl: (url) => live.current.openWebUrl(url),
      notify: ({ summary, body = "" }) =>
        live.current.pushNotification({ appName: "Piloti shell", summary, body }),
      desktop: { ...desktop, update: (patch) => live.current.updateSettings(patch) },
      computerInfo: () => probeComputerInfo(piloti, !getEngine().capabilities.systemServices),
      readSample: () => readSystemSample(piloti),
      globals: { piloti, files: hostFiles(piloti) },
      watchFocus: focus.watch,
      onSelectAll: (listener) =>
        onShellEvent("piloti:select-all", (detail, event) => {
          if (detail.windowId !== windowId) return;
          event.preventDefault();
          listener();
        }),
      simulatedProcesses: !getEngine().capabilities.systemServices,
    }),
    [piloti, shell, desktop, focus, windowId, initialPath],
  );
  return <XtermTerminalApp host={host} />;
};

/** In the demo's iframe: the page around it holds the windows, settings and apps. */
export const FrameTerminalApp = ({ windowId, initialPath }: { windowId: string; initialPath?: string }) => {
  const piloti = usePiloti();
  // Says it is ready and takes the desktop's theme.
  useIsolatedAppBridge(windowId, true);
  const host = React.useMemo<TerminalHost>(() => {
    const shellCalls = createFrameShellCalls(windowId);
    const request = (request: FrameRequest) => postToShell({ type: "piloti:shell-request", windowId, request });
    return {
      vfs: piloti.vfs,
      initialPath,
      system: { files: hostFiles(piloti), processes: piloti.processes },
      shell: createFrameShellHost(windowId),
      apps: createShellAppHost(piloti).apps,
      launch: (appId, payload) => void shellCalls.apps.launch(appId, payload ? { payload } : undefined),
      open: (path, kind) => request({ do: "open", path, kind }),
      openUrl: (url) => void shellCalls.openUrl(url),
      notify: ({ summary, body }) => postToShell({ type: "piloti:notify", windowId, summary, body }),
      desktop: frameDesktop(windowId),
      computerInfo: () => probeComputerInfo(piloti, true),
      readSample: () => readSystemSample(piloti),
      globals: { piloti, files: hostFiles(piloti) },
      watchFocus: watchDocumentFocus,
      onSelectAll: (listener) =>
        onShellEvent("piloti:select-all", (detail, event) => {
          if (detail.windowId !== windowId) return;
          event.preventDefault();
          listener();
        }),
      simulatedProcesses: true,
    };
  }, [piloti, windowId, initialPath]);
  return <XtermTerminalApp host={host} />;
};
