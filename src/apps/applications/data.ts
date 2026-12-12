import { parseUninstallLink } from "@/core/apps/app-link";
import type { PackageEntry } from "@/core/ports/package-source";

export type AppGenreCategory =
  | "Games"
  | "Graphics"
  | "Development"
  | "Productivity"
  | "Multimedia"
  | "Science"
  | "Utilities";

export type ApplicationsCategory =
  | "discover"
  | "all"
  | "installed"
  | "updates"
  | "gnome-apps"
  | "kde-apps"
  | AppGenreCategory
  /** The page of a source: `source:debian`. */
  | `source:${string}`;

export type SortMode = "popularity" | "name" | "newest" | "updated";

/** A package as a list shows it. */
export interface CatalogItem {
  /** `source:id`. */
  key: string;
  entry: PackageEntry;
  category: AppGenreCategory;
}

export const packageKey = (source: string, id: string): string => `${source}:${id}`;

export const catalogItem = (entry: PackageEntry): CatalogItem => ({
  key: packageKey(entry.source, entry.id),
  entry,
  category: classifyFlatpakCategory(entry.mainCategories),
});

export const CATEGORY_LABELS: Partial<Record<ApplicationsCategory, string>> = {
  discover: "Discover",
  all: "All",
  installed: "Installed",
  updates: "Updates",
  "gnome-apps": "GNOME",
  "kde-apps": "KDE",
  Games: "Games",
  Graphics: "Graphics",
  Development: "Development",
  Productivity: "Productivity",
  Multimedia: "Multimedia",
  Science: "Science",
  Utilities: "Utilities",
};

export function classifyFlatpakCategory(mainCategories?: string[]): AppGenreCategory {
  const cats = (mainCategories ?? []).map((c) => c.toLowerCase());
  if (cats.includes("game")) return "Games";
  if (cats.includes("graphics")) return "Graphics";
  if (cats.includes("development")) return "Development";
  if (cats.includes("office")) return "Productivity";
  if (cats.includes("audiovideo")) return "Multimedia";
  if (cats.includes("science") || cats.includes("education")) return "Science";
  return "Utilities";
}

export function parsePackageLink(
  payload: string | undefined,
):
  | { kind: "file" | "deb"; path: string }
  | { kind: "apt"; packageName: string }
  | { kind: "mime"; mimeType: string }
  | { kind: "app"; appId: string }
  | { kind: "uninstall"; appId: string }
  | null {
  if (!payload) return null;
  const debMatch = payload.match(/^install:deb:(.+)$/);
  if (debMatch?.[1]) {
    return { kind: "deb", path: debMatch[1] };
  }
  const fileMatch = payload.match(/^install:flatpak:(.+)$/);
  if (fileMatch?.[1]) {
    return { kind: "file", path: fileMatch[1] };
  }
  const trimmed = payload.trim();
  if (/^mime:/i.test(trimmed)) {
    const mimeType = trimmed.slice("mime:".length).trim();
    return mimeType ? { kind: "mime", mimeType } : null;
  }
  if (/^apt:\/\//i.test(trimmed)) {
    const pkg = trimmed.slice("apt://".length).replace(/^\/+/, "").split(/[/?#]/)[0];
    return pkg ? { kind: "apt", packageName: pkg } : null;
  }
  if (/^appstream:\/\//i.test(trimmed)) {
    const id = trimmed.slice("appstream://".length).replace(/^\/+/, "").split(/[/?#]/)[0];
    return id ? { kind: "app", appId: id } : null;
  }
  if (/^uninstall:\/\//i.test(trimmed)) {
    const id = parseUninstallLink(trimmed);
    return id ? { kind: "uninstall", appId: id } : null;
  }
  if (/^flatpak:/i.test(trimmed)) {
    const id = trimmed.slice("flatpak:".length).trim();
    return id ? { kind: "app", appId: id } : null;
  }
  return null;
}

const BANNER_PALETTE = [
  "#3584e4",
  "#9141ac",
  "#2ec27e",
  "#e66100",
  "#e01b24",
  "#613583",
  "#1c71d8",
];

export function fallbackTintForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
  }
  return BANNER_PALETTE[Math.abs(hash) % BANNER_PALETTE.length]!;
}
