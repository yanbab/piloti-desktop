/** Applications in a shell window: uses the shell's own contexts. */
import * as React from "react";
import { ApplicationsApp } from "@/apps/applications/ApplicationsApp";
import type { ApplicationsHost } from "@/apps/applications/host";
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
      () => ({ launchApp, notify: pushNotification }),
      [launchApp, pushNotification],
    );
  },
};

export const ShellApplicationsApp = (props: { windowId?: string; initialPayload?: string }) => (
  <ApplicationsApp host={SHELL_APPLICATIONS_HOST} {...props} />
);

