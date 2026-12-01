/** What `gio` says about files' `metadata::*` attributes, emblems included. */
import { Signal } from "@domicile-desktop/sdk/system";
import { classifyGioPrompt, gvfsFusePath, loginFields, type GioPrompt, type GvfsCredentials } from "@/core/files/gvfs-locations";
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

/** One entry of `computer://`: a volume, a mount or the root file system. */
export interface GioComputerEntry {
  /** The entry's file name in the listing (`sr0.drive`), what `gio mount computer:///<id>` takes. */
  id: string;
  name: string;
  /** The folder it opens: its mount point, `null` while it is not mounted. */
  path: string | null;
  /** Its `standard::target-uri`, whatever the scheme (`smb://server/`). */
  uri: string | null;
}

/**
 * Parses `gio list -a standard::display-name,standard::target-uri computer://`
 * lines: `name<TAB>size<TAB>(type)<TAB>key=value<TAB>key=value`.
 */
export function parseGioComputerList(stdout: string): GioComputerEntry[] {
  const out: GioComputerEntry[] = [];
  for (const line of stdout.split("\n")) {
    const cols = line.split("\t");
    if (cols.length < 2 || !cols[0]) continue;
    const attr = (key: string) => cols.find((c) => c.startsWith(`${key}=`))?.slice(key.length + 1);
    const target = attr("standard::target-uri");
    const path = target?.startsWith("file://") ? safeDecode(target.slice("file://".length)) : null;
    out.push({ id: cols[0], name: attr("standard::display-name") || cols[0].replace(/\.[a-z]+$/, ""), path, uri: target ?? null });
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
    "gio", "list", "-a", "standard::display-name,standard::target-uri", "--", uri,
  ]);
  return out === null ? null : parseGioComputerList(out);
};

/** What `computer://` lists, or `null` when gvfs isn't there. */
export const listComputer = (processes: Processes) => listLocations(processes, "computer://");

/** What `network://` lists (the servers and shares gvfs found), or `null` when gvfs isn't there. */
export const listNetwork = (processes: Processes) => listLocations(processes, "network://");

/** Mounts an entry of `computer://` (a disc, a disk) and returns its mount point, `null` if it can't be. */
export async function mountGioComputerEntry(processes: Processes, id: string): Promise<string | null> {
  const uri = `computer:///${id}`;
  await run(processes, ["gio", "mount", "--", uri]);
  const info = await run(processes, ["gio", "info", "-a", "standard::target-uri", "--", uri]);
  const target = /standard::target-uri:\s*file:\/\/(\S+)/.exec(info ?? "")?.[1];
  return target ? safeDecode(target) : null;
}

/** The `local path:` line of `gio info`: where gvfs-fuse shows a mounted location. */
export function parseGioLocalPath(stdout: string): string | null {
  return /^local path:\s*(.+)$/m.exec(stdout)?.[1]?.trim() ?? null;
}

export type GioMountResult =
  | { status: "mounted"; path: string }
  /** The server wants a login: the fields to ask for. */
  | { status: "auth"; fields: ("user" | "domain" | "password")[] }
  | { status: "failed"; message: string };

/**
 * Mounts a location (`smb://server/`, `sftp://host/`) with `gio mount`, answering
 * its questions from `credentials`, and returns its folder under gvfs-fuse. A
 * question without an answer stops it with `auth`. No stdin on `run`, so this spawns.
 */
export async function mountGioUri(
  processes: Pick<Piloti["processes"], "run" | "spawn">,
  uri: string,
  credentials: GvfsCredentials = {},
): Promise<GioMountResult> {
  const spawned = await processes.spawn(["gio", "mount", "--", uri], { stdin: true }).catch(() => null);
  const proc = spawned?.match({ Ok: (p) => p, Err: () => null }) ?? null;
  if (!proc) return { status: "failed", message: "gio is not available" };

  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let output = "";
  let seen = 0;
  let needs: GioMountResult | null = null;
  const answer = (prompt: GioPrompt): string | undefined =>
    prompt === "user" ? (credentials.user ?? "")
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
      if (reply === undefined) {
        needs = { status: "auth", fields: loginFields(uri, prompt) };
        proc.kill(Signal.Term);
        return;
      }
      proc.write(encoder.encode(`${reply}\n`));
    }
  };
  const timer = setTimeout(() => proc.kill(Signal.Kill), 60_000);
  await Promise.all([pump(proc.stdout), pump(proc.stderr)]);
  const exited = await proc.exited;
  clearTimeout(timer);
  if (needs) return needs;
  const code = exited.match({ Ok: (e) => e.code ?? 1, Err: () => 1 });
  // Mounted before: gio says so and exits with an error that is not one.
  if (code !== 0 && !/already mounted/i.test(output)) {
    const last = output.trim().split("\n").pop() ?? "";
    return { status: "failed", message: last };
  }
  const infoRun = await processes.run(["gio", "info", "--", uri]).catch(() => null);
  const info = infoRun?.match({ Ok: (r) => r, Err: () => null }) ?? null;
  const fromInfo = info?.code === 0 ? parseGioLocalPath(info.stdout) : null;
  if (fromInfo) return { status: "mounted", path: fromInfo };
  // `gio info` shows no local path when gvfs-fuse is not mounted on the session yet: look in its folder.
  const uid = ((await run(processes, ["id", "-u"])) ?? "").trim();
  const dir = `/run/user/${uid}/gvfs`;
  const listing = uid ? await run(processes, ["ls", "-1", "--", dir]) : null;
  const found = listing ? gvfsFusePath(listing.split("\n").filter(Boolean), uri, dir) : null;
  if (found) return { status: "mounted", path: found };
  const why = (info?.stderr ?? "").trim().split("\n").pop() || (listing === null ? `${dir} is not readable` : "not in " + dir);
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
