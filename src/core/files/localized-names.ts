/**
 * macOS localized folders. `Documents.localized/` shows as "Documents", and
 * its `.localized/<lang>.strings` files hold the name per language
 * (`"Documents" = "Documentos";`), as an old-style text plist (UTF-8 or
 * UTF-16), an XML plist or a binary plist. A plain `.localized` file inside
 * a folder (`~/Desktop/.localized`) only marks it as one the system names.
 */

export const LOCALIZED_SUFFIX = ".localized";

/** A folder named `Something.localized`. */
export function isLocalizedFolderName(name: string): boolean {
  return name.length > LOCALIZED_SUFFIX.length && name.endsWith(LOCALIZED_SUFFIX);
}

/** The folder name without its suffix: what macOS shows when no translation exists. */
export function localizedFallbackName(name: string): string {
  return isLocalizedFolderName(name) ? name.slice(0, -LOCALIZED_SUFFIX.length) : name;
}

/** `.strings` files to try, best first: `fr_CA`, `fr`, then `en`. */
export function localizedStringsFiles(locale: string): string[] {
  const clean = locale.split(".")[0]!.replace(/-/g, "_");
  const [lang = "", region = ""] = clean.split("_");
  const names = new Set<string>();
  if (lang && region) names.add(`${lang}_${region}`);
  if (lang) names.add(lang);
  names.add("en");
  return [...names].map((n) => `${n}.strings`);
}

type Dict = Record<string, string>;

/** Decodes bytes as UTF-16 when a byte order mark says so, else UTF-8. */
export function decodeStringsBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  const text = new TextDecoder("utf-8").decode(bytes);
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\", "'": "'" };

/** Old-style text plist: `"key" = "value";` (quotes optional for plain words, comments allowed). */
export function parseStringsText(text: string): Dict {
  const out: Dict = {};
  let i = 0;
  const skip = () => {
    for (;;) {
      while (i < text.length && /\s/.test(text[i]!)) i++;
      if (text.startsWith("//", i)) {
        while (i < text.length && text[i] !== "\n") i++;
      } else if (text.startsWith("/*", i)) {
        const end = text.indexOf("*/", i + 2);
        i = end < 0 ? text.length : end + 2;
      } else return;
    }
  };
  const token = (): string | null => {
    skip();
    const c = text[i];
    if (c === undefined) return null;
    if (c === '"') {
      let s = "";
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === "\\" && i + 1 < text.length) {
          const n = text[i + 1]!;
          if (n === "U" || n === "u") {
            const hex = text.slice(i + 2, i + 6);
            s += /^[0-9a-f]{4}$/i.test(hex) ? String.fromCharCode(parseInt(hex, 16)) : n;
            i += /^[0-9a-f]{4}$/i.test(hex) ? 6 : 2;
            continue;
          }
          s += ESCAPES[n] ?? n;
          i += 2;
        } else s += text[i++];
      }
      i++;
      return s;
    }
    const start = i;
    while (i < text.length && /[^\s=;{}]/.test(text[i]!)) i++;
    if (i === start) {
      i++;
      return "";
    }
    return text.slice(start, i);
  };
  skip();
  if (text[i] === "{") i++; // a whole plist dictionary
  while (i < text.length) {
    const key = token();
    if (key === null) break;
    skip();
    if (text[i] === "}") break;
    if (text[i] !== "=") {
      if (text[i] === ";") i++;
      continue;
    }
    i++;
    const value = token();
    skip();
    if (text[i] === ";") i++;
    if (value !== null) out[key] = value;
  }
  return out;
}

const XML_ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return XML_ENTITIES[e] ?? m;
    });

/** XML plist: `<dict><key>a</key><string>b</string></dict>` (string values only). */
export function parseXmlPlist(text: string): Dict {
  const out: Dict = {};
  const re = /<key>([\s\S]*?)<\/key>\s*(?:<string>([\s\S]*?)<\/string>|<string\s*\/>)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out[unescapeXml(m[1]!)] = unescapeXml(m[2] ?? "");
  return out;
}

/** Binary plist (`bplist00`): the first dictionary's string entries. */
export function parseBinaryPlist(bytes: Uint8Array): Dict {
  const out: Dict = {};
  if (bytes.length < 40 || new TextDecoder().decode(bytes.subarray(0, 6)) !== "bplist") return out;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const t = bytes.length - 32;
  const offSize = view.getUint8(t + 6);
  const refSize = view.getUint8(t + 7);
  const count = Number(view.getBigUint64(t + 8));
  const top = Number(view.getBigUint64(t + 16));
  const tableAt = Number(view.getBigUint64(t + 24));
  const uint = (at: number, size: number) => {
    let n = 0;
    for (let k = 0; k < size; k++) n = n * 256 + view.getUint8(at + k);
    return n;
  };
  const offsetOf = (index: number) => uint(tableAt + index * offSize, offSize);
  /** The size nibble, or the integer object that follows when it is 0xF. */
  const lengthAt = (at: number): { length: number; next: number } => {
    const low = view.getUint8(at) & 0x0f;
    if (low !== 0x0f) return { length: low, next: at + 1 };
    const size = 1 << (view.getUint8(at + 1) & 0x0f);
    return { length: uint(at + 2, size), next: at + 2 + size };
  };
  const stringOf = (index: number): string | null => {
    if (index >= count) return null;
    const at = offsetOf(index);
    const type = view.getUint8(at) >> 4;
    if (type !== 0x5 && type !== 0x6) return null;
    const { length, next } = lengthAt(at);
    if (type === 0x5) return new TextDecoder("latin1").decode(bytes.subarray(next, next + length));
    return new TextDecoder("utf-16be").decode(bytes.subarray(next, next + length * 2));
  };
  if (top >= count) return out;
  const dictAt = offsetOf(top);
  if (view.getUint8(dictAt) >> 4 !== 0xd) return out;
  const { length, next } = lengthAt(dictAt);
  for (let n = 0; n < length; n++) {
    const key = stringOf(uint(next + n * refSize, refSize));
    const value = stringOf(uint(next + (length + n) * refSize, refSize));
    if (key !== null && value !== null) out[key] = value;
  }
  return out;
}

/** Any of the three formats, by what the bytes look like. */
export function parseLocalizedStrings(bytes: Uint8Array): Dict {
  if (bytes[0] === 0x62 && bytes[1] === 0x70 && bytes[2] === 0x6c) return parseBinaryPlist(bytes);
  const text = decodeStringsBytes(bytes);
  return /^\s*(<\?xml|<!DOCTYPE|<plist)/.test(text) ? parseXmlPlist(text) : parseStringsText(text);
}

/**
 * What a folder shows as its name: the entry of its `.strings` file for the
 * folder's own name (`Documents`), else the first entry, else the name without
 * `.localized`.
 */
export function localizedFolderTitle(folderName: string, strings: Dict | null): string {
  const base = localizedFallbackName(folderName);
  if (!strings) return base;
  const own = strings[base] ?? strings[folderName];
  if (own) return own;
  const first = Object.values(strings)[0];
  return first || base;
}

/** Looks the title up through the `.strings` files in preference order. `read` returns the file's bytes or null. */
export async function readLocalizedTitle(
  folderPath: string,
  folderName: string,
  locale: string,
  read: (path: string) => Promise<Uint8Array | null>,
): Promise<string> {
  for (const file of localizedStringsFiles(locale)) {
    const bytes = await read(`${folderPath}/${LOCALIZED_SUFFIX}/${file}`).catch(() => null);
    if (!bytes) continue;
    const strings = parseLocalizedStrings(bytes);
    if (Object.keys(strings).length > 0) return localizedFolderTitle(folderName, strings);
  }
  return localizedFallbackName(folderName);
}
