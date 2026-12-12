/** Applications in a shell window: uses the shell's own contexts. */
import * as React from "react";
import { ApplicationsApp } from "@/apps/applications/ApplicationsApp";
import type { ApplicationsHost } from "@/apps/applications/host";
import { launchActions } from "@/core/system/notifications";
import { setXdgAppBadgeCount, setXdgAppProgress } from "@/core/xdg/xdg-badge-count";
import { useApps } from "@/ui/context/AppsContext";
import { useSystemBackends, useWindowActions } from "@/ui/context/DesktopStateContext";

const SHELL_APPLICATIONS_HOST: ApplicationsHost = {
  useApps: () => {
    const { getAppIconUrl, refreshXdgApps } = useApps();
    return React.useMemo(
      () => ({ getAppIconUrl, refreshApps: refreshXdgApps }),
      [getAppIconUrl, refreshXdgApps],
    );
  },
  useActions: () => {
    const { launchApp } = useWindowActions();
    const { pushNotification } = useSystemBackends();
    return React.useMemo(
      () => ({
        launchApp,
        notify: ({ launch, ...note }) =>
          pushNotification({ ...note, ...(launch ? { actions: launchActions(launch) } : {}) }),
        setBadgeCount: (count: number) => setXdgAppBadgeCount("applications", count),
        setProgress: (progress: number | null | undefined) => setXdgAppProgress("applications", progress),
      }),
      [launchApp, pushNotification],
    );
  },
};

export const ShellApplicationsApp = (props: { windowId?: string; initialPayload?: string }) => (
  <ApplicationsApp host={SHELL_APPLICATIONS_HOST} {...props} />
);

