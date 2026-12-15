/** Reads what dpkg and apt print (asked with `LC_ALL=C.UTF-8`). */
import type { PackageChange, PackageEntry, PackageUpdate } from "@/core/ports/package-source";
import { appIdKey } from "@/core/packages/match";

/** The desktop runs on these: removing one ends the session for good. */
export const DESKTOP_PACKAGES: ReadonlySet<string> = new Set(["piloti-desktop", "domicile"]);

export const PACKAGE_NAME_RE = /^[a-z0-9][a-z0-9+.-]*[a-z0-9+](:[a-z0-9-]+)?$/;

/** `libc6:amd64` → `libc6`. */
export const withoutArch = (name: string): string => name.split(":")[0]!;

/** Sections that hold applications more than anything else. */
const APP_SECTIONS = new Set(["games", "graphics", "sound", "video", "web", "editors", "gnome", "kde", "xfce", "mail", "education", "science", "math", "electronics", "hamradio"]);
const NOT_APP_NAME_RE =
  /^(lib|gir1\.2-|python3?-|fonts-|golang-|node-|ruby-|r-cran-|task-)|-(data|common|doc|docs|dev|dbg|dbgsym|plugins?|themes?|bin|core|utils|l10n|i18n)$|-(doc|help|l10n|i18n|locale|lang|plugins?)-/;

/** Whether an available package is an application: by its debtags, else by its section and name. */
export function looksLikeApp(name: string, section: string | undefined, tags: readonly string[]): boolean {
  if (tags.some((t) => /^role::(app-data|shared-lib|plugin|documentation|data|devel-lib)$/.test(t))) return false;
  if (NOT_APP_NAME_RE.test(name)) return false;
  if (tags.includes("role::program")) {
    return tags.some((t) => t === "x11::application" || t === "interface::graphical");
  }
  return APP_SECTIONS.has((section ?? "").split("/").pop() ?? "");
}

/** `-W -f` format for `parseDpkgList`. */
export const DPKG_LIST_FORMAT =
  "${binary:Package}\\t${Version}\\t${Essential}\\t${db:Status-Abbrev}\\t${binary:Summary}\\n";

export function parseDpkgList(stdout: string, source: string): PackageEntry[] {
  const entries: PackageEntry[] = [];
  for (const line of stdout.split("\n")) {
    const [id, version, essential, status, ...summary] = line.split("\t");
    // The second letter is the present state: only `i` is there for real.
    if (!id || !status || status[1] !== "i") continue;
    const bare = withoutArch(id);
    const protection =
      essential === "yes" ? "essential" : DESKTOP_PACKAGES.has(bare) ? "desktop" : undefined;
    entries.push({
      source,
      id,
      name: bare,
      version: version || undefined,
      summary: summary.join("\t").trim() || undefined,
      installed: true,
      kind: "other",
      ...(protection ? { protection } : {}),
    });
  }
  return entries;
}

/** `dpkg -S '/usr/share/applications/*.desktop'`: the package of each file. */
export function parseDpkgOwners(stdout: string): Map<string, string> {
  const owners = new Map<string, string>();
  for (const line of stdout.split("\n")) {
    if (/^(local )?diversion\b/.test(line)) continue;
    const at = line.indexOf(": /");
    if (at <= 0) continue;
    for (const name of line.slice(0, at).split(",")) owners.set(line.slice(at + 2).trim(), withoutArch(name.trim()));
  }
  return owners;
}

export interface DesktopApp {
  path: string;
  name: string;
  icon?: string;
}

/** `grep -H` of the desktop entries' keys: those a menu shows, named in `locale`. */
export function parseDesktopKeys(stdout: string, locale: string): DesktopApp[] {
  const files = new Map<string, { inMain: boolean; keys: Map<string, string> }>();
  for (const line of stdout.split("\n")) {
    const at = line.indexOf(".desktop:");
    if (at < 0) continue;
    const path = line.slice(0, at + 8);
    const text = line.slice(at + 9);
    let file = files.get(path);
    if (!file) files.set(path, (file = { inMain: false, keys: new Map() }));
    if (text.startsWith("[")) {
      file.inMain = text.trim() === "[Desktop Entry]";
      continue;
    }
    const eq = text.indexOf("=");
    // Actions have names of their own.
    if (!file.inMain || eq <= 0) continue;
    file.keys.set(text.slice(0, eq).trim(), text.slice(eq + 1).trim());
  }
  const apps: DesktopApp[] = [];
  for (const [path, { keys }] of files) {
    if (keys.get("Type") !== "Application") continue;
    if (keys.get("NoDisplay") === "true" || keys.get("Hidden") === "true") continue;
    const only = keys.get("OnlyShowIn");
    if (only && !only.split(";").includes("Piloti")) continue;
    const name = keys.get(`Name[${locale}]`) ?? keys.get("Name");
    if (name) apps.push({ path, name, icon: keys.get("Icon") || undefined });
  }
  return apps;
}

const desktopId = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.desktop$/, "");

/** Marks the packages that bring an application, with its name and icon. */
export function markInstalledApps(
  entries: readonly PackageEntry[],
  owners: ReadonlyMap<string, string>,
  apps: readonly DesktopApp[],
): PackageEntry[] {
  const byPackage = new Map<string, DesktopApp[]>();
  for (const app of apps) {
    const owner = owners.get(app.path);
    if (owner) byPackage.set(owner, [...(byPackage.get(owner) ?? []), app]);
  }
  return entries.map((entry) => {
    const own = byPackage.get(withoutArch(entry.id));
    if (!own) return entry;
    const main = own.find((app) => desktopId(app.path) === entry.name) ?? own[0]!;
    // One that brings several is not any of them: nothing to open by its name.
    const single = own.length === 1 || desktopId(main.path) === entry.name;
    return {
      ...entry,
      kind: "app",
      name: single ? main.name : entry.name,
      icon: main.icon,
      ...(single ? { launchId: desktopId(main.path) } : {}),
    };
  });
}

/** `apt-cache search`: `name - summary`. */
export function parseAptSearch(stdout: string): { id: string; summary: string }[] {
  const hits: { id: string; summary: string }[] = [];
  for (const line of stdout.split("\n")) {
    const at = line.indexOf(" - ");
    if (at > 0) hits.push({ id: line.slice(0, at), summary: line.slice(at + 3).trim() });
  }
  return hits;
}

/** Best first: the name itself, names that start with the words, names that hold them, the rest. */
export function rankHits<T extends { id: string }>(hits: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  const score = (id: string) => (id === q ? 0 : id.startsWith(q) ? 1 : id.includes(q) ? 2 : 3);
  return [...hits].sort((a, b) => score(a.id) - score(b.id) || a.id.length - b.id.length || a.id.localeCompare(b.id));
}

/** `apt-cache show`: one record per package, keys as written. Continuation lines keep their breaks. */
export function parseControl(stdout: string): Map<string, string>[] {
  const records: Map<string, string>[] = [];
  for (const block of stdout.split(/\n\s*\n/)) {
    const record = new Map<string, string>();
    let key = "";
    for (const line of block.split("\n")) {
      if (/^\s/.test(line)) {
        if (key) record.set(key, `${record.get(key)}\n${line.slice(1)}`);
        continue;
      }
      const at = line.indexOf(":");
      if (at <= 0) continue;
      key = line.slice(0, at);
      record.set(key, line.slice(at + 1).trim());
    }
    if (record.has("Package")) records.push(record);
  }
  return records;
}

/** `Description-fr`, `Description-en` or `Description`: its summary and its paragraphs. */
export function controlDescription(record: ReadonlyMap<string, string>): { summary?: string; text?: string } {
  const key = [...record.keys()].find((k) => /^Description(-(?!md5)[\w-]+)?$/.test(k));
  const [summary, ...rest] = (key ? record.get(key)! : "").split("\n");
  const text = rest
    .map((line) => (line.trim() === "." ? "\n" : /^\s/.test(line) ? `\n${line}` : `${line} `))
    .join("")
    .replace(/ +\n/g, "\n")
    .trim();
  return { summary: summary || undefined, text: text || undefined };
}

export const controlTags = (record: ReadonlyMap<string, string>): string[] =>
  (record.get("Tag") ?? "").split(/[,\n]/).map((t) => t.trim()).filter(Boolean);

/** Bytes as apt writes them: decimal units. */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  const units = ["kB", "MB", "GB"];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1000;
    unit += 1;
  } while (value >= 1000 && unit < units.length - 1);
  return `${value >= 100 ? Math.round(value) : Math.round(value * 10) / 10} ${units[unit]}`;
}

/** `apt-get -s …`: its `Inst` and `Remv` lines, and the essential packages it warns about. */
export function parseAptSimulation(stdout: string): { changes: PackageChange[]; essential: string[] } {
  const changes = new Map<string, PackageChange>();
  const essential: string[] = [];
  let inEssential = false;
  for (const line of stdout.split("\n")) {
    if (/^WARNING: The following essential packages/.test(line)) {
      inEssential = true;
      continue;
    }
    if (inEssential) {
      if (/^\s/.test(line)) {
        // `  systemd-sysv (due to systemd)`
        essential.push(...line.replace(/\([^)]*\)/g, "").trim().split(/\s+/).filter(Boolean));
        continue;
      }
      if (!line.startsWith("This should NOT")) inEssential = false;
    }
    const inst = /^Inst (\S+)(?: \[([^\]]+)\])? \((\S+)/.exec(line);
    if (inst) {
      const [, name, from, to] = inst;
      changes.set(name!, { name: name!, change: from ? "upgrade" : "install", ...(from ? { from } : {}), to });
      continue;
    }
    const remv = /^(?:Remv|Purg) (\S+)(?: \[([^\]]+)\])?/.exec(line);
    if (remv) changes.set(remv[1]!, { name: remv[1]!, change: "remove", ...(remv[2] ? { from: remv[2] } : {}) });
  }
  return { changes: [...changes.values()], essential };
}

/** `--print-uris`: what there is to download, in bytes. */
export function parseAptUris(stdout: string): number {
  let total = 0;
  for (const line of stdout.split("\n")) {
    const match = /^'[^']+' \S+ (\d+)/.exec(line);
    if (match) total += Number(match[1]);
  }
  return total;
}

/** `apt list --upgradable`. */
export function parseAptUpgradable(stdout: string): PackageUpdate[] {
  const updates: PackageUpdate[] = [];
  for (const line of stdout.split("\n")) {
    const match = /^([^\s/]+)\/\S+\s+(\S+)\s+\S+(?:\s+\[upgradable from:\s*([^\]]+)\])?/.exec(line.trim());
    if (match) updates.push({ id: match[1]!, name: match[1]!, version: match[2], currentVersion: match[3]?.trim() });
  }
  return updates;
}

export type AptStatus =
  | { kind: "download"; percent: number; text: string }
  | { kind: "configure"; percent: number; text: string }
  | { kind: "error"; text: string };

/** A line of apt's status (`APT::Status-Fd`): `pmstatus:gimp:42.5:Unpacking gimp (amd64)`. */
export function parseAptStatus(line: string): AptStatus | null {
  const match = /^(dlstatus|pmstatus|pmerror|pmconffile|media-change):([^:]*):([^:]*):(.*)$/.exec(line.trim());
  if (!match) return null;
  const percent = Math.max(0, Math.min(100, Number(match[3]) || 0));
  const text = match[4]!.trim();
  if (match[1] === "dlstatus") return { kind: "download", percent, text };
  if (match[1] === "pmerror") return { kind: "error", text: match[2] ? `${match[2]}: ${text}` : text };
  return { kind: "configure", percent, text };
}

export type AptFailure = "locked" | "interrupted" | "offline" | "missing" | "broken" | "space" | null;

/** What went wrong, from apt's `E:` lines. */
export function aptFailure(output: string): AptFailure {
  if (/Could not get lock|Unable to acquire the dpkg frontend lock|is another process using it/i.test(output)) return "locked";
  if (/dpkg was interrupted/i.test(output)) return "interrupted";
  if (/Temporary failure resolving|Could not resolve|Could not connect|Network is unreachable/i.test(output)) return "offline";
  if (/Unable to locate package|has no installation candidate/i.test(output)) return "missing";
  if (/don't have enough free space|No space left/i.test(output)) return "space";
  if (/Unmet dependencies|held broken packages|unmet dependencies/i.test(output)) return "broken";
  return null;
}

export const aptErrorLine = (output: string): string | undefined =>
  output.split("\n").find((line) => line.startsWith("E: "))?.slice(3).trim();

/**
 * AppStream ids and the packages that bring them, from the `---`, `ID:` and
 * `Package:` lines of Debian's DEP-11 catalog. Keys are lower case and without
 * `.desktop`: Flathub says `org.videolan.VLC`, Debian `org.videolan.vlc`.
 */
export function parseDep11Ids(stdout: string): Map<string, string> {
  const ids = new Map<string, string>();
  let id: string | undefined;
  let pkg: string | undefined;
  const flush = () => {
    if (id && pkg && PACKAGE_NAME_RE.test(pkg)) {
      const key = appIdKey(id);
      if (!ids.has(key)) ids.set(key, pkg);
    }
    id = pkg = undefined;
  };
  for (const line of stdout.split("\n")) {
    if (line.startsWith("---")) flush();
    else if (line.startsWith("ID:")) id = line.slice(3).trim().replace(/^['"]|['"]$/g, "");
    else if (line.startsWith("Package:")) pkg = line.slice(8).trim();
  }
  flush();
  return ids;
}
