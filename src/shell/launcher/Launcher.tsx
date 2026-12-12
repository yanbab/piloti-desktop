import { webSearchUrl } from "@/core/util/web-search";
import { emitShellEvent } from "@/core/windows/shell-events";
import { classifyAddressInput, expandPath, looksLikePath } from "@/core/address/input";
import { pathSuggestions } from "@/core/address/path-suggestions";
import { addressSuggestions, readBrowserHistory } from "@/core/address/web-history";
import type { AddressSuggestion } from "@/core/address/types";
import { VFS_HOME } from "@/core/state/vfs-home";
import { readBrowserBookmarks } from "@/shell/windows/browser-bookmarks";
import { listFsRecentEntries } from "@/platform/shared/fs-bridge";
import { LAUNCHER_SETTINGS_PANES, type LauncherSourceId } from "@/core/system/launcher-sources";
import { usePiloti } from "@/platform/shared/piloti";
import { getEngine } from "@/core/ports/engine";
import { rankFileHits, type FileHit } from "@/core/files/file-search";
import { listPathPrograms, searchFiles } from "@/platform/shared/system-commands";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { countRender } from "@/core/util/render-stats";
import { ClipboardListIcon, FileIcon, LayersIcon, LayoutTemplateIcon, TerminalIcon } from "lucide-react";
import { BellRingIcon, CalculatorIcon, CameraIcon, Columns2Icon, FolderIcon, GlobeIcon, LockIcon, Maximize2Icon, MoonIcon, PaletteIcon, SettingsIcon, PuzzleIcon, SunIcon, VideoIcon, Volume2Icon, VolumeXIcon } from "@/ui/components/ui/symbols";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/ui/components/ui/command";
import {
  useApps,
  useSystemBackends,
  type DesktopWindowInstance,
  useWindowActions,
  useWindowManagerSelector,
  useDesktopSettings,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import { usePlugins } from "@/ui/context/PluginsContext";
import { APP_CATALOG, isBuiltinAppEntry } from "@/core/data/catalog";
import {
  canonicalizeWebUrl,
  getWebAppFaviconUrl,
  resolveWebAppTitle,
} from "@/core/data/web-apps";
import { isAppSearchEnabled } from "@/core/system/app-permissions";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { evaluateLauncherMath } from "@/shell/launcher/launcher-math";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import {
  loadWorkspaceSnapshots,
  saveWorkspaceSnapshot,
  type WorkspaceSnapshot,
} from "@/shell/launcher/workspace-snapshots";
import {
  computeLauncherListRoom,
  computeLauncherOffset,
  computeResizedListHeight,
  DEFAULT_LIST_HEIGHT,
  normalizeSavedListHeight,
  normalizeSavedOffset,
  parseTranslateOffset,
} from "@/shell/launcher/launcher-layout";
import { settleSurface } from "@/ui/fx/drag-feedback";
import { startPointerDrag } from "@/ui/dnd/pointer-drag";

/** Height of the menu bar above the floating area. */
const MENU_BAR_HEIGHT = 30;
import {
  readVfsStateJson,
  VFS_STATE_PATHS,
  writeVfsStateJson,
} from "@/core/state/vfs-state";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";

const MAX_RECENT_LAUNCHES = 6;
const MAX_QUERY_HISTORY = 20;

interface LauncherPersistedState {
  width?: number;
  queryHistory?: string[];
  recentLaunches?: string[];
  height?: number;
  offset?: { x: number; y: number };
}

function readLauncherState(): LauncherPersistedState {
  const fromVfs = readVfsStateJson<LauncherPersistedState>(
    VFS_STATE_PATHS.launcher
  );
  return fromVfs && typeof fromVfs === "object" ? fromVfs : {};
}

const MIN_WIDTH = 312;
/** More rows than the tallest launcher shows. */
const FIRST_DRAWN_ITEMS = 40;

function writeLauncherStatePatch(patch: Partial<LauncherPersistedState>): void {
  try {
    const current = readLauncherState();
    writeVfsStateJson(VFS_STATE_PATHS.launcher, { ...current, ...patch });
  } catch {
    // ignore storage errors
  }
}

function loadQueryHistory(): string[] {
  const list = readLauncherState().queryHistory;
  return Array.isArray(list)
    ? list.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [];
}

function saveQueryHistory(query: string, prev: readonly string[]): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [...prev];
  const next = [trimmed, ...prev.filter((q) => q !== trimmed)].slice(
    0,
    MAX_QUERY_HISTORY
  );
  writeLauncherStatePatch({ queryHistory: next });
  return next;
}

function loadRecentLaunches(): string[] {
  const list = readLauncherState().recentLaunches;
  return Array.isArray(list)
    ? list.filter((x): x is string => typeof x === "string")
    : [];
}

function saveRecentLaunch(key: string, prev: readonly string[]): string[] {
  const next = [key, ...prev.filter((k) => k !== key)].slice(
    0,
    MAX_RECENT_LAUNCHES
  );
  writeLauncherStatePatch({ recentLaunches: next });
  return next;
}

function normalizeSearch(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** The web address typed, if the query is one (the address bar's reading). */
function detectValidUrl(raw: string): string | null {
  const input = classifyAddressInput(raw, VFS_HOME);
  return input.kind === "url" ? input.url : null;
}

/**
 * Scores how well search tokens match a primary title and optional keywords.
 * Returns -1 when any token fails to match.
 */
function scoreMatch(
  tokens: readonly string[],
  primary: string,
  secondary = ""
): number {
  if (tokens.length === 0) return 0;
  const p = normalizeSearch(primary);
  const s = normalizeSearch(secondary);
  const combined = s ? `${p} ${s}` : p;

  let score = 0;
  for (const token of tokens) {
    if (!combined.includes(token)) return -1;
    if (p === token) score += 100;
    else if (p.startsWith(token)) score += 60;
    else if (p.includes(` ${token}`) || p.includes(`-${token}`)) score += 40;
    else if (p.includes(token)) score += 20;
    else score += 5;
  }
  return score;
}

interface PaletteEntry {
  value: string;
  score: number;
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onSelect: () => void;
}

function filterAndSort(entries: PaletteEntry[]): PaletteEntry[] {
  return entries
    .filter((e) => e.score >= 0)
    .sort((a, b) => b.score - a.score);
}

/** Best matches first; equal scores (e.g. an empty search) in A–Z order. */
function filterAndSortByName(entries: PaletteEntry[]): PaletteEntry[] {
  return entries
    .filter((e) => e.score >= 0)
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}


let persistedLauncherQuery = "";


type LauncherWindow = Pick<
  DesktopWindowInstance,
  "id" | "appId" | "title" | "minimized" | "payload" | "browserUrl" | "browserWindowId" | "iconUrl"
>;
const NO_LAUNCHER_WINDOWS: LauncherWindow[] = [];
function pickLauncherWindow(w: DesktopWindowInstance): LauncherWindow {
  return {
    id: w.id,
    appId: w.appId,
    title: w.title,
    minimized: w.minimized,
    payload: w.payload,
    browserUrl: w.browserUrl,
    browserWindowId: w.browserWindowId,
    iconUrl: w.iconUrl,
  };
}


export const Launcher = React.memo(function Launcher() {
  countRender("Launcher");
  const settings = useDesktopSettings(["doNotDisturb", "installedWebApps", "launcherHiddenSources", "muted", "nightLight", "themeMode"]);
  const updateSettings = useUpdateSettings();
  const { compositor } = useCapabilities();
  const { pluginCommands } = usePlugins();
  const {
    pushNotification,
    lockSession,
    takeScreenshot,
    startScreenRecording,
  } = useSystemBackends();
  const {
    installedXdgApps,
    xdgUserDirs,
    openXdgFolder,
    getAppIconUrl,
  } = useApps();
  // While closed the Launcher only needs `launcherOpen`; window data is
  // selected only when open so window changes don't re-render it.
  const { launcherOpen, windows, mruWindows, focusedWindowId } =
    useWindowManagerSelector((wm) => {
      if (!wm.launcherOpen) {
        return {
          launcherOpen: false,
          windows: NO_LAUNCHER_WINDOWS,
          mruWindows: NO_LAUNCHER_WINDOWS,
          focusedWindowId: null,
        };
      }
      return {
        launcherOpen: true,
        windows: wm.windows.map(pickLauncherWindow),
        mruWindows: wm.mruWindows.map(pickLauncherWindow),
        focusedWindowId: wm.focusedWindowId,
      };
    });
  const {
    setLauncherOpen,
    launchApp,
    launchXdgApp,
    openWebUrl,
    focusWindow,
    tileWindow,
    toggleMaximizeWindow,
    openAltTab,
    toggleOverview,
    toggleMinimizeWindow,
    toggleFullscreenWindow,
    closeWindow,
  } = useWindowActions();
  const searches = React.useCallback(
    (source: LauncherSourceId) => !settings.launcherHiddenSources?.includes(source),
    [settings.launcherHiddenSources],
  );

  const [searchQuery, setSearchQueryState] = React.useState(
    () => persistedLauncherQuery
  );
  const setSearchQuery = React.useCallback(
    (next: string | ((prev: string) => string)) => {
      setSearchQueryState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        persistedLauncherQuery = resolved;
        return resolved;
      });
    },
    []
  );
  const [selectedValue, setSelectedValue] = React.useState("");
  const [recentLaunches, setRecentLaunches] = React.useState<string[]>(
    loadRecentLaunches
  );
  const [queryHistory, setQueryHistory] =
    React.useState<string[]>(loadQueryHistory);
  const [historyIndex, setHistoryIndex] = React.useState<number>(-1);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const recordLaunch = React.useCallback((key: string) => {
    setRecentLaunches((prev) => saveRecentLaunch(key, prev));
  }, []);

  React.useEffect(() => {
    if (launcherOpen) {
      setHistoryIndex(-1);
      const frame = requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          el.select();
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [launcherOpen]);

  const [snapshots, setSnapshots] = React.useState<WorkspaceSnapshot[]>(() =>
    loadWorkspaceSnapshots()
  );

  const detectedUrl = React.useMemo(
    () => detectValidUrl(searchQuery),
    [searchQuery]
  );

  const mathResult = React.useMemo(
    () => evaluateLauncherMath(searchQuery),
    [searchQuery]
  );

  // A path typed (`/`, `~/Doc`): its folders, as in the Folders location field.
  const piloti = usePiloti();
  const { openPath, getOpenWithApps } = useOpenPath();
  const [pathMatches, setPathMatches] = React.useState<readonly AddressSuggestion[]>([]);
  React.useEffect(() => {
    if (!launcherOpen || !looksLikePath(searchQuery)) {
      setPathMatches([]);
      return;
    }
    let current = true;
    void pathSuggestions(searchQuery, piloti.vfs, VFS_HOME, 6).then(
      (list) => current && setPathMatches(list)
    );
    return () => {
      current = false;
    };
  }, [launcherOpen, piloti, searchQuery]);

  // A typed file path: the application that opens it. A typed command of
  // `$PATH`: run it in a terminal (a real system only).
  const [fileMatch, setFileMatch] = React.useState<{
    path: string;
    appLabel: string;
  } | null>(null);
  React.useEffect(() => {
    const path = launcherOpen ? expandPath(searchQuery, VFS_HOME) : null;
    if (!path || path === "/") {
      setFileMatch(null);
      return;
    }
    let current = true;
    void (async () => {
      const entry = await piloti.vfs.stat(path).catch(() => null);
      if (!current) return;
      if (entry?.kind !== "file") return setFileMatch(null);
      const name = path.slice(path.lastIndexOf("/") + 1);
      const apps = await getOpenWithApps(name).catch(() => []);
      if (current) setFileMatch({ path, appLabel: apps[0]?.label ?? "" });
    })();
    return () => {
      current = false;
    };
  }, [getOpenWithApps, launcherOpen, piloti, searchQuery]);

  const { systemServices } = getEngine().capabilities;
  const pathProgramsRef = React.useRef<Set<string> | null>(null);
  const [typedProgram, setTypedProgram] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!launcherOpen) pathProgramsRef.current = null;
  }, [launcherOpen]);
  React.useEffect(() => {
    const command = searchQuery.trim();
    const program = command.split(/\s+/)[0] ?? "";
    if (!launcherOpen || !systemServices || !program || /[\\/~]/.test(program[0] ?? "")) {
      setTypedProgram(null);
      return;
    }
    let current = true;
    void (async () => {
      pathProgramsRef.current ??= new Set(await listPathPrograms(piloti).catch(() => []));
      if (current) setTypedProgram(pathProgramsRef.current.has(program) ? command : null);
    })();
    return () => {
      current = false;
    };
  }, [launcherOpen, piloti, searchQuery, systemServices]);

  // The files GTK apps and Piloti opened last.
  const [recentFiles, setRecentFiles] = React.useState<readonly { path: string; name: string; kind: string }[]>([]);
  React.useEffect(() => {
    if (!launcherOpen || !searches("recent-files")) return;
    let current = true;
    void listFsRecentEntries(piloti)
      .then((list) => current && setRecentFiles(list.slice(0, 60)))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [launcherOpen, piloti, searches]);

  // Files of the home folder, by name or content, once typing pauses.
  const [fileHits, setFileHits] = React.useState<{ query: string; names: FileHit[]; contents: FileHit[] } | null>(null);
  React.useEffect(() => {
    const query = searchQuery.trim();
    if (!launcherOpen || !searches("files") || query.length < 2 || looksLikePath(query)) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchFiles(piloti, VFS_HOME, query)
        .then((hits) => current && setFileHits({ query: searchQuery, ...hits }))
        .catch(() => undefined);
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [launcherOpen, piloti, searchQuery, searches]);

  // Pages from the browser's bookmarks and history.
  const pageMatches = React.useMemo(
    () =>
      launcherOpen && searchQuery.trim() && !looksLikePath(searchQuery)
        ? addressSuggestions(searchQuery, readBrowserBookmarks(), readBrowserHistory(), Date.now(), 4)
        : [],
    [launcherOpen, searchQuery]
  );

  const runAndClose = React.useCallback(
    (fn: () => void) => {
      if (searchQuery.trim()) {
        setQueryHistory((prev) => saveQueryHistory(searchQuery, prev));
      }
      setHistoryIndex(-1);
      setLauncherOpen(false);
      fn();
    },
    [searchQuery, setLauncherOpen]
  );

  const tokens = React.useMemo(
    () => normalizeSearch(searchQuery).split(/\s+/).filter(Boolean),
    [searchQuery]
  );

  // While it fades out the launcher keeps what it showed.
  const shownSections = React.useRef<{ heading: string; items: PaletteEntry[] }[]>([]);
  const sections = React.useMemo(() => {
    if (!launcherOpen) return shownSections.current;
    const out: { heading: string; items: PaletteEntry[] }[] = [];

    if (mathResult && searches("calculator")) {
      out.push({
        heading: "Calculator",
        items: [
          {
            value: `math:copy:${mathResult.result}`,
            score: 1200,
            icon: <CalculatorIcon className="size-4 text-ui-accent" />,
            label: `= ${mathResult.result}`,
            hint: `${mathResult.expression} · ${_("Copy Result")}`,
            onSelect: () =>
              runAndClose(() => {
                void navigator.clipboard?.writeText(
                  String(mathResult.rawValue)
                );
              }),
          },
          {
            value: `math:open:${mathResult.result}`,
            score: 1190,
            icon: <CalculatorIcon className="size-4" />,
            label: _("Open in Calculator"),
            onSelect: () => runAndClose(() => launchApp("calculator")),
          },
        ],
      });
    }

    if (detectedUrl) {
      out.push({
        heading: "Open URL",
        items: [
          {
            value: `url:${detectedUrl}`,
            score: 1000,
            icon: <GlobeIcon className="size-4" />,
            label: _("Open %s", detectedUrl),
            onSelect: () => runAndClose(() => openWebUrl(detectedUrl)),
          },
        ],
      });
    }

    if (pathMatches.length > 0) {
      out.push({
        heading: "Go to Folder",
        items: pathMatches.map((m) => ({
          value: `path:${m.key}`,
          score: 900,
          icon: <FolderIcon className="size-4" />,
          // The path as typed, so the field completes it.
          label: (m.completion ?? m.detail).replace(/\/$/, ""),
          onSelect: () =>
            runAndClose(() => {
              if (m.target.kind === "path") void openPath(m.target.path, { kind: "directory" });
            }),
        })),
      });
    }

    if (fileMatch) {
      out.push({
        heading: "Open File",
        items: [
          {
            value: `file:${fileMatch.path}`,
            score: 950,
            icon: <FileIcon className="size-4" />,
            label: fileMatch.appLabel
              ? _("Open in %s", fileMatch.appLabel)
              : _("Open"),
            hint: fileMatch.path,
            onSelect: () =>
              runAndClose(() => {
                void openPath(fileMatch.path, { kind: "file" });
              }),
          },
        ],
      });
    }

    if (typedProgram && searches("commands")) {
      out.push({
        heading: "Run Command",
        items: [
          {
            value: `terminal:${typedProgram}`,
            score: 940,
            icon: <TerminalIcon className="size-4" />,
            label: _("Open in Terminal"),
            hint: typedProgram,
            onSelect: () =>
              runAndClose(() =>
                launchApp("terminal", { payload: `exec:${typedProgram}`, forceNew: true })
              ),
          },
        ],
      });
    }

    const nativeAppEntries: PaletteEntry[] = [
      ...APP_CATALOG.filter(
        (app) => Boolean(app.builtinComponent) && isAppSearchEnabled(app.id)
      ).map((app) => {
        const localizedName = _(app.name);
        const localizedShort = _(app.shortName);
        const localizedDesc = _(app.description);
        const englishMeta = `${app.name} ${app.shortName} ${app.command ?? ""} ${app.description}`;
        const localizedMeta = `${localizedName} ${localizedShort} ${localizedDesc}`;
        return {
          value: `builtin:${app.id}`,
          score: Math.max(
            scoreMatch(tokens, localizedName, `${localizedMeta} ${englishMeta}`),
            scoreMatch(tokens, app.name, `${englishMeta} ${localizedMeta}`)
          ),
          icon: (
            <AppSquircleIcon
              iconUrl={getAppIconUrl(app.id)}
              className="size-5 rounded-[5px]"
            />
          ),
          label: localizedName,
          onSelect: () => {
            recordLaunch(`builtin:${app.id}`);
            // A multi-window app opens a new window; one with a single window is focused.
            const another = ["terminal", "nautilus", "texts", "images"].includes(app.id);
            runAndClose(() => launchApp(app.id, another ? { forceNew: true } : undefined));
          },
        };
      }),
      ...installedXdgApps
        .filter(
          (entry) =>
            isAppSearchEnabled(entry.desktopId) &&
            !isBuiltinAppEntry(entry.exec) &&
            !entry.desktopId.startsWith("piloti-webapp-") &&
            !entry.exec?.startsWith("piloti-webapp ")
        )
        .map((entry) => {
          const localizedName = _(entry.name);
          const localizedGeneric = entry.genericName ? _(entry.genericName) : "";
          const keywords = entry.keywords.join(" ");
          return {
            value: `app:${entry.desktopId}`,
            score: Math.max(
              scoreMatch(
                tokens,
                localizedName,
                `${localizedGeneric} ${entry.name} ${entry.genericName ?? ""} ${keywords}`
              ),
              scoreMatch(
                tokens,
                entry.name,
                `${entry.genericName ?? ""} ${keywords} ${localizedName} ${localizedGeneric}`
              )
            ),
            icon: (
              <AppSquircleIcon
                iconUrl={
                  entry.iconUrl ??
                  getAppIconUrl(entry.desktopId) ??
                  (entry.icon && /^https?:\/\//i.test(entry.icon)
                    ? entry.icon
                    : undefined)
                }
                className="size-5 shrink-0 rounded-[5px]"
              />
            ),
            label: localizedName,
            onSelect: () => {
              recordLaunch(`app:${entry.desktopId}`);
              runAndClose(() => launchXdgApp(entry));
            },
          };
        }),
    ];

    const webAppEntries: PaletteEntry[] = settings.installedWebApps.map((webApp) => {
      const displayTitle = resolveWebAppTitle({
        rawUrl: webApp.url,
        hostTitle: webApp.title,
        installedApps: settings.installedWebApps,
      });
      const resolvedWebIcon =
        (webApp.iconUrl && /^(https?:|data:|blob:|\/)/i.test(webApp.iconUrl)
          ? webApp.iconUrl
          : undefined) || getWebAppFaviconUrl(webApp.url);
      return {
        value: `web:${webApp.id}`,
        score: scoreMatch(
          tokens,
          displayTitle,
          `${webApp.url} ${webApp.keywords ?? ""}`
        ),
        icon: (
          <AppSquircleIcon
            iconUrl={resolvedWebIcon}
            fallbackIconUrl={
              getAppIconUrl("browser") ?? getAppIconUrl("web-browser")
            }
            squircle
            className="size-5 shrink-0"
          />
        ),
        label: displayTitle,
        onSelect: () => {
          recordLaunch(`web:${webApp.id}`);
          runAndClose(() => openWebUrl(webApp.url));
        },
      };
    });

    const appEntries: PaletteEntry[] = [...nativeAppEntries, ...webAppEntries];

    if (tokens.length === 0) {
      const runningEntries: PaletteEntry[] = mruWindows.map((win) => ({
        value: `win:${win.id}`,
        score: 900,
        icon: (
          <AppSquircleIcon
            iconUrl={win.iconUrl ?? getAppIconUrl(win.appId)}
            fallbackIconUrl={
              win.browserWindowId ? getAppIconUrl("browser") : undefined
            }
            squircle={Boolean(win.browserWindowId)}
            className="size-5"
          />
        ),
        label: win.title,
        hint:
          win.id === focusedWindowId
            ? _("Focused")
            : win.minimized
              ? _("Minimized")
              : _("Running"),
        onSelect: () => runAndClose(() => focusWindow(win.id)),
      }));

      const openAppIds = new Set(windows.map((w) => w.appId));
      const openWebUrls = new Set(
        windows
          .map((w) => canonicalizeWebUrl(w.browserUrl))
          .filter((u): u is string => Boolean(u))
      );
      const installedWebByLaunchKey = new Map(
        settings.installedWebApps.map((webApp) => [
          `web:${webApp.id}`,
          canonicalizeWebUrl(webApp.url),
        ])
      );
      const appByKey = new Map(appEntries.map((entry) => [entry.value, entry]));
      const recentEntries: PaletteEntry[] = [];
      for (const key of recentLaunches) {
        if (recentEntries.length >= 4) break;
        const found = appByKey.get(key);
        if (!found) continue;
        const rawId = key.replace(/^(builtin|app|web):/, "").replace(/\.desktop$/i, "");
        if (openAppIds.has(rawId)) continue;
        const webCanonical = installedWebByLaunchKey.get(key);
        if (webCanonical && openWebUrls.has(webCanonical)) continue;
        recentEntries.push({
          ...found,
          value: `recent:${key}`,
          hint: _("Recent"),
        });
      }

      const combinedRecentAndRunning = [...runningEntries, ...recentEntries];
      if (combinedRecentAndRunning.length > 0) {
        out.push({
          heading: "Recent",
          items: combinedRecentAndRunning,
        });
      }
    } else {
      const windowItems = filterAndSort(
        windows.map((win) => ({
          value: `win:${win.id}`,
          score: scoreMatch(tokens, win.title, win.appId),
          icon: (
            <AppSquircleIcon
              iconUrl={win.iconUrl ?? getAppIconUrl(win.appId)}
              fallbackIconUrl={
                win.browserWindowId ? getAppIconUrl("browser") : undefined
              }
              squircle={Boolean(win.browserWindowId)}
              className="size-5"
            />
          ),
          label: win.title,
          hint: win.id === focusedWindowId ? _("Focused") : _("Running"),
          onSelect: () => runAndClose(() => focusWindow(win.id)),
        }))
      );
      if (windowItems.length > 0) {
        out.push({ heading: "Open Windows", items: windowItems });
      }
    }

    const filteredApps = filterAndSortByName(nativeAppEntries);
    if (filteredApps.length > 0) {
      out.push({ heading: "Apps", items: filteredApps });
    }

    const filteredWebApps = filterAndSortByName(webAppEntries);
    if (filteredWebApps.length > 0) {
      out.push({ heading: "Web Apps", items: filteredWebApps });
    }

    const folderItems = filterAndSort(
      xdgUserDirs.map((dir) => {
        const localizedDir = _(dir.name);
        const dirKeywords = `folder directory ${dir.key} ${dir.displayPath} ${dir.keywords.join(" ")}`;
        return {
          value: `folder:${dir.key}`,
          score: Math.max(
            scoreMatch(tokens, localizedDir, `${dir.name} ${dirKeywords}`),
            scoreMatch(tokens, dir.name, `${localizedDir} ${dirKeywords}`)
          ),
          icon: (
            <AppSquircleIcon
              iconUrl={getAppIconUrl(`folder:${dir.key}`)}
              className="size-5 shrink-0 rounded-[5px]"
            />
          ),
          label: localizedDir,
          hint: dir.displayPath,
          onSelect: () => runAndClose(() => openXdgFolder(dir)),
        };
      })
    );
    if (folderItems.length > 0) {
      out.push({ heading: "Folders", items: folderItems });
    }

    const fileEntry = (file: (typeof recentFiles)[number], score: number): PaletteEntry => ({
      value: `recent-file:${file.path}`,
      score,
      icon: file.kind === "directory" ? <FolderIcon className="size-4" /> : <FileIcon className="size-4" />,
      label: file.name,
      hint: file.path.replace(`${VFS_HOME}/`, "~/"),
      onSelect: () =>
        runAndClose(() => void openPath(file.path, { kind: file.kind === "directory" ? "directory" : "file" })),
    });
    if (searches("recent-files")) {
      const files =
        tokens.length === 0
          ? recentFiles.slice(0, 4).map((f) => fileEntry(f, 0))
          : filterAndSort(recentFiles.map((f) => fileEntry(f, scoreMatch(tokens, f.name, f.path)))).slice(0, 6);
      if (files.length > 0) out.push({ heading: "Recent Files", items: files });
    }

    // Only what was found for the words on screen.
    if (searches("files") && fileHits && fileHits.query === searchQuery) {
      const shown = new Set(out.flatMap((section) => section.items.map((item) => item.hint)));
      const entries = (hits: readonly FileHit[], limit: number) =>
        rankFileHits(hits, 20)
          .map((hit) => {
            const entry = fileEntry(hit, 0);
            return { ...entry, value: `found:${hit.path}`, hint: entry.hint ?? "" };
          })
          .filter((item) => !shown.has(item.hint))
          .slice(0, limit)
          // The folder only: a whole path would leave the name no room.
          .map((item) => ({ ...item, hint: item.hint.slice(0, item.hint.lastIndexOf("/")) || "/" }));
      const names = entries(fileHits.names, 6);
      if (names.length > 0) out.push({ heading: "Files", items: names });
      const contents = entries(fileHits.contents, 5);
      if (contents.length > 0) out.push({ heading: "File Contents", items: contents });
    }

    if (tokens.length > 0 && searches("settings")) {
      const panes = filterAndSort(
        LAUNCHER_SETTINGS_PANES.map((pane) => ({
          value: `settings:${pane.id}`,
          score: scoreMatch(tokens, _(pane.label), `${pane.label} ${pane.keywords} ${_(pane.keywords)} settings`),
          icon: <SettingsIcon className="size-4" />,
          label: _(pane.label),
          hint: _("Settings"),
          onSelect: () => runAndClose(() => launchApp("settings", { payload: pane.id })),
        })),
      );
      if (panes.length > 0) out.push({ heading: "Settings", items: panes });
    }

    if (searches("pages") && pageMatches.length > 0) {
      out.push({
        heading: "Pages",
        items: pageMatches.map((m) => ({
          value: `page:${m.key}`,
          score: 0,
          icon: <GlobeIcon className="size-4" />,
          label: m.title,
          hint: m.detail,
          onSelect: () =>
            runAndClose(() => {
              if (m.target.kind === "url") openWebUrl(m.target.url);
            }),
        })),
      });
    }

    if (tokens.length > 0 && searches("actions")) {
      const action = (id: string, label: string, keywords: string, icon: React.ReactNode, run: () => void): PaletteEntry => ({
        value: `act:${id}`,
        score: scoreMatch(tokens, _(label), `${label} ${keywords}`),
        icon,
        label: _(label),
        onSelect: () => runAndClose(run),
      });
      // Written in English, shown and found in the user's language too.
      const plainActions: PaletteEntry[] = [
      {
        value: "act:screenshot",
        score: scoreMatch(tokens, "Take Interactive Screenshot", "capture area window"),
        icon: <CameraIcon className="size-4" />,
        label: "Take Interactive Screenshot",
        onSelect: () => runAndClose(() => void takeScreenshot()),
      },
      {
        value: "act:record",
        score: scoreMatch(tokens, "Record Screen", "video screencast"),
        icon: <VideoIcon className="size-4" />,
        label: "Record Screen",
        onSelect: () => runAndClose(() => void startScreenRecording()),
      },
      {
        value: "act:appearance",
        score: scoreMatch(
          tokens,
          `Switch to ${settings.themeMode === "dark" ? "Light" : "Dark"} Appearance`,
          "toggle theme dark light mode"
        ),
        icon:
          settings.themeMode === "dark" ? (
            <SunIcon className="size-4" />
          ) : (
            <MoonIcon className="size-4" />
          ),
        label: `Switch to ${settings.themeMode === "dark" ? "Light" : "Dark"} Appearance`,
        onSelect: () =>
          runAndClose(() =>
            updateSettings({
              themeMode: settings.themeMode === "dark" ? "light" : "dark",
            })
          ),
      },
      {
        value: "act:alt-tab",
        score: scoreMatch(tokens, "Open Window Switcher", "switch windows alt tab"),
        icon: <LayersIcon className="size-4" />,
        label: "Open Window Switcher",
        onSelect: () => runAndClose(() => openAltTab()),
      },
      ...(focusedWindowId
        ? [
          {
            value: "act:tile-left",
            score: scoreMatch(tokens, "Tile Focused Window to Left Half", "snap"),
            icon: <Columns2Icon className="size-4" />,
            label: "Tile Focused Window to Left Half",
            onSelect: () =>
              runAndClose(() => tileWindow(focusedWindowId, "left")),
          },
          {
            value: "act:tile-right",
            score: scoreMatch(tokens, "Tile Focused Window to Right Half", "snap"),
            icon: <Columns2Icon className="size-4" />,
            label: "Tile Focused Window to Right Half",
            onSelect: () =>
              runAndClose(() => tileWindow(focusedWindowId, "right")),
          },
          {
            value: "act:maximize",
            score: scoreMatch(tokens, "Toggle Maximize Focused Window", "zoom fullscreen"),
            icon: <Maximize2Icon className="size-4" />,
            label: "Toggle Maximize Focused Window",
            onSelect: () =>
              runAndClose(() => toggleMaximizeWindow(focusedWindowId)),
          },
        ]
        : []),
      {
        value: "act:wallpaper",
        score: scoreMatch(tokens, "Change Desktop Wallpaper", "background"),
        icon: <PaletteIcon className="size-4" />,
        label: "Change Desktop Wallpaper",
        onSelect: () =>
          runAndClose(() => launchApp("settings", { payload: "wallpaper" })),
      },
      {
        value: "act:dock",
        score: scoreMatch(tokens, "Configure Dock & Menu Bar", "magnification size"),
        icon: <SettingsIcon className="size-4" />,
        label: "Configure Dock & Menu Bar",
        onSelect: () =>
          runAndClose(() => launchApp("settings", { payload: "dock" })),
      },
      {
        value: "act:mute",
        score: scoreMatch(
          tokens,
          settings.muted ? "Unmute System Audio" : "Mute System Audio",
          "sound volume"
        ),
        icon: settings.muted ? (
          <Volume2Icon className="size-4" />
        ) : (
          <VolumeXIcon className="size-4" />
        ),
        label: settings.muted ? "Unmute System Audio" : "Mute System Audio",
        onSelect: () =>
          runAndClose(() => updateSettings({ muted: !settings.muted })),
      },
      {
        value: "act:notify",
        score: scoreMatch(tokens, "Send Test Notification", "toast"),
        icon: <BellRingIcon className="size-4" />,
        label: "Send Test Notification",
        onSelect: () =>
          runAndClose(() =>
            pushNotification({
              appName: "Launcher",
              summary: _("Test Notification Dispatched"),
              body: _("Notifications appear as banners and in Control panel history."),
            })
          ),
      },
      {
        value: "act:save-snapshot",
        score: scoreMatch(
          tokens,
          "Save Current Workspace Layout",
          "snapshot profile save layout workspace"
        ),
        icon: <LayoutTemplateIcon className="size-4" />,
        label: searchQuery.trim().toLowerCase().startsWith("save ")
          ? _("Save Workspace Layout “%s”", searchQuery.trim().slice(5).trim())
          : "Save Current Workspace Layout",
        onSelect: () =>
          runAndClose(() => {
            const customName = searchQuery
              .trim()
              .toLowerCase()
              .startsWith("save ")
              ? searchQuery.trim().slice(5).trim()
              : _("Layout %d", snapshots.length + 1);
            const saved = saveWorkspaceSnapshot(
              customName,
              windows
                .filter((w) => !w.minimized)
                .map((w) => ({
                  appId: w.appId,
                  payload: w.payload,
                  browserUrl: w.browserUrl,
                  title: w.title,
                }))
            );
            setSnapshots(saved);
            pushNotification({
              appName: "Launcher",
              summary: _("Saved layout “%s”", customName),
              body: _("Windows saved: %d", windows.filter((w) => !w.minimized).length),
            });
          }),
      },
      ...snapshots.map((snap) => ({
        value: `act:restore-snapshot:${snap.id}`,
        score: scoreMatch(
          tokens,
          `Restore Layout: ${snap.name}`,
          "snapshot profile restore layout workspace"
        ),
        icon: <LayoutTemplateIcon className="size-4" />,
        label: _("Restore Layout: %s", snap.name),
        hint: _("Windows: %d", snap.windows.length),
        onSelect: () =>
          runAndClose(() => {
            for (const w of snap.windows) {
              if (w.browserUrl) {
                openWebUrl(w.browserUrl, { asApp: true, title: w.title });
              } else {
                launchApp(w.appId, { payload: w.payload, forceNew: true });
              }
            }
          }),
      })),
      {
        value: "act:lock",
        score: scoreMatch(tokens, "Lock Session", "lock screen security"),
        icon: <LockIcon className="size-4" />,
        label: "Lock Session",
        onSelect: () => runAndClose(() => lockSession()),
      },
    ];
      const actionEntries = plainActions.map((entry) => {
        const label = _(entry.label);
        return { ...entry, label, score: Math.max(entry.score, scoreMatch(tokens, label, "")) };
      });
      actionEntries.push(
        action("overview", "Show Overview", "windows workspaces expose", <LayersIcon className="size-4" />, () => toggleOverview()),
        action("dnd", settings.doNotDisturb ? "Turn Off Do Not Disturb" : "Turn On Do Not Disturb", "notifications silence", <BellRingIcon className="size-4" />, () =>
          updateSettings({ doNotDisturb: !settings.doNotDisturb }),
        ),
        action("night-light", settings.nightLight ? "Turn Off Night Light" : "Turn On Night Light", "warm colors eyes", <MoonIcon className="size-4" />, () =>
          updateSettings({ nightLight: !settings.nightLight }),
        ),
        action("terminal", "New Terminal", "shell console", <TerminalIcon className="size-4" />, () => launchApp("terminal", { forceNew: true })),
        action("clipboard", "Clipboard History", "copy paste copied", <ClipboardListIcon className="size-4" />, () => emitShellEvent("piloti:open-clipboard-history")),
        action("logs", "Open Logs", "journal boot errors", <FileIcon className="size-4" />, () => launchApp("logs")),
        ...(focusedWindowId
          ? [
              action("minimize", "Minimize Focused Window", "hide", <Maximize2Icon className="size-4" />, () => toggleMinimizeWindow(focusedWindowId)),
              action("fullscreen", "Full Screen Focused Window", "", <Maximize2Icon className="size-4" />, () => toggleFullscreenWindow(focusedWindowId)),
              action("close", "Close Focused Window", "quit", <Maximize2Icon className="size-4" />, () => closeWindow(focusedWindowId)),
            ]
          : []),
      );
      const filteredActions = filterAndSort(actionEntries);
      if (filteredActions.length > 0) {
        out.push({ heading: "Actions", items: filteredActions });
      }
    }

    if (pluginCommands.length > 0) {
      const pluginItems = filterAndSort(
        pluginCommands.map((cmd) => ({
          value: `plugin:${cmd.pluginId}:${cmd.id}`,
          score: scoreMatch(tokens, cmd.title, `${cmd.pluginId} ${cmd.keywords ?? ""}`),
          icon: <PuzzleIcon className="size-4" />,
          label: cmd.title,
          hint: cmd.pluginId,
          onSelect: () => runAndClose(() => cmd.run()),
        }))
      );
      if (pluginItems.length > 0) {
        out.push({ heading: "Plugins", items: pluginItems });
      }
    }

    const webQuery = searchQuery.trim();
    if (searches("web") && webQuery && !detectedUrl && !mathResult && !looksLikePath(webQuery)) {
      out.push({
        heading: _("Web Search"),
        items: [
          {
            value: "web-search",
            score: -1,
            icon: <GlobeIcon className="size-4" />,
            label: _("Search the web for “%s”", webQuery),
            onSelect: () =>
              runAndClose(() => openWebUrl(webSearchUrl(webQuery, !compositor))),
          },
        ],
      });
    }

    shownSections.current = out;
    return out;
  }, [
    launcherOpen,
    detectedUrl,
    mathResult,
    openPath,
    fileMatch,
    typedProgram,
    pageMatches,
    pathMatches,
    pluginCommands,
    searchQuery,
    snapshots,
    focusWindow,
    focusedWindowId,
    getAppIconUrl,
    installedXdgApps,
    launchApp,
    launchXdgApp,
    lockSession,
    mruWindows,
    openAltTab,
    openWebUrl,
    openXdgFolder,
    pushNotification,
    recentLaunches,
    recordLaunch,
    runAndClose,
    settings.installedWebApps,
    settings.muted,
    settings.themeMode,
    startScreenRecording,
    takeScreenshot,
    tileWindow,
    toggleMaximizeWindow,
    tokens,
    updateSettings,
    windows,
    xdgUserDirs,
    compositor,
    recentFiles,
    fileHits,
    searches,
    settings.doNotDisturb,
    settings.nightLight,
    toggleOverview,
    toggleMinimizeWindow,
    toggleFullscreenWindow,
    closeWindow,
  ]);

  const firstItemValue = sections[0]?.items[0]?.value ?? "";
  const allItemsByValue = React.useMemo(
    () => new Map(sections.flatMap((s) => s.items.map((i) => [i.value, i]))),
    [sections]
  );
  const allValues = React.useMemo(
    () => new Set(allItemsByValue.keys()),
    [allItemsByValue]
  );

  const activeCompletionItem = React.useMemo(() => {
    if (!searchQuery.trim()) return undefined;
    const active =
      allItemsByValue.get(selectedValue) ?? sections[0]?.items[0];
    if (!active) return undefined;
    return active.label.toLowerCase().startsWith(searchQuery.toLowerCase())
      ? active
      : undefined;
  }, [allItemsByValue, searchQuery, sections, selectedValue]);

  const listRef = React.useRef<HTMLDivElement | null>(null);
  const prevQueryRef = React.useRef(searchQuery);
  const prevFirstRef = React.useRef(firstItemValue);
  React.useEffect(() => {
    const queryChanged = prevQueryRef.current !== searchQuery;
    prevQueryRef.current = searchQuery;
    // Results that arrive late take the selection, unless it was moved.
    const untouched = selectedValue === prevFirstRef.current;
    prevFirstRef.current = firstItemValue;
    if (!firstItemValue) {
      setSelectedValue("");
    } else if (queryChanged || untouched || !selectedValue || !allValues.has(selectedValue)) {
      setSelectedValue(firstItemValue);
      // The list keeps its scroll when its items change: back to the top.
      if (listRef.current) listRef.current.scrollTop = 0;
    }
  }, [allValues, firstItemValue, searchQuery, selectedValue]);

  // What fits first, the rest once it is drawn: with hundreds of applications
  // the whole list would hold back the launcher, and the first letters typed.
  const [allShown, setAllShown] = React.useState(false);
  React.useEffect(() => {
    // Closed, it is kept for the next time: short again and at its top, once faded out.
    const timer = setTimeout(() => {
      if (!launcherOpen && listRef.current) listRef.current.scrollTop = 0;
      React.startTransition(() => setAllShown(launcherOpen));
    }, launcherOpen ? 120 : 400);
    return () => clearTimeout(timer);
  }, [launcherOpen]);
  const drawnSections = React.useMemo(() => {
    if (allShown) return sections;
    let room = FIRST_DRAWN_ITEMS;
    return sections.flatMap((section) => {
      const items = section.items.slice(0, room);
      room -= items.length;
      return items.length > 0 ? [{ ...section, items }] : [];
    });
  }, [allShown, sections]);

  const [listHeight, setListHeight] = React.useState<number>(() =>
    normalizeSavedListHeight(readLauncherState().height),
  );

  const [width, setWidth] = React.useState<number>(() =>
    Math.max(MIN_WIDTH, readLauncherState().width ?? MIN_WIDTH),
  );
  const [popupOffset, setPopupOffset] = React.useState<{ x: number; y: number }>(() =>
    normalizeSavedOffset(readLauncherState().offset),
  );
  const searchHeaderRef = React.useRef<HTMLDivElement | null>(null);
  const popupOffsetRef = React.useRef(popupOffset);
  popupOffsetRef.current = popupOffset;

  // The launcher is a floating window: free to move, snapping to the screen
  // edges, resisting past them, and settling back inside on release.
  const placePopupOffset = React.useCallback(
    (
      popup: HTMLElement,
      desiredX: number,
      desiredY: number,
      phase: "drag" | "settle"
    ) => {
      // Resting rectangle = current rectangle minus the current offset. Never
      // toggle `translate` to measure it: with a transition running, that
      // animates the launcher back to its resting spot and out again.
      const current = popup.getBoundingClientRect();
      const { x: tx, y: ty } = parseTranslateOffset(getComputedStyle(popup).translate || "");
      const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
      const vh = typeof window !== "undefined" ? window.innerHeight : 800;
      return computeLauncherOffset({
        baseRect: {
          left: current.left - tx,
          top: current.top - ty,
          width: current.width,
          height: current.height,
        },
        desiredX,
        desiredY,
        viewportWidth: vw,
        viewportHeight: vh,
        menuBarHeight: MENU_BAR_HEIGHT,
        phase,
      });
    },
    []
  );

  React.useLayoutEffect(() => {
    if (!launcherOpen) return;
    const popup = searchHeaderRef.current?.closest<HTMLElement>(
      '[data-slot="dropdown-menu-content"]'
    );
    if (!popup) return;

    const applyOffset = (placed: { x: number; y: number }) => {
      popup.style.translate =
        placed.x || placed.y ? `${placed.x}px ${placed.y}px` : "";
      if (
        placed.x !== popupOffsetRef.current.x ||
        placed.y !== popupOffsetRef.current.y
      ) {
        setPopupOffset(placed);
      }
    };

    const settleInBounds = () => {
      const cur = popupOffsetRef.current;
      if (cur.x === 0 && cur.y === 0) {
        popup.style.translate = "";
        return;
      }
      const placed = placePopupOffset(popup, cur.x, cur.y, "settle");
      applyOffset(placed);
    };

    if (popupOffset.x === 0 && popupOffset.y === 0) {
      popup.style.translate = "";
    } else {
      popup.style.translate = `${popupOffset.x}px ${popupOffset.y}px`;
    }

    const frame = requestAnimationFrame(settleInBounds);
    window.addEventListener("resize", settleInBounds);
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => settleInBounds())
        : null;
    observer?.observe(popup);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", settleInBounds);
      observer?.disconnect();
    };
  }, [placePopupOffset, launcherOpen, listHeight, popupOffset.x, popupOffset.y]);

  React.useLayoutEffect(() => {
    const popup = searchHeaderRef.current?.closest<HTMLElement>('[data-slot="dropdown-menu-content"]');
    if (popup) popup.style.width = `${Math.min(width, window.innerWidth - 16)}px`;
  }, [width, launcherOpen]);

  // Any press elsewhere closes it, also one the menu never hears (a floating
  // video, a window's surface).
  React.useEffect(() => {
    if (!launcherOpen) return;
    const onPress = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-menu="launcher"], [data-launcher-toggle], [data-menubar-nav="launcher"]')) return;
      setLauncherOpen(false);
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [launcherOpen, setLauncherOpen]);

  const handleHeaderDragPointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0) return;
    const popup = searchHeaderRef.current?.closest<HTMLElement>(
      '[data-slot="dropdown-menu-content"]'
    );
    if (!popup) return;

    const baseOffset = popupOffsetRef.current;
    let latest = baseOffset;
    const showOffset = () => {
      popup.style.translate =
        latest.x || latest.y ? `${latest.x}px ${latest.y}px` : "";
    };

    startPointerDrag(e, {
      clearSelection: false,
      onMove: (_ev, { dx, dy }) => {
        latest = placePopupOffset(popup, baseOffset.x + dx, baseOffset.y + dy, "drag");
        showOffset();
      },
      onEnd: (ev, { moved }) => {
        if (!moved) {
          if (ev.target instanceof HTMLInputElement) {
            ev.target.focus();
          }
          return;
        }
        latest = placePopupOffset(popup, latest.x, latest.y, "settle");
        settleSurface(popup, "translate", showOffset);
        setPopupOffset(latest);
        writeLauncherStatePatch({ offset: latest });
      },
    });
  };

  // Room for the list down to the screen's bottom: a saved height that no
  // longer fits (smaller screen, launcher moved down) is cut to it, so the
  // resize grip at its foot stays on screen and a press on it is no click
  // outside.
  const [listRoom, setListRoom] = React.useState<number>(Infinity);
  const measureListRoom = React.useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    setListRoom(computeLauncherListRoom(list.getBoundingClientRect().top, window.innerHeight));
  }, []);
  React.useLayoutEffect(() => {
    if (!launcherOpen) return;
    measureListRoom();
    const frame = requestAnimationFrame(measureListRoom);
    window.addEventListener("resize", measureListRoom);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measureListRoom);
    };
  }, [launcherOpen, popupOffset.x, popupOffset.y, measureListRoom]);
  const shownListHeight = Math.min(listHeight, listRoom);

  /** A side or corner pulled: `side` -1 is the left, 1 the right. The popup hangs by its right edge. */
  const handleSidePointerDown = (side: -1 | 1, corner: boolean) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startWidth = width;
    const startOffset = popupOffsetRef.current;
    const startHeight = listRef.current?.offsetHeight ?? shownListHeight;
    const maxHeight = Number.isFinite(listRoom) ? listRoom : Math.max(240, window.innerHeight - 140);
    const next = (dx: number) => {
      const w = Math.round(Math.min(window.innerWidth - 16, Math.max(MIN_WIDTH, startWidth + side * dx)));
      return { w, offset: { x: startOffset.x + (side > 0 ? w - startWidth : 0), y: startOffset.y } };
    };
    startPointerDrag(e, {
      threshold: 0,
      onMove: (_ev, { dx, dy }) => {
        const { w, offset } = next(dx);
        setWidth(w);
        setPopupOffset(offset);
        if (corner) setListHeight(computeResizedListHeight(startHeight, dy, maxHeight));
      },
      onEnd: (_ev, { dx, dy, moved }) => {
        if (!moved) return;
        const { w, offset } = next(dx);
        writeLauncherStatePatch({
          width: w,
          offset,
          ...(corner ? { height: computeResizedListHeight(startHeight, dy, maxHeight) } : {}),
        });
      },
    });
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Start from what is on screen: a short result list is below the saved
    // height, and growing from the saved one would not follow the pointer.
    const startHeight = Math.min(
      shownListHeight,
      listRef.current?.offsetHeight ?? shownListHeight
    );
    const maxAllowed = Number.isFinite(listRoom) ? listRoom : Math.max(240, window.innerHeight - 140);
    const heightFor = (dy: number) =>
      computeResizedListHeight(startHeight, dy, maxAllowed);

    startPointerDrag(e, {
      threshold: 0,
      onMove: (_ev, { dy }) => setListHeight(heightFor(dy)),
      onEnd: (_ev, { dy, moved }) => {
        if (moved) writeLauncherStatePatch({ height: heightFor(dy) });
      },
    });
  };

  return (
    <Command
      shouldFilter={false}
      value={selectedValue}
      onValueChange={setSelectedValue}
      onKeyDown={(e) => {
        // Ctrl+A selects the whole query, as on Linux (in a browser on macOS
        // it would move the caret to the start of the line).
        if (
          e.ctrlKey &&
          !e.altKey &&
          !e.metaKey &&
          !e.shiftKey &&
          e.key.toLowerCase() === "a" &&
          e.target instanceof HTMLInputElement
        ) {
          e.preventDefault();
          e.stopPropagation();
          e.target.select();
          return;
        }
        if (e.key === "Escape") {
          if (searchQuery.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            setHistoryIndex(-1);
            setSearchQuery("");
          }
          return;
        }
        if (
          (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
          searchQuery === ""
        ) {
          return;
        }
        if (
          e.key === "ArrowUp" &&
          (historyIndex >= 0 || selectedValue === firstItemValue || !firstItemValue) &&
          queryHistory.length > 0
        ) {
          const nextIdx = Math.min(queryHistory.length - 1, historyIndex + 1);
          if (nextIdx !== historyIndex) {
            e.preventDefault();
            e.stopPropagation();
            setHistoryIndex(nextIdx);
            setSearchQuery(queryHistory[nextIdx] ?? "");
            return;
          }
        }
        if (e.key === "ArrowDown" && historyIndex >= 0) {
          e.preventDefault();
          e.stopPropagation();
          if (historyIndex === 0) {
            setHistoryIndex(-1);
            setSearchQuery("");
          } else {
            const nextIdx = historyIndex - 1;
            setHistoryIndex(nextIdx);
            setSearchQuery(queryHistory[nextIdx] ?? "");
          }
          return;
        }
        // Typing stays in the launcher (the menu must not treat letters as
        // typeahead), but global shortcuts (Alt+Space, Alt+N, Cmd+K…) still
        // reach the shell.
        if (!e.altKey && !e.metaKey && !e.ctrlKey) e.stopPropagation();
      }}
      className="relative w-full"
    >
      <div
        ref={searchHeaderRef}
        data-launcher-drag-header=""
        onDragStart={(e) => e.preventDefault()}
        onMouseDown={(e) => {
          if (
            e.button === 0 &&
            e.target instanceof HTMLInputElement &&
            e.target.selectionStart !== e.target.selectionEnd
          ) {
            e.preventDefault();
          }
        }}
        onPointerDown={handleHeaderDragPointerDown}
        className="cursor-default [&_[data-slot=command-input-wrapper]]:cursor-default"
      >
        <CommandInput
          ref={inputRef}
          autoFocus
          placeholder={_("Search or URL")}
          value={searchQuery}
          onValueChange={(val) => {
            setHistoryIndex(-1);
            setSearchQuery(val);
          }}
          onClear={() => {
            setHistoryIndex(-1);
            setSearchQuery("");
            inputRef.current?.focus();
          }}
          completion={activeCompletionItem?.label}
          onAcceptCompletion={setSearchQuery}
        />
      </div>
      <CommandList
        ref={listRef}
        style={{ height: `${shownListHeight}px`, maxHeight: `${shownListHeight}px` }}
      >
        {drawnSections.length === 0 ? (
          <div className="py-6 text-center text-ui-body text-ui-label-secondary">
            {_("No matching apps, folders, settings, or commands.")}
          </div>
        ) : (
          drawnSections.map((section, idx) => (
            <React.Fragment key={section.heading}>
              {idx > 0 && <CommandSeparator />}
              <CommandGroup heading={_(section.heading)}>
                {section.items.map((item) => (
                  <CommandItem
                    key={item.value}
                    value={item.value}
                    data-launcher-item={item.value}
                    onSelect={() => {
                      const el = document.querySelector(
                        `[data-launcher-item="${CSS.escape(item.value)}"]`
                      ) as HTMLElement | null;
                      captureLaunchOriginFromElement(el);
                      item.onSelect();
                    }}
                  >
                    {item.icon}
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {item.label}
                    </span>
                    {item.hint && (
                      <span className="shrink-0 text-ui-small text-ui-label-tertiary">
                        {item.hint}
                      </span>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            </React.Fragment>
          ))
        )}
      </CommandList>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={_("Resize launcher height")}
        onPointerDown={handleResizePointerDown}
        onDoubleClick={() => {
          // Back to the default size and place.
          setListHeight(DEFAULT_LIST_HEIGHT);
          setPopupOffset({ x: 0, y: 0 });
          setWidth(MIN_WIDTH);
          writeLauncherStatePatch({ height: DEFAULT_LIST_HEIGHT, width: MIN_WIDTH, offset: { x: 0, y: 0 } });
        }}
        className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize select-none"
      />
      {([-1, 1] as const).map((side) => (
        <React.Fragment key={side}>
          <div
            aria-hidden
            onPointerDown={handleSidePointerDown(side, false)}
            className={cn("absolute inset-y-0 w-1.5 cursor-ew-resize select-none", side < 0 ? "left-0" : "right-0")}
          />
          <div
            aria-hidden
            onPointerDown={handleSidePointerDown(side, true)}
            className={cn(
              "absolute bottom-0 size-3 select-none",
              side < 0 ? "left-0 cursor-nesw-resize" : "right-0 cursor-nwse-resize",
            )}
          />
        </React.Fragment>
      ))}
    </Command>
  );
});
