import type { WallpaperOption } from "@/core/data/catalog";
import {
  localPathToFileUri,
  parseGnomeBackgroundPropertiesXml,
  type GnomeBackgroundPropertyEntry,
} from "./gnome-background";

/** Where GNOME and Debian packages put wallpapers. */
export const SYSTEM_WALLPAPER_PROPERTY_DIR = "/usr/share/gnome-background-properties";
export const SYSTEM_WALLPAPER_DIRS = ["/usr/share/backgrounds", "/usr/share/desktop-base"] as const;

const IMAGE_RE = /\.(png|jpe?g|webp|svg|avif|bmp|jxl)$/i;

/** Splits the concatenated output of the listing script (`@@<path>` header, then the file). */
export function splitConcatenatedFiles(out: string): { path: string; text: string }[] {
  const files: { path: string; text: string }[] = [];
  for (const chunk of out.split(/^@@/m).slice(1)) {
    const nl = chunk.indexOf("\n");
    if (nl < 0) continue;
    files.push({ path: chunk.slice(0, nl).trim(), text: chunk.slice(nl + 1) });
  }
  return files;
}

function prettyName(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const toOption = (
  name: string,
  subtitle: string,
  light: string,
  dark?: string
): WallpaperOption => ({
  id: `system:${light}`,
  name,
  subtitle,
  category: "Pictures",
  backgroundCss: "#0f172a",
  imageUrl: localPathToFileUri(light),
  ...(dark && dark !== light ? { imageUrlDark: localPathToFileUri(dark) } : {}),
});

/**
 * The wallpapers GNOME and Debian packages provide: the entries of the
 * `gnome-background-properties` XML files (with their light/dark variants),
 * then the loose images of the background folders that no XML names.
 * `existing` is the set of files that are really on disk.
 */
export function buildSystemWallpapers(
  xmlFiles: readonly { path: string; text: string }[],
  existing: ReadonlySet<string>,
  loose: readonly string[]
): WallpaperOption[] {
  const out: WallpaperOption[] = [];
  const seen = new Set<string>();
  const entries: GnomeBackgroundPropertyEntry[] = xmlFiles.flatMap((f) =>
    parseGnomeBackgroundPropertiesXml(f.text)
  );
  for (const e of entries) {
    // Dark variants may also exist alone; the light one is the identity.
    const light = e.filename.startsWith("/") ? e.filename : "";
    if (!light || !existing.has(light) || seen.has(light)) continue;
    const dark = e.filenameDark && existing.has(e.filenameDark) ? e.filenameDark : undefined;
    seen.add(light);
    if (dark) seen.add(dark);
    out.push(toOption(e.name, "", light, dark));
  }
  for (const path of [...loose].sort()) {
    if (seen.has(path) || !IMAGE_RE.test(path)) continue;
    seen.add(path);
    out.push(toOption(prettyName(path), "", path));
  }
  return out;
}
