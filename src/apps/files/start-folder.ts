import { APPS_ROOT, parseAppsLocation } from "@/core/apps/app-link";
import { normalizeVfsPath, WEB_VFS_HOME } from "@/core/files/vfs-paths";
import { parentPath } from "@/core/ports/vfs";

/** The folder a window starts in, for the path it was opened with. */
export function startFolder(path?: string): string {
  if (path?.startsWith("reveal:")) return parentPath(normalizeVfsPath(path.slice("reveal:".length)));
  if (parseAppsLocation(path)) return APPS_ROOT;
  return path ? normalizeVfsPath(path) : WEB_VFS_HOME;
}
