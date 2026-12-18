/**
 * Thumbnails on Linux, per the FreeDesktop Thumbnail Managing Standard: read the
 * shared cache (`~/.cache/thumbnails`), and make a missing one with the system's
 * `*.thumbnailer` programs. A failure leaves a marker in `fail/piloti/` so the
 * file is not tried again until it changes.
 */
import { inferMimeType } from "@/core/xdg/xdg-mimeapps";
import {
  addPngTextChunks,
  clearXdgThumbnailCache,
  findThumbnailer,
  lookupXdgThumbnailDataUrl,
  md5Hex,
  parseThumbnailer,
  pngTextChunks,
  THUMBNAIL_PIXELS,
  thumbnailerArgv,
  thumbnailUri,
  type Thumbnailer,
} from "@/core/xdg/xdg-thumbnails";

export interface ThumbnailHost {
  /** Runs a program; rejects on a non-zero exit. */
  run(argv: string[]): Promise<string>;
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, data: Uint8Array): Promise<void>;
}

/** A 1×1 PNG: the body of a failure marker. */
const FAIL_PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAfbLI3wAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);

const GENERATED_SIZE = "large";
const MAX_RUNNING = 2;
const TIMEOUT_MS = 20_000;

const LIST_THUMBNAILERS = `for d in "$HOME/.local/share/thumbnailers" /usr/local/share/thumbnailers /usr/share/thumbnailers; do
  for f in "$d"/*.thumbnailer; do [ -f "$f" ] && { echo "@@FILE"; cat "$f"; echo; }; done
done`;

const MAX_FAILED_THUMBNAILS = 500;

export function createThumbnails(host: ThumbnailHost) {
  let home: Promise<string> | undefined;
  let thumbnailers: Promise<Thumbnailer[]> | undefined;
  const failed = new Set<string>();
  const readyDirs = new Set<string>();
  const waiting: (() => void)[] = [];
  let running = 0;

  const homeDir = () =>
    (home ??= host.run(["sh", "-c", 'printf %s "$HOME"']).catch((err) => {
      home = undefined;
      throw err;
    }));
  const loadThumbnailers = () =>
    (thumbnailers ??= host
      .run(["sh", "-c", LIST_THUMBNAILERS])
      .then((out) => out.split("@@FILE").map(parseThumbnailer).filter((t): t is Thumbnailer => t !== null))
      .catch(() => []));
  const ensureDirs = async (dirs: string[]) => {
    const missing = dirs.filter((d) => !readyDirs.has(d));
    if (missing.length === 0) return;
    await host.run(["mkdir", "-p", "-m", "700", ...missing]);
    for (const d of missing) readyDirs.add(d);
  };
  const rememberFailed = (key: string) => {
    if (failed.has(key)) {
      failed.delete(key);
    } else {
      while (failed.size >= MAX_FAILED_THUMBNAILS) {
        const oldest = failed.values().next().value;
        if (oldest === undefined) break;
        failed.delete(oldest);
      }
    }
    failed.add(key);
  };

  /** At most `MAX_RUNNING` thumbnailers at once, so a big folder does not swamp the machine. */
  const slot = async <T>(job: () => Promise<T>): Promise<T> => {
    if (running >= MAX_RUNNING) await new Promise<void>((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await job();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };

  async function generate(path: string, modifiedMs: number | undefined, mime: string, cacheDir: string) {
    const uri = thumbnailUri(path);
    const hash = md5Hex(uri);
    const mtime = modifiedMs === undefined ? undefined : String(Math.floor(modifiedMs / 1000));
    const failMarker = `${cacheDir}/fail/piloti/${hash}.png`;
    const known = await host.read(failMarker).catch(() => null);
    if (known && (mtime === undefined || pngTextChunks(known)["Thumb::MTime"] === mtime)) return false;

    const thumbnailer = findThumbnailer(await loadThumbnailers(), mime);
    const dir = `${cacheDir}/${GENERATED_SIZE}`;
    const tmp = `${dir}/.${hash}.${Math.random().toString(36).slice(2)}.png`;
    let made: Uint8Array | null = null;
    if (thumbnailer) {
      const argv = thumbnailerArgv(thumbnailer.exec, {
        uri,
        input: path,
        output: tmp,
        size: THUMBNAIL_PIXELS[GENERATED_SIZE],
      });
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        await ensureDirs([dir, `${cacheDir}/fail/piloti`]);
        await Promise.race([
          host.run(["timeout", String(TIMEOUT_MS / 1000), ...argv]),
          new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS + 2000);
          }),
        ]);
        made = await host.read(tmp);
      } catch {
        made = null;
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }
      await host.run(["rm", "-f", "--", tmp]).catch(() => undefined);
    }
    const tagged =
      made &&
      addPngTextChunks(made, {
        "Thumb::URI": uri,
        ...(mtime ? { "Thumb::MTime": mtime } : {}),
        Software: "Piloti Desktop",
      });
    if (tagged) {
      await host.write(`${dir}/${hash}.png`, tagged);
      return true;
    }
    await ensureDirs([`${cacheDir}/fail/piloti`]).catch((err) => {
      console.warn("[thumbnailer] failed to create fail cache dir", err);
    });
    const marker = addPngTextChunks(FAIL_PNG, { "Thumb::URI": uri, ...(mtime ? { "Thumb::MTime": mtime } : {}) });
    await host.write(failMarker, marker ?? FAIL_PNG).catch((err) => {
      console.warn("[thumbnailer] failed to write fail marker", failMarker, err);
    });
    return false;
  }

  return {
    /**
     * The thumbnail of `path` (already resolved, not a link) as a data URL. With
     * `create`, a missing one is made first; without it, only the cache is read.
     */
    async thumbnail(path: string, modifiedMs: number | undefined, create: boolean): Promise<string | undefined> {
      const cacheDir = `${await homeDir()}/.cache/thumbnails`;
      const cached = await lookupXdgThumbnailDataUrl(host.read, cacheDir, path, modifiedMs);
      if (cached || !create) return cached ?? undefined;
      const key = `${path}\0${modifiedMs ?? ""}`;
      if (failed.has(key)) return undefined;
      const mime = inferMimeType(path.slice(path.lastIndexOf("/") + 1), "file");
      const made = await slot(() => generate(path, modifiedMs, mime, cacheDir)).catch(() => false);
      if (!made) {
        rememberFailed(key);
        return undefined;
      }
      clearXdgThumbnailCache(path);
      return (await lookupXdgThumbnailDataUrl(host.read, cacheDir, path, modifiedMs)) ?? undefined;
    },
  };
}
