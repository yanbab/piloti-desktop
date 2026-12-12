import { aptAdminScript } from "@/core/apt/apt-privilege";
import type { FlatpakAppEntry } from "@/core/system/flatpak-entry";
import {
  DEFAULT_FLATPAK_PERMISSIONS,
  type FlatpakPermissionsState,
} from "@/core/system/flatpak-permissions";
import type { Piloti } from "@/platform/shared/piloti";
import { Signal } from "@domicile-desktop/sdk/system";
import { hostFiles } from "@/core/files/host-files";
import { getEngine } from "@/core/ports/engine";
import { commandExists, runText } from "./exec";
import { PTY_BRIDGE_PY } from "./pty-bridge";
import { createTerminalScreen } from "@/core/util/terminal-screen";

export type { FlatpakAppEntry };

export interface FlatpakCapabilities {
  available: boolean;
  hasFlathub: boolean;
  hasUserFlathub: boolean;
}

export interface FlatpakStreamUpdate {
  line: string;
  progress: number | null;
  stream?: "stdout" | "stderr";
  /** The screen line this is: a redraw of it replaces what was there. */
  row?: string;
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
  piloti: Piloti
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
  piloti: Piloti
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
  piloti: Piloti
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

export interface FlatpakRuntime {
  /** `id/arch/branch`, once per installation. */
  ref: string;
  name: string;
  description?: string;
  version?: string;
  /** As flatpak writes it: `1.1 GB`. */
  size?: string;
  /** Installed apps that run on it. */
  apps: number;
}

/**
 * `flatpak list --runtime --columns=ref,name,description,version,size`, with the
 * output of `flatpak list --app --columns=runtime` to count who uses each.
 */
export function parseFlatpakRuntimes(runtimes: string, appRuntimes: string): FlatpakRuntime[] {
  const users = new Map<string, number>();
  for (const line of appRuntimes.split(/\r?\n/)) {
    const ref = line.trim();
    if (ref) users.set(ref, (users.get(ref) ?? 0) + 1);
  }
  const results = new Map<string, FlatpakRuntime>();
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

export async function listFlatpakRuntimes(piloti: Piloti): Promise<FlatpakRuntime[]> {
  const [runtimes, apps] = await Promise.all([
    runText(piloti, ["flatpak", "list", "--runtime", "--columns=ref,name,description,version,size"]),
    runText(piloti, ["flatpak", "list", "--app", "--columns=runtime"]),
  ]);
  return parseFlatpakRuntimes(runtimes ?? "", apps ?? "");
}

interface FlathubPopularHit {
  app_id: string;
  name: string;
  summary?: string;
  icon?: string;
  main_categories?: string[];
  installs_last_month?: number;
  added_at?: number;
  updated_at?: number;
}

const POPULAR_FILE = "/usr/share/piloti/flathub-popular.json";
const CATALOG_CACHE_DIR = ".cache/piloti";
const CATALOG_CACHE_FILE = ".cache/piloti/flathub-catalog.json";
const CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MIN_FULL_CATALOG_COUNT = 1000;
const FLATHUB_PAGE_SIZE = 500;
const FLATHUB_MAX_PAGES = 20;

let popularHits: readonly FlathubPopularHit[] = [];
let catalogUpdatedAt = 0;
let catalogFromUserCache = false;
let inFlightCatalogSync: Promise<{ updated: boolean; count: number }> | null = null;

function compactFlathubHits(rawHits: unknown[]): FlathubPopularHit[] {
  const byId = new Map<string, FlathubPopularHit>();
  for (const item of rawHits) {
    if (!item || typeof item !== "object") continue;
    const h = item as Record<string, unknown>;
    const appId = typeof h.app_id === "string" ? h.app_id.trim() : "";
    const name = typeof h.name === "string" ? h.name.trim() : "";
    if (!appId || !name || byId.has(appId)) continue;
    const summary = typeof h.summary === "string" ? h.summary : undefined;
    const icon = typeof h.icon === "string" ? h.icon : undefined;
    const cats = Array.isArray(h.main_categories)
      ? h.main_categories.filter((c): c is string => typeof c === "string")
      : typeof h.main_categories === "string"
        ? [h.main_categories]
        : undefined;
    const installs =
      typeof h.installs_last_month === "number" && Number.isFinite(h.installs_last_month)
        ? h.installs_last_month
        : undefined;
    const addedAt =
      typeof h.added_at === "number" && Number.isFinite(h.added_at) ? h.added_at : undefined;
    const updatedAt =
      typeof h.updated_at === "number" && Number.isFinite(h.updated_at) ? h.updated_at : undefined;
    byId.set(appId, {
      app_id: appId,
      name,
      ...(summary ? { summary } : {}),
      ...(icon ? { icon } : {}),
      ...(cats && cats.length > 0 ? { main_categories: cats } : {}),
      ...(installs !== undefined ? { installs_last_month: installs } : {}),
      ...(addedAt !== undefined ? { added_at: addedAt } : {}),
      ...(updatedAt !== undefined ? { updated_at: updatedAt } : {}),
    });
  }
  return Array.from(byId.values());
}

/**
 * Reads the cached Flathub catalog (`~/.cache/piloti/flathub-catalog.json`)
 * if present, otherwise falls back to the shipped popular list (512 apps).
 */
export async function loadPopularFlathubHits(piloti: Pick<Piloti, "files">): Promise<void> {
  if (popularHits.length > 0) return;
  const files = hostFiles(piloti);
  for (const path of [CATALOG_CACHE_FILE, POPULAR_FILE]) {
    try {
      const text = (await files.readText(path)).match({
        Ok: (t) => t,
        Err: () => "",
      });
      if (!text) continue;
      const parsed = JSON.parse(text) as { updatedAt?: unknown; hits?: unknown };
      if (Array.isArray(parsed.hits) && parsed.hits.length > 0) {
        popularHits = parsed.hits as FlathubPopularHit[];
        if (path === CATALOG_CACHE_FILE) {
          catalogFromUserCache = true;
          catalogUpdatedAt = typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0;
        }
        return;
      }
    } catch {
      // try fallback
    }
  }
}

/**
 * Downloads the full Flathub catalog into `~/.cache/piloti/flathub-catalog.json`
 * when the cache is missing, incomplete, or older than 24 hours.
 */
export async function syncFlathubCatalog(
  piloti: Pick<Piloti, "files"> & Partial<Pick<Piloti, "processes">>,
  opts?: { force?: boolean; signal?: AbortSignal }
): Promise<{ updated: boolean; count: number }> {
  if (
    !opts?.force &&
    catalogFromUserCache &&
    popularHits.length >= MIN_FULL_CATALOG_COUNT &&
    Date.now() - catalogUpdatedAt < CATALOG_MAX_AGE_MS
  ) {
    return { updated: false, count: popularHits.length };
  }
  if (inFlightCatalogSync) return inFlightCatalogSync;

  const run = async (): Promise<{ updated: boolean; count: number }> => {
    const fetchPage = (page: number) =>
      fetchFlathubJson<{ hits?: unknown[]; totalPages?: number }>(piloti, "/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "", hits_per_page: FLATHUB_PAGE_SIZE, page }),
        signal: opts?.signal,
      });

    const first = await fetchPage(1);
    if (!first || !Array.isArray(first.hits) || first.hits.length === 0) {
      return { updated: false, count: popularHits.length };
    }

    const allRaw: unknown[] = [...first.hits];
    let complete = true;
    const totalPages = Math.min(
      typeof first.totalPages === "number" ? first.totalPages : 1,
      FLATHUB_MAX_PAGES
    );

    for (let start = 2; start <= totalPages; start += 3) {
      if (opts?.signal?.aborted) {
        complete = false;
        break;
      }
      const batch: Promise<{ hits?: unknown[] } | null>[] = [];
      for (let p = start; p < start + 3 && p <= totalPages; p++) {
        batch.push(fetchPage(p));
      }
      const pages = await Promise.all(batch);
      for (const pageData of pages) {
        if (pageData && Array.isArray(pageData.hits)) {
          allRaw.push(...pageData.hits);
        } else {
          complete = false;
        }
      }
    }

    const compact = compactFlathubHits(allRaw);
    if (compact.length === 0) {
      return { updated: false, count: popularHits.length };
    }

    // A page missing (failed, or the app closed): show it if it is more than what
    // there is, but never save it, so the next start downloads again.
    if (!complete) {
      if (compact.length <= popularHits.length) return { updated: false, count: popularHits.length };
      popularHits = compact;
      catalogFromUserCache = false;
      return { updated: true, count: compact.length };
    }

    const now = Date.now();
    popularHits = compact;
    catalogUpdatedAt = now;
    catalogFromUserCache = true;

    try {
      const files = hostFiles(piloti);
      await files.createDir(CATALOG_CACHE_DIR);
      await files.write(
        CATALOG_CACHE_FILE,
        new TextEncoder().encode(JSON.stringify({ updatedAt: now, hits: compact }))
      );
    } catch {
      // Non-fatal: in-memory catalog is still updated.
    }

    return { updated: true, count: compact.length };
  };

  inFlightCatalogSync = run().finally(() => {
    inFlightCatalogSync = null;
  });
  return inFlightCatalogSync;
}

/** Whether the whole catalog is here: searching it needs no request. */
export function hasFullFlathubCatalog(): boolean {
  return catalogFromUserCache && popularHits.length >= MIN_FULL_CATALOG_COUNT;
}

export function getPopularFlathubApps(
  installedIds?: ReadonlySet<string>
): FlatpakAppEntry[] {
  return popularHits.filter((h) => h.app_id && h.name).map((hit) => ({
    appId: hit.app_id,
    name: hit.name,
    description: hit.summary,
    iconUrl: hit.icon,
    mainCategories: hit.main_categories,
    origin: "flathub",
    installed: installedIds?.has(hit.app_id) ?? false,
    installsLastMonth: hit.installs_last_month,
    addedAt: hit.added_at,
    updatedAt: hit.updated_at,
  }));
}

/**
 * Flathub's API sends no CORS headers for the desktop's pages, so on Linux the
 * page's `fetch` is refused: `curl` asks instead (`piloti` given).
 */
async function fetchFlathubJson<T>(
  piloti: { processes?: Pick<Piloti["processes"], "run"> },
  pathAndQuery: string,
  init?: RequestInit
): Promise<T | null> {
  const endpoints =
    typeof window !== "undefined" &&
      (window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1")
      ? [`/__flathub${pathAndQuery}`, `https://flathub.org/api/v2${pathAndQuery}`]
      : [`https://flathub.org/api/v2${pathAndQuery}`, `/__flathub${pathAndQuery}`];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, init);
      if (!res.ok) continue;
      return (await res.json()) as T;
    } catch {
      // try next endpoint
    }
  }
  if (!piloti.processes || init?.signal?.aborted) return null;
  const argv = ["curl", "-sf", "--max-time", "30"];
  for (const [name, value] of Object.entries((init?.headers ?? {}) as Record<string, string>)) {
    argv.push("-H", `${name}: ${value}`);
  }
  if (typeof init?.body === "string") argv.push("--data-raw", init.body);
  argv.push(`https://flathub.org/api/v2${pathAndQuery}`);
  try {
    const out = await runText({ processes: piloti.processes }, argv);
    return out ? (JSON.parse(out) as T) : null;
  } catch {
    return null;
  }
}

export async function searchFlatpaks(
  piloti: Piloti,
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
  piloti: Piloti,
  argv: string[],
  onUpdate?: (update: FlatpakStreamUpdate) => void,
  signal?: AbortSignal
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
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

export async function probeFlatpakInstallRequirements(
  piloti: Piloti,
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
        proc.stderr.cancel().catch(() => {}),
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
    return { requiresRuntime, items };
  } catch {
    return null;
  }
}

export async function installFlatpakApp(
  piloti: Piloti,
  appId: string,
  remote = "flathub",
  onUpdate?: (update: FlatpakStreamUpdate) => void,
  signal?: AbortSignal
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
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
  piloti: Piloti,
  appId: string,
  options?: {
    installation?: string;
    deleteData?: boolean;
    onUpdate?: (update: FlatpakStreamUpdate) => void;
    signal?: AbortSignal;
  }
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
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

/** Fetches size, runtime, arch, and homepage metadata for a Flatpak app. */
/** Finds Flatpak apps whose AppStream metadata declares support for `mimeType`. */
export async function findFlatpaksByMimeType(
  piloti: Pick<Piloti, "processes">,
  mimeType: string
): Promise<FlatpakAppEntry[]> {
  const target = mimeType.trim().toLowerCase();
  if (!target) return [];

  if (getEngine().capabilities.systemServices) {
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
  }

  // Fallback / browser demo: match popular hits by MIME subtype keywords
  const sub = target.split("/")[1] ?? target;
  const keywords = sub.includes("spreadsheet")
    ? ["spreadsheet", "calc", "excel", "office"]
    : sub.includes("document") || sub.includes("word")
      ? ["document", "writer", "word", "office"]
      : sub.includes("presentation")
        ? ["presentation", "impress", "office"]
        : [sub.replace(/^vnd\./, "").split(".")[0] || sub];

  return popularHits
    .filter((h) => {
      const hay = `${h.name} ${h.summary ?? ""} ${h.app_id}`.toLowerCase();
      return keywords.some((k) => k && hay.includes(k));
    })
    .slice(0, 20)
    .map((hit) => ({
      appId: hit.app_id,
      name: hit.name,
      description: hit.summary ?? "",
      origin: "flathub",
      installed: false,
      ...(hit.icon ? { iconUrl: hit.icon } : {}),
    }));
}

export async function getFlatpakAppDetails(
  piloti: Pick<Piloti, "processes">,
  appId: string,
  installed: boolean,
  remote = "flathub"
): Promise<FlatpakAppDetails> {
  const cacheKey = `${appId}:${installed ? 1 : 0}`;
  const cached = detailsCache.get(cacheKey);
  if (cached) return cached;

  const details: FlatpakAppDetails = {};
  if (getEngine().capabilities.systemServices) {
    try {
      const argv = installed
        ? [...IN_ENGLISH, "flatpak", "info", appId]
        : [...IN_ENGLISH, "flatpak", "remote-info", remote || "flathub", appId];
      const res = await piloti.processes.run(argv);
      const out = res.match({
        Ok: (ran) => (ran.code === 0 ? ran.stdout ?? "" : ""),
        Err: () => "",
      });
      for (const line of out.split("\n")) {
        const idx = line.indexOf(":");
        if (idx <= 0) continue;
        const key = line.slice(0, idx).trim().toLowerCase();
        const val = line.slice(idx + 1).trim();
        if (!val) continue;
        if (key === "installed" || key === "installed size") {
          details.installedSize = val;
        } else if (key === "download" || key === "download size") {
          details.downloadSize = val;
        } else if (key === "runtime") {
          details.runtime = val;
        } else if (key === "arch") {
          details.arch = val;
        } else if (key === "homepage" || key === "url") {
          details.homepage = val;
        }
      }
    } catch {
      // ignore flatpak info errors
    }
  }

  if (!details.homepage) {
    const appstream = await fetchFlathubJson<{
      urls?: { homepage?: string };
    }>(piloti, `/appstream/${encodeURIComponent(appId)}`);
    if (appstream?.urls?.homepage) {
      details.homepage = appstream.urls.homepage;
    }
  }

  detailsCache.set(cacheKey, details);
  return details;
}

export async function getFlatpakPermissions(
  piloti: Piloti,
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
  piloti: Piloti,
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

export interface AptUpdatePackage {
  name: string;
  currentVersion?: string;
  newVersion?: string;
  architecture?: string;
}

export async function listFlatpakUpdates(
  piloti: Piloti
): Promise<FlatpakUpdateEntry[]> {
  try {
    const res = await piloti.processes.run([
      "flatpak",
      "remote-ls",
      "--updates",
      "--columns=application,name,version,branch",
    ]);
    return res.match({
      Ok: (ran) => {
        if (ran.code !== 0 || !ran.stdout) return [];
        const entries: FlatpakUpdateEntry[] = [];
        for (const line of ran.stdout.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const cols = trimmed.split("\t").map((c) => c.trim());
          const appId = cols[0];
          if (!appId || appId.toLowerCase() === "application") continue;
          entries.push({
            appId,
            name: cols[1] || appId,
            version: cols[2] || undefined,
            branch: cols[3] || undefined,
          });
        }
        return entries;
      },
      Err: () => [],
    });
  } catch {
    return [];
  }
}

export async function updateFlatpakApp(
  piloti: Piloti,
  appId: string,
  options?: {
    onUpdate?: (update: FlatpakStreamUpdate) => void;
    signal?: AbortSignal;
  }
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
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
  piloti: Piloti,
  options?: {
    onUpdate?: (update: FlatpakStreamUpdate) => void;
    signal?: AbortSignal;
  }
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
  return runStreamingFlatpakCommand(
    piloti,
    ["flatpak", "update", "-y"],
    options?.onUpdate,
    options?.signal
  );
}

export function parseAptUpgradableOutput(stdout: string): AptUpdatePackage[] {
  const items: AptUpdatePackage[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("Listing")) continue;
    // Example: libgtk-4-1/stable 4.14.4+ds-1 amd64 [upgradable from: 4.14.2+ds-1]
    const match = trimmed.match(
      /^([^\s/]+)\/[^\s]+\s+(\S+)\s+(\S+)(?:\s+\[upgradable from:\s*([^\]]+)\])?/i
    );
    if (match) {
      items.push({
        name: match[1],
        newVersion: match[2],
        architecture: match[3],
        currentVersion: match[4]?.trim(),
      });
    }
  }
  return items;
}

export async function listAptUpdates(
  piloti: Piloti
): Promise<AptUpdatePackage[]> {
  try {
    const res = await piloti.processes.run([...IN_ENGLISH, "apt", "list", "--upgradable"]);
    return res.match({
      Ok: (ran) =>
        ran.code === 0 && ran.stdout ? parseAptUpgradableOutput(ran.stdout) : [],
      Err: () => [],
    });
  } catch {
    return [];
  }
}

export async function runAptUpdateAndFlatpakRefresh(
  piloti: Piloti
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await piloti.processes.run([
      "sh",
      "-c",
      `(${aptAdminScript("update")}) && flatpak update --appstream -y`,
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

export async function runAptUpgrade(
  piloti: Piloti
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await piloti.processes.run(["sh", "-c", aptAdminScript("upgrade")]);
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

/** Plain `Progress:` lines: the fancy bar needs a scrolling region. */
const aptInstallArgv = (target: string) => [
  "pkexec", "apt", "-o", "Dpkg::Progress-Fancy=0", "-o", "APT::Color=0", "install", "-y", "--", target,
];

/** Installs a Debian APT package by name. Needs polkit (`pkexec`). */
export async function installAptPackage(
  piloti: Piloti,
  packageName: string,
  onUpdate?: (update: FlatpakStreamUpdate) => void,
  signal?: AbortSignal
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
  const pkg = packageName.trim();
  if (!pkg || !/^[a-z0-9][a-z0-9+.-]+$/i.test(pkg)) {
    return { ok: false, error: "Invalid APT package name" };
  }
  return runStreamingFlatpakCommand(piloti, aptInstallArgv(pkg), onUpdate, signal);
}

/** Installs a local `.deb` file through apt (resolves its dependencies). Needs polkit (`pkexec`). */
export async function installDebPackage(
  piloti: Piloti,
  debPath: string,
  onUpdate?: (update: FlatpakStreamUpdate) => void,
  signal?: AbortSignal
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
  if (
    !debPath ||
    debPath.startsWith("-") ||
    /[\0\r\n]/.test(debPath) ||
    !(debPath.startsWith("/") || debPath.startsWith("./") || debPath.startsWith("../")) ||
    !debPath.toLowerCase().endsWith(".deb")
  ) {
    return { ok: false, error: "Invalid local .deb package path" };
  }
  return runStreamingFlatpakCommand(piloti, aptInstallArgv(debPath), onUpdate, signal);
}

/** Installs a `.flatpakref` / `.flatpak` file for the current user. */
export async function installFlatpakFile(
  piloti: Piloti,
  filePath: string,
  options?: {
    onUpdate?: (update: FlatpakStreamUpdate) => void;
    signal?: AbortSignal;
  }
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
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
  piloti: Piloti,
  options?: {
    onUpdate?: (update: FlatpakStreamUpdate) => void;
    signal?: AbortSignal;
  }
): Promise<{ ok: boolean; canceled?: boolean; error?: string }> {
  return runStreamingFlatpakCommand(
    piloti,
    ["flatpak", "update", "--appstream", "-y"],
    options?.onUpdate,
    options?.signal
  );
}

export { DEFAULT_FLATPAK_PERMISSIONS, type FlatpakPermissionsState };
