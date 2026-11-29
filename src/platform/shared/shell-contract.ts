/**
 * The calls an app outside the shell may make (`core/ports/shell-calls.ts`),
 * as the shell runs them: shaped like the contract, from its own `piloti`.
 */
import { createInstalledApps } from "@/core/apps/installed-apps";
import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";

export function createShellContract(piloti: Piloti) {
  const { apps, windows, openUrl, notify } = piloti.desktop;
  return {
    apps: {
      list: (options?: Parameters<ReturnType<typeof createInstalledApps>["list"]>[0]) =>
        createInstalledApps(piloti, { session: getEngine().capabilities.systemServices }).list(options),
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
  };
}
