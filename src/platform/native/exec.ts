import type { Piloti } from "@/platform/shared/piloti";
import {
  ensureXwaylandSatellite,
  getCachedXwaylandDisplay,
  getCachedXresourcesFile,
} from "./xwayland";
import { getEngine } from "@/core/ports/engine";
import { inAppScope } from "@/core/apps/app-scope";
export { commandExists, runText } from "@/core/util/run-command";
import {
  beginStartupNotification,
  endStartupNotification,
} from "@/core/apps/startup-notification";

export function hashPathKey(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Reads a stream to its end and drops it. Not `cancel()`: the engine goes on
 * writing what the app prints, and each chunk is then an uncaught error.
 */
export function discardOutput(stream: ReadableStream<Uint8Array>): void {
  void stream.pipeTo(new WritableStream()).catch(() => undefined);
}

/**
 * `{ DISPLAY }` for a program that may be an X11 client (a terminal session, a
 * plugin command), starting `xwayland-satellite` on demand; `undefined` when
 * there is no X11 support (the browser demo, no satellite installed).
 */
export async function x11Environment(piloti: Piloti): Promise<Record<string, string> | undefined> {
  if (!getEngine().capabilities.systemServices) return undefined;
  const display = getCachedXwaylandDisplay() ?? (await ensureXwaylandSatellite(piloti).catch(() => null));
  if (!display) return undefined;
  return x11DisplayEnv(display);
}

/**
 * XENVIRONMENT: Athena, Motif and xterm programs read the Adwaita colors and font before they
 * connect (the xrdb merge in the satellite wrapper comes too late for the program that starts Xwayland).
 */
function x11DisplayEnv(display: string): Record<string, string> {
  const resources = getCachedXresourcesFile();
  return resources ? { DISPLAY: display, XENVIRONMENT: resources } : { DISPLAY: display };
}

let launchEnv: Record<string, string> = {};

/** Variables every program started by the shell gets (the theme's Qt style), kept up to date by `applyTheme`. */
export function setLaunchEnv(env: Record<string, string>): void {
  launchEnv = env;
}

/**
 * Launches a Linux / XDG command using the compositor's native environment
 * (matching CLI launches), optionally overriding `cwd` or `extraEnv`.
 * Automatically provides `DISPLAY` via `xwayland-satellite` on Linux when needed.
 */
export function launchDesktopCommand(
  piloti: Piloti,
  argv: readonly string[],
  options?: {
    cwd?: string;
    extraEnv?: Record<string, string>;
    /**
     * The app being started: its startup notification (the dock bounce) begins
     * now and ends if the program does not start or ends with an error.
     */
    startup?: string;
    /** Called if the program does not start or ends with an error. */
    onFailed?: () => void;
  }
): void {
  if (argv.length === 0) return;

  const startup = options?.startup;
  if (startup) beginStartupNotification(startup);
  const onFailed =
    startup || options?.onFailed
      ? () => {
          if (startup) endStartupNotification(startup);
          options?.onFailed?.();
        }
      : undefined;

  const isBrowserMock = !getEngine().capabilities.systemServices;

  const command = isBrowserMock ? argv : inAppScope(argv);

  const spawnWithEnv = (resolvedEnv?: Record<string, string>) => {
    const mergedEnv =
      isBrowserMock || Object.keys(launchEnv).length === 0
        ? resolvedEnv || options?.extraEnv
          ? { ...resolvedEnv, ...options?.extraEnv }
          : undefined
        : { ...launchEnv, ...resolvedEnv, ...options?.extraEnv };

    if (
      options?.cwd ||
      onFailed ||
      (mergedEnv && Object.keys(mergedEnv).length > 0)
    ) {
      piloti.processes
        .spawn(command, {
          cwd: options?.cwd,
          env: mergedEnv,
        })
        .then((res) => {
          res.match({
            Ok: (sub) => {
              discardOutput(sub.stdout);
              discardOutput(sub.stderr);
              if (onFailed) {
                void sub.exited
                  .then((done) =>
                    done.match({
                      Ok: (exit) => {
                        if (exit.code !== 0) onFailed();
                      },
                      Err: onFailed,
                    })
                  )
                  .catch(() => {});
              }
            },
            Err: () => {
              if (onFailed) onFailed();
              else piloti.processes.launch(command);
            },
          });
        })
        .catch(() => {
          piloti.processes.launch(command);
        });
      return;
    }

    piloti.processes.launch(command);
  };

  if (isBrowserMock || options?.extraEnv?.DISPLAY) {
    spawnWithEnv();
    return;
  }

  const cachedDisplay = getCachedXwaylandDisplay();
  if (cachedDisplay) {
    spawnWithEnv(x11DisplayEnv(cachedDisplay));
    return;
  }

  void ensureXwaylandSatellite(piloti)
    .then((display) => {
      spawnWithEnv(display ? x11DisplayEnv(display) : undefined);
    })
    .catch(() => {
      spawnWithEnv();
    });
}

