/**
 * Flatpak: the `flatpak` command line, for the user's own installation, with
 * Flathub's catalog (`flathub-catalog.ts`). `createFlatpakSource` at the end is
 * what App Market sees.
 */
import { Signal } from "@domicile-desktop/sdk/system";
import { formatBytes } from "@/core/packages/apt-parse";
import {
  fetchFlathubHomepage,
  fetchFlathubJson,
  getPopularFlathubApps,
  guessAppsByMimeType,
  hasFullFlathubCatalog,
  loadPopularFlathubHits,
  syncFlathubCatalog,
} from "@/core/packages/flathub-catalog";
import {
  SIMPLE_PLAN,
  type PackageEntry,
  type PackageHost,
  type PackageProgress,
  type PackageResult,
  type PackageRunOptions,
  type PackageRuntime,
  type PackageSource,
} from "@/core/ports/package-source";
import type { FlatpakAppEntry } from "@/core/system/flatpak-entry";
import {
  DEFAULT_FLATPAK_PERMISSIONS,
  type FlatpakPermissionsState,
} from "@/core/system/flatpak-permissions";
import { _ } from "@/core/util/i18n";
import { PTY_BRIDGE_PY } from "@/core/util/pty-bridge-script";
import { commandExists, runText } from "@/core/util/run-command";
import { createTerminalScreen } from "@/core/util/terminal-screen";

export interface FlatpakCapabilities {
  available: boolean;
  hasFlathub: boolean;
  hasUserFlathub: boolean;
}

/** The size programs draw their progress for. */
const PTY_COLS = 80;
// Tall enough for the table of an app and its runtimes: flatpak redraws only what fits.
const PTY_ROWS = 40;

/** Before a command whose words we read: in the user's language they don't match. */
const IN_ENGLISH = ["env", "LC_ALL=C.UTF-8"] as const;

const ANSI_ESCAPE_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const PROGRESS_GLYPHS_RE = /[=#>─━-]{3,}|[\u2580-\u259f]+/g;

/**
 * Cleans a raw terminal chunk/line from `flatpak` stdout/stderr by stripping
 * ANSI escape sequences and collapsing excess whitespace.
 */
export function cleanFlatpakOutputLine(raw: string): string {
  return raw.replace(ANSI_ESCAPE_RE, "").replace(/\s+/g, " ").trim();
}

/**
 * Extracts an explicit percentage (`0..100`) from a `flatpak` output line, or
 * returns `null` when no progress percentage is present (indeterminate).
 */
export function parseFlatpakProgressPercent(line: string): number | null {
  const match = line.match(/\b(\d{1,3})%/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  return value;
}

/**
 * Parses progress from a Flatpak output line: explicit `%` first, then
 * step ratios like `Installing 2/5…`, or `100` on completion lines.
 */
export function parseFlatpakProgress(line: string): number | null {
  const pct = parseFlatpakProgressPercent(line);
  const stepMatch = line.match(
    /\b(?:Installing|Updating|Uninstalling|Downloading|Fetching)\b[^0-9]*(\d+)\s*\/\s*(\d+)\b/i
  );
  if (stepMatch) {
    const step = Number(stepMatch[1]);
    const total = Number(stepMatch[2]);
    if (total > 0 && step >= 1 && step <= total) {
      // The percentage is this step's: the bar shows all of them.
      if (pct !== null) return Math.round(((step - 1 + pct / 100) / total) * 100);
      return Math.min(99, Math.max(1, Math.round(((step - 0.5) / total) * 100)));
    }
  }
  if (pct !== null) return pct;
  if (/\b(?:Installation|Update|Uninstall(?:ation)?)\s+complete\.?/i.test(line)) {
    return 100;
  }
  return null;
}

/** A row of the table of downloads, or its header: for the log, not the status. */
export const isFlatpakTableLine = (line: string): boolean =>
  /^(?:\d+\.\s|ID\s+Branch\b)/.test(cleanFlatpakOutputLine(line));

/**
 * Normalizes a Flatpak command line for single-line progress status display by
 * stripping ANSI codes and ASCII/Unicode bar blocks.
 */
export function formatFlatpakStatusMessage(line: string): string {
  return cleanFlatpakOutputLine(line)
    .replace(/\[?\s*[=#>─━█▓▒░-]{3,}\s*\]?/g, " ")
    .replace(PROGRESS_GLYPHS_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses tab-separated output from:
 * `flatpak list --app --columns=application,name,version,origin,installation`
 */
export function parseFlatpakListOutput(stdout: string): FlatpakAppEntry[] {
  const results: FlatpakAppEntry[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const [appId, name, version, origin, installation] = line
      .split("\t")
      .map((part) => part.trim());
    if (!appId || !name || appId === "Application ID") continue;
    results.push({
      appId,
      name,
      version: version || undefined,
      origin: origin || undefined,
      installation: installation || undefined,
      installed: true,
    });
  }
  return results;
}

/**
 * Parses tab-separated output from:
 * `flatpak search --columns=application,name,description,version,remotes <query>`
 */
export function parseFlatpakSearchOutput(
  stdout: string,
  installedIds?: ReadonlySet<string>
): FlatpakAppEntry[] {
  const results: FlatpakAppEntry[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const [appId, name, description, version, remotes] = line
      .split("\t")
      .map((part) => part.trim());
    if (!appId || !name || appId === "Application ID") continue;
    const origin = remotes ? remotes.split(/[,\s]+/)[0] : "flathub";
    results.push({
      appId,
      name,
      description: description || undefined,
      version: version || undefined,
      origin: origin || "flathub",
      installed: installedIds?.has(appId) ?? false,
    });
  }
  return results;
}

export async function probeFlatpakCapabilities(
  piloti: PackageHost
): Promise<FlatpakCapabilities> {
  const available = await commandExists(piloti, "flatpak");
  if (!available) return { available: false, hasFlathub: false, hasUserFlathub: false };
  const [allRemotes, userRemotes] = await Promise.all([
    runText(piloti, ["flatpak", "remotes", "--columns=name"]),
    runText(piloti, ["flatpak", "remotes", "--user", "--columns=name"]),
  ]);
  const containsFlathub = (raw: string | null) =>
    Boolean(
      raw &&
      raw
        .split(/\r?\n/)
        .some((line) => line.trim().toLowerCase() === "flathub")
    );
  const hasUserFlathub = containsFlathub(userRemotes);
  const hasFlathub = hasUserFlathub || containsFlathub(allRemotes);
  return { available: true, hasFlathub, hasUserFlathub };
}

export async function ensureFlathubRemote(
  piloti: PackageHost
): Promise<boolean> {
  try {
    const res = await piloti.processes.run([
      "flatpak",
      "remote-add",
      "--if-not-exists",
      "--user",
      "flathub",
      "https://dl.flathub.org/repo/flathub.flatpakrepo",
    ]);
    return res.match({
      Ok: (ran) => ran.code === 0,
      Err: () => false,
    });
  } catch {
    return false;
  }
}

export async function listInstalledFlatpaks(
  piloti: PackageHost
): Promise<FlatpakAppEntry[]> {
  const out = await runText(piloti, [
    "flatpak",
    "list",
    "--app",
    "--columns=application,name,version,origin,installation",
  ]);
  if (!out) return [];
  return parseFlatpakListOutput(out);
}

/**
 * `flatpak list --runtime --columns=ref,name,description,version,size`, with the
 * output of `flatpak list --app --columns=runtime` to count who uses each.
 */
export function parseFlatpakRuntimes(runtimes: string, appRuntimes: string): PackageRuntime[] {
  const users = new Map<string, number>();
  for (const line of appRuntimes.split(/\r?\n/)) {
    const ref = line.trim();
    if (ref) users.set(ref, (users.get(ref) ?? 0) + 1);
  }
  const results = new Map<string, PackageRuntime>();
  for (const line of runtimes.split(/\r?\n/)) {
    const [ref, name, description, version, size] = line.split("\t").map((part) => part.trim());
    if (!ref || !name) continue;
    const short = ref.replace(/^runtime\//, "");
    results.set(short, {
      ref: short,
      name,
      description: description || undefined,
      // Runtimes often have only their branch.
      version: version || short.split("/")[2],
      size: size || undefined,
      apps: users.get(short) ?? 0,
    });
  }
  return [...results.values()].sort((a, b) => b.apps - a.apps || a.name.localeCompare(b.name));
}

export async function listFlatpakRuntimes(piloti: PackageHost): Promise<PackageRuntime[]> {
  const [runtimes, apps] = await Promise.all([
    runText(piloti, ["flatpak", "list", "--runtime", "--columns=ref,name,description,version,size"]),
    runText(piloti, ["flatpak", "list", "--app", "--columns=runtime"]),
  ]);
  return parseFlatpakRuntimes(runtimes ?? "", apps ?? "");
}

export async function searchFlatpaks(
  piloti: PackageHost,
  query: string,
  installedIds?: ReadonlySet<string>,
  signal?: AbortSignal
): Promise<FlatpakAppEntry[]> {
  const clean = query.trim();
  if (!clean) return getPopularFlathubApps(installedIds);

  const q = clean.toLowerCase();
  const localMatches = getPopularFlathubApps(installedIds).filter(
    (fp) =>
      fp.name.toLowerCase().includes(q) ||
      fp.appId.toLowerCase().includes(q) ||
      (fp.description?.toLowerCase().includes(q) ?? false)
  );

  // Try Flathub v2 search API for additional results beyond popular.
  const data = await fetchFlathubJson<{
    hits?: Array<{
      app_id?: string;
      name?: string;
      summary?: string;
      icon?: string;
      main_categories?: string[] | string;
    }>;
  }>(piloti, "/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: clean, hits_per_page: 20 }),
    signal,
  });

  if (data && Array.isArray(data.hits) && data.hits.length > 0) {
    const byId = new Map<string, FlatpakAppEntry>();
    for (const m of localMatches) byId.set(m.appId, m);
    for (const hit of data.hits) {
      if (!hit.app_id || !hit.name || byId.has(hit.app_id)) continue;
      const cats = Array.isArray(hit.main_categories)
        ? hit.main_categories
        : typeof hit.main_categories === "string"
          ? [hit.main_categories]
          : undefined;
      byId.set(hit.app_id, {
        appId: hit.app_id,
        name: hit.name,
        description: hit.summary,
        iconUrl: hit.icon,
        mainCategories: cats,
        origin: "flathub",
        installed: installedIds?.has(hit.app_id) ?? false,
      });
    }
    return Array.from(byId.values());
  }

  const out = await runText(piloti, [
    "flatpak",
    "search",
    "--columns=application,name,description,version,remotes",
    "--",
    clean,
  ]);
  if (out) {
    const cliMatches = parseFlatpakSearchOutput(out, installedIds);
    const byId = new Map<string, FlatpakAppEntry>();
    for (const m of localMatches) byId.set(m.appId, m);
    for (const m of cliMatches) {
      if (!byId.has(m.appId)) byId.set(m.appId, m);
    }
    return Array.from(byId.values());
  }

  return localMatches;
}

async function runStreamingFlatpakCommand(
  piloti: PackageHost,
  argv: string[],
  onUpdate?: (update: PackageProgress) => void,
  signal?: AbortSignal
): Promise<PackageResult> {
  if (signal?.aborted) {
    return { ok: false, canceled: true, error: "Canceled" };
  }
  try {
    // Run inside a pseudo-terminal so `flatpak` emits live progress bars, percentages, and speeds.
    const usePty = await commandExists(piloti, "python3").catch(() => false);
    const spawnArgv = usePty
      ? ["python3", "-c", PTY_BRIDGE_PY, String(PTY_COLS), String(PTY_ROWS), ...argv]
      : argv;
    const launchRes = await piloti.processes.spawn(
      spawnArgv,
      usePty ? { stdin: true } : undefined
    );
    const proc = launchRes.match({
      Ok: (p) => p,
      Err: () => null,
    });
    if (proc) {
      let canceled = false;
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      const onAbort = () => {
        canceled = true;
        try {
          proc.kill(Signal.Term);
        } catch {
          // ignore
        }
        killTimer = setTimeout(() => {
          try {
            proc.kill(Signal.Kill);
          } catch {
            // ignore
          }
        }, 1500);
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
        } else {
          signal.addEventListener("abort", onAbort, { once: true });
        }
      }
      let lastStdoutLine = "";
      let lastStderrLine = "";

      const pumpStream = async (
        stream: ReadableStream<Uint8Array>,
        isStderr: boolean
      ) => {
        const reader = stream.getReader();
        const decoder = new TextDecoder();
        const screen = createTerminalScreen(PTY_COLS, PTY_ROWS, usePty ? (text) => proc.write(text) : undefined);
        const name = isStderr ? "stderr" : "stdout";
        const draw = (text: string) => {
          for (const { row, text: drawn } of screen.write(text)) {
            const line = cleanFlatpakOutputLine(drawn);
            if (!line) continue;
            if (isStderr) lastStderrLine = line;
            else lastStdoutLine = line;
            onUpdate?.({
              line: drawn,
              progress: parseFlatpakProgress(line),
              stream: name,
              row: `${name}:${row}`,
            });
          }
        };
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            // Without a pseudo-terminal, a new line does not return the cursor.
            if (value) draw(decoder.decode(value, { stream: true }));
          }
          draw(decoder.decode());
        } catch {
          // stream closed
        }
      };

      try {
        const [, , exitRes] = await Promise.all([
          pumpStream(proc.stdout, false),
          pumpStream(proc.stderr, true),
          proc.exited,
        ]);

        const exitCode = exitRes.match({
          Ok: (e) => e.code ?? 1,
          Err: () => 1,
        });

        if (canceled) {
          return { ok: false, canceled: true, error: "Canceled" };
        }
        if (exitCode === 0) {
          return { ok: true };
        }
        return {
          ok: false,
          error: lastStderrLine || lastStdoutLine || `Exit ${exitCode}`,
        };
      } finally {
        signal?.removeEventListener("abort", onAbort);
        if (killTimer) clearTimeout(killTimer);
      }
    }
  } catch {
    // Fallback to processes.run below
  }

  try {
    const res = await piloti.processes.run(argv);
    return res.match({
      Ok: (ran) => {
        const tail = cleanFlatpakOutputLine(
          (ran.stderr || ran.stdout || "").split(/[\r\n]+/).filter(Boolean).pop() ?? ""
        );
        if (tail) {
          onUpdate?.({
            line: tail,
            progress: parseFlatpakProgress(tail),
            stream: ran.stderr && !ran.stdout ? "stderr" : "stdout",
          });
        }
        return ran.code === 0
          ? { ok: true }
          : { ok: false, error: tail || `Exit ${ran.code}` };
      },
      Err: (err) => ({ ok: false, error: String(err) }),
    });
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

function isSafeFlatpakRef(value: string): boolean {
  return Boolean(value) && !value.startsWith("-") && !/[\0\r\n]/.test(value);
}

export interface FlatpakInstallRequirement {
  ref: string;
  branch?: string;
  downloadSize?: string;
  isRuntime: boolean;
}

export interface FlatpakInstallPreview {
  requiresRuntime: boolean;
  items: FlatpakInstallRequirement[];
  totalDownloadSize?: string;
}

const SIZE_UNITS: Record<string, number> = {
  b: 1,
  kb: 1e3,
  kib: 1024,
  mb: 1e6,
  mib: 1024 ** 2,
  gb: 1e9,
  gib: 1024 ** 3,
  tb: 1e12,
  tib: 1024 ** 4,
};

function sumFlatpakDownloadSizes(items: readonly FlatpakInstallRequirement[]): string | undefined {
  let total = 0;
  let any = false;
  let approx = false;
  for (const item of items) {
    if (!item.downloadSize) continue;
    const m = item.downloadSize.match(/^(<\s*)?([\d.,]+)\s*([a-zA-Z]+)$/);
    if (!m) continue;
    const value = Number(m[2]!.replace(",", "."));
    const mult = SIZE_UNITS[m[3]!.toLowerCase()];
    if (!Number.isFinite(value) || !mult) continue;
    if (m[1]) approx = true;
    total += value * mult;
    any = true;
  }
  if (!any || total <= 0) return undefined;
  const formatted = formatBytes(total);
  return approx ? `< ${formatted}` : formatted;
}

export async function probeFlatpakInstallRequirements(
  piloti: PackageHost,
  appId: string,
  remote = "flathub"
): Promise<FlatpakInstallPreview | null> {
  if (!isSafeFlatpakRef(appId) || !isSafeFlatpakRef(remote)) return null;
  try {
    const usePty = await commandExists(piloti, "python3").catch(() => false);
    const cmd = [...IN_ENGLISH, "flatpak", "install", "--user", "--", remote, appId];
    const spawnArgv = usePty
      ? ["python3", "-c", PTY_BRIDGE_PY, String(PTY_COLS), String(PTY_ROWS), ...cmd]
      : cmd;
    const spawned = await piloti.processes.spawn(spawnArgv, { stdin: true });
    const proc = spawned.match({ Ok: (p) => p, Err: () => null });
    if (!proc) return null;

    let answered = false;
    const answerNo = () => {
      if (answered) return;
      answered = true;
      proc.write("n\n");
    };

    const readAll = async (stream: ReadableStream<Uint8Array>) => {
      const reader = stream.getReader();
      const decoder = new TextDecoder();
      let out = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          out += decoder.decode(value, { stream: true });
          if (/\[\s*[Yy]\/[Nn]\s*\]|Proceed with these changes/i.test(out)) {
            answerNo();
          }
        }
      } catch {
        // stream closed
      }
      return out + decoder.decode();
    };

    const timeout = new Promise<null>((resolve) => {
      setTimeout(() => {
        try {
          proc.kill(Signal.Term);
        } catch {
          // ignore
        }
        resolve(null);
      }, 5000);
    });

    const result = await Promise.race([
      Promise.all([
        readAll(proc.stdout),
        readAll(proc.stderr),
        proc.exited.catch(() => null),
      ]).then(([stdout]) => stdout),
      timeout,
    ]);
    if (result === null) return null;
    const stdout = result;

    const items: FlatpakInstallRequirement[] = [];
    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = cleanFlatpakOutputLine(rawLine);
      const m = line.match(
        /^\d+\.\s+(\S+)\s+(\S+)\s+[iur]\s+\S+(?:\s+(.+))?$/i
      );
      if (!m) continue;
      const ref = m[1]!;
      const branch = m[2];
      const downloadSize = m[3]?.trim();
      const isRuntime =
        ref !== appId &&
        !ref.startsWith(`${appId}.`) &&
        (/\.Platform\b|\.Sdk\b|\.BaseApp\b/i.test(ref) ||
          stdout.includes(`(${ref}/`) ||
          stdout.includes("Required runtime"));
      items.push({ ref, branch, downloadSize, isRuntime });
    }

    const requiresRuntime =
      items.some((i) => i.isRuntime) || /Required runtime for/i.test(stdout);
    if (items.length === 0 && !requiresRuntime) return null;
    const totalDownloadSize = sumFlatpakDownloadSizes(items);
    return { requiresRuntime, items, ...(totalDownloadSize ? { totalDownloadSize } : {}) };
  } catch {
    return null;
  }
}

export async function installFlatpakApp(
  piloti: PackageHost,
  appId: string,
  remote = "flathub",
  onUpdate?: (update: PackageProgress) => void,
  signal?: AbortSignal
): Promise<PackageResult> {
  if (!isSafeFlatpakRef(appId) || !isSafeFlatpakRef(remote)) {
    return { ok: false, error: "Invalid flatpak identifier" };
  }
  const args = [
    "flatpak",
    "install",
    "--user",
    "-y",
    "--",
    remote,
    appId,
  ];
  return runStreamingFlatpakCommand(piloti, args, onUpdate, signal);
}

export async function uninstallFlatpakApp(
  piloti: PackageHost,
  appId: string,
  options?: {
    installation?: string;
    deleteData?: boolean;
    onUpdate?: (update: PackageProgress) => void;
    signal?: AbortSignal;
  }
): Promise<PackageResult> {
  if (!isSafeFlatpakRef(appId)) {
    return { ok: false, error: "Invalid flatpak identifier" };
  }
  const scopeFlag =
    options?.installation?.toLowerCase() === "system" ? "--system" : "--user";
  const args = [
    "flatpak",
    "uninstall",
    scopeFlag,
    "-y",
    ...(options?.deleteData ? ["--delete-data"] : []),
    "--",
    appId,
  ];
  return runStreamingFlatpakCommand(
    piloti,
    args,
    options?.onUpdate,
    options?.signal
  );
}

function parseFlatpakPermissionLines(raw: string): Partial<FlatpakPermissionsState> {
  const result: Partial<FlatpakPermissionsState> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("[") || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const tokens = trimmed
      .slice(eqIdx + 1)
      .split(";")
      .map((t) => t.trim())
      .filter(Boolean);
    if (key === "shared") {
      if (tokens.includes("network")) result.network = true;
      if (tokens.includes("!network")) result.network = false;
    } else if (key === "sockets") {
      if (tokens.includes("wayland") || tokens.includes("fallback-x11")) result.wayland = true;
      if (tokens.includes("!wayland")) result.wayland = false;
      if (tokens.includes("pulseaudio")) result.audio = true;
      if (tokens.includes("!pulseaudio")) result.audio = false;
    } else if (key === "filesystems") {
      if (tokens.includes("home")) result.homeFiles = true;
      if (tokens.includes("!home")) result.homeFiles = false;
      if (tokens.includes("host")) result.hostFiles = true;
      if (tokens.includes("!host")) result.hostFiles = false;
    } else if (key === "devices") {
      if (tokens.includes("all")) result.devices = true;
      if (tokens.includes("!all")) result.devices = false;
    }
  }
  return result;
}

export interface FlatpakAppDetails {
  homepage?: string;
  installedSize?: string;
  downloadSize?: string;
  runtime?: string;
  arch?: string;
}

const detailsCache = new Map<string, FlatpakAppDetails>();

/** Finds Flatpak apps whose AppStream metadata declares support for `mimeType`. */
export async function findFlatpaksByMimeType(
  piloti: Pick<PackageHost, "processes">,
  mimeType: string
): Promise<FlatpakAppEntry[]> {
  const target = mimeType.trim().toLowerCase();
  if (!target) return [];

    const py = `
import glob, gzip, json, os, sys, xml.etree.ElementTree as ET
mime = sys.argv[1].lower()
paths = glob.glob("/var/lib/flatpak/appstream/*/*/active/appstream.xml.gz") + glob.glob(os.path.expanduser("~/.local/share/flatpak/appstream/*/*/active/appstream.xml.gz"))
seen = set()
out = []
for p in paths:
  try:
    with gzip.open(p, "rb") as f:
      for ev, el in ET.iterparse(f, events=("end",)):
        if el.tag != "component":
          continue
        if el.attrib.get("type") in ("desktop-application", "desktop", None):
          mimes = [m.text.strip().lower() for m in el.findall(".//mediatype") + el.findall(".//mimetype") if m.text]
          if mime in mimes:
            cid = (el.findtext("id") or "").strip()
            if cid.endswith(".desktop"):
              cid = cid[:-8]
            name = (el.findtext("name") or cid).strip()
            summary = (el.findtext("summary") or "").strip()
            if cid and cid not in seen:
              seen.add(cid)
              out.append({"appId": cid, "name": name, "summary": summary, "origin": "flathub"})
        el.clear()
  except Exception:
    pass
print(json.dumps(out[:50]))
`;
    try {
      const res = await piloti.processes.run(["python3", "-c", py, target]);
      const jsonText = res.match({
        Ok: (ran) => (ran.code === 0 ? ran.stdout ?? "[]" : "[]"),
        Err: () => "[]",
      });
      const parsed = JSON.parse(jsonText) as Array<{
        appId: string;
        name: string;
        summary?: string;
        origin?: string;
      }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((h) => ({
          appId: h.appId,
          name: h.name,
          description: h.summary ?? "",
          origin: h.origin || "flathub",
          installed: false,
        }));
      }
    } catch {
      // fall through to keyword fallback
    }

  return guessAppsByMimeType(target);
}

/** Fetches size, runtime, arch, and homepage metadata for a Flatpak app. */
export async function getFlatpakAppDetails(
  piloti: Pick<PackageHost, "processes">,
  appId: string,
  installed: boolean,
  remote = "flathub"
): Promise<FlatpakAppDetails> {
  const cacheKey = `${appId}:${installed ? 1 : 0}`;
  const cached = detailsCache.get(cacheKey);
  if (cached) return cached;

  // A remote set up for both the user and the system makes flatpak ask which.
  const commands = installed
    ? [["info", appId]]
    : [["remote-info", "--user", remote, appId], ["remote-info", "--system", remote, appId]];
  let details: FlatpakAppDetails = {};
  for (const argv of commands) {
    const out = await runText(piloti, [...IN_ENGLISH, "flatpak", ...argv]);
    if (!out) continue;
    details = parseFlatpakInfo(out);
    break;
  }
  const known = Object.keys(details).length > 0;
  details.homepage ??= await fetchFlathubHomepage(piloti, appId);
  // Offline, or an app that went away: asked again next time.
  if (known) detailsCache.set(cacheKey, details);
  return details;
}

/** What `flatpak info` and `flatpak remote-info` print, asked in English. */
export function parseFlatpakInfo(out: string): FlatpakAppDetails {
  const details: FlatpakAppDetails = {};
  for (const line of out.split("\n")) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!val) continue;
    if (key === "installed" || key === "installed size") details.installedSize = val;
    else if (key === "download" || key === "download size") details.downloadSize = val;
    else if (key === "runtime") details.runtime = val;
    else if (key === "arch") details.arch = val;
    else if (key === "homepage" || key === "url") details.homepage = val;
  }
  return details;
}

export async function getFlatpakPermissions(
  piloti: PackageHost,
  appId: string
): Promise<FlatpakPermissionsState> {
  const merged: FlatpakPermissionsState = { ...DEFAULT_FLATPAK_PERMISSIONS };
  if (!isSafeFlatpakRef(appId)) return merged;
  try {
    const [infoRes, overrideRes] = await Promise.all([
      piloti.processes.run(["flatpak", "info", "--show-permissions", "--", appId]),
      piloti.processes.run(["flatpak", "override", "--user", "--show", "--", appId]),
    ]);
    infoRes.match({
      Ok: (ran) => {
        if (ran.code === 0 && ran.stdout) {
          Object.assign(merged, parseFlatpakPermissionLines(ran.stdout));
        }
      },
      Err: () => { },
    });
    overrideRes.match({
      Ok: (ran) => {
        if (ran.code === 0 && ran.stdout) {
          Object.assign(merged, parseFlatpakPermissionLines(ran.stdout));
        }
      },
      Err: () => { },
    });
  } catch {
    // ignore in non-native environments
  }
  return merged;
}

export async function setFlatpakPermissionOverride(
  piloti: PackageHost,
  appId: string,
  permission: keyof FlatpakPermissionsState,
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  const flagMap: Record<keyof FlatpakPermissionsState, [string, string]> = {
    network: ["--share=network", "--unshare=network"],
    homeFiles: ["--filesystem=home", "--nofilesystem=home"],
    hostFiles: ["--filesystem=host", "--nofilesystem=host"],
    wayland: ["--socket=wayland", "--nosocket=wayland"],
    audio: ["--socket=pulseaudio", "--nosocket=pulseaudio"],
    devices: ["--device=all", "--nodevice=all"],
  };
  if (!isSafeFlatpakRef(appId)) {
    return { ok: false, error: "Invalid flatpak identifier" };
  }
  const flag = flagMap[permission][enabled ? 0 : 1];
  try {
    const res = await piloti.processes.run([
      "flatpak",
      "override",
      "--user",
      flag,
      "--",
      appId,
    ]);
    return res.match({
      Ok: (ran) =>
        ran.code === 0
          ? { ok: true }
          : { ok: false, error: ran.stderr?.trim() || `Exited ${ran.code}` },
      Err: (err) => ({ ok: false, error: String(err) }),
    });
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export interface FlatpakUpdateEntry {
  appId: string;
  name: string;
  version?: string;
  branch?: string;
}

/** Rejects when the remotes could not be asked: that is not "up to date". */
export async function listFlatpakUpdates(
  piloti: Pick<PackageHost, "processes">
): Promise<FlatpakUpdateEntry[]> {
  const res = await piloti.processes.run([
    "flatpak",
    "remote-ls",
    "--updates",
    "--columns=application,name,version,branch",
  ]);
  const ran = res.match<{ code?: number; stdout: string; stderr: string }>({
    Ok: (r) => ({ code: r.code, stdout: r.stdout, stderr: r.stderr }),
    Err: (error) => ({ code: 1, stdout: "", stderr: String(error) }),
  });
  if (ran.code !== 0) {
    throw new Error(cleanFlatpakOutputLine(ran.stderr.trim().split("\n").pop() ?? "") || `Exit ${ran.code}`);
  }
  const entries: FlatpakUpdateEntry[] = [];
  for (const line of ran.stdout.split(/\r?\n/)) {
    const [appId, name, version, branch] = line.split("\t").map((c) => c.trim());
    if (!appId || appId.toLowerCase() === "application") continue;
    entries.push({ appId, name: name || appId, version: version || undefined, branch: branch || undefined });
  }
  return entries;
}

export async function updateFlatpakApp(
  piloti: PackageHost,
  appId: string,
  options?: {
    onUpdate?: (update: PackageProgress) => void;
    signal?: AbortSignal;
  }
): Promise<PackageResult> {
  if (!isSafeFlatpakRef(appId)) {
    return { ok: false, error: "Invalid flatpak identifier" };
  }
  return runStreamingFlatpakCommand(
    piloti,
    ["flatpak", "update", "-y", "--", appId],
    options?.onUpdate,
    options?.signal
  );
}

export async function updateAllFlatpaks(
  piloti: PackageHost,
  options?: {
    onUpdate?: (update: PackageProgress) => void;
    signal?: AbortSignal;
  }
): Promise<PackageResult> {
  return runStreamingFlatpakCommand(
    piloti,
    ["flatpak", "update", "-y"],
    options?.onUpdate,
    options?.signal
  );
}

/** Installs a `.flatpakref` / `.flatpak` file for the current user. */
export async function installFlatpakFile(
  piloti: PackageHost,
  filePath: string,
  options?: {
    onUpdate?: (update: PackageProgress) => void;
    signal?: AbortSignal;
  }
): Promise<PackageResult> {
  if (!filePath || filePath.startsWith("-") || /[\0\r\n]/.test(filePath)) {
    return { ok: false, error: "Invalid flatpak file path" };
  }
  return runStreamingFlatpakCommand(
    piloti,
    ["flatpak", "install", "--user", "-y", "--", filePath],
    options?.onUpdate,
    options?.signal
  );
}

/** Refreshes Flatpak AppStream metadata without requiring root privileges. */
export async function refreshFlatpakAppstream(
  piloti: PackageHost,
  options?: {
    onUpdate?: (update: PackageProgress) => void;
    signal?: AbortSignal;
  }
): Promise<PackageResult> {
  return runStreamingFlatpakCommand(
    piloti,
    ["flatpak", "update", "--appstream", "-y"],
    options?.onUpdate,
    options?.signal
  );
}

const ID = "flatpak";

export const flathubIconUrl = (appId: string): string =>
  `https://dl.flathub.org/repo/appstream/x86_64/icons/128x128/${appId}.png`;

/** A Flatpak app as App Market lists it. */
export const flatpakEntry = ({ appId, name, description, iconUrl, ...rest }: FlatpakAppEntry): PackageEntry => ({
  ...rest,
  source: ID,
  id: appId,
  name,
  summary: description,
  kind: "app",
  launchId: appId,
  iconUrl: iconUrl ?? flathubIconUrl(appId),
});

/** The info pane's lines about an app. */
export const flatpakDetails = (entry: PackageEntry, details: FlatpakAppDetails) => ({
  homepage: details.homepage,
  page: { label: "Flathub", url: `https://flathub.org/apps/${encodeURIComponent(entry.id)}` },
  facts: [
    { label: "Platform", value: details.arch ? `Flatpak · ${details.arch}` : "Flatpak" },
    ...(details.runtime ? [{ label: "Runtime", value: details.runtime }] : []),
    ...(details.installedSize || details.downloadSize
      ? [{ label: "Size", value: (details.installedSize ?? details.downloadSize)! }]
      : []),
    { label: "Remote", value: entry.origin ?? "flathub" },
  ],
});

/** The same in the demo, where only the commands are made up. */
export const flathubCatalog = (host: PackageHost): NonNullable<PackageSource["catalog"]> => ({
  load: () => loadPopularFlathubHits(host),
  sync: (options) => syncFlathubCatalog(host, options),
  complete: hasFullFlathubCatalog,
  entries: () => getPopularFlathubApps().map(flatpakEntry),
});

export function describeFlatpakAction(action: Parameters<PackageSource["describe"]>[0]): string {
  switch (action.kind) {
    case "install":
      return `flatpak install --user -y ${action.entry.origin ?? "flathub"} ${action.entry.id}`;
    case "remove":
      return `flatpak uninstall -y ${action.deleteData ? "--delete-data " : ""}${action.entry.id}`;
    case "update":
      return `flatpak update -y ${action.id}`;
    case "update-all":
      return "flatpak update -y";
    case "refresh":
      return "flatpak update --appstream -y";
    case "install-file":
      return `flatpak install --user -y ${action.path}`;
    case "repair":
      return "flatpak repair --user";
    case "cancel-offline":
      return "";
  }
}

export function createFlatpakSource(host: PackageHost): PackageSource {
  let hasUserFlathub = false;

  /** The status line shows what flatpak says, without its table and its bars. */
  const follow = ({ onUpdate, signal }: PackageRunOptions) => ({
    signal,
    onUpdate: (update: PackageProgress) =>
      onUpdate?.({
        ...update,
        status: isFlatpakTableLine(update.line) ? "" : formatFlatpakStatusMessage(update.line),
      }),
  });

  return {
    id: ID,
    name: "Flatpak",
    title: "Applications",
    can: { links: ["appstream", "flatpak"], deleteData: "Remove application data", installFile: ["flatpak", "flatpakref"] },
    catalog: flathubCatalog(host),
    permissions: {
      read: (id) => getFlatpakPermissions(host, id),
      set: (id, key, enabled) => setFlatpakPermissionOverride(host, id, key, enabled),
    },

    async probe() {
      const caps = await probeFlatpakCapabilities(host);
      hasUserFlathub = caps.hasUserFlathub;
      return { available: caps.available, install: { source: "debian", id: "flatpak" } };
    },
    listInstalled: async () => (await listInstalledFlatpaks(host)).map(flatpakEntry),
    listUpdates: async () =>
      (await listFlatpakUpdates(host)).map(({ appId, ...rest }) => ({ id: appId, ...rest })),
    search: async (query, signal) =>
      (await searchFlatpaks(host, query, undefined, signal)).map(flatpakEntry),
    details: async (entry) =>
      flatpakDetails(entry, await getFlatpakAppDetails(host, entry.id, entry.installed, entry.origin)),
    listRuntimes: () => listFlatpakRuntimes(host),
    findByMimeType: async (mimeType) => (await findFlatpaksByMimeType(host, mimeType)).map(flatpakEntry),

    async plan(action) {
      // Opening a file says what it is, not that it should be installed.
      if (action.kind === "install-file") return { ...SIMPLE_PLAN, confirm: true };
      if (action.kind !== "install") return SIMPLE_PLAN;
      const preview = await probeFlatpakInstallRequirements(host, action.entry.id, action.entry.origin);
      if (!preview) return SIMPLE_PLAN;
      return {
        ...SIMPLE_PLAN,
        confirm: preview.items.length > 0 || preview.requiresRuntime,
        ...(preview.totalDownloadSize ? { downloadSize: preview.totalDownloadSize } : {}),
        changes: preview.items.map((item) => ({
          name: item.ref,
          change: "install",
          ...(item.branch ? { to: item.branch } : {}),
          ...(item.downloadSize ? { size: item.downloadSize } : {}),
        })),
      };
    },

    describe: describeFlatpakAction,

    async run(action, options = {}) {
      const opts = follow(options);
      switch (action.kind) {
        case "install": {
          const remote = action.entry.origin ?? "flathub";
          if (remote === "flathub" && !hasUserFlathub) {
            opts.onUpdate({ line: "Adding Flathub user remote…", progress: null });
            hasUserFlathub = await ensureFlathubRemote(host);
          }
          return installFlatpakApp(host, action.entry.id, remote, opts.onUpdate, opts.signal);
        }
        case "remove":
          return uninstallFlatpakApp(host, action.entry.id, {
            installation: action.entry.installation,
            deleteData: action.deleteData,
            ...opts,
          });
        case "update":
          detailsCache.delete(`${action.id}:1`);
          return updateFlatpakApp(host, action.id, opts);
        case "update-all":
          detailsCache.clear();
          return updateAllFlatpaks(host, opts);
        case "refresh": {
          const result = await refreshFlatpakAppstream(host, opts);
          if (result.ok) await syncFlathubCatalog(host, { force: true }).catch(() => undefined);
          return result;
        }
        case "install-file":
          return installFlatpakFile(host, action.path, opts);
        case "repair":
        case "cancel-offline":
          return { ok: false, error: _("Command failed") };
      }
    },
  };
}
