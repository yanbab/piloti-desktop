/**
 * xdg-session-management-v1 — Client/Shell window session persistence
 * storing an array of session window records in VFS (`~/.local/state/piloti/session.json`).
 */
import { currentAppId } from "@/core/config/renamed-apps";
import {
  readVfsStateJson,
  removeVfsStateFile,
  VFS_STATE_PATHS,
  writeVfsStateJson,
} from "@/core/state/vfs-state";

const XDG_SESSION_STORAGE_KEY = "piloti.xdg-session-management-v1";

interface XdgSessionWindow {
  id: string;
  title: string;
  icon: string;
  width: number;
  height: number;
  x: number;
  y: number;
  monitor: string;
  workspace: number;
  maximized: boolean;
  fullscreen: boolean;
  pinned: boolean;
  payload?: string;
  /** Tabs of a Browser frame, in bar order (`id` is the active one's `web:` URL). */
  tabs?: SessionTab[];
}

interface SessionTab {
  url: string;
}

interface SessionWindowInput {
  id: string;
  appId: string;
  title: string;
  iconName: string;
  iconUrl?: string;
  browserUrl?: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  workspace: number;
  maximized: boolean;
  fullscreen?: boolean;
  pinned?: boolean;
  payload?: string;
  /** Pages open in the frame, in bar order. */
  tabs?: readonly SessionTab[];
}

function parseTabs(raw: unknown): SessionTab[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tabs: SessionTab[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.url !== "string" || !entry.url) continue;
    tabs.push({ url: entry.url });
  }
  return tabs.length > 0 ? tabs : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseSessionWindow(raw: unknown): XdgSessionWindow | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id) return null;
  return {
    id: raw.id,
    title: typeof raw.title === "string" ? raw.title : raw.id,
    icon: typeof raw.icon === "string" ? raw.icon : "",
    width: typeof raw.width === "number" && Number.isFinite(raw.width) ? raw.width : 800,
    height:
      typeof raw.height === "number" && Number.isFinite(raw.height) ? raw.height : 540,
    x: typeof raw.x === "number" && Number.isFinite(raw.x) ? raw.x : 80,
    y: typeof raw.y === "number" && Number.isFinite(raw.y) ? raw.y : 48,
    monitor: typeof raw.monitor === "string" ? raw.monitor : "primary",
    workspace:
      typeof raw.workspace === "number" && raw.workspace >= 1 ? raw.workspace : 1,
    maximized: Boolean(raw.maximized),
    fullscreen: Boolean(raw.fullscreen),
    pinned: Boolean(raw.pinned),
    ...(typeof raw.payload === "string" && raw.payload ? { payload: raw.payload } : {}),
    ...(parseTabs(raw.tabs) ? { tabs: parseTabs(raw.tabs) } : {}),
  };
}

function serializeWindowToXdgSession(
  win: SessionWindowInput,
  monitor = "primary"
): XdgSessionWindow {
  const sessionId = win.browserUrl ? `web:${win.browserUrl}` : win.appId || win.id;
  return {
    id: sessionId,
    title: win.title,
    icon: win.iconUrl ?? win.iconName,
    width: Math.round(win.size.width),
    height: Math.round(win.size.height),
    x: Math.round(win.position.x),
    y: Math.round(win.position.y),
    monitor,
    workspace: win.workspace,
    maximized: Boolean(win.maximized),
    fullscreen: Boolean(win.fullscreen),
    pinned: Boolean(win.pinned),
    ...(typeof win.payload === "string" && win.payload ? { payload: win.payload } : {}),
    // One tab is the window's own page: nothing more to keep.
    ...(win.tabs && win.tabs.length > 1 ? { tabs: win.tabs.map((t) => ({ url: t.url })) } : {}),
  };
}

function loadXdgSession(
  storage?: Pick<Storage, "getItem">,
): XdgSessionWindow[] | null {
  try {
    const parsed: unknown = storage
      ? (() => {
          const raw = storage.getItem(XDG_SESSION_STORAGE_KEY);
          return raw === null ? null : JSON.parse(raw);
        })()
      : readVfsStateJson<unknown>(
          VFS_STATE_PATHS.session,
          XDG_SESSION_STORAGE_KEY,
        );
    if (!Array.isArray(parsed)) return null;
    return parsed
      .map(parseSessionWindow)
      .filter((entry): entry is XdgSessionWindow => entry !== null)
      // The id is the app's, and may predate a rename.
      .map((entry) => ({ ...entry, id: currentAppId(entry.id) }));
  } catch {
    return null;
  }
}

function saveXdgSession(
  windows: readonly XdgSessionWindow[],
  storage?: Pick<Storage, "setItem">,
): void {
  try {
    if (storage) {
      storage.setItem(XDG_SESSION_STORAGE_KEY, JSON.stringify(windows));
    } else {
      writeVfsStateJson(VFS_STATE_PATHS.session, windows);
    }
  } catch {
    // ignore storage errors
  }
}

function clearXdgSession(
  storage?: Pick<Storage, "removeItem">,
): void {
  try {
    if (storage) {
      storage.removeItem(XDG_SESSION_STORAGE_KEY);
    } else {
      removeVfsStateFile(VFS_STATE_PATHS.session);
    }
  } catch {
    // ignore storage errors
  }
}

export {
  XDG_SESSION_STORAGE_KEY,
  clearXdgSession,
  loadXdgSession,
  saveXdgSession,
  serializeWindowToXdgSession,
};
export type { SessionTab, SessionWindowInput, XdgSessionWindow };

