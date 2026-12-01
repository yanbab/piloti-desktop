/**
 * Icon names (Papirus) for the places Folders lists in Computer and Network: a
 * disk, a disc, a stick, a server, a share. The first the theme has is used.
 */
export type LocationKind = "root" | "home" | "disc" | "disk" | "removable" | "server" | "share";

const ICONS: Record<LocationKind, readonly string[]> = {
  root: ["drive-harddisk", "computer"],
  home: ["user-home", "folder-home"],
  disc: ["drive-optical", "media-optical"],
  disk: ["drive-harddisk", "drive-harddisk-solidstate"],
  removable: ["drive-removable-media", "drive-removable-media-usb"],
  server: ["network-server", "folder-remote"],
  share: ["folder-remote", "network-server"],
};

export const LOCATION_ICONS_KEY = "piloti::icons";

export function locationIcons(kind: LocationKind): readonly string[] {
  return ICONS[kind];
}

/** What a `gio list computer://` / `network://` entry is, from its name, device and address. */
export function locationKind(entry: { id: string; name: string; path: string | null; uri: string | null; device: string | null }): LocationKind {
  if (entry.path === "/") return "root";
  if (/^\/dev\/(sr|cdrom|scd)/.test(entry.device ?? "") || /cd-?rom|dvd|optical/i.test(`${entry.name} ${entry.id}`)) return "disc";
  if (/^\/dev\/(sd|nvme|vd|mmcblk)/.test(entry.device ?? "") && /usb|removable|stick|card/i.test(entry.name)) return "removable";
  if (entry.device) return "disk";
  if (entry.uri && !entry.uri.startsWith("file://")) {
    // `smb://nas/` is a server, `smb://nas/docs` a share.
    return /^[a-z][a-z0-9+.-]*:\/\/[^/]+\/?$/i.test(entry.uri) || /dnssd-server|\._tcp$/.test(entry.id) ? "server" : "share";
  }
  if (entry.path?.startsWith("/media/") || entry.path?.startsWith("/run/media/")) return "removable";
  return "disk";
}
