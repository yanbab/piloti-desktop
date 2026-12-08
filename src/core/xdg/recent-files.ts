import type { Vfs } from "@/core/ports/vfs";
import { parseRecentlyUsedXbel, serializeRecentlyUsedXbel, upsertRecentXbelItem } from "@/core/xdg/xdg-recents";

/** `~/.local/share/recently-used.xbel`, the list every GTK app shares. */
const xbelPath = (home: string) => `${home}/.local/share/recently-used.xbel`;

/** Recent files, newest first, that are still on disk. */
export async function readRecentFiles(
  vfs: Pick<Vfs, "readText" | "stat">,
  home: string,
  limit = 8,
  accept: (path: string, mimeType: string) => boolean = () => true,
): Promise<string[]> {
  const xml = await vfs.readText(xbelPath(home)).catch(() => null);
  if (!xml) return [];
  let items;
  try {
    items = parseRecentlyUsedXbel(xml);
  } catch {
    return [];
  }
  const sorted = items
    .filter((i) => i.path && i.path !== "/" && accept(i.path, i.mimeType))
    .sort((a, b) => (Date.parse(b.visited || b.modified) || 0) - (Date.parse(a.visited || a.modified) || 0));
  const found: string[] = [];
  for (const item of sorted) {
    if (found.length >= limit) break;
    if (await vfs.stat(item.path).catch(() => null)) found.push(item.path);
  }
  return found;
}

/** Puts `path` first in the shared list (best effort: a failure changes nothing). */
export async function recordRecentFile(
  vfs: Pick<Vfs, "readText" | "write" | "createDir">,
  home: string,
  path: string,
  mimeType = "text/plain",
): Promise<void> {
  try {
    const file = xbelPath(home);
    const xml = await vfs.readText(file);
    const next = upsertRecentXbelItem(xml ? parseRecentlyUsedXbel(xml) : [], path, mimeType);
    await vfs.createDir(`${home}/.local/share`);
    await vfs.write(file, serializeRecentlyUsedXbel(next));
  } catch {
    /* the list is a convenience */
  }
}
