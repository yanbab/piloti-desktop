/**
 * Remote locations GVfs opens: what a typed address means, and what `gio mount`
 * asks for when a server wants a login.
 */

/** Addresses that are not for gvfs: the Browser or a path takes them. */
const WEB_SCHEMES = ["http", "https", "file", "about", "data", "javascript", "blob", "view-source", "piloti", "apps"];

/** Schemes that are Piloti's own or the web's: not for gvfs. */
const NOT_GVFS = ["apps", "piloti", "computer", "network", "file", "http", "https", "about", "data"];

/** True for a gvfs address (`smb://nas/`), which Folders lists or mounts rather than opens as a path. */
export function isRemoteLocation(path: string): boolean {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\/\S/i.exec(path)?.[1]?.toLowerCase();
  return scheme !== undefined && !NOT_GVFS.includes(scheme);
}

/** A server without a share (`smb://nas/`): it lists its shares, it has no folder of its own. */
export function isServerRoot(uri: string): boolean {
  return /^(smb|afp):\/\/[^/]+\/?$/i.test(uri);
}

export interface GvfsCredentials {
  user?: string;
  domain?: string;
  password?: string;
  /** Connect without a login (a guest share). */
  anonymous?: boolean;
}

/** What `gio mount` asked for. */
export type GioPrompt = "user" | "domain" | "password" | "anonymous";

/** Schemes gvfs is known for: typed loosely (`smb:`, `smb:nas`, `smb:/nas`) they still mean `smb://…`. */
const KNOWN_SCHEMES = ["smb", "sftp", "ssh", "ftp", "ftps", "dav", "davs", "nfs", "afp", "mtp", "gphoto2"];

/**
 * The location to mount for typed text such as `smb://nas/share` or
 * `sftp://me@host/`, `null` for anything else. `ssh://` is `sftp://`, and a
 * known scheme typed loosely is completed: `smb:` is `smb://`, `smb:nas` is `smb://nas`.
 */
export function mountableLocation(raw: string): string | null {
  const text = raw.trim();
  const strict = /^([a-z][a-z0-9+.-]*):\/\/(\S*)$/i.exec(text);
  const loose = strict ? null : /^([a-z][a-z0-9+.-]*):\/?(\S*)$/i.exec(text);
  const match = strict ?? loose;
  if (!match) return null;
  const scheme = match[1]!.toLowerCase();
  // Another scheme is tried too: gvfs knows more than this list (`afp`, `burn`…),
  // and a failure is reported. Web addresses open in the Browser.
  if (WEB_SCHEMES.includes(scheme)) return null;
  if (loose && !KNOWN_SCHEMES.includes(scheme)) return null;
  const rest = match[2]!;
  return `${scheme === "ssh" ? "sftp" : scheme}://${rest}`;
}

/** The pseudo locations Folders lists itself. */
export function gvfsListing(raw: string): "computer://" | "network://" | null {
  const text = raw.trim().toLowerCase().replace(/\/+$/, "");
  return text === "computer:" || text === "computer:/" || text === "computer"
    ? "computer://"
    : text === "network:" || text === "network"
      ? "network://"
      : null;
}

/** Reads the unfinished last line `gio mount` printed: the question it waits on. */
export function classifyGioPrompt(line: string): GioPrompt | null {
  const text = line.trim();
  if (/^anonymous\b.*\?/i.test(text)) return "anonymous";
  if (!/[:?]$/.test(text)) return null;
  if (/^(user(name)?|login)\b/i.test(text)) return "user";
  if (/^domain\b/i.test(text)) return "domain";
  if (/^(password|passphrase|enter passphrase|enter password)\b/i.test(text)) return "password";
  return null;
}

/** The fields a login dialog shows, given the first thing the server asked. */
export function loginFields(uri: string, first: GioPrompt): ("user" | "domain" | "password")[] {
  const fields: ("user" | "domain" | "password")[] = [];
  if (first === "user" || first === "anonymous") fields.push("user");
  if (/^smb:/i.test(uri)) fields.push("domain");
  fields.push("password");
  return fields;
}

/**
 * Where gvfs-fuse shows a mounted location, from the names in its folder
 * (`sftp:host=nas,user=me`, `smb-share:server=nas,share=docs`); `null` if none fits.
 * `dir` is `/run/user/<uid>/gvfs`.
 */
export function gvfsFusePath(names: readonly string[], uri: string, dir: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):\/\/(?:[^@/]*@)?([^/:]+)(?::\d+)?(\/.*)?$/i.exec(uri);
  if (!match) return null;
  const scheme = match[1]!.toLowerCase();
  const host = match[2]!.toLowerCase();
  const rest = (match[3] ?? "").replace(/\/+$/, "");
  const field = (name: string, key: string) =>
    new RegExp(`(?:^|[:,])${key}=([^,]*)`).exec(name)?.[1]?.toLowerCase();
  if (scheme === "smb") {
    const share = rest.split("/")[1]?.toLowerCase();
    const found = names.find(
      (n) => n.startsWith("smb-share:") && field(n, "server") === host && (!share || field(n, "share") === share),
    );
    if (!found) return null;
    return `${dir}/${found}${share ? rest.slice(share.length + 1) : ""}`;
  }
  const found = names.find((n) => n.startsWith(`${scheme}:`) && (field(n, "host") ?? field(n, "server")) === host);
  if (!found) return null;
  // A dav folder starts at its `prefix` (`/share`): the rest is what follows it.
  const prefixValue = /(?:^|[:,])prefix=([^,]*)/.exec(found)?.[1];
  const prefix = prefixValue ? decodeURIComponent(prefixValue).replace(/\/+$/, "") : "";
  const inside = prefix && rest.toLowerCase().startsWith(prefix.toLowerCase()) ? rest.slice(prefix.length) : rest;
  return `${dir}/${found}${inside}`;
}
