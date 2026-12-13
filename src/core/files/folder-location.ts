/**
 * Where a Folders window is and goes: what a location lists, what a typed
 * address or an opened item means. Decisions only; Folders carries them out.
 */
import { classifyAddressInput } from "@/core/address/input";
import type { AddressSuggestion } from "@/core/address/types";
import { APPS_ROOT, parseAppsLocation } from "@/core/apps/app-link";
import type { IconGridItem } from "@/core/files/desktop-icons";
import { gvfsListing, isRemoteLocation, mountableLocation } from "@/core/files/gvfs-locations";
import {
  WEB_VFS_COMPUTER_URI,
  WEB_VFS_FAVORITES_URI,
  WEB_VFS_NETWORK_URI,
  WEB_VFS_RECENTS_URI,
  WEB_VFS_TRASH,
} from "@/core/files/vfs-paths";

/** `network` is also what a remote server lists (an smb server's shares). */
export type LocationKind = "folder" | "trash" | "favorites" | "recents" | "apps" | "computer" | "network";

export function locationKind(path: string): LocationKind {
  if (path === WEB_VFS_TRASH) return "trash";
  if (path === WEB_VFS_FAVORITES_URI) return "favorites";
  if (path === WEB_VFS_RECENTS_URI) return "recents";
  if (path === APPS_ROOT) return "apps";
  if (path === WEB_VFS_COMPUTER_URI) return "computer";
  return path === WEB_VFS_NETWORK_URI || isRemoteLocation(path) ? "network" : "folder";
}

/** Built from everywhere: no file can be put there. */
export const isVirtualLocation = (kind: LocationKind): boolean => kind !== "folder" && kind !== "trash";

/** The address a folder under a mounted location is shown with (`smb://nas/share/dir`), if it is one. */
export function shownRemote(shown: { uri: string; path: string } | null, path: string): string | null {
  if (!shown || (path !== shown.path && !path.startsWith(`${shown.path}/`))) return null;
  return shown.uri.replace(/\/+$/, "") + path.slice(shown.path.length);
}

export type TypedLocation =
  | { kind: "go"; path: string }
  /** A path typed by hand: to go to if it is a folder. */
  | { kind: "go-if-folder"; path: string }
  | { kind: "mount"; uri: string }
  /** Applications, with this one selected. */
  | { kind: "apps"; id: string | null }
  | { kind: "browse"; url: string }
  | { kind: "filter"; text: string }
  | { kind: "nothing" };

export function planTypedLocation(text: string, home: string, suggestion?: AddressSuggestion): TypedLocation {
  const raw = text.trim();
  if (suggestion?.target.kind === "path") return { kind: "go", path: suggestion.target.path };
  const listing = gvfsListing(raw);
  if (listing) return { kind: "go", path: listing === "network://" ? WEB_VFS_NETWORK_URI : WEB_VFS_COMPUTER_URI };
  const remote = mountableLocation(raw);
  if (remote) {
    // No server named (`smb://`): what is around, in Network.
    return /^(smb|sftp|ftp|dav|nfs|afp)[^:]*:\/\/$/.test(remote)
      ? { kind: "go", path: WEB_VFS_NETWORK_URI }
      : { kind: "mount", uri: remote };
  }
  const apps = parseAppsLocation(raw);
  if (apps) return { kind: "apps", id: apps.id };
  const input = classifyAddressInput(raw, home);
  if (input.kind === "path") return { kind: "go-if-folder", path: input.path };
  if (input.kind === "url") return { kind: "browse", url: input.url };
  return input.kind === "text" ? { kind: "filter", text: input.text } : { kind: "nothing" };
}

export type ItemOpening =
  | { kind: "entry"; entry: NonNullable<IconGridItem["desktopEntry"]> }
  | { kind: "builtin"; appId: string }
  | { kind: "browse"; url: string }
  /** A location gvfs then shows as an ordinary folder. */
  | { kind: "mount"; uri: string }
  /** A disc or a disk of Computer that is not mounted yet. */
  | { kind: "mount-drive"; path: string }
  | { kind: "go"; path: string }
  | { kind: "file"; path: string }
  | { kind: "nothing" };

export function planItemOpening(item: Pick<IconGridItem, "id" | "kind" | "path" | "desktopEntry">): ItemOpening {
  if (item.kind === "desktop-entry") {
    if (item.desktopEntry) return { kind: "entry", entry: item.desktopEntry };
    if (item.id.startsWith("app:builtin:")) return { kind: "builtin", appId: item.id.slice("app:builtin:".length) };
    return item.id.startsWith("app:web:") ? { kind: "browse", url: item.path } : { kind: "nothing" };
  }
  if (item.kind !== "directory") return { kind: "file", path: item.path };
  if (isRemoteLocation(item.path)) return { kind: "mount", uri: item.path };
  if (item.path.startsWith("computer:///")) return { kind: "mount-drive", path: item.path };
  return { kind: "go", path: item.path };
}

/** The files and folders windows are open on, without a final slash. */
export function openDocumentPaths(windows: readonly { appId: string; payload?: string }[]): Set<string> {
  const paths = new Set<string>();
  const add = (path: string) => void paths.add(path.replace(/\/+$/, "") || "/");
  for (const w of windows) {
    if (w.payload?.startsWith("/")) add(w.payload);
    if (w.appId.startsWith("file:")) add(w.appId.slice("file:".length));
  }
  return paths;
}
