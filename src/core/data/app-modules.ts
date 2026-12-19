/**
 * Our Domicile app modules (see docs/ARCHITECTURE.md). A module's window
 * arrives as a browser window at `domicile://app-<hash>/`, where hash is the
 * first 32 hex digits of SHA-256 of the module's directory. Hashing the
 * directories of the modules we ship lets the shell recognise them.
 */
export interface AppModuleDef {
  id: string;
  /** The app its windows belong to, when not `id` (menus, Dock icon). */
  appId?: string;
  dir: string;
  /** The module draws its own header; the shell adds only controls + drag strip. */
  csd: boolean;
  /** Pixels reserved by the module's header: shell controls at the edges (whichever side the button layout uses), module buttons next to them. */
  drag?: { left: number; right: number; height: number };
  /** Its window's first and smallest size, for an app smaller than a web page. */
  size?: { width: number; height: number };
}

const APPS_ROOT = "/usr/share/piloti-desktop/apps";

export const APP_MODULES: readonly AppModuleDef[] = [
  // The basic keypad; the module then asks for the size it needs.
  {
    id: "calculator",
    dir: `${APPS_ROOT}/calculator`,
    csd: false,
    size: { width: 196, height: 320 },
  },
  // Applications (Flatpak & updates), drawn with its own header.
  {
    id: "applications",
    dir: `${APPS_ROOT}/applications`,
    csd: true,
    drag: { left: 96, right: 200, height: 36 },
    size: { width: 860, height: 560 },
  },
  { id: "images", dir: `${APPS_ROOT}/images`, csd: false, size: { width: 640, height: 480 } },
  { id: "selfies", dir: `${APPS_ROOT}/selfies`, csd: false, size: { width: 520, height: 420 } },
  // Folders' windows are the app `nautilus` (`files` is its component).
  {
    id: "files",
    appId: "nautilus",
    dir: `${APPS_ROOT}/files`,
    csd: true,
    drag: { left: 96, right: 200, height: 36 },
    size: { width: 860, height: 540 },
  },
  {
    id: "monitor",
    dir: `${APPS_ROOT}/monitor`,
    // Its own header, so the coloured background reaches the top.
    csd: true,
    drag: { left: 96, right: 96, height: 36 },
    size: { width: 600, height: 700 },
  },
  // DevTools' trace of the shell: reads it over the app contract (`devlog.read`).
  {
    id: "logs",
    dir: `${APPS_ROOT}/logs`,
    csd: true,
    drag: { left: 300, right: 260, height: 36 },
    size: { width: 760, height: 480 },
  },
  // No toolbar: a strip along the top holds the controls and moves the window.
  {
    id: "terminal",
    dir: `${APPS_ROOT}/terminal`,
    csd: true,
    drag: { left: 96, right: 96, height: 36 },
    size: { width: 720, height: 460 },
  },
  {
    id: "texts",
    dir: `${APPS_ROOT}/texts`,
    csd: true,
    drag: { left: 96, right: 200, height: 36 },
  },
];

const byHash = new Map<string, AppModuleDef>();

export async function initAppModules(): Promise<void> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return;
  for (const mod of APP_MODULES) {
    const digest = await subtle.digest("SHA-256", new TextEncoder().encode(mod.dir));
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    byHash.set(hex.slice(0, 32), mod);
  }
}

export const DEMO_APP_URL_PREFIX = "piloti-app://";

export const demoAppModuleUrl = (id: string): string => `${DEMO_APP_URL_PREFIX}${id}`;

export function resolveAppModuleByUrl(url: string | undefined): AppModuleDef | undefined {
  if (url?.startsWith(DEMO_APP_URL_PREFIX)) {
    const id = url.slice(DEMO_APP_URL_PREFIX.length).split(/[?#/]/)[0];
    return id ? APP_MODULES.find((m) => m.id === id) : undefined;
  }
  const m = /^domicile:\/\/app-([0-9a-f]{32})/.exec(url ?? "");
  return m ? byHash.get(m[1]!) : undefined;
}

/**
 * The shell and a module share only the module's URL and the disk. After `#` a
 * module puts its open file and the name it goes by (`lib/apps/module-channel.ts`);
 * the shell leaves the moves of files in `MODULE_MOVES_FILE`.
 */
export const documentHash = (path: string, instance?: string) =>
  `#${encodeURIComponent(path)}${instance ? `&i=${instance}` : ""}`;

export function moduleDocument(url: string | undefined): string | null {
  const hash = url?.split("#")[1]?.split("&")[0];
  if (!hash) return null;
  try {
    return decodeURIComponent(hash);
  } catch {
    return null;
  }
}

export const moduleInstance = (url: string | undefined): string | null =>
  /#[^#]*&i=([a-z0-9-]+)$/.exec(url ?? "")?.[1] ?? null;

/** Asked of a window started in advance: wait for what to open. No path starts so. */
export const SPARE_REQUEST = "piloti:wait";

export const MODULE_MOVES_DIR = ".cache/piloti/moves";
export const MODULE_MOVES_FILE = `${MODULE_MOVES_DIR}/moves.json`;

export interface ModuleMove {
  /** Rises with each move, also across shell restarts. */
  seq: number;
  from: string;
  to: string;
}

/**
 * The app a web view window belongs to. Our modules are known by their URL:
 * Domicile may list one as a plain page, which would make it the Browser's.
 */
export function webViewAppId(
  view: { id: string | number; url: string; appId?: string; isApp?: boolean },
  webAppId?: string,
): string {
  return (
    resolveAppModuleByUrl(view.url)?.appId ||
    resolveAppModuleByUrl(view.url)?.id ||
    view.appId ||
    webAppId ||
    (view.isApp ? `webview:${view.id}` : "browser")
  );
}

/** The app whose settings a module follows: Folders' module is `files`, its app `nautilus`. */
export const moduleAppId = (id: string): string => APP_MODULES.find((m) => m.id === id)?.appId ?? id;
