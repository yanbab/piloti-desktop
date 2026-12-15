/**
 * Messages between the shell and an app module once it runs, as Electron's IPC
 * on what Domicile gives a module:
 *
 * - module to shell: a shell command (`piloti send`), which is answered;
 * - shell to module: a D-Bus signal, `org.piloti.Shell.Message`.
 *
 * A module names itself in its URL (`data/app-modules.ts`), so the shell knows
 * its window. This is not a security boundary: any program of the session can
 * send either.
 */
import type { MimeAppOption } from "@/core/xdg/xdg-mimeapps";
import type { Dbus } from "@domicile-desktop/sdk/desktop/dbus";
import type { Processes } from "@domicile-desktop/sdk/desktop/processes";
import { Bus } from "@domicile-desktop/sdk/system";
import type { Rect } from "@/core/apps/window-controls-overlay";
import type { ShellWindow } from "@/core/ports/shell-host";
import { createCallClient, isShellCallPath, parseShellReply, type ShellCall, type ShellReply } from "@/core/ports/shell-calls";

/** What a module asks the shell to keep it told about. */
export type WatchKey = "windows";

export const IPC_COMMAND = "piloti-ipc";
/** A request to the shell, answered once: close or focus a window. */
export const IPC_REQUEST = "piloti-ipc-do";
export const IPC_SERVICE = "org.piloti.Shell";
export const IPC_SEND = {
  path: "/org/piloti/Shell",
  interface: "org.piloti.Shell",
  member: "Send",
} as const;
export const IPC_SIGNAL = {
  path: "/org/piloti/Shell",
  interface: "org.piloti.Shell",
  member: "Message",
} as const;

/** What a module's window should show: sent whole each time. */
export interface ModuleWindowState {
  menu?: Record<string, { checked?: boolean; disabled?: boolean; hidden?: boolean }>;
  /** The size the app's content wants, without the shell's titlebar. */
  size?: { width: number; height: number };
  /** The app is drawn. */
  ready?: boolean;
  /** Where its own titlebar drags the window (`window-controls-overlay.ts`). */
  dragRegions?: Rect[];
  /** Its titlebar's height: the shell centres its window controls in it. */
  titlebarHeight?: number;
  /** Started in advance, it waits for an `open` message. */
  waiting?: boolean;
  /** What the shell should keep the module told about. */
  watch?: readonly WatchKey[];
}

/**
 * Where the dragged icon and its label sit around the pointer, in px from it,
 * so the shell's ghost takes over from the app's one in the same place and
 * with the same look when the pointer leaves the window.
 */
export interface DragGhostLayout {
  icon: { x: number; y: number; size: number };
  label?: { x: number; y: number; width: number };
  /** The item's whole cell, top-left from the pointer: where it lands from. */
  cell?: { x: number; y: number };
  /**
   * The app's ghost as drawn (an SVG or PNG `data:` URL), its top-left at
   * `x`, `y` from the pointer: shown as it is, emblems and badges included.
   */
  picture?: { url: string; x: number; y: number; width: number; height: number };
  /**
   * Where the dragged items are drawn in the app's page, and the press, in
   * its coordinates: the shell cuts them out of the window's own picture
   * (Domicile's `previewWindow`), pixel for pixel.
   */
  cells?: Array<{ x: number; y: number; width: number; height: number }>;
  press?: { x: number; y: number };
}

/** Most dragged items the shell cuts out of the window's picture. */
export const MAX_GHOST_CELLS = 32;

export type ModuleRequest =
  /** Opens a file or folder with its default app, or the one chosen ("Open With"). */
  | { do: "open"; path: string; kind?: "file" | "directory"; preferApp?: MimeAppOption }
  /** Items dragged out of the window, released at `x`, `y` (the window's coordinates). */
  | { do: "drop-items"; paths: string[]; x: number; y: number; copy: boolean; appNames?: string[] }
  /**
   * A drag of these items started in the window (none: it ended there). Once
   * the pointer leaves the window, the shell gets it: it follows the drag and
   * drops (Domicile gives each move to the surface under the pointer).
   */
  | {
      do: "drag-items";
      paths: string[];
      icon?: string;
      appNames?: string[];
      ghost?: DragGhostLayout;
      lookOnly?: true;
      /**
       * Which drag of the window this is (counted from 1); its end (no paths)
       * carries the same. Requests can arrive out of order: a drag the shell
       * hears of after its end is not followed.
       */
      seq?: number;
    }
  /** A call on the app contract (`ports/shell-calls.ts`); answered by a `reply` message. */
  | ({ do: "call" } & ShellCall)
  /**
   * The user pressed a control in the module's titlebar and moved past the
   * threshold: GNOME-style, the window follows (`on`), until the release (not
   * `on`). `x`, `y` are the pointer in the page's coordinates. The shell sees
   * no press in the page, so the module tells it.
   */
  | { do: "drag-window"; on: boolean; x?: number; y?: number }
  /**
   * A press on an item that may become a drag: the shell takes the window's
   * picture now, so the drag's ghost (cut out of it) is ready when it starts.
   */
  | { do: "drag-prepare" }
  /**
   * A shortcut of a multi-window app (its File ▸ New Window, New Tab, Reopen
   * Closed Tab, Close Tab, Quit, Force Quit), or a double click on its title
   * bar (`zoom`).
   */
  | { do: "window-action"; action: WindowAction };

export const WINDOW_ACTIONS = ["new-window", "new-tab", "reopen-tab", "close-tab", "quit", "force-quit", "zoom"] as const;
export type WindowAction = (typeof WINDOW_ACTIONS)[number];

/**
 * What the shell tells an app of a drag it owns (`drag-items`): to the app it
 * came from, that it draws it now (`outside`: the app hides the items and its
 * own ghost), that it could not take the window's picture and wants the
 * app's drawing of it (`look`), and that it is over (`ended`);
 * to a module window under the pointer, where it is (`over`, in the window's
 * coordinates), that it left (`leave`), and where it was dropped (`drop`).
 * The app the drag came from hears those over its own window too, `self`:
 * it drops in its own grid then.
 */
export type AppDragEvent =
  | { state: "outside" }
  | { state: "look" }
  /** `moved`: the items left the app's folder (it hides them until they are gone). */
  | { state: "ended"; moved?: boolean }
  | { state: "over"; paths: string[]; x: number; y: number; copy?: boolean; self?: true }
  | { state: "leave"; self?: true }
  | { state: "drop"; paths: string[]; x: number; y: number; copy: boolean; appNames?: string[]; self?: true };

/** Longest drawn ghost an app may send: under Linux's 128 KiB for one argument of `piloti send`. */
export const MAX_GHOST_PICTURE = 120_000;

/** A ghost layout of plausible numbers, or undefined. */
function parseGhostLayout(value: unknown): DragGhostLayout | undefined {
  const v = value as { icon?: Record<string, unknown>; label?: Record<string, unknown> } | null;
  const ok = (n: unknown, min = -4096): n is number => typeof n === "number" && Number.isFinite(n) && n >= min && n <= 4096;
  const icon = v?.icon;
  if (!icon || !ok(icon.x) || !ok(icon.y) || !ok(icon.size, 1)) return undefined;
  const { label, picture, cell } = v as {
    label?: Record<string, unknown>;
    picture?: Record<string, unknown>;
    cell?: Record<string, unknown>;
  };
  const url = picture?.url;
  const { cells, press } = v as { cells?: unknown; press?: Record<string, unknown> };
  const rects =
    Array.isArray(cells) && cells.length > 0 && cells.length <= MAX_GHOST_CELLS
      ? cells.flatMap((c: Record<string, unknown> | null) =>
          c && ok(c.x) && ok(c.y) && ok(c.width, 1) && ok(c.height, 1)
            ? [{ x: c.x, y: c.y, width: c.width, height: c.height }]
            : [],
        )
      : [];
  return {
    icon: { x: icon.x, y: icon.y, size: icon.size },
    ...(label && ok(label.x) && ok(label.y) && ok(label.width, 1) ? { label: { x: label.x, y: label.y, width: label.width } } : null),
    ...(cell && ok(cell.x) && ok(cell.y) ? { cell: { x: cell.x, y: cell.y } } : null),
    ...(picture &&
    typeof url === "string" &&
    url.length <= MAX_GHOST_PICTURE &&
    (url.startsWith("data:image/svg+xml") || url.startsWith("data:image/png")) &&
    ok(picture.x) && ok(picture.y) && ok(picture.width, 1) && ok(picture.height, 1)
      ? { picture: { url, x: picture.x, y: picture.y, width: picture.width, height: picture.height } }
      : null),
    ...(rects.length > 0 && press && ok(press.x) && ok(press.y) ? { cells: rects, press: { x: press.x, y: press.y } } : null),
  };
}

/** The real paths among what a drag sent, and with them the apps' names, if they are apps. */
function parseDraggedPaths(paths: unknown, names: unknown): { paths: string[]; appNames?: string[] } {
  const all = Array.isArray(paths) ? paths : [];
  const kept = all.flatMap((p, i) => (typeof p === "string" && p.startsWith("/") ? [{ path: p, i }] : []));
  const appNames = Array.isArray(names) ? kept.map(({ i }) => (typeof names[i] === "string" ? names[i] : "")) : undefined;
  return { paths: kept.map(({ path }) => path), ...(appNames ? { appNames } : null) };
}

/** Reads an `AppDragEvent` back; `null` if it is not one. */
export function parseAppDragEvent(value: unknown): AppDragEvent | null {
  const v = value as Record<string, unknown> | null;
  const { paths, appNames } = parseDraggedPaths(v?.paths, v?.appNames);
  const at = typeof v?.x === "number" && typeof v?.y === "number" && Number.isFinite(v.x) && Number.isFinite(v.y);
  switch (v?.state) {
    case "ended":
      return v.moved === true ? { state: "ended", moved: true } : { state: "ended" };
    case "outside":
      return { state: "outside" };
    case "look":
      return { state: "look" };
    case "leave":
      return v.self === true ? { state: "leave", self: true } : { state: "leave" };
    case "over":
      return at && paths.length > 0
        ? {
            state: "over",
            paths,
            x: v.x as number,
            y: v.y as number,
            ...(v.copy === true ? { copy: true } : null),
            ...(v.self === true ? { self: true as const } : null),
          }
        : null;
    case "drop":
      return at && paths.length > 0
        ? {
            state: "drop",
            paths,
            x: v.x as number,
            y: v.y as number,
            copy: v.copy === true,
            ...(appNames ? { appNames } : null),
            ...(v.self === true ? { self: true as const } : null),
          }
        : null;
    default:
      return null;
  }
}

export type ShellMessage =
  | { to: string; type: "action"; actionId: string }
  /** Send the state again: the shell has just met this window. */
  | { to: string; type: "sync" }
  /** What a window started in advance is to open ("": nothing in particular). */
  | { to: string; type: "open"; path: string }
  /** Whether the shell lays its window controls over the module's titlebar (not as a tab). */
  | { to: string; type: "overlay"; visible: boolean }
  /** The desktop's windows, for a module that watches them. */
  | { to: string; type: "windows"; windows: ShellWindow[] }
  /** The answer to a `call` request. */
  | ({ to: string; type: "reply" } & ShellReply)
  /** A drag the shell owns (`AppDragEvent`). */
  | ({ to: string; type: "drag" } & AppDragEvent);

export const newModuleId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** The words of a state message; encoded so that it stays one word. */
export const stateWords = (id: string, state: ModuleWindowState): string[] => [
  IPC_COMMAND,
  id,
  encodeWord(state),
];

/** Reads `stateWords` back; `null` for another command or a bad message. */
export function parseStateWords(
  words: readonly string[],
): { id: string; state: ModuleWindowState } | null {
  const [command, id, encoded] = words;
  if (command !== IPC_COMMAND || !id) return null;
  const state = decodeWord(encoded);
  return typeof state === "object" && state ? { id, state } : null;
}

/** One word for any JSON value: no spaces, quotes or shell characters. */
const encodeWord = (value: unknown) => encodeURIComponent(JSON.stringify(value));

function decodeWord(word: string | undefined): unknown {
  if (!word) return null;
  try {
    return JSON.parse(decodeURIComponent(word));
  } catch {
    return null;
  }
}

export const requestWords = (id: string, request: ModuleRequest): string[] => [
  IPC_REQUEST,
  id,
  encodeWord(request),
];

/** Reads `requestWords` back; `null` for another command or a bad message. */
export function parseRequestWords(
  words: readonly string[],
): { id: string; request: ModuleRequest } | null {
  const [command, id, encoded] = words;
  if (command !== IPC_REQUEST || !id) return null;
  const request = decodeWord(encoded) as Record<string, unknown> | null;
  const text = (key: string) => (typeof request?.[key] === "string" ? (request[key] as string) : undefined);
  const parsed = ((): ModuleRequest | null => {
    switch (request?.do) {
      case "open": {
        const path = text("path");
        const kind = text("kind");
        const app = request.preferApp as Partial<MimeAppOption> | undefined;
        const preferApp =
          app && typeof app.appId === "string" && typeof app.desktopId === "string"
            ? (app as MimeAppOption)
            : undefined;
        if (!path?.startsWith("/")) return null;
        return {
          do: "open",
          path,
          ...(kind === "file" || kind === "directory" ? { kind } : null),
          ...(preferApp ? { preferApp } : null),
        };
      }
      case "drop-items": {
        const { paths, appNames } = parseDraggedPaths(request.paths, request.appNames);
        const { x, y } = request;
        if (paths.length === 0 || typeof x !== "number" || typeof y !== "number") return null;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return { do: "drop-items", paths, x, y, copy: request.copy === true, ...(appNames ? { appNames } : null) };
      }
      case "drag-items": {
        const { paths, appNames } = parseDraggedPaths(request.paths, request.appNames);
        const icon = text("icon");
        const ghost = parseGhostLayout(request.ghost);
        return {
          do: "drag-items",
          paths,
          ...(icon?.startsWith("data:image/") ? { icon } : null),
          ...(appNames ? { appNames } : null),
          ...(ghost ? { ghost } : null),
          // Only the look of the drag in progress, drawn late: never starts one.
          ...(request.lookOnly === true ? { lookOnly: true as const } : null),
          ...(typeof request.seq === "number" && Number.isSafeInteger(request.seq) && request.seq > 0 ? { seq: request.seq } : null),
        };
      }
      case "call": {
        const callId = text("callId");
        const path = request.path;
        if (!callId || !isShellCallPath(path)) return null;
        return { do: "call", callId, path, args: Array.isArray(request.args) ? request.args : [] };
      }
      case "drag-window": {
        const { x, y } = request;
        const at = typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y);
        return { do: "drag-window", on: request.on === true, ...(at ? { x, y } : null) };
      }
      case "drag-prepare":
        return { do: "drag-prepare" };
      case "window-action":
        return WINDOW_ACTIONS.find((a) => a === request.action)
          ? { do: "window-action", action: request.action as WindowAction }
          : null;
      default:
        return null;
    }
  })();
  return parsed ? { id, request: parsed } : null;
}

export interface ChannelHost {
  processes: Pick<Processes, "run">;
  dbus: Pick<Dbus, "match"> & Partial<Pick<Dbus, "call">>;
}

/** The module's end. */
export function createModuleChannel({ processes, dbus }: ChannelHost, id: string) {
  let state: ModuleWindowState = {};
  let tail: Promise<unknown> = Promise.resolve();
  const listeners = new Set<(actionId: string) => void>();
  const overlayListeners = new Set<(visible: boolean) => void>();
  const windowListeners = new Set<(windows: ShellWindow[]) => void>();
  const dragListeners = new Set<(event: AppDragEvent) => void>();
  const watching = new Set<WatchKey>();
  let opened: ((path: string | null) => void) | null = null;

  const run = async (words: string[]) => {
    if (typeof dbus.call === "function") {
      try {
        const called = await dbus.call({
          bus: Bus.Session,
          destination: IPC_SERVICE,
          ...IPC_SEND,
          signature: "s",
          body: [JSON.stringify(words)],
        });
        if (called.isOk()) return;
      } catch {
        // Fall through to `piloti send` before the bridge is ready.
      }
    }
    try {
      const ran = await processes.run(["piloti", "send", ...words]);
      const problem = ran.match({
        Ok: (r) => (r.code === 0 ? null : r.stderr),
        Err: (e) => e.message,
      });
      // Refused while the screen is locked: the next change or `sync` resends.
      if (problem) console.warn("[piloti] the shell did not answer:", problem);
    } catch (error) {
      console.warn("[piloti] could not reach the shell", error);
    }
  };
  // One at a time, so an older state cannot arrive after a newer one. Each send
  // costs a program launch, so changes made while one waits share it: it
  // carries the state as it is when it runs.
  let stateQueued = false;
  const send = () => {
    if (stateQueued) return tail;
    stateQueued = true;
    return (tail = tail.then(() => {
      stateQueued = false;
      return run(stateWords(id, state));
    }));
  };

  const calls = createCallClient((call) => void request({ do: "call", ...call }));
  const receive = (body: unknown) => {
    let message: ShellMessage;
    try {
      message = JSON.parse(String(body)) as ShellMessage;
    } catch {
      return;
    }
    if (message?.to !== id) return;
    if (message.type === "sync") void send();
    else if (message.type === "open") opened?.(message.path || null);
    else if (message.type === "action") listeners.forEach((l) => l(message.actionId));
    else if (message.type === "overlay") overlayListeners.forEach((l) => l(message.visible !== false));
    else if (message.type === "drag") {
      const event = parseAppDragEvent(message);
      if (event) dragListeners.forEach((l) => l(event));
    } else if (message.type === "windows" && Array.isArray(message.windows)) {
      windowListeners.forEach((l) => l(message.windows));
    } else if (message.type === "reply") {
      const reply = parseShellReply(message);
      if (reply) calls.receive(reply);
    }
  };

  const signals = dbus.match({ bus: Bus.Session, ...IPC_SIGNAL });
  void signals.then((result) =>
    result.match({
      Err: async (e) => console.warn("[piloti] cannot hear the shell:", e.message),
      Ok: async ({ items }) => {
        const reader = items.getReader();
        for (;;) {
          const next = await reader.read();
          if (next.done) return;
          // `Missed` (the compositor restarted) has no signal.
          const signal = "item" in next.value ? next.value.item : undefined;
          if (signal) receive(signal.body[0]);
        }
      },
    }),
  );

  const request = (req: ModuleRequest) => (tail = tail.then(() => run(requestWords(id, req))));

  const publish = (patch: ModuleWindowState) => {
    const next = { ...state, ...patch };
    if (JSON.stringify(next) === JSON.stringify(state)) return tail;
    state = next;
    return send();
  };

  return {
    publish,
    onAction(listener: (actionId: string) => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Says this window waits, and resolves with what the shell gives it to open. */
    async waitForOpen(): Promise<string | null> {
      const path = new Promise<string | null>((resolve) => (opened = resolve));
      await signals;
      void publish({ waiting: true });
      const given = await path;
      opened = null;
      void publish({ waiting: false });
      return given;
    },
    onOverlay(listener: (visible: boolean) => void) {
      overlayListeners.add(listener);
      return () => void overlayListeners.delete(listener);
    },
    onWindows(listener: (windows: ShellWindow[]) => void) {
      windowListeners.add(listener);
      return () => void windowListeners.delete(listener);
    },
    /** Starts or stops asking the shell to keep this module told of `key`. */
    watch(key: WatchKey, on: boolean) {
      if (on === watching.has(key)) return tail;
      if (on) watching.add(key);
      else watching.delete(key);
      return publish({ watch: [...watching] });
    },
    onDrag(listener: (event: AppDragEvent) => void) {
      dragListeners.add(listener);
      return () => void dragListeners.delete(listener);
    },
    /** Asks the shell for something; after the states already sent. */
    request,
    /** A call on the app contract: resolves with the shell's result. */
    call: calls.call,
  };
}
