/** Flathub's catalog: the full list of its apps, kept in `~/.cache/piloti/`. */
import type { PackageHost } from "@/core/ports/package-source";
import type { FlatpakAppEntry } from "@/core/system/flatpak-entry";
import { hostFiles } from "@/core/files/host-files";
import { warnIfFailed } from "@/core/files/host-result";
import { runText } from "@/core/util/run-command";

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
export async function loadPopularFlathubHits(piloti: Pick<PackageHost, "files">): Promise<void> {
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
  piloti: Pick<PackageHost, "files"> & Partial<Pick<PackageHost, "processes">>,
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
      await warnIfFailed(
        files.write(CATALOG_CACHE_FILE, new TextEncoder().encode(JSON.stringify({ updatedAt: now, hits: compact }))),
        "Flathub catalog not kept",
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
export async function fetchFlathubJson<T>(
  piloti: { processes?: Pick<PackageHost["processes"], "run"> },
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

/** Popular apps whose words go with a MIME type: when there is no AppStream data to ask. */
export function guessAppsByMimeType(mimeType: string): FlatpakAppEntry[] {
  const target = mimeType.trim().toLowerCase();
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

/** An app's home page, as Flathub knows it. */
export async function fetchFlathubHomepage(
  host: { processes?: Pick<PackageHost["processes"], "run"> },
  appId: string
): Promise<string | undefined> {
  const appstream = await fetchFlathubJson<{ urls?: { homepage?: string } }>(
    host,
    `/appstream/${encodeURIComponent(appId)}`
  );
  return appstream?.urls?.homepage;
}
