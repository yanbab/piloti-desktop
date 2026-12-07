/** Applications in the demo's iframe: connects over `postMessage` to the shell. */
import * as React from "react";
import { ApplicationsApp } from "@/apps/applications/ApplicationsApp";
import { createStandaloneApplicationsHost } from "@/apps/applications/standalone-host";
import { hostFiles } from "@/core/files/host-files";
import { postToShell, useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { frameDesktop } from "@/platform/shared/app-frame-desktop";
import { createShellAppHost } from "@/platform/shared/app-shell-host";
import { usePiloti } from "@/platform/shared/piloti";

export function FrameApplicationsApp({
  windowId,
  initialPayload,
}: {
  windowId: string;
  initialPayload?: string;
}) {
  const piloti = usePiloti();
  useIsolatedAppBridge(windowId, true);

  const [host] = React.useState(() => {
    const shellCalls = createFrameShellCalls(windowId);
    const files = hostFiles(piloti);
    return createStandaloneApplicationsHost({
      desktop: frameDesktop(windowId),
      apps: createShellAppHost(piloti).apps,
      iconFiles: files,
      launch: (appId, payload) =>
        void shellCalls.apps.launch(appId, payload ? { payload } : undefined),
      notify: ({ summary, body }) =>
        postToShell({ type: "piloti:notify", windowId, summary, body }),
      setBadgeCount: (count) => void shellCalls.apps.setBadgeCount("applications", count),
      setProgress: (progress) =>
        void shellCalls.apps.setProgress("applications", progress === undefined ? -1 : progress),
    });
  });

  return <ApplicationsApp host={host} windowId={windowId} initialPayload={initialPayload} />;
}

