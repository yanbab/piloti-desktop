import type { Piloti } from "@/platform/shared/piloti";
import type { WallpaperOption } from "@/core/data/catalog";
import {
  buildSystemWallpapers,
  splitConcatenatedFiles,
  SYSTEM_WALLPAPER_DIRS,
  SYSTEM_WALLPAPER_PROPERTY_DIR,
} from "@/core/system/system-wallpapers";
import { runText } from "./exec";

const MAX_LOOSE = 300;

/** Wallpapers installed by GNOME and Debian packages (properties XML, then loose images). */
export async function listSystemWallpapers(piloti: Piloti): Promise<WallpaperOption[]> {
  const xmlOut = await runText(piloti, [
    "sh", "-c",
    'for f in "$1"/*.xml; do [ -f "$f" ] && { printf "@@%s\\n" "$f"; cat "$f"; echo; }; done; exit 0',
    "sh", SYSTEM_WALLPAPER_PROPERTY_DIR,
  ]);
  const xmlFiles = splitConcatenatedFiles(xmlOut ?? "");
  const listed = await runText(piloti, [
    "sh", "-c",
    'for d in "$@"; do [ -d "$d" ] && find -L "$d" -maxdepth 7 -type f \\( -iname "*.jpg" -o -iname "*.jpeg" -o -iname "*.png" -o -iname "*.webp" -o -iname "*.svg" -o -iname "*.avif" -o -iname "*.jxl" -o -iname "*.xml" \\) 2>/dev/null; done; exit 0',
    "sh", ...SYSTEM_WALLPAPER_DIRS,
  ]);
  const files = (listed ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const existing = new Set(files);
  // Files named by an XML may live elsewhere (`/usr/share/pixmaps`...).
  const named = [...xmlFiles.flatMap((f) => [...f.text.matchAll(/<filename(?:-dark)?>\s*([^<\s][^<]*?)\s*<\/filename(?:-dark)?>/gi)].map((m) => m[1]!))]
    .filter((p) => p.startsWith("/") && !existing.has(p));
  if (named.length > 0) {
    const found = await runText(piloti, [
      "sh", "-c", 'for f in "$@"; do [ -e "$f" ] && echo "$f"; done; exit 0', "sh", ...named,
    ]);
    for (const p of (found ?? "").split("\n").map((l) => l.trim()).filter(Boolean)) existing.add(p);
  }
  const loose = files.filter((p) => !p.toLowerCase().endsWith(".xml")).slice(0, MAX_LOOSE);
  return buildSystemWallpapers(xmlFiles, existing, loose);
}
