/**
 * The system commands the shell runs. UI code asks here; it never builds a
 * command line or calls `piloti.processes` itself
 * (`tests/unit/engine-boundary.test.ts` checks it).
 */
import type { Piloti } from "@/platform/shared/piloti";

export { launchDesktopCommand, runText } from "@/platform/native/exec";
import { commandExists } from "@/platform/native/exec";
export { runPortalRequest } from "@/platform/native/portal-request";
export { readSystemSample } from "@/platform/native/system-stats";
export { listInstalledFontFamilies } from "@/platform/native/gsettings";

type Host = Pick<Piloti, "processes">;
/** What running a program needs: the shell's `piloti`, or an app module's host. */
type Runner = { processes: Pick<Piloti["processes"], "run"> };

/** Whether `bsdtar` is there: Compress and Extract need it. */
export async function hasArchiver(piloti: Piloti): Promise<boolean> {
  return commandExists(piloti, "bsdtar").catch(() => false);
}

/** Starts the first of these programs that is installed; `false` if none is. */
async function launchFirst(piloti: Piloti, commands: readonly string[][]): Promise<boolean> {
  for (const argv of commands) {
    if (await commandExists(piloti, argv[0])) {
      piloti.processes.launch(argv);
      return true;
    }
  }
  return false;
}

/** The viewer GNOME Settings uses, or its older one. */
export function showKeyboardLayout(piloti: Piloti, layout: string, variant = ""): Promise<boolean> {
  return launchFirst(piloti, [
    ["tecla", variant ? `${layout}+${variant}` : layout],
    ["gkbd-keyboard-display", "-l", variant ? `${layout}\t${variant}` : layout],
  ]);
}

/**
 * Stops the desktop through the session script (`run-session.sh`), so the
 * display manager sees a session that ended. `loginctl terminate-session` leaves
 * SDDM with no greeter; it is only the fallback outside that script.
 */
export const LOG_OUT = [
  'if [ -n "$PILOTI_SESSION_PID" ] && kill -TERM "$PILOTI_SESSION_PID" 2>/dev/null; then exit 0; fi',
  'if [ -n "$XDG_SESSION_ID" ]; then loginctl terminate-session "$XDG_SESSION_ID"; else loginctl terminate-user "$USER"; fi',
].join("; ");

/** Ends the session, restarts or powers off. */
export function runPowerAction(piloti: Host, action: "logout" | "restart" | "poweroff") {
  return piloti.processes.run(
    action === "logout"
      ? ["sh", "-c", LOG_OUT]
      : ["systemctl", action === "restart" ? "reboot" : "poweroff"],
  );
}

/** What may name a running app's processes. */
export interface AppProcess {
  pid?: number | null;
  flatpakId?: string;
  execName?: string;
  processName?: string;
  appId?: string;
}

export function escapePkillPattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Force Quit: kills by every name known; the ones that match nothing are ignored. */
export function killAppProcesses(piloti: Host, app: AppProcess): void {
  const run = (argv: string[]) => void piloti.processes.run(argv).catch(() => {});
  if (typeof app.pid === "number" && app.pid > 0) run(["kill", "-9", String(app.pid)]);
  if (app.flatpakId?.includes(".") && !app.flatpakId.startsWith("-")) {
    run(["flatpak", "kill", "--", app.flatpakId]);
  }
  if (app.execName && app.execName !== "flatpak" && !app.execName.startsWith("-")) {
    run(["pkill", "-9", "-x", "--", escapePkillPattern(app.execName)]);
  }
  if (app.processName) {
    run(["pkill", "-9", "-i", "--", escapePkillPattern(app.processName)]);
  }
  if (app.appId && app.appId.trim().length >= 3) {
    run(["pkill", "-9", "-f", "--", escapePkillPattern(app.appId)]);
  }
}

/** Types a chord (`ctrl+shift+t`) into whatever has the keyboard, as real input. */
export async function typeKeyChord(piloti: Host, chord: string): Promise<void> {
  await piloti.processes.run(["domicile", "key", chord]).catch(() => undefined);
}

/** Starts a plugin command's program, without waiting for it. */
export function spawnProgram(piloti: Host, argv: readonly string[]): void {
  void piloti.processes.spawn(argv).catch(() => undefined);
}

/** A line of `sh`, as typed in Piloti Shell. */
/** Opens a file or folder with its default application, as any program would. */
export function openWithDefaultApp(piloti: Runner, path: string): void {
  void piloti.processes.run(["xdg-open", path]).catch(() => undefined);
}

export function runShellLine(piloti: Runner, line: string) {
  return piloti.processes.run(["sh", "-c", line]);
}

const LIST_PROGRAMS = 'IFS=:; for dir in $PATH; do [ -d "$dir" ] && ls -1 "$dir"; done';

/** The names of the programs of `$PATH`. */
export async function listPathPrograms(piloti: Runner): Promise<string[]> {
  const result = await piloti.processes.run(["sh", "-c", LIST_PROGRAMS]);
  return result
    .match({ Ok: (ran) => ran.stdout, Err: () => "" })
    .split("\n")
    .filter(Boolean);
}

/** Whether the file has its execute bit (a real file system only). */
export async function isExecutableFile(piloti: Runner, path: string): Promise<boolean> {
  const result = await piloti.processes.run(["test", "-f", path, "-a", "-x", path]);
  return result.match({ Ok: (ran) => ran.code === 0, Err: () => false });
}

/** `chmod +x` or `-x` on files (a real file system only). */
export async function setExecutable(piloti: Runner, paths: readonly string[], on: boolean): Promise<void> {
  const result = await piloti.processes.run(["chmod", on ? "+x" : "-x", "--", ...paths]);
  result.match({
    Ok: (ran) => {
      if (ran.code !== 0) throw new Error(`chmod: ${ran.stderr?.trim() || `exit ${ran.code}`}`);
    },
    Err: (error) => {
      throw new Error(`chmod: ${error.message}`);
    },
  });
}

/** Moves what is left of `~/.config/Piloti` (capital P) into `~/.config/piloti`. */
export async function mergeConfigDirs(piloti: Host, from: string, into: string): Promise<void> {
  await piloti.processes.run(["sh", "-c", 'mkdir -p "$2" && cp -rn "$1"/. "$2"/ && rm -rf "$1"', "sh", from, into]);
}

// Relative folders are in `$HOME`; theme folders that are links are followed too.
const FOLDERS_STAMP = `n=$#
while [ $n -gt 0 ]; do d=$1; shift; n=$((n-1)); case $d in /*) ;; *) d=$HOME/$d ;; esac; set -- "$@" "$d"; done
for r do for t in "$r"/*; do [ -L "$t" ] && [ -d "$t" ] && set -- "$@" "$t"; done; done
find -H "$@" \\( -type d -o -name index.theme \\) -printf '%p %T@\\n' 2>/dev/null | LC_ALL=C sort | cksum`;

/**
 * A checksum of the icon folders' modification times: it changes when icons are
 * added, removed or renamed. `null` when it can't be told.
 */
export async function readIconFoldersStamp(piloti: Host, dirs: readonly string[]): Promise<string | null> {
  const result = await piloti.processes.run(["sh", "-c", FOLDERS_STAMP, "sh", ...dirs]).catch(() => null);
  const out = result?.match({ Ok: (ran) => ran.stdout.trim(), Err: () => "" });
  // `cksum` of nothing ends in a size of 0.
  return out && !out.endsWith(" 0") ? out : null;
}

/** Broadcasts `message` on the session bus, as `org.piloti.Shell.Message`. */
export function emitShellSignal(piloti: Pick<Piloti, "processes">, message: string): void {
  void piloti.processes.run([
    "gdbus",
    "emit",
    "--session",
    "--object-path",
    "/org/piloti/Shell",
    "--signal",
    "org.piloti.Shell.Message",
    `'${message.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`,
  ]);
}

export interface RendererMemory {
  count: number;
  /** Resident memory of all of them. */
  totalKb: number;
}

/** Chromium's renderer processes: the shell, and one per app module or web page. */
export async function readRendererMemory(piloti: Pick<Piloti, "processes">): Promise<RendererMemory | null> {
  try {
    const out = (await piloti.processes.run(["ps", "-eo", "rss=,args="])).match({
      Ok: (r) => (r.code === 0 ? r.stdout : null),
      Err: () => null,
    });
    return out === null ? null : parseRendererMemory(out);
  } catch {
    return null;
  }
}

export function parseRendererMemory(ps: string): RendererMemory {
  const sizes = ps
    .split("\n")
    .filter((line) => line.includes("--type=renderer"))
    .map((line) => Number.parseInt(line.trim(), 10) || 0);
  return { count: sizes.length, totalKb: sizes.reduce((a, b) => a + b, 0) };
}

/** Resident memory of one process, in kB. */
export async function readProcessMemory(piloti: Pick<Piloti, "processes">, pid: number): Promise<number | null> {
  try {
    return (await piloti.processes.run(["ps", "-o", "rss=", "-p", String(pid)])).match({
      Ok: (r) => (r.code === 0 ? Number.parseInt(r.stdout.trim(), 10) || null : null),
      Err: () => null,
    });
  } catch {
    return null;
  }
}

/** The command name of each process (`ps -o comm`, cut to 15 characters). */
export async function readProcessNames(
  piloti: Pick<Piloti, "processes">,
  pids: readonly number[],
): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  if (pids.length === 0) return names;
  try {
    const out = (await piloti.processes.run(["ps", "-o", "pid=,comm=", "-p", pids.join(",")])).match({
      Ok: (r) => r.stdout,
      Err: () => "",
    });
    for (const line of out.split("\n")) {
      const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
      if (m) names.set(Number(m[1]), m[2]!);
    }
  } catch {
    // No ps: names stay unknown.
  }
  return names;
}
