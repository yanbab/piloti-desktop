/**
 * Remote locations GVfs opens: what a typed address means, and what `gio mount`
 * asks for when a server wants a login.
 */

/** Addresses that are not for gvfs: the Browser or a path takes them. */
const WEB_SCHEMES = ["http", "https", "file", "about", "data", "javascript", "blob", "view-source", "piloti", "apps"];

export interface GvfsCredentials {
  user?: string;
  domain?: string;
  password?: string;
}

/** What `gio mount` asked for. */
export type GioPrompt = "user" | "domain" | "password" | "anonymous";

/**
 * The location to mount for typed text such as `smb://nas/share` or
 * `sftp://me@host/`, `null` for anything else. `ssh://` is `sftp://`.
 */
export function mountableLocation(raw: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):\/\/(\S+)$/i.exec(raw.trim());
  if (!match) return null;
  const scheme = match[1]!.toLowerCase();
  // Another scheme is tried too: gvfs knows more than this list (`mtp`, `afp`, `gphoto2`…),
  // and a failure is reported. Web addresses open in the Browser.
  if (WEB_SCHEMES.includes(scheme)) return null;
  return `${scheme === "ssh" ? "sftp" : scheme}://${match[2]}`;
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
