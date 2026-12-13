/** The Launcher's whole list: which sections, in which order, and what each result does. */
import { classifyAddressInput, looksLikePath } from "@/core/address/input";
import type { AddressSuggestion } from "@/core/address/types";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { APP_CATALOG, isBuiltinAppEntry } from "@/core/data/catalog";
import { canonicalizeWebUrl, getWebAppFaviconUrl, resolveWebAppTitle } from "@/core/data/web-apps";
import { rankFileHits, type FileHit } from "@/core/files/file-search";
import { launcherActions } from "@/core/launcher/actions";
import type { LauncherHost, LauncherIcon, LauncherItem, LauncherLayout, LauncherSection, LauncherWindow } from "@/core/launcher/items";
import { evaluateLauncherMath, type LauncherMathResult } from "@/core/launcher/math";
import { filterAndSort, filterAndSortByName, normalizeSearch, scoreMatch } from "@/core/launcher/search";
import type { PluginCommandEntry } from "@/core/plugins/types";
import { VFS_HOME } from "@/core/state/vfs-home";
import { isAppSearchEnabled } from "@/core/system/app-permissions";
import { LAUNCHER_SETTINGS_PANES, type LauncherSourceId } from "@/core/system/launcher-sources";
import { _ } from "@/core/util/i18n";
import { webSearchUrl } from "@/core/util/web-search";
import type { XdgUserDir } from "@/core/xdg/xdg-user-dirs";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

/** What was looked up for the words typed; some of it arrives after the list. */
export interface LauncherMatches {
  /** Folders completing a typed path. */
  folders: readonly AddressSuggestion[];
  /** A typed file path, and the application that opens it. */
  file: { path: string; appLabel: string } | null;
  /** A typed command of `$PATH`. */
  program: string | null;
  /** The files opened last, whatever is typed. */
  recentFiles: readonly RecentFile[];
  /** Files of the home folder, and the words they were found for. */
  files: { query: string; names: FileHit[]; contents: FileHit[] } | null;
  /** Bookmarks and history. */
  pages: readonly AddressSuggestion[];
}

interface RecentFile {
  path: string;
  name: string;
  kind: string;
}

export interface LauncherInput {
  query: string;
  matches: LauncherMatches;
  searches: (source: LauncherSourceId) => boolean;
  settings: Pick<DesktopSettings, "doNotDisturb" | "installedWebApps" | "muted" | "nightLight" | "themeMode">;
  installedApps: readonly XdgDesktopEntry[];
  userFolders: readonly XdgUserDir[];
  pluginCommands: readonly PluginCommandEntry[];
  layouts: readonly LauncherLayout[];
  /** Keys of what was launched last, the latest first. */
  recentLaunches: readonly string[];
  windows: readonly LauncherWindow[];
  /** The same, the last used first. */
  mruWindows: readonly LauncherWindow[];
  focusedWindowId: string | null;
  iconUrl: (name: string) => string | undefined;
  /** A real compositor shows any page; the demo's frame only some. */
  compositor: boolean;
}

type Scored = LauncherItem & { score: number };

const MAX_RECENT_LAUNCHED = 4;
/** Apps of several windows: another one opens. The others' only window is focused. */
const MULTI_WINDOW_APPS = ["terminal", "nautilus", "texts", "images"];

export const searchTokens = (query: string): string[] => normalizeSearch(query).split(/\s+/).filter(Boolean);

/** The web address typed, if the query is one (the address bar's reading). */
function typedUrl(query: string): string | null {
  const input = classifyAddressInput(query, VFS_HOME);
  return input.kind === "url" ? input.url : null;
}

const mathItems = (math: LauncherMathResult, host: LauncherHost): LauncherItem[] => [
  {
    value: `math:copy:${math.result}`,
    icon: { symbol: "result" },
    label: `= ${math.result}`,
    hint: `${math.expression} · ${_("Copy Result")}`,
    run: () => host.copyText(String(math.rawValue)),
  },
  {
    value: `math:open:${math.result}`,
    icon: { symbol: "calculator" },
    label: _("Open in Calculator"),
    run: () => host.launchApp("calculator"),
  },
];

function builtinApps(tokens: readonly string[], input: LauncherInput, host: LauncherHost): Scored[] {
  return APP_CATALOG.filter((app) => Boolean(app.builtinComponent) && isAppSearchEnabled(app.id)).map((app) => {
    const name = _(app.name);
    const english = `${app.name} ${app.shortName} ${app.command ?? ""} ${app.description}`;
    const localized = `${name} ${_(app.shortName)} ${_(app.description)}`;
    const key = `builtin:${app.id}`;
    return {
      value: key,
      launchKey: key,
      score: Math.max(
        scoreMatch(tokens, name, `${localized} ${english}`),
        scoreMatch(tokens, app.name, `${english} ${localized}`),
      ),
      icon: { shape: "app", url: input.iconUrl(app.id) },
      label: name,
      run: () => host.launchApp(app.id, MULTI_WINDOW_APPS.includes(app.id) ? { forceNew: true } : undefined),
    };
  });
}

/** Listed elsewhere: our own apps and the installed web apps. */
const isListedElsewhere = (entry: XdgDesktopEntry): boolean =>
  isBuiltinAppEntry(entry.exec) ||
  entry.desktopId.startsWith("piloti-webapp-") ||
  Boolean(entry.exec?.startsWith("piloti-webapp "));

function installedApps(tokens: readonly string[], input: LauncherInput, host: LauncherHost): Scored[] {
  return input.installedApps
    .filter((entry) => isAppSearchEnabled(entry.desktopId) && !isListedElsewhere(entry))
    .map((entry) => {
      const name = _(entry.name);
      const generic = entry.genericName ? _(entry.genericName) : "";
      const keywords = entry.keywords.join(" ");
      const key = `app:${entry.desktopId}`;
      return {
        value: key,
        launchKey: key,
        score: Math.max(
          scoreMatch(tokens, name, `${generic} ${entry.name} ${entry.genericName ?? ""} ${keywords}`),
          scoreMatch(tokens, entry.name, `${entry.genericName ?? ""} ${keywords} ${name} ${generic}`),
        ),
        icon: {
          shape: "app",
          url:
            entry.iconUrl ??
            input.iconUrl(entry.desktopId) ??
            (entry.icon && /^https?:\/\//i.test(entry.icon) ? entry.icon : undefined),
        },
        label: name,
        run: () => host.launchXdgApp(entry),
      };
    });
}

function webApps(tokens: readonly string[], input: LauncherInput, host: LauncherHost): Scored[] {
  const installed = input.settings.installedWebApps;
  return installed.map((app) => {
    const title = resolveWebAppTitle({ rawUrl: app.url, hostTitle: app.title, installedApps: installed });
    const ownIcon = app.iconUrl && /^(https?:|data:|blob:|\/)/i.test(app.iconUrl) ? app.iconUrl : undefined;
    const key = `web:${app.id}`;
    return {
      value: key,
      launchKey: key,
      score: scoreMatch(tokens, title, `${app.url} ${app.keywords ?? ""}`),
      icon: {
        shape: "web-app",
        url: ownIcon || getWebAppFaviconUrl(app.url),
        fallbackUrl: input.iconUrl("browser") ?? input.iconUrl("web-browser"),
      },
      label: title,
      run: () => host.openWebUrl(app.url),
    };
  });
}

function windowItem(win: LauncherWindow, hint: string, input: LauncherInput, host: LauncherHost): LauncherItem {
  const url = win.iconUrl ?? input.iconUrl(win.appId);
  const icon: LauncherIcon = win.browserWindowId
    ? { shape: "web-window", url, fallbackUrl: input.iconUrl("browser") }
    : { shape: "window", url };
  return { value: `win:${win.id}`, icon, label: win.title, hint, run: () => host.focusWindow(win.id) };
}

/** Nothing typed: the windows, the last used first, then what was launched lately and is not open. */
function runningAndRecent(apps: readonly LauncherItem[], input: LauncherInput, host: LauncherHost): LauncherItem[] {
  const running = input.mruWindows.map((win) =>
    windowItem(
      win,
      win.id === input.focusedWindowId ? _("Focused") : win.minimized ? _("Minimized") : _("Running"),
      input,
      host,
    ),
  );

  const openApps = new Set(input.windows.map((w) => w.appId));
  const openUrls = new Set(input.windows.map((w) => canonicalizeWebUrl(w.browserUrl)).filter(Boolean));
  const webAppUrls = new Map(
    input.settings.installedWebApps.map((app) => [`web:${app.id}`, canonicalizeWebUrl(app.url)]),
  );
  const isOpen = (key: string) => {
    const url = webAppUrls.get(key);
    return (
      openApps.has(key.replace(/^(builtin|app|web):/, "").replace(/\.desktop$/i, "")) ||
      Boolean(url && openUrls.has(url))
    );
  };
  const appByKey = new Map(apps.map((app) => [app.value, app]));
  const recent = input.recentLaunches
    .flatMap((key) => {
      const app = appByKey.get(key);
      return app && !isOpen(key) ? [{ ...app, value: `recent:${key}`, hint: _("Recent") }] : [];
    })
    .slice(0, MAX_RECENT_LAUNCHED);
  return [...running, ...recent];
}

function openWindows(tokens: readonly string[], input: LauncherInput, host: LauncherHost): LauncherItem[] {
  return filterAndSort(
    input.windows.map((win) => ({
      ...windowItem(win, win.id === input.focusedWindowId ? _("Focused") : _("Running"), input, host),
      score: scoreMatch(tokens, win.title, win.appId),
    })),
  );
}

function userFolders(tokens: readonly string[], input: LauncherInput, host: LauncherHost): LauncherItem[] {
  return filterAndSort(
    input.userFolders.map((dir) => {
      const name = _(dir.name);
      const keywords = `folder directory ${dir.key} ${dir.displayPath} ${dir.keywords.join(" ")}`;
      return {
        value: `folder:${dir.key}`,
        score: Math.max(
          scoreMatch(tokens, name, `${dir.name} ${keywords}`),
          scoreMatch(tokens, dir.name, `${name} ${keywords}`),
        ),
        icon: { shape: "app" as const, url: input.iconUrl(`folder:${dir.key}`) },
        label: name,
        hint: dir.displayPath,
        run: () => host.openXdgFolder(dir),
      };
    }),
  );
}

const homePath = (path: string): string => path.replace(`${VFS_HOME}/`, "~/");

function fileItem(file: RecentFile, host: LauncherHost): LauncherItem {
  const kind = file.kind === "directory" ? "directory" : "file";
  return {
    value: `recent-file:${file.path}`,
    icon: { symbol: kind === "directory" ? "folder" : "file" },
    label: file.name,
    hint: homePath(file.path),
    run: () => host.openPath(file.path, kind),
  };
}

function recentFiles(tokens: readonly string[], files: readonly RecentFile[], host: LauncherHost): LauncherItem[] {
  if (tokens.length === 0) return files.slice(0, 4).map((file) => fileItem(file, host));
  return filterAndSort(
    files.map((file) => ({ ...fileItem(file, host), score: scoreMatch(tokens, file.name, file.path) })),
  ).slice(0, 6);
}

/** Files found on disk, but those the list already `shown` by their path. */
function foundFiles(hits: readonly FileHit[], limit: number, shown: ReadonlySet<string | undefined>, host: LauncherHost): LauncherItem[] {
  return rankFileHits(hits, 20)
    .filter((hit) => !shown.has(homePath(hit.path)))
    .slice(0, limit)
    .map((hit) => {
      const path = homePath(hit.path);
      return {
        ...fileItem(hit, host),
        value: `found:${hit.path}`,
        // The folder only: a whole path would leave the name no room.
        hint: path.slice(0, path.lastIndexOf("/")) || "/",
      };
    });
}

const settingsPanes = (tokens: readonly string[], host: LauncherHost): LauncherItem[] =>
  filterAndSort(
    LAUNCHER_SETTINGS_PANES.map((pane) => ({
      value: `settings:${pane.id}`,
      score: scoreMatch(tokens, _(pane.label), `${pane.label} ${pane.keywords} ${_(pane.keywords)} settings`),
      icon: { symbol: "settings" as const },
      label: _(pane.label),
      hint: _("Settings"),
      run: () => host.launchApp("settings", { payload: pane.id }),
    })),
  );

const pluginItems = (tokens: readonly string[], commands: readonly PluginCommandEntry[]): LauncherItem[] =>
  filterAndSort(
    commands.map((cmd) => ({
      value: `plugin:${cmd.pluginId}:${cmd.id}`,
      score: scoreMatch(tokens, cmd.title, `${cmd.pluginId} ${cmd.keywords ?? ""}`),
      icon: { symbol: "puzzle" as const },
      label: cmd.title,
      hint: cmd.pluginId,
      run: () => cmd.run(),
    })),
  );

/** Sections in the order they are shown; an empty one is left out. */
export function buildLauncherSections(input: LauncherInput, host: LauncherHost): LauncherSection[] {
  const { query, matches, searches } = input;
  const tokens = searchTokens(query);
  const typed = tokens.length > 0;
  const math = evaluateLauncherMath(query);
  const url = typedUrl(query);

  const sections: LauncherSection[] = [];
  const add = (heading: string, items: LauncherItem[]) => {
    if (items.length > 0) sections.push({ heading, items });
  };

  if (math && searches("calculator")) add("Calculator", mathItems(math, host));
  if (url) {
    add("Open URL", [
      { value: `url:${url}`, icon: { symbol: "globe" }, label: _("Open %s", url), run: () => host.openWebUrl(url) },
    ]);
  }
  add(
    "Go to Folder",
    matches.folders.map((m) => ({
      value: `path:${m.key}`,
      icon: { symbol: "folder" },
      // The path as typed, so the field completes it.
      label: (m.completion ?? m.detail).replace(/\/$/, ""),
      run: () => {
        if (m.target.kind === "path") host.openPath(m.target.path, "directory");
      },
    })),
  );
  if (matches.file) {
    const { path, appLabel } = matches.file;
    add("Open File", [
      {
        value: `file:${path}`,
        icon: { symbol: "file" },
        label: appLabel ? _("Open in %s", appLabel) : _("Open"),
        hint: path,
        run: () => host.openPath(path, "file"),
      },
    ]);
  }
  if (matches.program && searches("commands")) {
    const command = matches.program;
    add("Run Command", [
      {
        value: `terminal:${command}`,
        icon: { symbol: "terminal" },
        label: _("Open in Terminal"),
        hint: command,
        run: () => host.launchApp("terminal", { payload: `exec:${command}`, forceNew: true }),
      },
    ]);
  }

  const apps = [...builtinApps(tokens, input, host), ...installedApps(tokens, input, host)];
  const web = webApps(tokens, input, host);
  if (typed) add("Open Windows", openWindows(tokens, input, host));
  else add("Recent", runningAndRecent([...apps, ...web], input, host));
  add("Apps", filterAndSortByName(apps));
  add("Web Apps", filterAndSortByName(web));
  add("Folders", userFolders(tokens, input, host));

  if (searches("recent-files")) add("Recent Files", recentFiles(tokens, matches.recentFiles, host));
  // Only what was found for the words on screen.
  if (searches("files") && matches.files && matches.files.query === query) {
    const shown = new Set(sections.flatMap((section) => section.items.map((item) => item.hint)));
    add("Files", foundFiles(matches.files.names, 6, shown, host));
    add("File Contents", foundFiles(matches.files.contents, 5, shown, host));
  }
  if (typed && searches("settings")) add("Settings", settingsPanes(tokens, host));
  if (searches("pages")) {
    add(
      "Pages",
      matches.pages.map((m) => ({
        value: `page:${m.key}`,
        icon: { symbol: "globe" },
        label: m.title,
        hint: m.detail,
        run: () => {
          if (m.target.kind === "url") host.openWebUrl(m.target.url);
        },
      })),
    );
  }
  if (typed && searches("actions")) add("Actions", launcherActions({ ...input, tokens }, host));
  add("Plugins", pluginItems(tokens, input.pluginCommands));

  const words = query.trim();
  if (searches("web") && words && !url && !math && !looksLikePath(words)) {
    add("Web Search", [
      {
        value: "web-search",
        icon: { symbol: "globe" },
        label: _("Search the web for “%s”", words),
        run: () => host.openWebUrl(webSearchUrl(words, !input.compositor)),
      },
    ]);
  }
  return sections;
}
