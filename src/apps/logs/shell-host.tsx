/** Logs in a shell window (when chosen), or in the demo's iframe. */
import * as React from "react";
import { vfsWatchInfo } from "@/core/devlog/logged-vfs";
import { readDevlog, setDevlogVerbose } from "@/core/devlog/devlog";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { usePiloti } from "@/platform/shared/piloti";
import { runText } from "@/platform/shared/system-commands";
import type { LogsHost } from "@/apps/logs/host";
import { LogsApp } from "@/apps/logs/LogsApp";

/** In the shell: its own trace, read directly. */
export const ShellLogsApp = () => {
  const piloti = usePiloti();
  const host = React.useMemo<LogsHost>(
    () => ({
      read: async (after, limit) => ({ ...readDevlog(after, limit), ...vfsWatchInfo() }),
      setVerbose: async (verbose) => setDevlogVerbose(verbose),
      openDevtools: () => piloti.apps.launch("console"),
      run: (argv) => runText(piloti, argv),
    }),
    [piloti],
  );
  return <LogsApp host={host} />;
};

/** In the demo's iframe: the page around it holds the trace. */
export const FrameLogsApp = ({ windowId }: { windowId: string }) => {
  useIsolatedAppBridge(windowId, false);
  const host = React.useMemo<LogsHost>(() => {
    const calls = createFrameShellCalls(windowId);
    return {
      read: (after, limit) => calls.devlog.read(after, limit),
      setVerbose: (verbose) => calls.devlog.setVerbose(verbose),
      openDevtools: () => void calls.apps.launch("console"),
      run: async () => null,
    };
  }, [windowId]);
  return <LogsApp host={host} />;
};
