import { parseUninstallLink } from "@/core/apps/app-link";
import type {
  FlatpakAppEntry,
  FlatpakCapabilities,
  FlatpakStreamUpdate,
  FlatpakUpdateEntry,
} from "@/platform/shared/flatpak";

export type AppGenreCategory =
  | "Games"
  | "Graphics"
  | "Development"
  | "Productivity"
  | "Multimedia"
  | "Science"
  | "Utilities";

export type ApplicationsCategory =
  | "discover"
  | "all"
  | "installed"
  | "updates"
  | "gnome-apps"
  | "kde-apps"
  | AppGenreCategory;

export type SortMode = "popularity" | "name" | "newest" | "updated";

export interface FlatpakCatalogItem {
  id: string;
  appId: string;
  title: string;
  subtitle: string;
  category: AppGenreCategory;
  installed: boolean;
  version?: string;
  origin: string;
  installation?: string;
  iconUrl?: string;
  mainCategories?: string[];
  flatpak: FlatpakAppEntry;
}

export type OperationKind = "installing" | "removing" | "updating" | "refreshing";

export type OperationStatus = "running" | "done" | "error" | "canceled";

export interface OperationLogLine {
  id: number;
  text: string;
  stream: "stdout" | "stderr" | "cmd";
  /** A line the program redraws: the next text for it replaces this one. */
  row?: string;
}

export interface ActiveOperation {
  id: string;
  appName?: string;
  kind: OperationKind;
  command: string;
  status: OperationStatus;
  progress: number | null;
  statusMessage: string;
  logs: OperationLogLine[];
}

export const APPLICATIONS_PAGE_SIZE = 40;
export const MAX_OPERATION_LOG_LINES = 400;

export const INITIAL_FLATPAK_CAPS: FlatpakCapabilities = {
  available: false,
  hasFlathub: false,
  hasUserFlathub: false,
};

export const DEMO_FLATPAK_UPDATES: FlatpakUpdateEntry[] = [
  { appId: "io.bassi.Amberol", name: "Amberol", version: "2026.1", branch: "stable" },
  { appId: "org.gimp.GIMP", name: "GNU Image Manipulation Program", version: "3.0.2", branch: "stable" },
];

export const CATEGORY_LABELS: Record<ApplicationsCategory, string> = {
  discover: "Discover",
  all: "All",
  installed: "Installed",
  updates: "Updates",
  "gnome-apps": "GNOME",
  "kde-apps": "KDE",
  Games: "Games",
  Graphics: "Graphics",
  Development: "Development",
  Productivity: "Productivity",
  Multimedia: "Multimedia",
  Science: "Science",
  Utilities: "Utilities",
};

export function flathubIconUrl(appId: string): string {
  return `https://dl.flathub.org/repo/appstream/x86_64/icons/128x128/${appId}.png`;
}

export function classifyFlatpakCategory(mainCategories?: string[]): AppGenreCategory {
  const cats = (mainCategories ?? []).map((c) => c.toLowerCase());
  if (cats.includes("game")) return "Games";
  if (cats.includes("graphics")) return "Graphics";
  if (cats.includes("development")) return "Development";
  if (cats.includes("office")) return "Productivity";
  if (cats.includes("audiovideo")) return "Multimedia";
  if (cats.includes("science") || cats.includes("education")) return "Science";
  return "Utilities";
}

export function parseFlatpakPayload(
  payload: string | undefined,
):
  | { kind: "file" | "deb"; path: string }
  | { kind: "apt"; packageName: string }
  | { kind: "mime"; mimeType: string }
  | { kind: "app"; appId: string }
  | { kind: "uninstall"; appId: string }
  | null {
  if (!payload) return null;
  const debMatch = payload.match(/^install:deb:(.+)$/);
  if (debMatch?.[1]) {
    return { kind: "deb", path: debMatch[1] };
  }
  const fileMatch = payload.match(/^install:flatpak:(.+)$/);
  if (fileMatch?.[1]) {
    return { kind: "file", path: fileMatch[1] };
  }
  const trimmed = payload.trim();
  if (/^mime:/i.test(trimmed)) {
    const mimeType = trimmed.slice("mime:".length).trim();
    return mimeType ? { kind: "mime", mimeType } : null;
  }
  if (/^apt:\/\//i.test(trimmed)) {
    const pkg = trimmed.slice("apt://".length).replace(/^\/+/, "").split(/[/?#]/)[0];
    return pkg ? { kind: "apt", packageName: pkg } : null;
  }
  if (/^appstream:\/\//i.test(trimmed)) {
    const id = trimmed.slice("appstream://".length).replace(/^\/+/, "").split(/[/?#]/)[0];
    return id ? { kind: "app", appId: id } : null;
  }
  if (/^uninstall:\/\//i.test(trimmed)) {
    const id = parseUninstallLink(trimmed);
    return id ? { kind: "uninstall", appId: id } : null;
  }
  if (/^flatpak:/i.test(trimmed)) {
    const id = trimmed.slice("flatpak:".length).trim();
    return id ? { kind: "app", appId: id } : null;
  }
  return null;
}

const BANNER_PALETTE = [
  "#3584e4",
  "#9141ac",
  "#2ec27e",
  "#e66100",
  "#e01b24",
  "#613583",
  "#1c71d8",
];

const iconTintCache = new Map<string, string>();

export function fallbackTintForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
  }
  return BANNER_PALETTE[Math.abs(hash) % BANNER_PALETTE.length]!;
}

/**
 * Samples one average accent color on a tiny 8x8 offscreen canvas once per URL,
 * avoiding costly runtime CSS blur filters on large hero images.
 */
export function sampleIconTint(url: string | undefined, fallbackKey: string): Promise<string> {
  if (!url) return Promise.resolve(fallbackTintForId(fallbackKey));
  const cached = iconTintCache.get(url);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve) => {
    const fallback = fallbackTintForId(fallbackKey);
    if (typeof Image === "undefined" || typeof document === "undefined") {
      resolve(fallback);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 8;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          iconTintCache.set(url, fallback);
          resolve(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, 8, 8);
        const data = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3] ?? 0;
          if (alpha < 64) continue;
          r += data[i] ?? 0;
          g += data[i + 1] ?? 0;
          b += data[i + 2] ?? 0;
          count++;
        }
        if (count === 0) {
          iconTintCache.set(url, fallback);
          resolve(fallback);
          return;
        }
        const color = `rgb(${Math.round(r / count)} ${Math.round(g / count)} ${Math.round(b / count)})`;
        iconTintCache.set(url, color);
        resolve(color);
      } catch {
        iconTintCache.set(url, fallback);
        resolve(fallback);
      }
    };
    img.onerror = () => {
      iconTintCache.set(url, fallback);
      resolve(fallback);
    };
    img.src = url;
  });
}

/** Simulates multi-step Flatpak CLI output when running in the web demo. */
export async function runSimulatedFlatpakStream(
  steps: ReadonlyArray<{ delayMs: number; line: string; progress: number | null }>,
  onUpdate: (update: FlatpakStreamUpdate) => void,
  signal: AbortSignal,
): Promise<{ ok: boolean; canceled?: boolean }> {
  for (const step of steps) {
    if (signal.aborted) return { ok: false, canceled: true };
    await new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, step.delayMs);
      const onAbort = () => {
        window.clearTimeout(timer);
        resolve();
      };
      signal.addEventListener("abort", onAbort, { once: true });
    });
    if (signal.aborted) return { ok: false, canceled: true };
    onUpdate({ line: step.line, progress: step.progress, stream: "stdout" });
  }
  return { ok: true };
}

