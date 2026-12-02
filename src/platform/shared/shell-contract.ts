/**
 * The calls an app outside the shell may make (`core/ports/shell-calls.ts`),
 * as the shell runs them: shaped like the contract, from its own `piloti`.
 */
import { activeVfsWatchers } from "@/core/devlog/logged-vfs";
import { readDevlog, setDevlogVerbose } from "@/core/devlog/devlog";
import { SHELL_API_VERSION } from "@/core/ports/shell-calls";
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
      read: (after?: number, limit?: number) => ({ ...readDevlog(after, limit), watchers: activeVfsWatchers() }),
      setVerbose: setDevlogVerbose,
    },
  };
}
