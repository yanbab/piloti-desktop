import { isTextEditableVfsFile } from "@/core/files/file-types";
import {
  inferMimeType,
  type MimeAppOption,
  type MimeAppsConfig,
  resolveAppsForMime,
} from "@/core/xdg/xdg-mimeapps";
import { parseDesktopEntry, type XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";

/** What opening a file should do. Pure data: `useOpenPath` performs it. */
export type OpenAction =
  | { type: "folder"; path: string }
  /** A built-in shell app (Texts, Image Viewer, Web Browser, …) with the file as payload. */
  | { type: "app"; appId: string; path: string }
  /** An installed application (.deb, Flatpak, web app, …) launched with the file. */
  | { type: "xdg"; entry: XdgDesktopEntry; path: string }
  /** An `.desktop` application launcher file: run the application it describes. */
  | { type: "launch-entry"; entry: XdgDesktopEntry }
  | { type: "extract"; path: string }
  /** A `.deb` / `.flatpakref` file: hand over to the App Store to install. */
  | { type: "install-package"; path: string; format: "deb" | "flatpak" }
  /** An executable file or `.psh` script: run it in the Terminal. */
  | { type: "run-file"; path: string }
  /** No installed app: show it in the web viewer (PDF, audio, video…). */
  | { type: "web-file"; path: string };

export interface ResolveOpenInput {
  path: string;
  name: string;
  kind: "file" | "directory";
  /** Text content (browser VFS / small files); absent for native files. */
  content?: string;
  mimeType?: string;
  config: MimeAppsConfig;
  installed?: readonly XdgDesktopEntry[];
  /** The user chose this application explicitly ("Open With"). */
  preferApp?: MimeAppOption;
  homeDir?: string;
  /** The file may be run (execute bit; in the demo, a `#!` first line). */
  executable?: boolean;
}

/** Files that run when they are executable (no extension counts too). */
const RUNNABLE = /(^[^.]+$|\.(sh|bash|zsh|psh|py|pl|rb|js|mjs|appimage|run|bin)$)/i;

/** The first line of a script that starts with `#!`. */
export const hasShebang = (content?: string) => !!content?.startsWith("#!");

export const isRunnableName = (name: string) => RUNNABLE.test(name);

export function actionForApp(app: MimeAppOption, path: string): OpenAction {
  if (app.builtinAppId) return { type: "app", appId: app.builtinAppId, path };
  if (app.entry) return { type: "xdg", entry: app.entry, path };
  return { type: "app", appId: app.appId, path };
}

function isImageName(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(name);
}

/** Decides how to open a file or folder (no side effects). */
export function resolveOpenAction(input: ResolveOpenInput): OpenAction {
  const { path, name, kind, content, config, installed, preferApp } = input;
  if (kind === "directory") {
    return preferApp ? actionForApp(preferApp, path) : { type: "folder", path };
  }
  if (preferApp) return actionForApp(preferApp, path);
  if (input.executable && RUNNABLE.test(name)) return { type: "run-file", path };

  if (/\.desktop$/i.test(name) && content) {
    const entry = parseDesktopEntry(content, { filePath: path });
    if (entry && entry.type === "Application" && entry.execArgv.length > 0) {
      return { type: "launch-entry", entry };
    }
  }

  const mime = input.mimeType ?? inferMimeType(name, "file");
  if (mime === "application/zip") return { type: "extract", path };
  if (mime === "application/vnd.debian.binary-package") {
    return { type: "install-package", path, format: "deb" };
  }
  if (mime === "application/vnd.flatpak.ref" || mime === "application/vnd.flatpak") {
    return { type: "install-package", path, format: "flatpak" };
  }

  const apps = resolveAppsForMime(mime, config, installed);
  const first = apps[0];
  if (first) return actionForApp(first, path);

  if (isImageName(name)) return { type: "app", appId: "image-viewer", path };
  if (isTextEditableVfsFile(name)) return { type: "app", appId: "texts", path };
  return { type: "web-file", path };
}
