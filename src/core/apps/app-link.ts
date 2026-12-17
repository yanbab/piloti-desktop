/**
 * The two app links. `appstream://<id>` is an app's page in the App Store;
 * `apps://<id>` is the app in Folders' Applications (`apps://` alone: all of them).
 */
const STORE_SCHEME = "appstream://";

/** Folders' Applications location. */
export const APPS_ROOT = "apps://";
// `piloti://apps` was its former name.
const APPS_LOCATION = /^(?:apps:(?:\/\/)?|piloti:\/\/apps(?=\/|$))\/*(.*)$/i;

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

export const storeLink = (id: string): string => `${STORE_SCHEME}${encodeURIComponent(id)}`;

/** The id an `appstream://` link names; `null` for anything else. */
export function parseStoreLink(link: string | undefined): string | null {
  if (!link?.toLowerCase().startsWith(STORE_SCHEME)) return null;
  return decode(link.slice(STORE_SCHEME.length).replace(/\/+$/, "").trim()) || null;
}

/**
 * The app a `.flatpakref` file installs (its `Name=` in `[Flatpak Ref]`), as
 * flathub.org's Install button downloads; `null` if it names none.
 */
export function flatpakRefAppId(text: string): string | null {
  let inRef = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inRef = line === "[Flatpak Ref]";
      continue;
    }
    const match = inRef ? /^Name\s*=\s*([A-Za-z0-9_.-]+)$/.exec(line) : null;
    if (match?.[1]) return match[1];
  }
  return null;
}

const UNINSTALL_SCHEME = "uninstall://";

/** Asks the Applications app to uninstall a flatpak (it shows its own confirmation). */
export const uninstallLink = (flatpakId: string): string =>
  `${UNINSTALL_SCHEME}${encodeURIComponent(flatpakId)}`;

/** The flatpak id an `uninstall://` link names; `null` for anything else. */
export function parseUninstallLink(link: string | undefined): string | null {
  if (!link?.toLowerCase().startsWith(UNINSTALL_SCHEME)) return null;
  return decode(link.slice(UNINSTALL_SCHEME.length).replace(/\/+$/, "").trim()) || null;
}

/** What an `apps:` location names (`id` is `null` for the whole list); `null` for other paths. */
export function parseAppsLocation(location: string | undefined): { id: string | null } | null {
  const match = location?.trim().match(APPS_LOCATION);
  if (!match) return null;
  return { id: decode(match[1]!.replace(/\/+$/, "")) || null };
}

/** Ids compare without case or `.desktop` (`org.example.App.desktop`). */
export const appIdKey = (id: string): string => id.toLowerCase().replace(/\.desktop$/, "");
