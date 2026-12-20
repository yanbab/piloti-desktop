/**
 * `AppHost` for a Domicile app module: its own process, with only Domicile's
 * `files`, `processes` and `dbus`. Paths are relative to the home folder, so
 * nothing here needs to know where it is.
 */
import { must, readHostText } from "@/core/files/host-result";
import { emitShellEvent } from "@/core/windows/shell-events";
import {
  documentHash,
  MODULE_MOVES_DIR,
  MODULE_MOVES_FILE,
  SPARE_REQUEST,
  type ModuleMove,
} from "@/core/data/app-modules";
import { baseName, joinPath, parentPath } from "@/core/ports/vfs";
import { Bus } from "@domicile-desktop/sdk/system";
import { chooseFilesWithPortal } from "@/platform/shared/portal-file-chooser";
import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { createModuleApps } from "@/core/apps/module-apps";
import { createModuleState } from "@/core/apps/module-state";
import { createModuleShell } from "@/core/apps/module-shell";
import { createShellCalls, SHELL_API_VERSION } from "@/core/ports/shell-calls";
import {
  type AppDragEvent,
  type ChannelHost,
  createModuleChannel,
  newModuleId,
  type ModuleRequest,
  type ModuleWindowState,
} from "@/core/apps/module-channel";
import { parseIniText, serializeIniText } from "@/core/config/ini";
import { MENU_STATE_EVENT } from "@/platform/shared/app-bridge";
import { openDesktopSettings, type ModuleSettingsHost } from "@/platform/shared/app-module-desktop";
import { setEmblems } from "@/platform/native/gio";
import { createModuleEmblemStorage } from "@/platform/native/emblem-storage";
import { MANAGED_GNOME_EMBLEMS, setEmblemPersist, setEmblemStorage } from "@/platform/shared/emblems";
import { createNativeVfs, type NativeVfsHost } from "@/platform/shared/app-module-vfs";
import { setSettingsBackend } from "@/core/state/settings";
import { retainVfsWatch } from "@/platform/shared/vfs-query";
import type { AppHost, DocumentHost } from "@/core/ports/app-host";
import type { Vfs } from "@/core/ports/vfs";
import type { SettingsBackend } from "@/core/ports/settings";

const STATE_DIR = ".local/state/piloti";
/** How long a closing window waits for its last state to be written. */
const LAST_WRITE_MS = 2000;
const APP_SETTINGS = ".config/piloti/apps";

export type ModuleFiles = NativeVfsHost["files"];

export async function readModuleText(files: ModuleFiles, path: string): Promise<string | null> {
  const r = await files.readText(path).catch(() => null);
  return r ? r.unwrapOr(null as unknown as string) : null;
}

/** The app's own settings file, held in memory, written through and followed. */
async function moduleSettings(
  files: ModuleFiles,
  appId: string,
  watchDir: (dir: string, onChange: () => void) => () => void,
): Promise<SettingsBackend> {
  const path = `${APP_SETTINGS}/${appId}.ini`;
  // There but unreadable: shown with the defaults, which are not written over it.
  let readable = true;
  const raw = await readHostText(files, path).catch((error) => {
    console.warn("[piloti] settings not read, changes will not be saved", error);
    readable = false;
    return null;
  });
  let ini = raw ? parseIniText(raw) : {};
  let known = raw ?? "";
  const listeners = new Map<string, Set<() => void>>();
  const all = new Set<() => void>();

  const change = (schema: string, key: string, value: string | null) => {
    const section = { ...ini[schema] };
    if (value === null) delete section[key];
    else section[key] = value;
    ini[schema] = section;
    known = serializeIniText(ini);
    const text = known;
    if (readable) void files
      .createDir(APP_SETTINGS)
      .then(() => must(files.write(path, text), path))
      .catch((error) => console.warn(`[piloti] could not save ${path}`, error));
    listeners.get(schema)?.forEach((l) => l());
    all.forEach((l) => l());
  };

  // Changed by the shell, or by another window of the app.
  await files.createDir(APP_SETTINGS).catch(() => {});
  watchDir(APP_SETTINGS, () => {
    void readModuleText(files, path).then((text) => {
      if (text === null) return;
      readable = true;
      if (text === known) return;
      known = text;
      ini = parseIniText(text);
      listeners.forEach((set) => set.forEach((l) => l()));
      all.forEach((l) => l());
    });
  });

  return {
    read: (schema, key) => ini[schema]?.[key],
    write: (schema, key, value) => change(schema, key, value),
    reset: (schema, key) => change(schema, key, null),
    subscribe(schema, listener) {
      const set = listeners.get(schema) ?? new Set();
      listeners.set(schema, set.add(listener));
      return () => void set.delete(listener);
    },
    subscribeAll(listener) {
      all.add(listener);
      return () => void all.delete(listener);
    },
    writeBatch: (changes) => changes.forEach((c) => change(c.schema, c.key, c.value)),
  };
}

export interface ModuleHostOptions {
  /** Names the app's settings file. */
  appId: string;
  /** The state keys the app reads, loaded before it mounts. */
  stateKeys?: readonly string[];
  /**
   * Called as soon as files can be read, with what the window was opened with:
   * what its first drawing shows can be read while the settings are.
   */
  prepare?: (vfs: Vfs, openFile: string | null) => void;
}

export type ModuleDomicile = NativeVfsHost &
  ModuleSettingsHost &
  ChannelHost & { dbus: Pick<AppDomicile["dbus"], "call" | "match"> };

export async function createAppModuleHost(
  domicile: ModuleDomicile,
  { appId, stateKeys = [], prepare }: ModuleHostOptions,
) {
  const { files } = domicile;
  const home = (await files.stat(".")).unwrapOr(undefined as never)?.realPath ?? "";

  const state = await createModuleState(
    {
      read: (key) => readModuleText(files, `${STATE_DIR}/${key}.json`),
      async write(key, text) {
        await files.createDir(STATE_DIR);
        await must(files.write(`${STATE_DIR}/${key}.json`, text), key);
      },
    },
    stateKeys,
  );
  addEventListener("pagehide", () => void state.flush());

  const vfs = createNativeVfs(domicile);
  // Emblems set in this window go into the file, as in the shell: kept in
  // memory only, the next listing of the folder would take them off again.
  setEmblemPersist((path, names) =>
    setEmblems(domicile.processes, path, names, MANAGED_GNOME_EMBLEMS).catch((error: unknown) =>
      console.warn("[piloti] cannot set emblems of", path, error),
    ),
  );
  const watchDir = (dir: string, onChange: () => void) =>
    retainVfsWatch(vfs, `${home}/${dir}`, onChange);
  // Menus: the app uses the same window events as in the shell, under the name
  // the shell finds in this module's URL.
  const instance = newModuleId();
  const channel = createModuleChannel(domicile, instance);
  const nameWindow = (document: string) => {
    if (typeof window !== "undefined") history.replaceState(null, "", documentHash(document, instance));
  };
  /** Started in advance (`spare-module.ts`): what to open comes later, through this. */
  let given: Promise<string | null> | null = null;
  const waitForRequest = async (): Promise<string | null> => {
    nameWindow(SPARE_REQUEST);
    const path = await channel.waitForOpen();
    nameWindow("");
    return path;
  };
  const takeRequest = async (): Promise<string | null> => {
    const request = `.cache/piloti/${appId}-open`;
    const path = (await readModuleText(files, request))?.trim() || null;
    if (path) {
      await files.write(request, "").catch((err) => {
        console.warn(`[module-host] failed to clear request file ${request}`, err);
      });
    }
    if (path !== SPARE_REQUEST) return path;
    given = waitForRequest();
    return null;
  };
  let openFile = prepare ? takeRequest() : null;
  // Read together: a window opens once all of them are in.
  const desktopSettings = openDesktopSettings(domicile, home, watchDir);
  const userDirsText = readModuleText(files, ".config/user-dirs.dirs");
  const ownSettings = moduleSettings(files, appId, watchDir);
  if (appId === "files") {
    const favorites = `${STATE_DIR}/favorites.json`;
    await files.createDir(STATE_DIR).catch(() => {});
    setEmblemStorage(
      await createModuleEmblemStorage({
        read: () => readHostText(files, favorites),
        write: (text) => must(files.write(favorites, text), favorites),
        watch: (onChange) => void watchDir(STATE_DIR, onChange),
      }),
    );
  }
  // Once emblems have their place: a listing brings them along.
  if (prepare) void openFile?.then((path) => prepare(vfs, path));
  setSettingsBackend(await ownSettings);

  // Read by now in an app with `prepare`, and a window that waits has its name.
  if (prepare) await openFile;
  if (!given) nameWindow("");
  if (typeof window !== "undefined") {
    window.addEventListener(MENU_STATE_EVENT, (e) => {
      const { windowId, state } = (e as CustomEvent).detail ?? {};
      if (windowId === instance) void channel.publish({ menu: state });
    });
    channel.onAction((actionId) => {
      emitShellEvent("piloti:app-action", { windowId: instance, actionId });
    });
  }

  const host: AppHost = {
    vfs,
    userDir: () => `${home}/Desktop`,
    // Domicile is the notification server: the standard call reaches it.
    notify: ({ summary, body = "" }) =>
      void domicile.dbus.call({
        bus: Bus.Session,
        destination: "org.freedesktop.Notifications",
        path: "/org/freedesktop/Notifications",
        interface: "org.freedesktop.Notifications",
        member: "Notify",
        signature: "susssasa{sv}i",
        body: ["Piloti", 0, "", summary, body, [], {}, -1],
      }),
    apps: createModuleApps(domicile, (appId, options) => channel.call("apps.launch", [appId, options])),
    readState: (key, isValid) => {
      const value = state.read(key);
      return isValid(value) ? value : null;
    },
    writeState: state.write,
    close: () => window.close(),
    chooseFiles: (options) => chooseFilesWithPortal(domicile.dbus, options),
  };

  const desktop = await desktopSettings;
  // The real Desktop folder from ~/.config/user-dirs.dirs (e.g. "Bureau").
  const userDirs = await userDirsText;
  const desktopDir =
    /^XDG_DESKTOP_DIR="?\$HOME\/([^"\n]+)"?/m.exec(userDirs ?? "")?.[1]?.replace(/\/+$/, "") ?? "Desktop";
  host.userDir = () => `${home}/${desktopDir}`;

  const calls = createShellCalls(channel.call);
  // A module and a shell of other versions say so, instead of failing call by call.
  void calls.apiVersion().then(
    (version) => {
      if (version !== SHELL_API_VERSION)
        console.warn(`[piloti] ${appId} is built for shell API ${SHELL_API_VERSION}, the shell has ${version}`);
    },
    () => console.warn(`[piloti] ${appId}: the shell does not know its API version (an older shell?)`),
  );

  return {
    host,
    home,
    /** This window's name in the shell. */
    instance,
    /** What this window shows, in its URL: the shell reopens it there. */
    nameWindow,
    /** What the app remembers; a window about to close waits until it is written. */
    state: { pending: state.pending, flush: state.flush },
    publish: (patch: ModuleWindowState) => void channel.publish(patch),
    /** The shell says whether its window controls lie over this window's titlebar. */
    onOverlay: (listener: (visible: boolean) => void) => channel.onOverlay(listener),
    /** What the shell did with a drag this window handed it (`drag-items`). */
    onDrag: (listener: (event: AppDragEvent) => void) => channel.onDrag(listener),
    /** The shell asks this window to close its open menu or popup (one on screen at a time). */
    onClosePopups: (listener: () => void) => channel.onClosePopups(listener),
    /** Keys typed while this window started, handed over once it has drawn. */
    onTypeahead: (listener: (text: string) => void) => channel.onTypeahead(listener),
    /** The desktop's windows, through the shell. */
    shell: createModuleShell(channel),
    /** The app contract: `calls.apps.list()`, `calls.windows.focus(id)`… answered by the shell. */
    calls,
    /** Asks the shell to launch an app or open a file. */
    request: (request: ModuleRequest) => void channel.request(request),
    processes: domicile.processes,
    desktop,
    /**
     * Set in a window started in advance: it draws itself, then gets what to
     * open here, and says itself when that is drawn (`ready`).
     */
    given: given as Promise<string | null> | null,
    watchDir,
    /** The file the shell asked this window to open, once. */
    takeOpenFile(): Promise<string | null> {
      const first = openFile;
      openFile = null;
      return first ?? takeRequest();
    },
  };
}

/** `DocumentHost` for a module holding a file: names, renames and closing. */
export async function createModuleDocumentHost(
  module: Awaited<ReturnType<typeof createAppModuleHost>>,
  files: ModuleFiles,
  untitled: () => string,
): Promise<DocumentHost> {
  const { host, instance, watchDir } = module;
  const general = parseIniText((await readModuleText(files, ".config/piloti/general.ini")) ?? "");
  await files.createDir(MODULE_MOVES_DIR).catch(() => {});
  const readMoves = async (): Promise<ModuleMove[]> => {
    try {
      return JSON.parse((await readModuleText(files, MODULE_MOVES_FILE)) || "[]") as ModuleMove[];
    } catch {
      return [];
    }
  };
  // Files dropped on the window: the first is opened, as the shell's own windows do.
  module.onDrag((event) => {
    if (event.state !== "drop" || event.appNames || !event.paths[0]) return;
    emitShellEvent("piloti:app-action", { windowId: instance, actionId: `piloti:open-path:${event.paths[0]}` });
  });
  // Moves made before this window opened are not for it.
  let seen = Math.max(0, ...(await readMoves()).map((m) => m.seq));

  return {
    ...host,
    normalizePath: (path) => path.replace(/\/+/g, "/"),
    async rename(path, name) {
      const to = joinPath(parentPath(path), name);
      return host.vfs.move(path, to).then(
        () => to,
        () => null,
      );
    },
    opened(path) {
      history.replaceState(null, "", documentHash(path ?? "", instance));
      document.title = path ? baseName(path) : untitled();
    },
    onRenamed: (listener) =>
      // The folder: a watch on a replaced file reports only once.
      watchDir(MODULE_MOVES_DIR, () => {
        void readMoves().then((moves) => {
          for (const move of moves) {
            if (move.seq <= seen) continue;
            seen = move.seq;
            listener({ oldPath: move.from, newPath: move.to });
          }
        });
      }),
    confirmUnsavedOnClose: () => {
      const v = general.Windows?.["confirm-unsaved-on-close"];
      return v === "true" || v === "1";
    },
    guardClose(mustAsk, ask) {
      let leaving = false;
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (leaving) return;
        if (!mustAsk()) {
          // The page would be gone before its last state is written.
          if (!module.state.pending()) return;
          event.preventDefault();
          event.returnValue = "";
          leaving = true;
          const late = new Promise((resolve) => setTimeout(resolve, LAST_WRITE_MS));
          void Promise.race([module.state.flush(), late]).then(() => window.close());
          return;
        }
        // The shell answers "stay"; the app then asks in its own window.
        event.preventDefault();
        event.returnValue = "";
        ask();
      };
      addEventListener("beforeunload", onBeforeUnload);
      return () => removeEventListener("beforeunload", onBeforeUnload);
    },
    onBeforeClose: () => () => {},
    close: () => window.close(),
    bridge: {
      setTitle: (title) => {
        document.title = title;
      },
      closeWindow: () => window.close(),
    },
  };
}
