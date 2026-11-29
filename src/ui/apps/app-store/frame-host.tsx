/** The App Store in the demo's iframe: the page around it holds the windows, settings and apps. */
import * as React from "react";
import { hostFiles } from "@/core/files/host-files";
import { type FrameRequest, postToShell, useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { frameDesktop } from "@/platform/shared/app-frame-desktop";
import { createShellAppHost } from "@/platform/shared/app-shell-host";
import { loadAppCatalog } from "@/platform/shared/app-catalog";
import { loadWebAppsFromDesktopEntries } from "@/platform/shared/web-apps-store";
import { usePiloti } from "@/platform/shared/piloti";
import { AppStoreApp } from "@/ui/apps/app-store/AppStoreApp";
import { createStandaloneStoreHost } from "@/ui/apps/app-store/standalone-host";

export function FrameAppStoreApp({ windowId, initialPayload }: { windowId: string; initialPayload?: string }) {
  const piloti = usePiloti();
  useIsolatedAppBridge(windowId, true);
  // The Store lists the built-in apps, which the shell reads at its start.
  const [catalogReady, setCatalogReady] = React.useState(false);
  React.useEffect(() => {
    void loadAppCatalog(piloti).finally(() => setCatalogReady(true));
  }, [piloti]);
  const [host] = React.useState(() => {
    const shellCalls = createFrameShellCalls(windowId);
    const request = (request: FrameRequest) => postToShell({ type: "piloti:shell-request", windowId, request });
    const files = hostFiles(piloti);
    return createStandaloneStoreHost({
      desktop: frameDesktop(windowId),
      apps: createShellAppHost(piloti).apps,
      iconFiles: files,
      pluginFiles: files,
      loadWebApps: () => loadWebAppsFromDesktopEntries(piloti),
      launch: (appId, payload) => void shellCalls.apps.launch(appId, payload ? { payload } : undefined),
      notify: ({ summary, body }) => postToShell({ type: "piloti:notify", windowId, summary, body }),
    });
  });
  if (!catalogReady) return null;
  return <AppStoreApp host={host} windowId={windowId} initialPayload={initialPayload} />;
}
