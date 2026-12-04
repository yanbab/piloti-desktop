/** Pure helpers for image navigation, format detection, and JPEG EXIF parsing. */

const NAVIGABLE_IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i;
const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function isNavigableImageName(name: string): boolean {
  return NAVIGABLE_IMAGE_EXT.test(name);
}

/** Filters navigable sibling images in a directory and sorts them naturally by name. */
export function sortImageSiblings(
  entries: readonly { name: string; path: string; kind: "file" | "directory" }[],
): string[] {
  return entries
    .filter((entry) => entry.kind === "file" && isNavigableImageName(entry.name))
    .sort((a, b) => NAME_COLLATOR.compare(a.name, b.name))
    .map((entry) => entry.path);
}

export function imageFormatLabel(path: string): string {
  const clean = path.split("?")[0]?.split("#")[0] ?? path;
  const ext = clean.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpg" || ext === "jpeg") return "JPEG";
  if (ext === "webp") return "WebP";
  if (!ext || ext === clean.toLowerCase()) return "Image";
  return ext.toUpperCase();
}

export interface ImageExifInfo {
  make?: string;
  model?: string;
  dateTime?: string;
  orientation?: number;
  focalLength?: string;
  aperture?: string;
  exposureTime?: string;
  iso?: number;
}

/** Decodes a base64 `data:image/...;base64,...` URL into raw bytes when possible. */
export function decodeBase64DataUrlBytes(dataUrl: string): Uint8Array | null {
  const idx = dataUrl.indexOf(";base64,");
  if (!dataUrl.startsWith("data:") || idx < 0) return null;
  try {
    const bin = atob(dataUrl.slice(idx + 8));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function readAscii(view: DataView, offset: number, count: number): string | undefined {
  if (offset < 0 || count <= 0 || offset + count > view.byteLength) return undefined;
  let out = "";
  for (let i = 0; i < count; i += 1) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  const trimmed = out.trim();
  return trimmed || undefined;
}

function formatExposure(num: number, den: number): string | undefined {
  if (!den || num <= 0) return undefined;
  const sec = num / den;
  if (sec >= 1) return `${Number(sec.toFixed(1))} s`;
  return `1/${Math.max(1, Math.round(den / num))} s`;
}

/** Parses common camera & date metadata from a JPEG APP1 EXIF segment; never throws. */
export function parseJpegExif(bytes: Uint8Array): ImageExifInfo | null {
  try {
    if (bytes.length < 14 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) break;
      const marker = bytes[pos + 1]!;
      pos += 2;
      // Standalone markers or SOS (image payload begins).
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (pos + 2 > bytes.length) break;
      const segLen = (bytes[pos]! << 8) | bytes[pos + 1]!;
      if (segLen < 2 || pos + segLen > bytes.length) break;
      if (
        marker === 0xe1 &&
        segLen >= 16 &&
        bytes[pos + 2] === 0x45 && // E
        bytes[pos + 3] === 0x78 && // x
        bytes[pos + 4] === 0x69 && // i
        bytes[pos + 5] === 0x66 && // f
        bytes[pos + 6] === 0x00 &&
        bytes[pos + 7] === 0x00
      ) {
        return parseTiffExif(bytes.subarray(pos + 8, pos + segLen));
      }
      pos += segLen;
    }
    return null;
  } catch {
    return null;
  }
}

function parseTiffExif(tiff: Uint8Array): ImageExifInfo | null {
  if (tiff.length < 8) return null;
  const le = tiff[0] === 0x49 && tiff[1] === 0x49;
  const be = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (!le && !be) return null;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  if (view.getUint16(2, le) !== 42) return null;
  const ifd0Offset = view.getUint32(4, le);

  const info: ImageExifInfo = {};
  let exifSubIfdOffset: number | null = null;

  const readRational = (offset: number): [number, number] | null => {
    if (offset < 0 || offset + 8 > view.byteLength) return null;
    const num = view.getUint32(offset, le);
    const den = view.getUint32(offset + 4, le);
    return den ? [num, den] : null;
  };

  const readShortOrLong = (entryOffset: number, type: number, count: number): number | undefined => {
    if (count < 1) return undefined;
    if (type === 3) return view.getUint16(entryOffset + 8, le);
    if (type === 4) return view.getUint32(entryOffset + 8, le);
    return undefined;
  };

  const walkIfd = (ifdOffset: number, isSubIfd: boolean) => {
    if (ifdOffset <= 0 || ifdOffset + 2 > view.byteLength) return;
    const count = view.getUint16(ifdOffset, le);
    const entriesStart = ifdOffset + 2;
    if (entriesStart + count * 12 > view.byteLength) return;

    for (let i = 0; i < count; i += 1) {
      const entry = entriesStart + i * 12;
      const tag = view.getUint16(entry, le);
      const type = view.getUint16(entry + 2, le);
      const valCount = view.getUint32(entry + 4, le);

      const getString = () => {
        if (type !== 2 || valCount <= 0) return undefined;
        const valOffset = valCount <= 4 ? entry + 8 : view.getUint32(entry + 8, le);
        return readAscii(view, valOffset, valCount);
      };
      const getRational = () => {
        if ((type !== 5 && type !== 10) || valCount < 1) return null;
        return readRational(view.getUint32(entry + 8, le));
      };

      if (!isSubIfd) {
        if (tag === 0x010f) info.make = getString();
        else if (tag === 0x0110) info.model = getString();
        else if (tag === 0x0112) info.orientation = readShortOrLong(entry, type, valCount);
        else if (tag === 0x0132 && !info.dateTime) info.dateTime = getString();
        else if (tag === 0x8769) exifSubIfdOffset = view.getUint32(entry + 8, le);
      } else {
        if (tag === 0x9003) info.dateTime = getString() ?? info.dateTime;
        else if (tag === 0x8827) info.iso = readShortOrLong(entry, type, valCount);
        else if (tag === 0x829a) {
          const rat = getRational();
          if (rat) info.exposureTime = formatExposure(rat[0], rat[1]);
        } else if (tag === 0x829d) {
          const rat = getRational();
          if (rat) info.aperture = `f/${Number((rat[0] / rat[1]).toFixed(1))}`;
        } else if (tag === 0x920a) {
          const rat = getRational();
          if (rat) info.focalLength = `${Number((rat[0] / rat[1]).toFixed(1))} mm`;
        }
      }
    }
  };

  walkIfd(ifd0Offset, false);
  if (exifSubIfdOffset !== null) walkIfd(exifSubIfdOffset, true);

  return Object.values(info).some((v) => v !== undefined) ? info : null;
}

