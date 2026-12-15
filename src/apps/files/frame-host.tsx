/** Folders in the demo's iframe: the page around it holds the windows, settings and apps. */
import { emitShellEvent } from "@/core/windows/shell-events";
import * as React from "react";
import { parseAppDragEvent } from "@/core/apps/module-channel";
import { hostFiles } from "@/core/files/host-files";
import {
  type FrameRequest,
  frameDragHandoff,
  postToShell,
  type ShellToAppMessage,
  useIsolatedAppBridge,
} from "@/platform/shared/app-bridge";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { frameDesktop } from "@/platform/shared/app-frame-desktop";
import { createFrameShellHost } from "@/platform/shared/app-frame-shell";
import { createShellAppHost } from "@/platform/shared/app-shell-host";
import { usePiloti } from "@/platform/shared/piloti";
import { watchDocumentFocus } from "@/apps/document-focus";
import { FilesApp } from "@/apps/files/FilesApp";
import { createStandaloneFilesHost, StandaloneFilesProvider } from "@/apps/files/standalone-host";

export function FrameFilesApp({ windowId, initialPath }: { windowId: string; initialPath?: string }) {
  const piloti = usePiloti();
  // Says it is ready and takes the desktop's theme. The menu bar's actions
  // arrive by message: Folders hears them as in the shell, as window events
  // (which the bridge hears too, hence the guard).
  const relaying = React.useRef(false);
  useIsolatedAppBridge(windowId, true, (actionId) => {
    if (relaying.current) return;
    relaying.current = true;
    try {
      emitShellEvent("piloti:app-action", { windowId, actionId });
    } finally {
      relaying.current = false;
    }
  });
  const [host] = React.useState(() => {
    const shellCalls = createFrameShellCalls(windowId);
    const request = (request: FrameRequest) => postToShell({ type: "piloti:shell-request", windowId, request });
    const handoff = frameDragHandoff(windowId);
    return createStandaloneFilesHost({
      windowId,
      desktop: frameDesktop(windowId),
      apps: createShellAppHost(piloti).apps,
      files: hostFiles(piloti),
      shell: createFrameShellHost(windowId),
      launch: (appId, payload) => void shellCalls.apps.launch(appId, payload ? { payload } : undefined),
      open: (path, options) => request({ do: "open", path, ...options }),
      notify: ({ summary, body }) => postToShell({ type: "piloti:notify", windowId, summary, body }),
      dropOut: (paths, point, appNames) =>
        request({ do: "drop-items", paths: [...paths], ...point, ...(appNames ? { appNames } : null) }),
      dragItems: (paths, icon, appNames, ghost) => {
        handoff.dragging(paths.length > 0);
        request({ do: "drag-items", paths: [...paths], ...(icon ? { icon } : null), ...(appNames ? { appNames } : null), ...(ghost ? { ghost } : null) });
      },
      dragLook: (paths, look) => request({ do: "drag-items", paths: [...paths], ...look, lookOnly: true }),
      watchDrag: (listener) => {
        const onMessage = (e: MessageEvent) => {
          const msg = e.data as ShellToAppMessage | null;
          if (e.source !== window.parent || msg?.type !== "piloti:drag") return;
          const event = parseAppDragEvent(msg);
          if (event) listener(event);
        };
        window.addEventListener("message", onMessage);
        return () => window.removeEventListener("message", onMessage);
      },
      watchFocus: watchDocumentFocus,
    });
  });
  return (
    <StandaloneFilesProvider host={host}>
      <FilesApp initialPath={initialPath} windowId={windowId} />
    </StandaloneFilesProvider>
  );
}
