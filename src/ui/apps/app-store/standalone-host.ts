/**
 * The App Store's host on its own: a Domicile app module, or the demo's iframe.
 * It reads settings, icons and plugins itself and asks the shell, over the
 * module's channel or `postMessage`, to launch apps and open pages.
 */
import type { Files as HostFiles } from "@domicile-desktop/sdk/desktop/files";
import * as React from "react";
import { appIconThemes } from "@/core/apps/describe-apps";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { Apps } from "@/core/ports/apps";
import { discoverPlugins } from "@/core/plugins/loader";
import type { DiscoveredPlugin } from "@/core/plugins/types";
import { buildXdgIconThemeIndex, loadXdgIconDataUrl, lookupXdgIconPath } from "@/core/xdg/xdg-icon-theme";
import type { InstalledWebApp } from "@/core/data/web-apps";
import type { AppStoreHost, StoreSettings } from "@/ui/apps/app-store/host";

type IconFiles = Parameters<typeof buildXdgIconThemeIndex>[0];

export interface StandaloneStorePort {
  desktop: {
    current(): DesktopSettings;
    watch(listener: (settings: DesktopSettings) => void): () => void;
    update(patch: Partial<DesktopSettings>): void;
  };
  apps: Pick<Apps, "list">;
  /** The icon themes. */
  iconFiles: IconFiles;
  /** `~/.config/piloti/plugins` and the system's. */
  pluginFiles: Omit<HostFiles, "search">;
  /** The web apps installed as `.desktop` files (the shell's settings do not hold them). */
  loadWebApps(): Promise<InstalledWebApp[]>;
  launch(appId: string, payload?: string): void;
  notify(notification: { summary: string; body?: string }): void;
}

/** A value with listeners, for `useSyncExternalStore`. */
function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function createStandaloneStoreHost(port: StandaloneStorePort): AppStoreHost {
  const settings = store(port.desktop.current());
  const plugins = store<DiscoveredPlugin[]>([]);
  const webApps = store<InstalledWebApp[]>([]);
  void port.loadWebApps().then((list) => webApps.set(list)).catch(() => undefined);
  const discover = () =>
    void discoverPlugins(port.pluginFiles, settings.get().enabledPluginIds ?? [])
      .then((list) => plugins.set(list))
      .catch(() => undefined);
  let enabledKey = (settings.get().enabledPluginIds ?? []).join("\n");
  port.desktop.watch((next) => {
    settings.set(next);
    const key = (next.enabledPluginIds ?? []).join("\n");
    if (key === enabledKey) return;
    enabledKey = key;
    discover();
  });
  discover();

  // Icons are read as asked for, then the views that use them draw again.
  const iconVersion = store(0);
  let index: ReturnType<typeof buildXdgIconThemeIndex> | null = null;
  const icons = new Map<string, string | null>();
  const getAppIconUrl = (name: string | undefined) => {
    if (!name) return undefined;
    if (!icons.has(name)) {
      icons.set(name, null);
      void (async () => {
        const themes = await (index ??= buildXdgIconThemeIndex(port.iconFiles, appIconThemes(settings.get())));
        const path = lookupXdgIconPath(themes, name, 64, 1);
        const url = path ? await loadXdgIconDataUrl(port.iconFiles, path) : undefined;
        if (!url) return;
        icons.set(name, url);
        iconVersion.set(iconVersion.get() + 1);
      })().catch(() => undefined);
    }
    return icons.get(name) ?? undefined;
  };

  const actions = {
    launchApp: (appId: string, options?: { payload?: string }) => port.launch(appId, options?.payload),
    openWebUrl: (url: string) => port.launch("browser", url),
    notify: ({ summary, body }: { summary: string; body: string }) => port.notify({ summary, body }),
  };
  const togglePlugin = (id: string, enabled?: boolean) => {
    const current = settings.get().enabledPluginIds ?? [];
    const target = enabled ?? !current.includes(id);
    if (target === current.includes(id)) return;
    port.desktop.update({
      enabledPluginIds: target ? [...current, id] : current.filter((item) => item !== id),
    });
  };
  // Web apps are `.desktop` files: the Store installs and removes them itself,
  // then tells which are installed. The rest goes to the desktop's settings.
  const update = ({ installedWebApps, ...rest }: Partial<DesktopSettings>) => {
    if (installedWebApps) webApps.set(installedWebApps);
    if (Object.keys(rest).length > 0) port.desktop.update(rest);
  };
  const refreshApps = () => {
    index = null;
    void port.apps.list().then(() => iconVersion.set(iconVersion.get() + 1)).catch(() => undefined);
  };

  return {
    useStoreSettings(): StoreSettings {
      const s = React.useSyncExternalStore(settings.subscribe, settings.get);
      const installedWebApps = React.useSyncExternalStore(webApps.subscribe, webApps.get);
      return React.useMemo(
        () => ({
          enabledPluginIds: s.enabledPluginIds ?? [],
          installedWebApps,
          pinnedAppIds: s.pinnedAppIds ?? [],
        }),
        [s.enabledPluginIds, installedWebApps, s.pinnedAppIds],
      );
    },
    useUpdateSettings: () => update,
    useApps() {
      const version = React.useSyncExternalStore(iconVersion.subscribe, iconVersion.get);
      return React.useMemo(
        // A new function once more icons are in: views that use it draw again.
        () => ({ getAppIconUrl: (name) => (version >= 0 ? getAppIconUrl(name) : undefined), refreshApps }),
        [version],
      );
    },
    useActions: () => actions,
    usePlugins() {
      const list = React.useSyncExternalStore(plugins.subscribe, plugins.get);
      return React.useMemo(() => ({ plugins: list, togglePlugin }), [list]);
    },
  };
}
