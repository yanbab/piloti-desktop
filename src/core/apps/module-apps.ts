/**
 * `Apps` for an app in its own process. It lists installed apps itself; it
 * cannot launch them (a program it starts is its own), so `launch` asks the
 * shell through the app contract, where launching stays in one place.
 */
import { createInstalledApps } from "@/core/apps/installed-apps";
import type { Apps, AppsHost } from "@/core/ports/apps";
import type { XdgIconThemeIndex } from "@/core/xdg/xdg-icon-theme";

/** Apps draw icons by name: finding each entry's file would read every icon folder. */
const NO_ICONS: XdgIconThemeIndex = {
  themeOrder: [],
  themes: new Map(),
  subdirFiles: new Map(),
  fallbackFiles: new Map(),
};

export function createModuleApps(
  host: AppsHost,
  launch: (appId: string, options?: { payload?: string }) => Promise<unknown>,
): Apps {
  const installed = createInstalledApps(host);
  return {
    list: (options) =>
      options?.deferIconDataLoad === false
        ? installed.list(options)
        : installed.list({ ...options, deferIconDataLoad: true }, Promise.resolve(NO_ICONS)),
    launch(appId, options) {
      void launch(appId, options).catch((error: Error) =>
        console.warn(`[piloti] could not open ${appId}: ${error.message}`),
      );
    },
  };
}
