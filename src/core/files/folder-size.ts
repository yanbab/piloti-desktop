import type { Vfs } from "@/core/ports/vfs";

export interface FolderSizeResult {
  bytes: number;
  files: number;
  folders: number;
  truncated: boolean;
}

const DEFAULT_MAX_ENTRIES = 2000;

/**
 * Computes total size of a folder by bounded BFS without following symbolic links.
 */
export async function computeFolderSize(
  vfs: Pick<Vfs, "list" | "stat">,
  dirPath: string,
  options?: { signal?: AbortSignal; maxEntries?: number },
): Promise<FolderSizeResult> {
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const signal = options?.signal;
  const queue: string[] = [dirPath];
  let bytes = 0;
  let files = 0;
  let folders = 0;
  let visited = 0;
  let truncated = false;

  while (queue.length > 0) {
    if (signal?.aborted) break;
    const current = queue.shift()!;
    const entries = await vfs.list(current).catch(() => null);
    if (!entries) continue;

    for (const entry of entries) {
      if (signal?.aborted) break;
      visited += 1;
      if (visited > maxEntries) {
        truncated = true;
        return { bytes, files, folders, truncated };
      }
      // Never recurse into symlinked directories to avoid cycles.
      if (entry.isSymlink) continue;

      if (entry.kind === "directory") {
        folders += 1;
        queue.push(entry.path);
      } else {
        files += 1;
        const st = await vfs.stat(entry.path).catch(() => null);
        if (st && typeof st.size === "number") {
          bytes += st.size;
        }
      }
    }
  }

  return { bytes, files, folders, truncated };
}

