/** Logs in a shell window (when chosen), or in the demo's iframe. */
import * as React from "react";
import type { Vfs } from "@/core/ports/vfs";
import { VFS_HOME } from "@/core/state/vfs-home";
import { vfsWatchInfo } from "@/core/devlog/logged-vfs";
import { readDevlog, setDevlogVerbose } from "@/core/devlog/devlog";
import { createFrameShellCalls } from "@/platform/shared/app-frame-calls";
import { useIsolatedAppBridge } from "@/platform/shared/app-bridge";
import { usePiloti } from "@/platform/shared/piloti";
import { runText } from "@/platform/shared/system-commands";
import type { LogsHost } from "@/apps/logs/host";
import { LogsApp } from "@/apps/logs/LogsApp";

const saveToDownloads = (vfs: Vfs, name: string, text: string) =>
  vfs.write(`${VFS_HOME}/Downloads/${name}`, text).then(() => undefined);

/** In the shell: its own trace, read directly. */
export const ShellLogsApp = () => {
  const piloti = usePiloti();
  const host = React.useMemo<LogsHost>(
    () => ({
      read: async (after, limit) => ({ ...readDevlog(after, limit), ...vfsWatchInfo() }),
      setVerbose: async (verbose) => setDevlogVerbose(verbose),
      openDevtools: () => piloti.apps.launch("console"),
      run: (argv) => runText(piloti, argv),
      save: (name, text) => saveToDownloads(piloti.vfs, name, text),
    }),
    [piloti],
  );
  return <LogsApp host={host} />;
};

/** In the demo's iframe: the page around it holds the trace. */
export const FrameLogsApp = ({ windowId }: { windowId: string }) => {
  useIsolatedAppBridge(windowId, false);
  const { vfs } = usePiloti();
  const host = React.useMemo<LogsHost>(() => {
    const calls = createFrameShellCalls(windowId);
    return {
      read: (after, limit) => calls.devlog.read(after, limit),
      setVerbose: (verbose) => calls.devlog.setVerbose(verbose),
      openDevtools: () => void calls.apps.launch("console"),
      run: async () => null,
      save: (name, text) => saveToDownloads(vfs, name, text),
    };
  }, [windowId, vfs]);
  return <LogsApp host={host} />;
};
