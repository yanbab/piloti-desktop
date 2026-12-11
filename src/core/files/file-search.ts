/**
 * Files of the home folder by name or by what they say. Hidden entries and
 * `node_modules` are skipped. Linux asks `find` and `grep` (`system-commands`);
 * this walk is for an engine without programs.
 */
import { baseName, type Vfs } from "@/core/ports/vfs";

export interface FileHit {
  path: string;
  name: string;
  kind: "file" | "directory";
}

/** A content search of fewer letters than this would match everything. */
export const MIN_CONTENT_QUERY = 3;
const MAX_WALKED = 3000;
const MAX_READ = 200_000;
const TEXT_NAME = /\.(txt|md|markdown|ini|conf|json|csv|log|html?|css|js|ts|tsx|py|sh|xml|ya?ml|desktop)$/i;

export const skippedName = (name: string): boolean => name.startsWith(".") || name === "node_modules";

/** Names holding every word first, the shallowest and shortest ahead. */
export function rankFileHits(hits: readonly FileHit[], limit: number): FileHit[] {
  const depth = (hit: FileHit) => hit.path.split("/").length;
  return [...hits]
    .sort((a, b) => depth(a) - depth(b) || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export async function walkSearch(
  vfs: Pick<Vfs, "list" | "readText">,
  root: string,
  query: string,
): Promise<{ names: FileHit[]; contents: FileHit[] }> {
  const needle = query.trim().toLowerCase();
  const words = needle.split(/\s+/).filter(Boolean);
  const names: FileHit[] = [];
  const contents: FileHit[] = [];
  const queue = [root];
  let walked = 0;
  while (queue.length > 0 && walked < MAX_WALKED) {
    for (const entry of (await vfs.list(queue.shift()!)) ?? []) {
      if (skippedName(entry.name)) continue;
      walked += 1;
      const hit = { path: entry.path, name: baseName(entry.path), kind: entry.kind };
      if (entry.kind === "directory" && !entry.isSymlink) queue.push(entry.path);
      const lower = hit.name.toLowerCase();
      if (words.every((word) => lower.includes(word))) {
        names.push(hit);
      } else if (entry.kind === "file" && needle.length >= MIN_CONTENT_QUERY && TEXT_NAME.test(hit.name)) {
        const text = await vfs.readText(entry.path).catch(() => null);
        if (text && text.length <= MAX_READ && text.toLowerCase().includes(needle)) contents.push(hit);
      }
    }
  }
  return { names, contents };
}
