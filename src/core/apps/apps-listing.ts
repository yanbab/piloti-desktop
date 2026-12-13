/** What Folders shows at `apps://`: our apps, the installed ones and the web apps, each once. */
import { APPS_ROOT } from "@/core/apps/app-link";
import { isBuiltinDuplicate, isHiddenByDefault } from "@/core/apps/apps-visibility";
import type { AppDefinition } from "@/core/data/catalog";
import { getWebAppFaviconUrl, resolveWebAppTitle, type InstalledWebApp } from "@/core/data/web-apps";
import type { AppSymbolName, IconGridItem } from "@/core/files/desktop-icons";
import { WEB_VFS_HOME } from "@/core/files/vfs-paths";
import { _ } from "@/core/util/i18n";
import type { XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";
import { WEB_APPS_XDG_DIR, webAppDesktopFileName } from "@/core/xdg/xdg-web-apps";

/** A `.desktop` file's path; some are listed relative to the home folder. */
export const inHome = (path: string | undefined): string | undefined =>
  path && (path.startsWith("/") ? path : `${WEB_VFS_HOME}/${path}`);

export interface AppsListing {
  catalog: readonly AppDefinition[];
  installed: readonly XdgDesktopEntry[];
  /** Entries a user hid (`NoDisplay=true`). */
  hidden: readonly XdgDesktopEntry[];
  /** Hidden or shown here since the last listing, by desktop id. */
  hiddenOverrides: Readonly<Record<string, boolean>>;
  showHidden: boolean;
  webApps: readonly InstalledWebApp[];
  query: string;
  iconUrl: (appIdOrName: string | undefined) => string | undefined;
}

const isWebAppEntry = (entry: XdgDesktopEntry) =>
  entry.desktopId.startsWith("piloti-webapp-") || Boolean(entry.exec?.startsWith("piloti-webapp "));

export function listApps(listing: AppsListing): IconGridItem[] {
  const { installed, iconUrl, webApps } = listing;
  const builtins = listing.catalog.filter((app) => Boolean(app.builtinComponent));
  const seen = new Set(builtins.flatMap((app) => [app.id.toLowerCase(), app.name.toLowerCase()]));

  const items: IconGridItem[] = builtins.map((app) => ({
    id: `app:builtin:${app.id}`,
    appFile: inHome(installed.find((e) => e.rawGroups?.["Desktop Entry"]?.["X-Piloti-AppId"] === app.id)?.filePath),
    name: _(app.name),
    kind: "desktop-entry",
    path: `${APPS_ROOT}${app.id}`,
    iconName: (app.iconName === "file-text" ? "notes" : app.iconName) as AppSymbolName,
    iconUrl: iconUrl(app.id),
  }));

  const builtinKeys = {
    ids: new Set(builtins.map((app) => app.id.toLowerCase())),
    names: new Set(builtins.flatMap((app) => [app.name.toLowerCase(), _(app.name).toLowerCase()])),
  };
  const entries = [
    ...installed,
    ...listing.hidden.filter((hidden) => !installed.some((e) => e.desktopId === hidden.desktopId)),
  ];
  for (const entry of entries) {
    const hidden = listing.hiddenOverrides[entry.desktopId] ?? isHiddenByDefault(entry);
    if (hidden && !listing.showHidden) continue;
    if (isBuiltinDuplicate(entry, builtinKeys) || isWebAppEntry(entry)) continue;
    const desktopKey = entry.desktopId.toLowerCase();
    const nameKey = entry.name.toLowerCase();
    if (seen.has(entry.appId.toLowerCase()) || seen.has(desktopKey) || seen.has(nameKey)) continue;
    seen.add(desktopKey).add(nameKey);
    items.push({
      id: `app:xdg:${entry.desktopId}`,
      appFile: inHome(entry.filePath),
      name: entry.name,
      kind: "desktop-entry",
      path: `${APPS_ROOT}${entry.desktopId}`,
      iconName: "sparkles",
      iconUrl:
        entry.iconUrl ??
        iconUrl(entry.desktopId) ??
        (entry.icon && /^https?:\/\//i.test(entry.icon) ? entry.icon : undefined),
      desktopEntry: entry,
      isHidden: hidden,
    });
  }

  for (const webApp of webApps) {
    const urlKey = `web:${webApp.url.toLowerCase()}`;
    const idKey = webApp.id.toLowerCase();
    if (seen.has(urlKey) || seen.has(idKey)) continue;
    seen.add(urlKey).add(idKey);
    items.push({
      id: `app:web:${webApp.id}`,
      appFile:
        inHome(installed.find((e) => e.exec === `piloti-webapp ${webApp.url}`)?.filePath) ??
        `${WEB_APPS_XDG_DIR}/${webAppDesktopFileName(webApp)}`,
      name: resolveWebAppTitle({ rawUrl: webApp.url, hostTitle: webApp.title, installedApps: webApps }),
      kind: "desktop-entry",
      path: webApp.url,
      iconName: "globe",
      iconUrl:
        (webApp.iconUrl && /^(https?:|data:|blob:|\/)/i.test(webApp.iconUrl) ? webApp.iconUrl : undefined) ||
        getWebAppFaviconUrl(webApp.url) ||
        iconUrl("browser") ||
        iconUrl("web-browser"),
    });
  }

  const shown = listing.query ? items.filter((i) => i.name.toLowerCase().includes(listing.query)) : items;
  return shown.sort((a, b) => a.name.localeCompare(b.name));
}
