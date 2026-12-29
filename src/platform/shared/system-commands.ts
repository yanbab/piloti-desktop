/**
 * The system commands the shell runs. UI code asks here; it never builds a
 * command line or calls `piloti.processes` itself
 * (`tests/unit/engine-boundary.test.ts` checks it).
 */
import { Bus } from "@domicile-desktop/sdk/system";
import { hostFiles } from "@/core/files/host-files";
import { must } from "@/core/files/host-result";
import type { SystemKeyboard } from "@/core/keyboard/system-keyboard";
import { inAppScope } from "@/core/apps/app-scope";
import { getEngine } from "@/core/ports/engine";
import { baseName } from "@/core/ports/vfs";
import { MIN_CONTENT_QUERY, walkSearch, type FileHit } from "@/core/files/file-search";
import {
  parseProtectionStatus,
  parseRestorePoints,
  type ProtectionStatus,
  type RestorePoint,
} from "@/core/versions/restore-points";
import { parseX11WindowMenuProps, type X11WindowMenuInfo } from "@/core/xdg/xdg-x11-window-menu";
import type { Piloti } from "@/platform/shared/piloti";

export { launchDesktopCommand, runText } from "@/platform/native/exec";
import { commandExists, discardOutput, launchDesktopCommand, runText, x11Environment } from "@/platform/native/exec";
import { getCachedXwaylandDisplay } from "@/platform/native/xwayland";
export { runPortalRequest } from "@/platform/native/portal-request";
export { readSystemSample } from "@/platform/native/system-stats";
export { listInstallDisks, startInstall, type RunningInstall } from "@/platform/native/installer";
export { readStorageUsage } from "@/platform/native/storage-usage";
export { listInstalledFontFamilies } from "@/platform/native/gsettings";
export {
  lockSharing,
  readSharingState,
  unlockSharing,
  setLocalHostname,
  setSharingServiceEnabled,
  SHARING_PROVIDERS,
  type SharingContext,
  type SharingProvider,
  type SharingServiceState,
  type SharingState,
} from "@/platform/native/sharing";
export {
  listTimeZones,
  readDateTimeState,
  setAutomaticTime,
  setSystemTime,
  setTimeZone,
} from "@/platform/native/date-time";
export {
  readDisplayManagerState,
  setDisplayManager,
} from "@/platform/native/display-manager";

type Host = Pick<Piloti, "processes">;
/** What running a program needs: the shell's `piloti`, or an app module's host. */
type Runner = { processes: Pick<Piloti["processes"], "run"> };

/** Whether `bsdtar` is there: Compress and Extract need it. */
export async function hasArchiver(piloti: Piloti): Promise<boolean> {
  return commandExists(piloti, "bsdtar").catch(() => false);
}

/** Returns the subset of `commands` found in `$PATH` (one subprocess). */
export async function probeAvailableCommands(
  piloti: Host,
  commands: readonly string[],
): Promise<Set<string>> {
  if (commands.length === 0) return new Set();
  const res = await piloti.processes.run([
    "sh",
    "-c",
    'for c in "$@"; do command -v "$c" >/dev/null 2>&1 && printf "%s\\n" "$c"; done',
    "sh",
    ...commands,
  ]);
  return res.match({
    Ok: (ran) =>
      new Set(
        (ran.stdout ?? "")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    Err: () => new Set(),
  });
}

export interface DirEntryAccess {
  readable: boolean;
  writable: boolean;
  executable: boolean;
}

/** Batch-probes read/write/execute flags for entries in `dirPath` (one subprocess). */
export async function readDirAccessFlags(
  piloti: Host,
  dirPath: string,
): Promise<Record<string, DirEntryAccess>> {
  const res = await piloti.processes.run([
    "sh",
    "-c",
    'cd "$1" 2>/dev/null || exit 0; for f in .* *; do [ "$f" = "." ] || [ "$f" = ".." ] || [ ! -e "$f" ] && continue; [ -r "$f" ] && r=1 || r=0; [ -w "$f" ] && w=1 || w=0; [ -x "$f" ] && [ -f "$f" ] && x=1 || x=0; [ "$r$w$x" != "110" ] && printf "%s\\t%s%s%s\\n" "$f" "$r" "$w" "$x"; done',
    "sh",
    dirPath,
  ]);
  return res.match({
    Ok: (ran) => {
      const out: Record<string, DirEntryAccess> = {};
      for (const line of (ran.stdout ?? "").split("\n")) {
        const tab = line.indexOf("\t");
        if (tab <= 0) continue;
        const name = line.slice(0, tab);
        const flags = line.slice(tab + 1).trim();
        if (flags.length >= 3) {
          out[name] = {
            readable: flags[0] === "1",
            writable: flags[1] === "1",
            executable: flags[2] === "1",
          };
        }
      }
      return out;
    },
    Err: () => ({}),
  });
}

/** Lists up to `limit` entries inside an archive via `bsdtar -tf`. */
export async function listArchiveEntries(
  piloti: Host,
  path: string,
  limit = 30,
): Promise<string[] | null> {
  if (!getEngine().capabilities.systemServices) return null;
  const res = await piloti.processes.run(["bsdtar", "-tf", path]);
  return res.match({
    Ok: (ran) => {
      if (ran.code !== 0) return null;
      return (ran.stdout ?? "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, limit);
    },
    Err: () => null,
  });
}

/** Starts the first of these programs that is installed; `false` if none is. */
async function launchFirst(piloti: Piloti, commands: readonly string[][]): Promise<boolean> {
  for (const argv of commands) {
    if (argv[0] && (await commandExists(piloti, argv[0]))) {
      launchDesktopCommand(piloti, argv);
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

/** Turns the automatic login on for `userName`, or off with `null`; false when it was not written. */
export async function setAutologin(piloti: Host, userName: string | null): Promise<boolean> {
  const helper = ["/usr/libexec/piloti-desktop/set-autologin", userName ?? "-"];
  for (const elevate of [["sudo", "-n"], ["pkexec"]]) {
    const res = await piloti.processes.run([...elevate, ...helper]);
    if (res.match({ Ok: (ran) => ran.code === 0, Err: () => false })) return true;
  }
  return false;
}

const SNAPSHOT_TOOL = "/usr/libexec/piloti-desktop/piloti-snapshot";

/** The system restore points (Btrfs), newest first; none where the system has no snapshots. */
export async function readRestorePoints(piloti: Host): Promise<RestorePoint[]> {
  return parseRestorePoints(await runText(piloti, [SNAPSHOT_TOOL, "list", "root", "--json"]));
}

export async function readProtectionStatus(piloti: Host): Promise<ProtectionStatus> {
  return parseProtectionStatus(await runText(piloti, [SNAPSHOT_TOOL, "status", "--json"]));
}

/** Runs one `piloti-snapshot` verb as root: `sudo -n` (live session), then `pkexec`. */
async function snapshotAsRoot(piloti: Host, args: readonly string[]): Promise<boolean> {
  for (const elevate of [["sudo", "-n"], ["pkexec"]]) {
    const res = await piloti.processes.run([...elevate, SNAPSHOT_TOOL, ...args]);
    if (res.match({ Ok: (ran) => ran.code === 0, Err: () => false })) return true;
  }
  return false;
}

export const createRestorePoint = (piloti: Host) => snapshotAsRoot(piloti, ["create", "root", "--kind", "manual", "--desc", "Saved by hand"]);
/** Makes restore point `id` the system at the next start. */
export const restoreSystemState = (piloti: Host, id: number) => snapshotAsRoot(piloti, ["rollback", String(id)]);

/**
 * Writes the system keyboard. `sudo -n` first (the live session's user has it
 * without a password, and no polkit agent runs there), then `pkexec`, which
 * asks an administrator's password.
 */
export async function writeSystemKeyboard(piloti: Host, keyboard: SystemKeyboard): Promise<boolean> {
  const { layouts, variants, model, options } = keyboard;
  const helper = ["/usr/libexec/piloti-desktop/set-keyboard", layouts, variants, model, options];
  for (const elevate of [["sudo", "-n"], ["pkexec"]]) {
    const res = await piloti.processes.run([...elevate, ...helper]);
    if (res.match({ Ok: (ran) => ran.code === 0, Err: () => false })) return true;
  }
  return false;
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

/** Ends the session, suspends, restarts or powers off. */
export function runPowerAction(piloti: Host, action: "logout" | "suspend" | "restart" | "poweroff") {
  return piloti.processes.run(
    action === "logout"
      ? ["sh", "-c", LOG_OUT]
      : ["systemctl", action === "restart" ? "reboot" : action],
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

/** Runs a program whose failure (not started, or a bad exit code) only goes to the log. */
async function runLogged(piloti: Runner, argv: string[], what: string): Promise<void> {
  try {
    const ran = await must(piloti.processes.run(argv), what);
    if (ran.code !== 0) throw new Error(ran.stderr.trim() || `exit ${ran.code}`);
  } catch (error) {
    console.warn(`[Piloti] ${what}`, error);
  }
}

/** Types a chord (`ctrl+shift+t`) into whatever has the keyboard, as real input. */
export async function typeKeyChord(piloti: Runner, chord: string): Promise<void> {
  await runLogged(piloti, ["domicile", "key", chord], "key not typed");
}

/**
 * Light or dark for the programs run as root, through the one helper the sudo
 * group may run without a password. Does nothing where it is not installed.
 */
export async function setRootColorScheme(piloti: Runner, scheme: "light" | "dark"): Promise<void> {
  await piloti.processes
    .run(["sudo", "-n", "/usr/libexec/piloti-desktop/piloti-root-theme", scheme])
    .catch(() => undefined);
}

/**
 * Stops MATE's polkit agent where systemd autostarted it (its `NotShowIn` does
 * not stop that here): it would hold the session and Piloti's own be refused.
 */
export async function stopForeignPolkitAgent(piloti: Runner): Promise<void> {
  await piloti.processes
    .run(["systemctl", "--user", "stop", "app-polkit\\x2dmate\\x2dauthentication\\x2dagent\\x2d1@autostart.service"])
    .catch(() => undefined);
}

/** Starts a plugin command's program, without waiting for it. */
export function spawnProgram(piloti: Piloti, argv: readonly string[]): void {
  void x11Environment(piloti)
    .then((env) => must(piloti.processes.spawn(argv, { env }), argv[0] ?? ""))
    .catch((error) => console.warn("[Piloti] program not started", error));
}

/** Opens a file or folder with its default application, as any program would. */
export function openWithDefaultApp(piloti: Runner, path: string): void {
  void runLogged(piloti, inAppScope(["xdg-open", path]), `${path} not opened`);
}

/** A line of `sh`, as typed in Piloti Shell. */
export function runShellLine(piloti: Runner, line: string) {
  return piloti.processes.run(["sh", "-c", line]);
}

const LIST_PROGRAMS = 'IFS=:; for dir in $PATH; do [ -d "$dir" ] && ls -1 "$dir"; done';

// `find` and `grep` under a time limit: a large home gives what was found by then.
const FIND_NAMES =
  'root=$1; shift; timeout 4 find "$root" -mindepth 1 \\( -name ".*" -o -name node_modules \\) -prune -o "$@" -printf "%y\\t%p\\n" 2>/dev/null | head -n 200';
const FIND_CONTENTS =
  'timeout 5 grep -rIiFl --exclude-dir=".*" --exclude-dir=node_modules --exclude=".*" -e "$2" -- "$1" 2>/dev/null | head -n 20';

const lines = async (piloti: Runner, argv: string[]): Promise<string[]> =>
  (await piloti.processes.run(argv))
    .match({ Ok: (ran) => ran.stdout, Err: () => "" })
    .split("\n")
    .filter(Boolean);

/** Files under `root` named with every word of `query`, or saying it. */
export async function searchFiles(
  piloti: Runner & Pick<Piloti, "vfs">,
  root: string,
  query: string,
): Promise<{ names: FileHit[]; contents: FileHit[] }> {
  if (!getEngine().capabilities.realFilesystem) return walkSearch(piloti.vfs, root, query);
  const needle = query.trim();
  const words = needle.split(/\s+/).filter(Boolean);
  const tests = words.flatMap((word) => ["-iname", `*${word.replace(/[\\*?[\]]/g, "\\$&")}*`]);
  const [named, saying] = await Promise.all([
    lines(piloti, ["sh", "-c", FIND_NAMES, "sh", root, ...tests]),
    needle.length >= MIN_CONTENT_QUERY ? lines(piloti, ["sh", "-c", FIND_CONTENTS, "sh", root, needle]) : [],
  ]);
  const hit = (path: string, kind: FileHit["kind"]): FileHit => ({ path, name: baseName(path), kind });
  const names = named.map((line) => hit(line.slice(2), line.startsWith("d") ? "directory" : "file"));
  const found = new Set(names.map((entry) => entry.path));
  return { names, contents: saying.filter((path) => !found.has(path)).map((path) => hit(path, "file")) };
}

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

export interface ModuleIpcBridge {
  send: (message: string) => boolean;
  stop: () => void;
}

const IPC_BRIDGE_SCRIPT = "/usr/share/piloti-desktop/piloti-ipc-bridge.py";

/**
 * Starts the persistent D-Bus bridge so shell ⇄ module IPC runs over a single
 * open session bus connection instead of spawning processes per call.
 */
export function startModuleIpcBridge(
  piloti: Pick<Piloti, "processes">,
  onWords: (words: readonly string[]) => void,
): ModuleIpcBridge {
  let ready = false;
  let stopped = false;
  let proc: {
    write: (data: string) => void;
    closeStdin: () => void;
    kill: () => void;
  } | null = null;

  void (async () => {
    try {
      const res = await piloti.processes.spawn(
        ["python3", "-u", IPC_BRIDGE_SCRIPT],
        { stdin: true },
      );
      const child = res.match({ Ok: (p) => p, Err: () => null });
      if (!child) return;
      if (stopped) {
        try {
          child.closeStdin();
          child.kill();
        } catch {
          // ignore
        }
        return;
      }
      proc = child;
      void child.exited.then(() => {
        ready = false;
        if (proc === child) proc = null;
      });
      const reader = child.stdout.getReader();
      const decoder = new TextDecoder();
      let carry = "";
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        carry += decoder.decode(value, { stream: true });
        const lines = carry.split(/\r?\n/);
        carry = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            if (Array.isArray(parsed) && parsed.every((w) => typeof w === "string")) {
              onWords(parsed);
            } else if (
              parsed &&
              typeof parsed === "object" &&
              (parsed as { ready?: unknown }).ready === true
            ) {
              ready = true;
            }
          } catch {
            // ignore malformed bridge output
          }
        }
      }
    } catch {
      // No python3 / bridge unavailable: callers fall back to `emitShellSignal`.
    }
  })();

  return {
    send(message: string) {
      if (stopped || !ready || !proc) return false;
      try {
        proc.write(`${message.replace(/[\r\n]+/g, " ")}\n`);
        return true;
      } catch {
        ready = false;
        return false;
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      ready = false;
      const current = proc;
      proc = null;
      if (!current) return;
      try {
        current.closeStdin();
      } catch {
        // ignore
      }
      try {
        current.kill();
      } catch {
        // ignore
      }
    },
  };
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

export {
  importVpn,
  readNetworkState,
  setVpnActive,
  setWiredActive,
  type NetworkState,
} from "@/platform/native/network-manager";
export {
  createUserAccount,
  listUserAccounts,
  setUserPassword,
  setUserPicture,
  type AccountResult,
  type UserAccount,
} from "@/platform/native/accounts";
export { screenReaderAvailable, setScreenReader } from "@/platform/native/screen-reader";
export {
  addPrinter,
  cancelPrintJobs,
  findPrinters,
  listPrinters,
  printerAddress,
  printTestPage,
  queueName,
  removePrinter,
  resumePrinter,
  setDefaultPrinter,
  type FoundPrinter,
  type Printer,
  type PrinterResult,
} from "@/platform/native/printers";

const APPMENU_REGISTRAR_SCRIPT = "/usr/share/piloti-desktop/piloti-appmenu-registrar.py";
let registrarBootPromise: Promise<void> | null = null;

/**
 * Ensures `com.canonical.AppMenu.Registrar` is active on the session bus
 * (either via D-Bus activation or by spawning the registrar helper).
 */
export function ensureAppMenuRegistrar(
  piloti: Pick<Piloti, "dbus" | "processes">,
): Promise<void> {
  if (!getEngine().capabilities.systemServices) return Promise.resolve();
  if (registrarBootPromise) return registrarBootPromise;
  registrarBootPromise = (async () => {
    try {
      const ping = await piloti.dbus.call({
        bus: Bus.Session,
        destination: "com.canonical.AppMenu.Registrar",
        path: "/com/canonical/AppMenu/Registrar",
        interface: "org.freedesktop.DBus.Peer",
        member: "Ping",
      });
      if (ping.isOk()) return;
    } catch {
      // Fall through to spawning the registrar directly.
    }
    try {
      const spawned = await piloti.processes.spawn(
        ["python3", "-u", APPMENU_REGISTRAR_SCRIPT],
      );
      spawned.match({
        Ok: (child) => {
          discardOutput(child.stdout);
          discardOutput(child.stderr);
        },
        Err: () => undefined,
      });
    } catch {
      // Non-fatal if python3 or script is absent.
    }
  })();
  return registrarBootPromise;
}

/**
 * Reads X11 window properties (`_NET_WM_PID`, `WM_CLASS`, `_KDE_NET_WM_APPMENU_*`,
 * `_GTK_*`) for the active Xwayland window when `clientPid` belongs to Xwayland.
 */
export async function inspectActiveX11WindowMenu(
  piloti: Piloti,
  clientPid?: number | null,
): Promise<X11WindowMenuInfo | null> {
  if (!getEngine().capabilities.systemServices || !clientPid) return null;
  const commRes = await hostFiles(piloti).readText(`/proc/${clientPid}/comm`);
  const comm = commRes.match({ Ok: (t) => t.trim(), Err: () => "" });
  if (!comm.startsWith("xwayland-sat") && !comm.startsWith("Xwayland")) {
    return null;
  }

  let display = getCachedXwaylandDisplay();
  if (!display) {
    const detected = await piloti.processes.run([
      "sh",
      "-c",
      'pgrep -x Xwayland >/dev/null 2>&1 || exit 0; ps -eo args 2>/dev/null | sed -n "s/^[^ ]*xwayland-satellite \\(:[0-9]*\\).*/\\1/p" | head -n 1',
    ]);
    display = detected.match({
      Ok: (r) => (r.code === 0 ? r.stdout.trim() || null : null),
      Err: () => null,
    });
  }
  if (!display) return null;

  const script = [
    'pgrep -x Xwayland >/dev/null 2>&1 || exit 0',
    'id=$(DISPLAY="$1" xprop -root -notype _NET_ACTIVE_WINDOW 2>/dev/null | sed -n \'s/.*\\(0x[0-9a-fA-F]\\+\\).*/\\1/p\' | head -n 1)',
    '[ -n "$id" ] && [ "$id" != "0x0" ] || exit 0',
    'printf \'XID=%s\\n\' "$id"',
    'DISPLAY="$1" xprop -id "$id" -notype _NET_WM_PID WM_CLASS _KDE_NET_WM_APPMENU_SERVICE_NAME _KDE_NET_WM_APPMENU_OBJECT_PATH _GTK_UNIQUE_BUS_NAME _GTK_APPLICATION_OBJECT_PATH _GTK_WINDOW_OBJECT_PATH _GTK_MENUBAR_OBJECT_PATH _GTK_APPMENU_OBJECT_PATH 2>/dev/null || true',
  ].join("\n");

  const res = await piloti.processes.run(["sh", "-c", script, "sh", display]);
  const stdout = res.match({
    Ok: (r) => (r.code === 0 ? r.stdout : ""),
    Err: () => "",
  });
  return stdout ? parseX11WindowMenuProps(stdout) : null;
}
