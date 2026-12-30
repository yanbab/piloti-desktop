import { hostFiles } from "@/core/files/host-files";
import * as React from "react";
import { retainVfsWatch } from "@/platform/shared/vfs-query";
import { useIconThemeVariant } from "@/ui/hooks/use-icon-theme-variant";
import { usePiloti } from "@/platform/shared/piloti";
import { watchIconTheme } from "@domicile-desktop/sdk/icon-theme";
import {
  resolveUiAccentHex,
  APP_CATALOG,
  type AppDefinition,
} from "@/core/data/catalog";
import { entryCommand } from "@/core/apps/entry-command";
import { watchLauncherEntries } from "@/platform/shared/launcher-entries";
import { createInstalledApps } from "@/core/apps/installed-apps";
import { launchDesktopCommand } from "@/platform/shared/system-commands";
import { getEngine } from "@/core/ports/engine";
import { XDG_ICON_BASE_DIRS, XDG_PIXMAPS_DIRS } from "@/core/xdg/xdg-basedir";
import { readIconFoldersStamp } from "@/platform/shared/system-commands";
import { PILOTI_VERSION } from "@/core/util/version";
import { savedSymbolicIcons, setSymbolicIconResolver } from "@/core/icons/symbolic-icons";
import {
  APP_GRID_ICON_CANDIDATES,
  SHELL_XDG_ICON_GROUPS,
} from "@/core/icons/shell-icon-names";
import {
  DEFAULT_ICON_ACCENT_CONFIG,
  iconAccentConfigFromIndex,
  markInheritedAccentIcon,
  tintIconDataUrl,
  type IconAccentConfig,
} from "@/core/icons/icon-accent-tint";
import {
  readVfsStateJson,
  whenStateReady,
  VFS_STATE_PATHS,
  writeVfsStateJson,
  writeVfsStateText,
} from "@/core/state/vfs-state";
import { logBootEvent, startBootPhase } from "@/core/util/perf-log";
import {
  type XdgDesktopEntry,
} from "xdg-desktop-entry";
import {
  buildXdgIconThemeIndex,
  iconThemeChain,
  lookupOwnAppIconPath,
  loadCachedXdgIconThemeIndex,
  loadXdgIconDataUrl,
  lookupXdgIconPath,
  lookupXdgSymbolicIconPath,
  saveCachedXdgIconThemeIndex,
  type XdgIconThemeIndex,
} from "xdg-icon-theme";
import {
  buildOpenXdgFolderArgv,
  discoverXdgUserDirs,
  type XdgUserDir,
} from "@/core/xdg/xdg-user-dirs";
import { VFS_HOME } from "@/core/state/vfs-home";
import { subscribeLocale } from "@/core/util/i18n";
import { type SettingsContextValue } from "./SettingsContext";
import { type SystemBackendsContextValue } from "./SystemBackendsContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

function resolveXdgVisualStyle(entry: XdgDesktopEntry): {
  iconName:
  | "settings"
  | "terminal"
  | "folder"
  | "globe"
  | "notes"
  | "activity"
  | "code"
  | "sparkles";
} {
  const lower = `${entry.desktopId} ${entry.icon ?? ""} ${entry.categories.join(" ")}`.toLowerCase();

  if (
    lower.includes("terminal") ||
    lower.includes("console") ||
    lower.includes("kitty") ||
    lower.includes("alacritty")
  ) {
    return {
      iconName: "terminal",
    };
  }
  if (
    lower.includes("nautilus") ||
    lower.includes("folder") ||
    lower.includes("filemanager") ||
    lower.includes("baobab")
  ) {
    return {
      iconName: "folder",
    };
  }
  if (
    lower.includes("browser") ||
    lower.includes("firefox") ||
    lower.includes("chromium") ||
    lower.includes("epiphany") ||
    lower.includes("web")
  ) {
    return {
      iconName: "globe",
    };
  }
  if (
    lower.includes("code") ||
    lower.includes("builder") ||
    lower.includes("development") ||
    lower.includes("ide")
  ) {
    return {
      iconName: "code",
    };
  }
  if (
    lower.includes("texteditor") ||
    lower.includes("gedit") ||
    lower.includes("notes") ||
    lower.includes("evince") ||
    lower.includes("office")
  ) {
    return {
      iconName: "notes",
    };
  }
  if (
    lower.includes("monitor") ||
    lower.includes("htop") ||
    lower.includes("system")
  ) {
    return {
      iconName: "activity",
    };
  }
  if (
    lower.includes("settings") ||
    lower.includes("controlcenter") ||
    lower.includes("tweaks") ||
    lower.includes("dconf")
  ) {
    return {
      iconName: "settings",
    };
  }
  return {
    iconName: "sparkles",
  };
}

/**
 * What the shell shows for a native window whose `.desktop` file says nothing.
 * Never one of Piloti's own apps: their menus would do nothing there.
 */
export function describeNativeApp(
  desktopId: string,
  title: string
): AppDefinition {
  const raw = (desktopId || title || "App").replace(/\.desktop$/i, "");
  const last = raw.includes(".") ? raw.split(".").pop() || raw : raw;
  const shortName = last.charAt(0).toUpperCase() + last.slice(1);
  return {
    id: desktopId || "wayland-app",
    name: title || shortName,
    shortName,
    description: "",
    category: "Utilities",
    iconName: "sparkles",
    pinnedByDefault: false,
    defaultSize: { width: 740, height: 480 },
    menus: [],
  };
}

export interface AppsContextValue {
  installedXdgApps: XdgDesktopEntry[];
  xdgUserDirs: XdgUserDir[];
  activeIconTheme: string;
  fallbackAppIconUrl: string | undefined;
  appGridIsSymbolic: boolean;
  dockIconsReady: boolean;
  getAppIconUrl: (appIdOrName: string | undefined) => string | undefined;
  ensureWaylandIcons: (ids: readonly string[]) => void;
  /** Whether the icon named `id` may still come: not asked for yet (`ensureWaylandIcons`), or being loaded. */
  iconLoading: (id: string) => boolean;
  /** The app's `<icon>-symbolic` icon from the icon theme, if there is one. */
  loadSymbolicAppIcon: (appId: string) => Promise<string | undefined>;
  /** Runs the entry's command, with `files` as arguments. `onFailed` is called if it does not start or ends with an error. */
  launchXdgEntry: (
    entry: XdgDesktopEntry,
    actionId?: string,
    files?: readonly string[],
    onFailed?: () => void
  ) => void;
  openXdgFolder: (folder: XdgUserDir) => void;
  refreshXdgApps: () => void;
}

export const AppsContext = React.createContext<AppsContextValue | null>(null);

/** Loads an icon file, marking inherited icons the theme says follow the accent. */
async function loadThemedIconUrl(
  files: Parameters<typeof loadXdgIconDataUrl>[0],
  iconIndex: XdgIconThemeIndex,
  path: string
): Promise<string | undefined> {
  const url = await loadXdgIconDataUrl(files, path);
  return markInheritedAccentIcon(url, path, iconAccentConfigFromIndex(iconIndex));
}

/** Resolves the first candidate name found in the icon theme chain. */
async function resolveThemedIconUrl(
  files: Parameters<typeof loadXdgIconDataUrl>[0],
  iconIndex: XdgIconThemeIndex,
  candidates: readonly string[],
  size = 64
): Promise<string | undefined> {
  const path = lookupXdgIconPath(iconIndex, candidates, size, 1);
  return path ? loadThemedIconUrl(files, iconIndex, path) : undefined;
}

// Bump when icon resolution or accent marking changes, so cached icons and
// icon paths from an older build are not reused.
const ICON_CACHE_VERSION = 10;

interface DockIconsCachePayload {
  v?: number;
  theme: string;
  appGridIsSymbolic: boolean;
  icons: Record<string, string>;
}

function loadCachedDockIcons(theme: string): DockIconsCachePayload | null {
  try {
    const parsed = readVfsStateJson<Partial<DockIconsCachePayload>>(
      VFS_STATE_PATHS.dockIconsCache,
    );
    if (
      !parsed ||
      parsed.v !== ICON_CACHE_VERSION ||
      parsed.theme !== theme ||
      !parsed.icons ||
      typeof parsed.icons !== "object"
    ) {
      return null;
    }
    return {
      theme: parsed.theme,
      appGridIsSymbolic: Boolean(parsed.appGridIsSymbolic ?? true),
      icons: parsed.icons,
    };
  } catch {
    return null;
  }
}

function saveCachedDockIcons(payload: DockIconsCachePayload): void {
  try {
    // Icons resolve in parallel: sorted, an unchanged cache is not rewritten.
    const icons = Object.fromEntries(
      Object.entries(payload.icons).sort(([a], [b]) => (a < b ? -1 : 1))
    );
    writeVfsStateJson(
      VFS_STATE_PATHS.dockIconsCache,
      { ...payload, icons, v: ICON_CACHE_VERSION },
      false
    );
  } catch {
    // ignore storage quota errors
  }
}

/** The icon folders as they were when the cached index was built. */
function loadIconIndexStamp(key: string): string | null {
  const saved = readVfsStateJson<{ key: string; stamp: string }>(VFS_STATE_PATHS.iconIndexStamp);
  return saved?.key === key ? saved.stamp : null;
}

function saveIconIndexStamp(key: string, stamp: string | null): void {
  if (stamp) writeVfsStateJson(VFS_STATE_PATHS.iconIndexStamp, { key, stamp }, false);
}

interface XdgAppsCachePayload {
  v: typeof ICON_CACHE_VERSION;
  theme: string;
  entries: XdgDesktopEntry[];
}

function loadCachedXdgApps(theme: string): XdgDesktopEntry[] | null {
  try {
    const parsed = readVfsStateJson<Partial<XdgAppsCachePayload>>(
      VFS_STATE_PATHS.xdgAppsCache,
    );
    if (
      !parsed ||
      parsed.v !== ICON_CACHE_VERSION ||
      parsed.theme !== theme ||
      !Array.isArray(parsed.entries) ||
      parsed.entries.length === 0
    ) {
      return null;
    }
    return parsed.entries;
  } catch {
    return null;
  }
}

function saveCachedXdgApps(theme: string, entries: XdgDesktopEntry[]): void {
  try {
    // Strip data-URL icon blobs from the persistent apps cache so it stays small (~35 KB)
    const compactEntries = entries.map((entry) => {
      if (!entry.iconUrl) return entry;
      const { iconUrl: _omit, ...rest } = entry;
      return rest as XdgDesktopEntry;
    });
    writeVfsStateJson(
      VFS_STATE_PATHS.xdgAppsCache,
      { v: ICON_CACHE_VERSION, theme, entries: compactEntries } satisfies XdgAppsCachePayload,
      false,
    );
  } catch {
    // ignore storage quota errors
  }
}

export function useAppsValue(
  settingsCtx: SettingsContextValue,
  backendsCtx: SystemBackendsContextValue,
  onEssentialIconsReady?: () => void
): AppsContextValue {
  const piloti = usePiloti();
  const { settings } = settingsCtx;
  const { systemServices, realFilesystem } = useCapabilities();
  const { gnomeIconThemeOverride } = backendsCtx;
  // Counts, progress and quicklists apps put on their Dock icon.
  React.useEffect(
    () => (systemServices ? watchLauncherEntries(piloti) : undefined),
    [piloti, systemServices],
  );
  const onEssentialIconsReadyRef = React.useRef(onEssentialIconsReady);
  onEssentialIconsReadyRef.current = onEssentialIconsReady;

  const [portalIconTheme, setPortalIconTheme] = React.useState<string>("Adwaita");
  // The icon theme follows Settings (XDG), whatever the interface theme.
  const iconVariant = useIconThemeVariant(
    settings.iconTheme,
    settingsCtx.resolvedTheme === "dark",
    settings.accentColor,
  );
  const activeIconTheme =
    iconVariant
      ? iconVariant
      : gnomeIconThemeOverride &&
            gnomeIconThemeOverride !== "Papirus" &&
            gnomeIconThemeOverride !== "Adwaita"
          ? gnomeIconThemeOverride
          : portalIconTheme !== "Papirus" && portalIconTheme !== "Adwaita"
            ? portalIconTheme
            : "Adwaita";

  const [installedXdgApps, setInstalledXdgApps] = React.useState<
    XdgDesktopEntry[]
  >([]);
  // Last session's folders at once, so the desktop can list before they are read again.
  const [xdgUserDirs, setXdgUserDirs] = React.useState<XdgUserDir[]>(
    () => readVfsStateJson<XdgUserDir[]>(VFS_STATE_PATHS.userDirsCache) ?? [],
  );
  const essentialsLoadedRef = React.useRef(false);
  const [appIconsMap, setAppIconsMap] = React.useState<Record<string, string>>(
    {}
  );
  const [appGridIsSymbolic, setAppGridIsSymbolic] = React.useState(true);
  const [dockIconsReady, setDockIconsReady] = React.useState(false);
  const [refreshNonce, setRefreshNonce] = React.useState(0);
  const refreshXdgApps = React.useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);
  // The apps' names are in the language they were read in.
  React.useEffect(() => subscribeLocale(refreshXdgApps), [refreshXdgApps]);
  const iconThemeIndexRef = React.useRef<XdgIconThemeIndex | null>(null);
  // The same index as state, for lookups that must rerun when it changes.
  const [iconIndexState, setIconIndexState] = React.useState<XdgIconThemeIndex | null>(null);
  const installedApps = React.useMemo(
    () => createInstalledApps(piloti, { session: systemServices }),
    [piloti, systemServices],
  );
  // Shade math from the icon theme's `[X-Piloti Accent]` group.
  const [iconAccentConfig, setIconAccentConfig] = React.useState<IconAccentConfig>(
    DEFAULT_ICON_ACCENT_CONFIG
  );
  const attemptedIconIdsRef = React.useRef<Set<string>>(new Set());

  // The shell's own symbolic icons are Adwaita's look; the other interface
  // themes keep the Lucide glyphs.
  const themedSymbols = settings.interfaceTheme === "adwaita";
  React.useLayoutEffect(() => {
    void setSymbolicIconResolver(
      !themedSymbols
        ? null
        : !iconIndexState
          ? "loading"
          : async (candidates) => {
              const path = lookupXdgSymbolicIconPath(iconIndexState, candidates);
              return path ? loadXdgIconDataUrl(hostFiles(piloti), path) : undefined;
            }
    ).then(() => {
      // The apps in their own process take them from there (`apps/module-app.tsx`).
      const saved = savedSymbolicIcons();
      if (saved) writeVfsStateText(VFS_STATE_PATHS.symbolicIconsCache, saved);
    });
  }, [themedSymbols, iconIndexState, piloti]);

  React.useEffect(() => {
    attemptedIconIdsRef.current.clear();
  }, [activeIconTheme]);

  React.useEffect(() => {
    try {
      return watchIconTheme(piloti, (res) => {
        res.match({
          Ok: (opt) => {
            opt.match({
              Some: (themeName) => {
                if (themeName) setPortalIconTheme(themeName);
              },
              None: () => setPortalIconTheme("Adwaita"),
            });
          },
          Err: () => { },
        });
      });
    } catch {
      return undefined;
    }
  }, [piloti]);

  React.useEffect(() => {
    void refreshNonce;
    let cancelled = false;
    const preferredThemes = iconThemeChain(activeIconTheme);
    const cachedIndex = loadCachedXdgIconThemeIndex(preferredThemes);
    iconThemeIndexRef.current = cachedIndex;

    let signaledReady = false;
    const signalEssentialReady = () => {
      if (signaledReady) return;
      signaledReady = true;
      setDockIconsReady(true);
      onEssentialIconsReadyRef.current?.();
    };

    // Hydrate Dock icons immediately from SWR cache on repeat boots only if
    // every pinned app already has a cached icon.
    const cachedDock = loadCachedDockIcons(activeIconTheme);
    const hasAllPinnedCached =
      cachedDock !== null &&
      settings.pinnedAppIds.every(
        (id) =>
          Boolean(cachedDock.icons[id]) ||
          Boolean(cachedDock.icons[id.replace(/\.desktop$/i, "")])
      );
    const hydrated =
      cachedDock !== null && hasAllPinnedCached && Object.keys(cachedDock.icons).length > 0;
    // At startup a complete cache is enough: the icons are resolved again only
    // if the icon folders changed (below), or for a later theme or refresh.
    const keepCachedIcons =
      hydrated && cachedIndex !== null && refreshNonce === 0 && !essentialsLoadedRef.current;
    essentialsLoadedRef.current = true;
    if (cachedDock && hydrated) {
      setAppGridIsSymbolic(cachedDock.appGridIsSymbolic);
      setAppIconsMap((prev) => ({ ...cachedDock.icons, ...prev }));
      logBootEvent(
        `dock hydrated from cache (${Object.keys(cachedDock.icons).length} icons, theme=${activeIconTheme})`
      );
      signalEssentialReady();
    }

    let bgIndexTimer: ReturnType<typeof setTimeout> | null = null;
    let bgAppsTimer: ReturnType<typeof setTimeout> | null = null;

    const { realFilesystem } = getEngine().capabilities;
    const stampKey = `${PILOTI_VERSION}|${preferredThemes.join("|")}`;
    const readStamp = () =>
      realFilesystem
        ? readIconFoldersStamp(piloti, [...XDG_ICON_BASE_DIRS, ...XDG_PIXMAPS_DIRS])
        : Promise.resolve(null);

    (async () => {
      const finishDock = startBootPhase("dock");
      try {
        // Resolve icon theme index + user-dirs first without contending with
        // full /usr/share/applications scanning or large wallpaper transfers.
        // On repeat boots (refreshNonce === 0) with a valid cached index, use
        // it immediately and refresh the index lazily in the background.
        const finishIndex = startBootPhase("icon index + user-dirs");
        // A refresh (the Launcher opening) only rescans applications: the icon index is reused
        // as cached, and is rebuilt in the background at startup only.
        // Later refreshes (an app was installed, the Launcher opened) rebuild
        // it only if the icon folders changed: a new app's icon is not in the
        // cached index, and would stay missing.
        let useWarmCachedIndex = Boolean(cachedIndex);
        let refreshStamp: string | null = null;
        if (useWarmCachedIndex && refreshNonce > 0) {
          refreshStamp = await readStamp();
          if (cancelled) return;
          if (refreshStamp && refreshStamp !== loadIconIndexStamp(stampKey)) {
            useWarmCachedIndex = false;
            // Icons looked up before the install found nothing: look again.
            attemptedIconIdsRef.current.clear();
          }
        }
        const iconIndexPromise = useWarmCachedIndex
          ? Promise.resolve(cachedIndex!)
          : buildXdgIconThemeIndex(hostFiles(piloti), preferredThemes);
        // Published at once: the desktop waits for it to know which folder to list.
        const userDirsPromise = discoverXdgUserDirs(hostFiles(piloti)).then((dirs) => {
          if (!cancelled) {
            setXdgUserDirs(dirs);
            writeVfsStateJson(VFS_STATE_PATHS.userDirsCache, dirs, false);
          }
          return dirs;
        });

        const [iconIndex, userDirs] = await Promise.all([
          iconIndexPromise,
          userDirsPromise,
        ]);
        if (cancelled) return;
        finishIndex(useWarmCachedIndex ? `${activeIconTheme} (cached)` : activeIconTheme);
        iconThemeIndexRef.current = iconIndex;
        setIconIndexState(iconIndex);
        setIconAccentConfig(iconAccentConfigFromIndex(iconIndex));
        if (!useWarmCachedIndex) {
          saveCachedXdgIconThemeIndex(preferredThemes, iconIndex);
          void (refreshStamp ? Promise.resolve(refreshStamp) : readStamp()).then((stamp) =>
            saveIconIndexStamp(stampKey, stamp)
          );
        } else if (refreshNonce === 0) {
          // Rebuild only if the icon folders changed since the cache was built.
          bgIndexTimer = setTimeout(() => {
            if (cancelled) return;
            void (async () => {
              // Read before the scan, so a change made during it counts next time.
              const stamp = await readStamp();
              if (cancelled) return;
              if (stamp && stamp === loadIconIndexStamp(stampKey)) {
                logBootEvent("icon index up to date");
                return;
              }
              const fresh = await buildXdgIconThemeIndex(hostFiles(piloti), preferredThemes);
              if (cancelled) return;
              iconThemeIndexRef.current = fresh;
              setIconIndexState(fresh);
              saveCachedXdgIconThemeIndex(preferredThemes, fresh);
              saveIconIndexStamp(stampKey, stamp);
              logBootEvent("icon index rebuilt");
              // Icons kept from the cache may be out of date: resolve them again.
              if (keepCachedIcons) setRefreshNonce((n) => n + 1);
            })().catch((error) => console.warn("[Piloti] icon index not rebuilt", error));
          }, 4000);
        }

        const pinnedSet = new Set(settings.pinnedAppIds);
        if (keepCachedIcons) {
          finishDock("cached");
        } else {
          // Resolve all Dock, launcher, trash, fallback, and folder icons together
          // so the Dock slides in atomically with all icons already painted.
          const essentialIcons: Record<string, string> = {};
          let resolvedAppGridSymbolic = true;
          const prioritizedCatalog = [
            ...APP_CATALOG.filter((app) => pinnedSet.has(app.id)),
            ...APP_CATALOG.filter((app) => !pinnedSet.has(app.id)),
          ];

          const catalogIds = new Set(APP_CATALOG.map((app) => app.id));
          const customPinnedIds = settings.pinnedAppIds.filter(
            (id) => !catalogIds.has(id)
          );

          await Promise.all([
            ...prioritizedCatalog.map(async (app) => {
              const candidates = app.xdgIcons ?? [app.id];
              // The built-in apps' own drawings, in any icon theme.
              const own = app.builtinComponent ? lookupOwnAppIconPath(iconIndex, candidates) : undefined;
              const url = own
                ? await loadThemedIconUrl(hostFiles(piloti), iconIndex, own)
                : await resolveThemedIconUrl(hostFiles(piloti), iconIndex, candidates);
              if (url) essentialIcons[app.id] = url;
            }),
            ...customPinnedIds.map(async (pinnedId) => {
              const cleanId = pinnedId.replace(/\.desktop$/i, "");
              const url = await resolveThemedIconUrl(
                hostFiles(piloti),
                iconIndex,
                [cleanId, cleanId.toLowerCase()]
              );
              if (url) {
                essentialIcons[pinnedId] = url;
                essentialIcons[cleanId] = url;
              }
            }),
            ...Object.entries(SHELL_XDG_ICON_GROUPS).map(
              async ([key, candidates]) => {
                const url = await resolveThemedIconUrl(
                  hostFiles(piloti),
                  iconIndex,
                  candidates
                );
                if (url) essentialIcons[key] = url;
              }
            ),
            (async () => {
              for (const candidate of APP_GRID_ICON_CANDIDATES) {
                const path = lookupXdgIconPath(iconIndex, candidate, 64, 1);
                if (!path) continue;
                const url = await loadXdgIconDataUrl(hostFiles(piloti), path);
                if (url) {
                  essentialIcons.__app_grid__ = url;
                  resolvedAppGridSymbolic =
                    path.includes("/symbolic/") ||
                    path.endsWith("-symbolic.svg");
                  break;
                }
              }
            })(),
            ...userDirs.map(async (dir) => {
              const url = await resolveThemedIconUrl(
                hostFiles(piloti),
                iconIndex,
                dir.iconCandidates,
                48
              );
              if (url) essentialIcons[`folder:${dir.key}`] = url;
            }),
          ]);

          if (cancelled) return;
          setAppGridIsSymbolic(resolvedAppGridSymbolic);
          setAppIconsMap((prev) => ({ ...prev, ...essentialIcons }));
          saveCachedDockIcons({
            theme: activeIconTheme,
            appGridIsSymbolic: resolvedAppGridSymbolic,
            icons: essentialIcons,
          });
          finishDock(`${Object.keys(essentialIcons).length} icons`);
          signalEssentialReady();
        }

        const finishXdgApps = startBootPhase("xdg apps");
        await whenStateReady(VFS_STATE_PATHS.xdgAppsCache);
        if (cancelled) return;
        const cachedApps =
          refreshNonce === 0 ? loadCachedXdgApps(activeIconTheme) : null;
        const useWarmCachedApps = Boolean(cachedApps && cachedApps.length > 0);
        const apps = useWarmCachedApps
          ? cachedApps!
          : await installedApps.list(
              { iconThemes: preferredThemes, deferIconDataLoad: true },
              Promise.resolve(iconIndex)
            );
        if (cancelled) return;
        finishXdgApps(
          useWarmCachedApps ? `${apps.length} entries (cached)` : `${apps.length} entries`
        );
        setInstalledXdgApps(apps);
        if (!useWarmCachedApps) {
          saveCachedXdgApps(activeIconTheme, apps);
        }

        const loadIconsForApps = async (targetApps: XdgDesktopEntry[]) => {
          // Prioritize pinned dock apps, then batch-load remaining app icons.
          const orderedApps = [
            ...targetApps.filter(
              (e) => pinnedSet.has(e.desktopId) || pinnedSet.has(e.appId)
            ),
            ...targetApps.filter(
              (e) => !pinnedSet.has(e.desktopId) && !pinnedSet.has(e.appId)
            ),
          ];

          const BATCH_SIZE = 16;
          const resolvedUrls = new Map<string, string>();
          for (let i = 0; i < orderedApps.length; i += BATCH_SIZE) {
            if (cancelled) return;
            const chunk = orderedApps.slice(i, i + BATCH_SIZE);
            const batchIcons: Record<string, string> = {};
            await Promise.all(
              chunk.map(async (entry) => {
                if (!entry.iconPath) {
                  if (entry.icon && /^https?:\/\//i.test(entry.icon)) {
                    resolvedUrls.set(entry.desktopId, entry.icon);
                    batchIcons[entry.desktopId] = entry.icon;
                    batchIcons[entry.appId] = entry.icon;
                    batchIcons[entry.appId.toLowerCase()] = entry.icon;
                  }
                  return;
                }
                const url = await loadThemedIconUrl(
                  hostFiles(piloti),
                  iconIndex,
                  entry.iconPath
                );
                if (!url) return;
                resolvedUrls.set(entry.desktopId, url);
                batchIcons[entry.desktopId] = url;
                batchIcons[entry.appId] = url;
                batchIcons[entry.appId.toLowerCase()] = url;
                if (entry.icon) {
                  batchIcons[entry.icon] = url;
                }
              })
            );
            if (cancelled) return;
            if (Object.keys(batchIcons).length > 0) {
              setAppIconsMap((prev) => ({ ...prev, ...batchIcons }));
            }
          }

          if (!cancelled && resolvedUrls.size > 0) {
            setInstalledXdgApps((prev) =>
              prev.map((entry) => {
                const url = resolvedUrls.get(entry.desktopId);
                return url ? { ...entry, iconUrl: url } : entry;
              })
            );
          }
        };

        await loadIconsForApps(apps);

        // Background SWR refresh when hydrated from cached XDG apps
        if (useWarmCachedApps && !cancelled) {
          bgAppsTimer = setTimeout(async () => {
            if (cancelled) return;
            const activeIdx = iconThemeIndexRef.current ?? iconIndex;
            void installedApps
              .list({ iconThemes: preferredThemes, deferIconDataLoad: true }, Promise.resolve(activeIdx))
              .then(async (freshApps) => {
                if (cancelled) return;
                saveCachedXdgApps(activeIconTheme, freshApps);
                setInstalledXdgApps(freshApps);
                await loadIconsForApps(freshApps);
              })
              .catch((error) => console.warn("[Piloti] applications not read again", error));
          }, 4500);
        }
      } catch (err) {
        // No icon index: the shell's own glyphs rather than empty boxes.
        if (!iconThemeIndexRef.current) void setSymbolicIconResolver(null);
        logBootEvent(
          `dock/apps load failed: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        if (!cancelled) signalEssentialReady();
      }
    })();

    return () => {
      cancelled = true;
      if (bgIndexTimer) clearTimeout(bgIndexTimer);
      if (bgAppsTimer) clearTimeout(bgAppsTimer);
    };
    // pinnedAppIds only affects icon batch ordering, not discovery
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [piloti, activeIconTheme, refreshNonce]);

  // Watch XDG application directories so newly installed apps appear without restarting the shell
  React.useEffect(() => {
    if (!systemServices) return;
    let stopped = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const stopFns: Array<() => void> = [];

    const scheduleRefresh = () => {
      if (stopped) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!stopped) refreshXdgApps();
      }, 400);
    };

    // Shared watches (one per folder for the whole shell); the first call only
    // says the watch is in place. Only folders that exist: a missing one would
    // watch its parent (one more inotify instance) for a folder that rarely
    // appears while the session runs.
    void installedApps.directories().then(async (listed) => {
      const appDirs = listed.map((dir) => (dir.startsWith("/") ? dir : `${VFS_HOME}/${dir}`));
      // The user's own comes first. A new account has none yet, and its first
      // application must show up too.
      await piloti.vfs.createDir(appDirs[0]!).catch(() => undefined);
      const existing = (
        await Promise.all(
          appDirs.map(async (dir) =>
            (await piloti.vfs.stat(dir).catch(() => null))?.kind === "directory" ? dir : null,
          ),
        )
      ).filter((dir): dir is string => dir !== null);
      if (stopped) return;
      for (const dir of existing) {
        stopFns.push(
          retainVfsWatch(piloti.vfs, dir, (initial) => {
            if (!initial) scheduleRefresh();
          }),
        );
      }
    });

    return () => {
      stopped = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const stop of stopFns) stop();
    };
  }, [piloti, systemServices, refreshXdgApps, installedApps]);

  const appIconsMapRef = React.useRef(appIconsMap);
  appIconsMapRef.current = appIconsMap;

  const loadingIconIdsRef = React.useRef<Set<string>>(new Set());
  const iconLoading = React.useCallback((id: string) => {
    const baseId = id.replace(/\.desktop$/i, "");
    if (appIconsMapRef.current[baseId] || appIconsMapRef.current[id]) return false;
    return loadingIconIdsRef.current.has(baseId) || !attemptedIconIdsRef.current.has(baseId);
  }, []);

  const ensureWaylandIcons = React.useCallback(
    (ids: readonly string[]) => {
      const iconIndex = iconThemeIndexRef.current;
      if (!iconIndex) return;

      const currentIcons = appIconsMapRef.current;
      const pending: Array<{ baseId: string; raw: string }> = [];
      for (const raw of ids) {
        const baseId = raw.replace(/\.desktop$/i, "");
        if (
          !baseId ||
          currentIcons[baseId] ||
          currentIcons[raw] ||
          attemptedIconIdsRef.current.has(baseId)
        ) {
          continue;
        }
        attemptedIconIdsRef.current.add(baseId);
        loadingIconIdsRef.current.add(baseId);
        pending.push({ baseId, raw });
      }
      if (pending.length === 0) return;

      void Promise.all(
        pending.map(async ({ baseId, raw }) => {
          try {
            const url = await resolveThemedIconUrl(
              hostFiles(piloti),
              iconIndex,
              [baseId, raw]
            );
            return url ? { baseId, raw, url } : null;
          } catch {
            return null;
          }
        })
      ).then((results) => {
        for (const { baseId } of pending) loadingIconIdsRef.current.delete(baseId);
        const updates: Record<string, string> = {};
        for (const res of results) {
          if (!res) continue;
          updates[res.baseId] = res.url;
          updates[res.raw] = res.url;
        }
        if (Object.keys(updates).length > 0) {
          setAppIconsMap((prev) => ({ ...prev, ...updates }));
        }
      });
    },
    [piloti]
  );

  // Icons use the UI accent (same shade as selections and sidebar items),
  // not the brighter swatch hex.
  const activeAccentHex = React.useMemo(
    () =>
      resolveUiAccentHex(
        settings.accentColor,
        settings.customAccentHex,
        settings.interfaceTheme
      ),
    [settings.accentColor, settings.customAccentHex, settings.interfaceTheme]
  );

  const tintCacheRef = React.useRef<{ key: string; map: Map<string, string> }>({
    key: "",
    map: new Map(),
  });

  // Only icons with accent markers change; the others come back as is.
  const tintedAppIconsMap = React.useMemo(() => {
    const cacheKey = `${settings.coloredIcons}\0${activeAccentHex}\0${JSON.stringify(iconAccentConfig)}`;
    if (tintCacheRef.current.key !== cacheKey) {
      tintCacheRef.current = { key: cacheKey, map: new Map() };
    }
    const cache = tintCacheRef.current.map;
    const out: Record<string, string> = {};
    for (const [k, url] of Object.entries(appIconsMap)) {
      let tinted = cache.get(url);
      if (tinted === undefined) {
        tinted = (settings.coloredIcons && tintIconDataUrl(url, activeAccentHex, iconAccentConfig)) || url;
        cache.set(url, tinted);
      }
      out[k] = tinted;
    }
    return out;
  }, [activeAccentHex, appIconsMap, iconAccentConfig, settings.coloredIcons]);

  const tintedInstalledXdgApps = React.useMemo(
    () =>
      installedXdgApps.map((entry) => {
        const iconUrl = settings.coloredIcons
          ? tintIconDataUrl(entry.iconUrl, activeAccentHex, iconAccentConfig)
          : entry.iconUrl;
        return iconUrl === entry.iconUrl ? entry : { ...entry, iconUrl };
      }),
    [activeAccentHex, installedXdgApps, iconAccentConfig, settings.coloredIcons]
  );

  const getAppIconUrl = React.useCallback(
    (appIdOrName: string | undefined): string | undefined => {
      if (!appIdOrName) return undefined;
      const clean = appIdOrName.replace(/\.desktop$/i, "");
      return (
        tintedAppIconsMap[appIdOrName] ??
        tintedAppIconsMap[clean] ??
        tintedAppIconsMap[clean.toLowerCase()]
      );
    },
    [tintedAppIconsMap]
  );

  const loadSymbolicAppIcon = React.useCallback(
    async (appId: string) => {
      if (!iconIndexState) return undefined;
      const entry = installedXdgApps.find(
        (e) => e.appId === appId || e.desktopId === appId
      );
      const names =
        APP_CATALOG.find((a) => a.id === appId)?.xdgIcons ??
        [entry?.icon, appId].filter((n): n is string => Boolean(n));
      const path = lookupXdgSymbolicIconPath(iconIndexState, names);
      return path ? loadXdgIconDataUrl(hostFiles(piloti), path) : undefined;
    },
    [iconIndexState, installedXdgApps, piloti]
  );

  const launchXdgEntry = React.useCallback(
    (
      entry: XdgDesktopEntry,
      actionId?: string,
      files: readonly string[] = [],
      onFailed?: () => void
    ) => {
      const command = entryCommand(entry, actionId, files);
      if (!command) return;
      // The one place every `.desktop` launch goes through (Desktop, Dock, menu
      // bar, Launcher, Folders): it starts the startup notification itself.
      launchDesktopCommand(piloti, command.argv, {
        cwd: !systemServices ? undefined : command.cwd,
        // The demo starts no processes: nothing would end the notification.
        startup: systemServices ? entry.appId : undefined,
        onFailed,
      });
    },
    [piloti, systemServices]
  );

  const openXdgFolder = React.useCallback(
    (folder: XdgUserDir) => {
      launchDesktopCommand(
        piloti,
        buildOpenXdgFolderArgv(folder, !realFilesystem)
      );
    },
    [piloti, realFilesystem]
  );

  const fallbackAppIconUrl = tintedAppIconsMap.__fallback_app__;

  return React.useMemo<AppsContextValue>(
    () => ({
      installedXdgApps: tintedInstalledXdgApps,
      xdgUserDirs,
      activeIconTheme,
      fallbackAppIconUrl,
      appGridIsSymbolic,
      dockIconsReady,
      getAppIconUrl,
      ensureWaylandIcons,
      iconLoading,
      loadSymbolicAppIcon,
      launchXdgEntry,
      openXdgFolder,
      refreshXdgApps,
    }),
    [
      activeIconTheme,
      appGridIsSymbolic,
      dockIconsReady,
      ensureWaylandIcons,
      fallbackAppIconUrl,
      getAppIconUrl,
      iconLoading,
      loadSymbolicAppIcon,
      tintedInstalledXdgApps,
      launchXdgEntry,
      openXdgFolder,
      refreshXdgApps,
      xdgUserDirs,
    ]
  );
}

export function useOptionalApps() {
  return React.useContext(AppsContext);
}

export function useApps() {
  const ctx = React.useContext(AppsContext);
  if (!ctx) {
    throw new Error("useApps must be used within DesktopStateProvider");
  }
  return ctx;
}

export { resolveXdgVisualStyle };

