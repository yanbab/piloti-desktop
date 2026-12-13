/** Files the Browser shows itself: the engine downloads a copy of any other. */
import { inferMimeType } from "@/core/xdg/xdg-mimeapps";

const SHOWN = new Set([
  "image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml", "image/bmp", "image/avif",
  "image/vnd.microsoft.icon",
  "audio/mpeg", "audio/x-wav", "audio/ogg", "audio/flac", "audio/mp4", "audio/aac", "audio/opus",
  "video/mp4", "video/webm", "video/ogg",
  "application/pdf", "application/json", "application/xml",
  "text/html", "text/plain", "text/css", "text/javascript",
]);

export function browserShowsFile(path: string): boolean {
  const name = path.slice(path.lastIndexOf("/") + 1);
  // Without an extension: a folder, or a file to leave to its app.
  return name.lastIndexOf(".") > 0 && SHOWN.has(inferMimeType(name, "file"));
}

export const fileUrl = (path: string): string => `file://${path.split("/").map(encodeURIComponent).join("/")}`;

/**
 * Items dropped on a Browser window: the first file it shows takes the tab, the
 * others get one each; what it does not show opens in its own app.
 */
export function planBrowserDrop(paths: readonly string[]): { here?: string; tabs: string[]; elsewhere: string[] } {
  const shown = paths.filter(browserShowsFile);
  return { here: shown[0], tabs: shown.slice(1), elsewhere: paths.filter((p) => !browserShowsFile(p)) };
}
