/**
 * The calls an app outside the shell may make (`core/ports/shell-calls.ts`),
 * as the shell runs them: shaped like the contract, from its own `piloti`.
 */
import { setAppLiveIcon } from "@/core/apps/dock-live-icon";
import { vfsWatchInfo } from "@/core/devlog/logged-vfs";
import { readDevlog, setDevlogVerbose } from "@/core/devlog/devlog";
import { SHELL_API_VERSION } from "@/core/ports/shell-calls";
import { setXdgAppBadgeCount, setXdgAppProgress } from "@/core/xdg/xdg-badge-count";
import type { Piloti } from "@/platform/shared/piloti";

export function createShellContract(piloti: Piloti) {
  const { apps, openUrl, notify } = piloti;
  const { windows } = piloti.desktop;
  return {
    apiVersion: () => SHELL_API_VERSION,
    apps: {
      list: apps.list,
      launch: apps.launch,
      getSetting: apps.getSetting,
      setSetting: apps.setSetting,
      setBadgeCount: (appId: string, count: number) => setXdgAppBadgeCount(appId, count),
      setProgress: (appId: string, progress: number | null) =>
        setXdgAppProgress(appId, progress === null ? null : progress < 0 ? undefined : progress),
      setIcon: (appId: string, svg: string | null) => setAppLiveIcon(appId, svg),
    },
    windows: {
      focus: windows.focus,
      close: windows.close,
      minimize: windows.minimize,
      toggleMaximize: windows.toggleMaximize,
    },
    openUrl,
    notify,
    devlog: {
      read: (after?: number, limit?: number) => ({ ...readDevlog(after, limit), ...vfsWatchInfo() }),
      setVerbose: setDevlogVerbose,
    },
  };
}
