
export type XdgThumbnailSize = "normal" | "large" | "x-large" | "xx-large";

const UTF8_ENCODER = new TextEncoder();
const LATIN1_DECODER = new TextDecoder("latin1");
const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
] as const;
const MD5_K = (() => {
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }
  return k;
})();

/**
 * Pure RFC 1321 MD5 implementation (UTF-8 input -> lowercase 32-char hex)
 * required by the FreeDesktop Thumbnail Managing Standard v0.8.
 */
export function md5Hex(input: string): string {
  const bytes = UTF8_ENCODER.encode(input);
  const bitLen = bytes.length * 8;
  const padLen = ((56 - ((bytes.length + 1) % 64)) + 64) % 64;
  const totalLen = bytes.length + 1 + padLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(totalLen - 8, bitLen >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const sum = (A + F + MD5_K[i]! + M[g]!) >>> 0;
      const s = MD5_SHIFTS[i]!;
      const rotated = ((sum << s) | (sum >>> (32 - s))) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotated) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  return Array.from(out, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Computes the relative XDG cache path (`.cache/thumbnails/<size>/<md5>.png`)
 * for a POSIX file path or `file://` URI per FreeDesktop Thumbnail Managing Standard.
 */
export function getXdgThumbnailRelativePath(
  filePathOrUri: string,
  size: XdgThumbnailSize = "normal"
): string {
  const uri = thumbnailUri(filePathOrUri);
  const hash = md5Hex(uri);
  return `.cache/thumbnails/${size}/${hash}.png`;
}

/**
 * The URI whose MD5 names the thumbnail: GLib's escaping (`g_filename_to_uri`),
 * which leaves `!$&'()*+,;=:@` as they are, unlike `encodeURIComponent`.
 */
export function thumbnailUri(pathOrUri: string): string {
  if (pathOrUri.startsWith("file://")) return pathOrUri;
  const encoded = Array.from(UTF8_ENCODER.encode(pathOrUri), (b) => {
    const c = String.fromCharCode(b);
    return /[A-Za-z0-9\-_.~!$&'()*+,;=:@/]/.test(c) ? c : `%${b.toString(16).toUpperCase().padStart(2, "0")}`;
  }).join("");
  return `file://${encoded}`;
}

/** Longest side, in pixels, of each size's thumbnails. */
export const THUMBNAIL_PIXELS: Record<XdgThumbnailSize, number> = {
  normal: 128,
  large: 256,
  "x-large": 512,
  "xx-large": 1024,
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 33 && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

/** The `tEXt` keywords of a PNG (`Thumb::URI`, `Thumb::MTime`…), up to its image data. */
export function pngTextChunks(bytes: Uint8Array): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isPng(bytes)) return out;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (type === "IDAT" || type === "IEND") break;
    if (type === "tEXt" && at + 12 + length <= bytes.length) {
      const data = bytes.subarray(at + 8, at + 8 + length);
      const nul = data.indexOf(0);
      if (nul > 0) out[LATIN1_DECODER.decode(data.subarray(0, nul))] = LATIN1_DECODER.decode(data.subarray(nul + 1));
    }
    at += 12 + length;
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** The PNG with `tEXt` chunks added after its header (`null` if it is no PNG). */
export function addPngTextChunks(bytes: Uint8Array, entries: Record<string, string>): Uint8Array | null {
  if (!isPng(bytes)) return null;
  const chunks = Object.entries(entries).map(([key, value]) => {
    const data = UTF8_ENCODER.encode(`${key}\0${value}`);
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set([0x74, 0x45, 0x58, 0x74], 4);
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    return chunk;
  });
  const headerEnd = 8 + 12 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(8);
  const out = new Uint8Array(bytes.length + chunks.reduce((n, c) => n + c.length, 0));
  out.set(bytes.subarray(0, headerEnd));
  let at = headerEnd;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  out.set(bytes.subarray(headerEnd), at);
  return out;
}

/** Whether a cached thumbnail still matches the file: same URI, same modification second. */
export function isThumbnailCurrent(png: Uint8Array, uri: string, modifiedMs: number | undefined): boolean {
  const text = pngTextChunks(png);
  if (text["Thumb::URI"] !== undefined && text["Thumb::URI"] !== uri) return false;
  if (modifiedMs === undefined || text["Thumb::MTime"] === undefined) return true;
  return Number(text["Thumb::MTime"]) === Math.floor(modifiedMs / 1000);
}

/** A `*.thumbnailer` file: the command and the types it handles. */
export interface Thumbnailer {
  exec: string;
  mimeTypes: string[];
}

export function parseThumbnailer(content: string): Thumbnailer | null {
  let inEntry = false;
  let exec = "";
  let mimeTypes: string[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("[")) inEntry = line === "[Thumbnailer Entry]";
    else if (inEntry && line.startsWith("Exec=")) exec = line.slice(5).trim();
    else if (inEntry && line.startsWith("MimeType=")) mimeTypes = line.slice(9).split(";").map((m) => m.trim()).filter(Boolean);
  }
  return exec && mimeTypes.length > 0 ? { exec, mimeTypes } : null;
}

/** The thumbnailer for `mime`, the first listed (the caller sorts system ones after the user's). */
export function findThumbnailer(thumbnailers: readonly Thumbnailer[], mime: string): Thumbnailer | undefined {
  return thumbnailers.find((t) => t.mimeTypes.includes(mime));
}

/** Words of a Desktop Entry `Exec` line, quotes honoured. */
function splitExec(exec: string): string[] {
  const words = exec.match(/"(?:[^"\\]|\\.)*"|\S+/g) ?? [];
  return words.map((w) => (w.startsWith('"') ? w.slice(1, -1).replace(/\\(.)/g, "$1") : w));
}

/** The command with `%u %i %o %s` filled in (`%%` is a percent sign). */
export function thumbnailerArgv(
  exec: string,
  fields: { uri: string; input: string; output: string; size: number },
): string[] {
  return splitExec(exec).map((word) =>
    word.replace(/%([uiosUIOS%])/g, (_all, code: string) => {
      switch (code.toLowerCase()) {
        case "u": return fields.uri;
        case "i": return fields.input;
        case "o": return fields.output;
        case "s": return String(fields.size);
        default: return "%";
      }
    }),
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  // Native where the engine has it: several milliseconds less per thumbnail.
  const native = (bytes as Uint8Array & { toBase64?: () => string }).toBase64;
  if (native) return native.call(bytes);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

const MAX_THUMBNAIL_CACHE_ENTRIES = 250;
const thumbnailDataUrlCache = new Map<string, string | null>();

function setCachedThumbnail(key: string, value: string | null): void {
  if (thumbnailDataUrlCache.has(key)) {
    thumbnailDataUrlCache.delete(key);
  } else {
    while (thumbnailDataUrlCache.size >= MAX_THUMBNAIL_CACHE_ENTRIES) {
      const oldest = thumbnailDataUrlCache.keys().next().value;
      if (oldest === undefined) break;
      thumbnailDataUrlCache.delete(oldest);
    }
  }
  thumbnailDataUrlCache.set(key, value);
}

/**
 * A cached FreeDesktop thumbnail (`<cacheDir>/<size>/<md5>.png`, largest size
 * first) as a `data:` URL, if one exists and still matches the file. Answers
 * are kept per path and modification time, so an edited file looks up again.
 */
export async function lookupXdgThumbnailDataUrl(
  readBytes: (path: string) => Promise<Uint8Array | null>,
  cacheDir: string,
  absolutePath: string,
  modifiedMs?: number,
  preferredSizes: readonly XdgThumbnailSize[] = ["large", "normal"],
): Promise<string | null> {
  if (!absolutePath.startsWith("/")) return null;
  const key = `${absolutePath}\0${modifiedMs ?? ""}`;
  if (thumbnailDataUrlCache.has(key)) {
    const val = thumbnailDataUrlCache.get(key) ?? null;
    thumbnailDataUrlCache.delete(key);
    thumbnailDataUrlCache.set(key, val);
    return val;
  }
  const uri = thumbnailUri(absolutePath);
  const hash = md5Hex(uri);
  let found: string | null = null;
  for (const size of preferredSizes) {
    const bytes = await readBytes(`${cacheDir}/${size}/${hash}.png`).catch(() => null);
    if (bytes && isPng(bytes) && isThumbnailCurrent(bytes, uri, modifiedMs)) {
      found = `data:image/png;base64,${bytesToBase64(bytes)}`;
      break;
    }
  }
  setCachedThumbnail(key, found);
  return found;
}

export function clearXdgThumbnailCache(path?: string): void {
  if (!path) return thumbnailDataUrlCache.clear();
  for (const key of thumbnailDataUrlCache.keys()) if (key.startsWith(`${path}\0`)) thumbnailDataUrlCache.delete(key);
}
