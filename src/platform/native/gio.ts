/** What `gio` says about files' `metadata::*` attributes, emblems included. */
import { Signal } from "@domicile-desktop/sdk/system";
import { classifyGioPrompt, gvfsFusePath, isServerRoot, loginFields, type GioPrompt, type GvfsCredentials } from "@/core/files/gvfs-locations";
import type { Piloti } from "@/platform/shared/piloti";

/** Parses `gio info -a metadata::*` stdout lines into a key/value map. */
export function parseGioMetadataInfo(stdout: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of stdout.split(/\r?\n/)) {
    const match = /^\s*(metadata::[A-Za-z0-9_.:-]+)\s*:\s*(.*)$/.exec(rawLine);
    if (!match) continue;
    const val = match[2].trim();
    if (val) out[match[1]] = val;
  }
  return out;
}

/** Parses `gio list -a metadata::emblems` lines: `name<TAB>size<TAB>(type)<TAB>metadata::emblems=[a, b]`. */
export function parseGioListEmblems(stdout: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of stdout.split("\n")) {
    const cols = line.split("\t");
    const attr = cols.find((c) => c.startsWith("metadata::emblems="));
    if (cols.length < 2 || !attr) continue;
    const names = attr
      .slice("metadata::emblems=".length)
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length > 0) out[cols[0]!] = names;
  }
  return out;
}

/** `gio` with its messages in English: its questions and `local path:` are read as text. */
const GIO = ["env", "LC_ALL=C.UTF-8", "LANGUAGE=C", "gio"];

/** One entry of `computer://`, or of a remote folder: a volume, a mount, a server, a share. */
export interface GioComputerEntry {
  /** The entry's file name in the listing (`sr0.drive`), what `gio mount computer:///<id>` takes. */
  id: string;
  name: string;
  /** The folder it opens: its mount point, `null` while it is not mounted. */
  path: string | null;
  /** Its `standard::target-uri`, whatever the scheme (`smb://server/`). */
  uri: string | null;
  /** `/dev/sr0` for a disc or a disk, to mount it with `gio mount -d`. */
  device: string | null;
}

/**
 * The `key=value` attributes of a `gio list -a` line. They are separated by
 * spaces (a value may hold some), so a key is told by its `ns::name=` shape.
 */
export function parseGioAttributes(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const keys = [...text.matchAll(/(?:^|\s)([A-Za-z][\w-]*::[\w.-]+)=/g)];
  keys.forEach((match, index) => {
    const start = match.index + match[0].length;
    const end = keys[index + 1]?.index ?? text.length;
    out[match[1]!] = text.slice(start, end).trim();
  });
  return out;
}

/**
 * Parses `gio list -a standard::display-name,standard::target-uri,… <uri>` lines:
 * `name<TAB>size<TAB>(type)<TAB>key=value key=value`.
 */
export function parseGioComputerList(stdout: string): GioComputerEntry[] {
  const out: GioComputerEntry[] = [];
  for (const line of stdout.split("\n")) {
    const cols = line.split("\t");
    if (cols.length < 2 || !cols[0]) continue;
    const attrs = parseGioAttributes(cols.slice(1).join(" "));
    const target = attrs["standard::target-uri"];
    const path = target?.startsWith("file://") ? safeDecode(target.slice("file://".length)) : null;
    out.push({
      id: cols[0],
      name: attrs["standard::display-name"] || cols[0].replace(/\.[a-z]+$/, ""),
      path,
      uri: target ?? null,
      device: attrs["mountable::unix-device-file"] || null,
    });
  }
  return out;
}

const safeDecode = (s: string): string => {
  try {
    return decodeURIComponent(s).replace(/\/+$/, "") || "/";
  } catch {
    return s;
  }
};

const listLocations = async (processes: Processes, uri: string) => {
  const out = await run(processes, [
    ...GIO, "list", "-a", "standard::display-name,standard::target-uri,mountable::unix-device-file", "--", uri,
  ]);
  return out === null ? null : parseGioComputerList(out);
};

/** What `computer://` lists, or `null` when gvfs isn't there. */
export const listComputer = (processes: Processes) => listLocations(processes, "computer://");

/** What `network://` lists (the servers and shares gvfs found), or `null` when gvfs isn't there. */
export const listNetwork = (processes: Processes) => listLocations(processes, "network://");

/**
 * What a remote location lists (the shares of an smb server), each with the
 * address that opens it; `null` when it can't be listed.
 */
export async function listGioLocation(processes: Processes, uri: string): Promise<GioComputerEntry[] | null> {
  const listed = await listLocations(processes, uri);
  const base = uri.replace(/\/*$/, "/");
  // Hidden shares (`print$`, `IPC$`) end in `$`: they aren't for browsing.
  return listed?.filter((e) => !/^smb:/i.test(uri) || !e.id.endsWith("$")).map((e) => ({ ...e, uri: e.uri ?? `${base}${encodeURIComponent(e.id)}` })) ?? null;
}

/**
 * Mounts an entry of `computer://` (a disc, a disk) and returns its mount point,
 * `null` if it can't be. A drive is mounted by its device: its `computer:///` address
 * answers "already mounted" and mounts nothing.
 */
export async function mountGioComputerEntry(
  processes: Processes,
  id: string,
): Promise<{ path: string } | { error: string }> {
  const entry = (await listComputer(processes))?.find((e) => e.id === id);
  const argv = [...GIO, "mount", ...(entry?.device ? ["-d", entry.device] : ["--", `computer:///${id}`])];
  const res = await processes.run(argv).catch(() => null);
  const ran = res?.match({ Ok: (r) => r, Err: () => null }) ?? null;
  const again = (await listComputer(processes))?.find((e) =>
    entry?.device ? e.device === entry.device && e.path : e.id === id && e.path,
  );
  if (again?.path) return { path: again.path };
  const why = (ran?.stderr ?? "").trim().split("\n").pop() ?? "";
  return { error: why || "gio could not mount it" };
}

/** The `local path:` line of `gio info`: where gvfs-fuse shows a mounted location. */
export function parseGioLocalPath(stdout: string): string | null {
  return /^local path:\s*(.+)$/m.exec(stdout)?.[1]?.trim() ?? null;
}

export type GioMountResult =
  | { status: "mounted"; path: string }
  /** A server without a folder of its own (an smb server lists its shares). */
  | { status: "listing" }
  /** The server wants a login: the fields to ask for; `rejected` when what was given did not do. */
  | { status: "auth"; fields: ("user" | "domain" | "password")[]; rejected?: boolean }
  | { status: "failed"; message: string };

/**
 * Mounts a location (`smb://server/`, `sftp://host/`) with `gio mount`, answering
 * its questions from `credentials`, and returns its folder under gvfs-fuse. A
 * question without an answer stops it with `auth`, and so does one asked twice
 * (a wrong password). No stdin on `run`, so this spawns.
 */
export async function mountGioUri(
  processes: Pick<Piloti["processes"], "run" | "spawn">,
  uri: string,
  credentials: GvfsCredentials = {},
): Promise<GioMountResult> {
  const argv = [...GIO, "mount", ...(credentials.anonymous ? ["-a"] : []), "--", uri];
  const spawned = await processes.spawn(argv, { stdin: true }).catch(() => null);
  const proc = spawned?.match({ Ok: (p) => p, Err: () => null }) ?? null;
  if (!proc) return { status: "failed", message: "gio is not available" };

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let output = "";
  let seen = 0;
  let needs: GioMountResult | null = null;
  const answered = new Set<GioPrompt>();
  const answer = (prompt: GioPrompt): string | undefined =>
    prompt === "user" ? credentials.user
      : prompt === "domain" ? (credentials.domain ?? "")
      : prompt === "anonymous" ? (credentials.anonymous ? "y" : "n")
      : credentials.password;
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
      if (done) return;
      output += decoder.decode(value, { stream: true });
      const tail = output.slice(seen);
      const prompt = classifyGioPrompt(tail.slice(tail.lastIndexOf("\n") + 1));
      if (!prompt) continue;
      seen = output.length;
      const reply = answer(prompt);
      const again = answered.has(prompt);
      if (reply === undefined || again) {
        // No answer: end its input. A guest share mounts anyway; one that wants a login stops.
        needs ??= { status: "auth", fields: loginFields(uri, prompt), ...(again ? { rejected: true } : {}) };
        proc.closeStdin();
        continue;
      }
      answered.add(prompt);
      proc.write(encoder.encode(`${reply}\n`));
    }
  };
  const timer = setTimeout(() => proc.kill(Signal.Kill), 60_000);
  await Promise.all([pump(proc.stdout), pump(proc.stderr)]);
  const exited = await proc.exited;
  clearTimeout(timer);
  const code = exited.match({ Ok: (e) => e.code ?? 1, Err: () => 1 });
  const failure = output.trim().split("\n").pop() ?? "";
  if (needs && code !== 0) return needs;
  // A non-zero exit may be "already mounted", which is fine: the mount decides, not the text.
  const infoRun = await processes.run([...GIO, "info", "--", uri]).catch(() => null);
  const info = infoRun?.match({ Ok: (r) => r, Err: () => null }) ?? null;
  const fromInfo = info?.code === 0 ? parseGioLocalPath(info.stdout) : null;
  if (fromInfo) return { status: "mounted", path: fromInfo };
  // `gio info` shows no local path when gvfs-fuse is not mounted on the session yet: look in its folder.
  const uid = ((await run(processes, ["id", "-u"])) ?? "").trim();
  const dir = `/run/user/${uid}/gvfs`;
  const listing = uid ? await run(processes, ["ls", "-1", "--", dir]) : null;
  const found = listing ? gvfsFusePath(listing.split("\n").filter(Boolean), uri, dir) : null;
  if (found) return { status: "mounted", path: found };
  // A server with shares has no folder: if it lists, it is mounted (also when gio says "already mounted").
  if (isServerRoot(uri) && (code === 0 || (await run(processes, [...GIO, "list", "--", uri])) !== null)) {
    return { status: "listing" };
  }
  if (code !== 0 && failure) return { status: "failed", message: failure };
  const why = (info?.stderr ?? "").trim().split("\n").pop() || (listing === null ? `${dir} is not readable` : `not in ${dir}`);
  return { status: "failed", message: `Mounted, but no gvfs-fuse folder (${why})` };
}

/** Parses the `metadata::emblems: [a, b]` line of `gio info`. */
export function parseGioInfoEmblems(stdout: string): string[] {
  const m = /metadata::emblems:\s*\[(.*)\]/.exec(stdout);
  return m ? m[1]!.split(",").map((n) => n.trim()).filter(Boolean) : [];
}

type Processes = Pick<Piloti["processes"], "run">;

const run = async (processes: Processes, argv: string[]): Promise<string | null> => {
  const res = await processes.run(argv).catch(() => null);
  return res?.match({ Ok: (r) => (r.code === 0 ? r.stdout : null), Err: () => null }) ?? null;
};

/** `metadata::emblems` of every entry in a folder that has some, or `null` if unknown. */
export async function listEmblems(processes: Processes, dir: string): Promise<Record<string, string[]> | null> {
  const out = await run(processes, ["gio", "list", "-a", "metadata::emblems", "--", dir]);
  return out === null ? null : parseGioListEmblems(out);
}

/** Sets a file's emblems, keeping names not in `managed`; none removes the attribute. */
export async function setEmblems(
  processes: Processes,
  path: string,
  names: string[],
  managed: readonly string[],
): Promise<void> {
  const info = await run(processes, ["gio", "info", "-a", "metadata::emblems", "--", path]);
  const merged = [...parseGioInfoEmblems(info ?? "").filter((n) => !managed.includes(n)), ...names];
  await run(
    processes,
    merged.length === 0
      ? ["gio", "set", "-t", "unset", "--", path, "metadata::emblems"]
      : ["gio", "set", "-t", "stringv", "--", path, "metadata::emblems", ...merged],
  );
}

/** `metadata::annotation` of entries in `dir` that have one, or `null` if unknown. */
export async function listAnnotations(
  processes: Processes,
  dir: string,
): Promise<Record<string, string> | null> {
  const out = await run(processes, ["gio", "list", "-a", "metadata::annotation", "--", dir]);
  if (out === null) return null;
  const result: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const cols = line.split("\t");
    const name = cols[0]?.trim();
    if (!name) continue;
    const attr = cols.find((c) => c.startsWith("metadata::annotation="));
    if (attr) {
      const val = attr.slice("metadata::annotation=".length).trim();
      if (val) result[name] = val;
    }
  }
  return result;
}

/** Sets or clears `metadata::annotation` on `path`. */
export async function setAnnotation(
  processes: Processes,
  path: string,
  note: string,
): Promise<void> {
  const trimmed = note.trim();
  await run(
    processes,
    trimmed
      ? ["gio", "set", "--", path, "metadata::annotation", trimmed]
      : ["gio", "set", "-t", "unset", "--", path, "metadata::annotation"],
  );
}
