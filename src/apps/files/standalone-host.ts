/**
 * Folders' host on its own: a Domicile app module, or the demo's iframe. It
 * reads the settings, apps and icons itself and asks the shell, over the
 * module's channel or `postMessage`, to launch and open.
 */
import { emitShellEvent } from "@/core/windows/shell-events";
import * as React from "react";
import type { AppDragEvent, DragGhostLayout } from "@/core/apps/module-channel";
import { resolveTheme } from "@/core/config/appearance";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { resolveUiAccentHex } from "@/core/data/catalog";
import { iconAccentConfigFromIndex, markInheritedAccentIcon, tintIconDataUrl } from "@/core/icons/icon-accent-tint";
import { iconThemeVariant } from "@/core/xdg/icon-theme-variants";
import { listInstalledThemes } from "@/core/xdg/xdg-themes";
import type { Apps } from "@/core/ports/apps";
import type { ShellHost, ShellWindow } from "@/core/ports/shell-host";
import type { XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";
import {
  loadXdgIconDataUrl,
  lookupXdgIconPath,
  openXdgIconThemeIndex,
} from "@/core/xdg/xdg-icon-theme";
import type { MimeAppOption } from "@/core/xdg/xdg-mimeapps";
import { AppIconProvider } from "@/ui/components/app-icons";
import { FilesHostProvider, useFilesHost } from "@/ui/components/files-host";
import { droppedPathsAction } from "@/core/files/dropped-paths";
import {
  broadcastItemDrag,
  endItemDragBroadcast,
  pathItems,
  resolveTopDropTarget,
} from "@/ui/dnd/item-drop";
import { discoverXdgUserDirs, type XdgUserDir } from "@/core/xdg/xdg-user-dirs";
import type { FilesActions, FilesApps, FilesHost, FilesNotify } from "@/ui/components/files-host";

const BLANK_ICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'/%3E";

/**
 * The icons of the current look, so a new window has them at once and reads the
 * theme only when the theme, accent or mode changed. In the page's storage,
 * which it can read before its first paint (a settings file arrives too late).
 */
const ICON_CACHE_KEY = "piloti.folders.icon-cache";

interface IconCache {
  installed: string[];
  theme: string;
  accent?: string;
  /** `null`: the theme has no such icon. */
  icons: [string, string | null][];
}

function readIconCache(): IconCache | null {
  try {
    const cache = JSON.parse(localStorage.getItem(ICON_CACHE_KEY) ?? "null") as IconCache | null;
    return Array.isArray(cache?.installed) && Array.isArray(cache.icons) ? cache : null;
  } catch {
    return null;
  }
}

function writeIconCache(cache: IconCache): void {
  try {
    localStorage.setItem(ICON_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Full or unavailable: the next window reads the theme first.
  }
}

const APPS_AFTER_MS = 800;

type IconFiles = Parameters<typeof openXdgIconThemeIndex>[0];
type UserDirFiles = Parameters<typeof discoverXdgUserDirs>[0];

export interface StandaloneFilesPort {
  /** This window's name for the shell. */
  windowId: string;
  desktop: {
    current(): DesktopSettings;
    watch(listener: (settings: DesktopSettings) => void): () => void;
    update(patch: Partial<DesktopSettings>): void;
  };
  apps: Pick<Apps, "list">;
  /** Reads the icon themes and `~/.config/user-dirs.dirs`. */
  files: IconFiles & UserDirFiles;
  shell: Pick<ShellHost, "watchWindows">;
  launch(appId: string, payload?: string): void;
  open(path: string, options: { kind?: "file" | "directory"; preferApp?: MimeAppOption }): void;
  notify(notification: { summary: string; body?: string }): void;
  /** Items released outside the window, at `point` in its coordinates. */
  dropOut(paths: readonly string[], point: { x: number; y: number; copy: boolean }, appNames?: string[]): void;
  /** Tells the shell about a drag in this window (none: it ended here). */
  dragItems(paths: readonly string[], icon?: string, appNames?: string[], ghost?: DragGhostLayout): void;
  /** A press that may start a drag: the shell takes the window's picture now. */
  dragPrepare?(): void;
  /** The look of that drag, drawn after it started. */
  dragLook?(paths: readonly string[], look: { icon?: string; ghost?: DragGhostLayout }): void;
  /** The folder this window shows, for the shell (a frame has none to tell). */
  showsFolder?(path: string): void;
  /** What the shell did with that drag. Returns stop. */
  watchDrag(listener: (event: AppDragEvent) => void): () => void;
  /** Whether this window has the focus, at once and on each change. Returns stop. */
  watchFocus(listener: (focused: boolean) => void): () => void;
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

export function createStandaloneFilesHost(port: StandaloneFilesPort): FilesHost {
  const settings = store(port.desktop.current());
  port.desktop.watch((next) => settings.set(next));

  // Apps, user folders and icons: read once, then the hooks draw again.
  const apps = store<{ installedXdgApps: XdgDesktopEntry[]; xdgUserDirs: XdgUserDir[]; icons: number }>({
    installedXdgApps: [],
    xdgUserDirs: [],
    icons: 0,
  });
  // The apps are for menus: their dozens of files wait until the folder is on screen.
  setTimeout(() => {
    void port.apps
      .list()
      .then((installedXdgApps) => apps.set({ ...apps.get(), installedXdgApps }))
      .catch(() => undefined);
  }, APPS_AFTER_MS);
  void discoverXdgUserDirs(port.files).then((xdgUserDirs) => apps.set({ ...apps.get(), xdgUserDirs }));

  // Icons as the shell draws them: the theme's folder for this mode and accent,
  // read again only when one of those changes.
  const cached = readIconCache();
  let installed: readonly string[] = cached?.installed ?? [];
  const dark = () =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : resolveTheme(settings.get().themeMode, { prefersDark: false }) === "dark";
  const iconLook = () => {
    const { iconTheme, accentColor, customAccentHex, interfaceTheme, coloredIcons } = settings.get();
    return {
      theme: iconThemeVariant(iconTheme, installed, dark(), accentColor),
      accent: coloredIcons ? resolveUiAccentHex(accentColor, customAccentHex, interfaceTheme) : undefined,
    };
  };
  let look = iconLook();
  let index: ReturnType<typeof openXdgIconThemeIndex> | null = null;
  let icons = new Map<string, string | null>();
  // The icons of the look before, shown until the new ones are read.
  let previous = new Map<string, string | null>();
  const pending = new Set<string>();
  const fresh = cached?.theme === look.theme && cached.accent === look.accent;
  if (fresh) icons = new Map(cached.icons);
  let saving: ReturnType<typeof setTimeout> | undefined;
  const saveSoon = () => {
    clearTimeout(saving);
    saving = setTimeout(() => {
      const drawn = [...icons].filter(([name]) => !pending.has(name));
      writeIconCache({ installed: [...installed], theme: look.theme, accent: look.accent, icons: drawn });
    }, 500);
  };
  // Icons arrive one by one; drawing every view again for each is slow with a
  // full folder, so they are drawn in batches.
  let drawing: ReturnType<typeof setTimeout> | undefined;
  const drawSoon = () => {
    drawing ??= setTimeout(() => {
      drawing = undefined;
      apps.set({ ...apps.get(), icons: apps.get().icons + 1 });
    }, 50);
  };
  const loadIcon = (name: string) => {
    if (icons.has(name)) return;
    const cache = icons;
    cache.set(name, null);
    pending.add(name);
    const done = () => {
      if (cache !== icons) return;
      pending.delete(name);
      drawSoon();
      saveSoon();
    };
    void (async () => {
      // Only once the theme's variants are known: no icons of another look first.
      await ready;
      if (cache !== icons) return;
      const { theme, accent } = look;
      const themes = await (index ??= openXdgIconThemeIndex(port.files, theme));
      const path = lookupXdgIconPath(themes, name, 64, 1);
      if (!path) return;
      const config = iconAccentConfigFromIndex(themes);
      let url = markInheritedAccentIcon(await loadXdgIconDataUrl(port.files, path), path, config);
      if (accent) url = tintIconDataUrl(url, accent, config);
      if (!url || cache !== icons) return;
      cache.set(name, url);
    })().catch(() => undefined).finally(done);
  };
  const lookChanged = () => {
    const next = iconLook();
    if (next.theme === look.theme && next.accent === look.accent) return;
    look = next;
    index = null;
    previous = new Map([...previous, ...[...icons].filter(([, url]) => url)]);
    icons = new Map();
    pending.clear();
    apps.set({ ...apps.get(), icons: apps.get().icons + 1 });
  };
  const listThemes = () =>
    listInstalledThemes(port.files)
      .then((themes) => {
        installed = [...themes.icons, ...themes.hiddenIcons];
        lookChanged();
      })
      .catch(() => undefined);
  const ready = fresh ? Promise.resolve() : listThemes();
  let chosen = settings.get().iconTheme;
  settings.subscribe(() => {
    // Another theme may have been installed since the last listing.
    if (settings.get().iconTheme !== chosen) {
      chosen = settings.get().iconTheme;
      void listThemes();
    }
    lookChanged();
  });
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    new MutationObserver(lookChanged).observe(document.documentElement, { attributeFilter: ["class"] });
  }
  const getAppIconUrl = (name: string | undefined) => {
    if (!name) return undefined;
    if (!icons.has(name)) loadIcon(name);
    // Blank while it is read, so no drawn stand-in flashes before the theme's icon.
    if (pending.has(name)) return previous.get(name) ?? BLANK_ICON;
    return icons.get(name) ?? undefined;
  };
  const ensureWaylandIcons = (ids: readonly string[]) => ids.forEach(loadIcon);

  // A drag the shell owns, over this window: light the folder under it, and
  // take a drop as the shell's own drops on this window (`dropped-paths.ts`).
  port.watchDrag((event) => {
    // This window's own drag: its grid follows it (`IconGrid`).
    if ("self" in event && event.self) return;
    if (event.state === "over") {
      const items = pathItems(event.paths);
      broadcastItemDrag(items[0]!, items, event.x, event.y);
    } else if (event.state === "leave") {
      endItemDragBroadcast();
    } else if (event.state === "drop") {
      endItemDragBroadcast();
      const target = resolveTopDropTarget(event.x, event.y, event.paths);
      const dest = target?.kind === "vfs" ? target.destPath : undefined;
      const actionId = droppedPathsAction(event.paths, event.copy, dest, event.appNames);
      emitShellEvent("piloti:app-action", { windowId: port.windowId, actionId });
    }
  });

  const windows = store<readonly ShellWindow[]>([]);
  port.shell.watchWindows((next) => windows.set(next));
  const focused = store(false);
  port.watchFocus((next) => focused.set(next));

  const notify: FilesNotify = ({ summary, body }) => port.notify({ summary, body });
  const actions: FilesActions = {
    launchApp: (appId, options) => port.launch(appId, options?.payload),
    launchXdgApp: (entry) => port.launch(entry.desktopId),
    openWebUrl: (url) => port.launch("browser", url),
    updateSettings: (patch) => port.desktop.update(patch),
    notify,
  };
  const openPath = {
    openPath: async (path: string, options: { kind?: "file" | "directory" } = {}) =>
      port.open(path, { kind: options.kind }),
    openPathWith: async (path: string, app: MimeAppOption, options: { kind?: "file" | "directory" } = {}) =>
      port.open(path, { kind: options.kind, preferApp: app }),
  };

  return {
    // Settings change seldom here: every view draws again then.
    useDesktopSettings: () => React.useSyncExternalStore(settings.subscribe, settings.get),
    useApps() {
      const { installedXdgApps, xdgUserDirs, icons: version } = React.useSyncExternalStore(
        apps.subscribe,
        apps.get,
      );
      return React.useMemo<FilesApps>(
        () => ({
          installedXdgApps,
          xdgUserDirs,
          // A new function once more icons are in: views that use it draw again.
          getAppIconUrl: (name) => (version >= 0 ? getAppIconUrl(name) : undefined),
          ensureWaylandIcons,
        }),
        [installedXdgApps, xdgUserDirs, version],
      );
    },
    dropOutside: (paths, point, appNames) => port.dropOut(paths, point, appNames),
    appDrag: { report: (paths, icon, appNames, ghost) => port.dragItems(paths, icon, appNames, ghost), reportLook: (paths, look) => port.dragLook?.(paths, look), prepare: () => port.dragPrepare?.(), watch: (listener) => port.watchDrag(listener) },
    showsFolder: (path) => port.showsFolder?.(path),
    useActions: () => actions,
    useOpenPath: () => openPath,
    useWindows() {
      const list = React.useSyncExternalStore(windows.subscribe, windows.get);
      const hasFocus = React.useSyncExternalStore(focused.subscribe, focused.get);
      return React.useMemo(
        () => ({
          windows: list.map((w) => ({ appId: w.appId, payload: w.path })),
          focusedWindowId: hasFocus ? port.windowId : null,
        }),
        [list, hasFocus],
      );
    },
  };
}

/** The host, and its icons for shared components (folders draw the theme's). */
export function StandaloneFilesProvider({ host, children }: { host: FilesHost; children: React.ReactNode }) {
  return React.createElement(FilesHostProvider, { value: host }, React.createElement(ThemeIcons, null, children));
}

function ThemeIcons({ children }: { children?: React.ReactNode }) {
  const { getAppIconUrl } = useFilesHost().useApps();
  const value = React.useMemo(() => ({ getAppIconUrl }), [getAppIconUrl]);
  return React.createElement(AppIconProvider, { value }, children);
}
