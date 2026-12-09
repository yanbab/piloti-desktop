/** The sidebar of a file chooser: Home, the GTK bookmarks, the removable drives. */

export interface ChooserPlace {
  id: string;
  label: string;
  path: string;
  /** Set for a drive: it may need mounting before `path` exists. */
  driveId?: string;
}

export interface ChooserPlaceSources {
  home: string;
  homeLabel: string;
  bookmarks: readonly { path: string; label?: string }[];
  drives: readonly { id: string; label: string; mountPath: string | null }[];
}

export function buildChooserPlaces({ home, homeLabel, bookmarks, drives }: ChooserPlaceSources): ChooserPlace[] {
  const seen = new Set<string>([home]);
  const places: ChooserPlace[] = [{ id: "home", label: homeLabel, path: home }];
  for (const b of bookmarks) {
    // Only local folders: a `smb://` bookmark is not a path a sandboxed app can use.
    if (!b.path.startsWith("/") || seen.has(b.path)) continue;
    seen.add(b.path);
    places.push({
      id: `bookmark:${b.path}`,
      label: b.label ?? (b.path.slice(b.path.lastIndexOf("/") + 1) || "/"),
      path: b.path,
    });
  }
  for (const d of drives) {
    places.push({ id: `drive:${d.id}`, label: d.label, path: d.mountPath ?? d.id, driveId: d.id });
  }
  return places;
}
