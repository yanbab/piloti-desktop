import type { Piloti } from "@/platform/shared/piloti";
import { PTY_BRIDGE_PY } from "@/core/util/pty-bridge-script";
import { x11Environment } from "./exec";

export interface BashSession {
  write(data: string): void;
  resize(cols: number, rows: number): void;
  stop(): void;
}

/**
 * Starts the user's shell on a pseudo-terminal. `onOutput` gets its bytes;
 * `onExit` fires once when it ends (or could not start).
 */
export interface LoginShell {
  path: string;
  /** Whether the program is installed. */
  available: boolean;
}

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * The shells of `/etc/shells` that exist (no `nologin`/`false`), one per real
 * program (`/bin` and `/usr/bin` are often the same directory), sorted by
 * name. `bash` is always listed, marked unavailable when it is not installed.
 */
export async function readLoginShells(
  piloti: { files: Pick<Piloti["files"], "readText" | "stat"> },
): Promise<LoginShell[]> {
  const res = await piloti.files.readText("/etc/shells").catch(() => null);
  const text = res?.match({ Ok: (t) => t, Err: () => "" }) ?? "";
  const candidates = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("/") && !/\/(nologin|false|sh)$/.test(l));
  const seen = new Set<string>();
  const found: LoginShell[] = [];
  for (const path of candidates) {
    const stat = await piloti.files.stat(path).catch(() => null);
    const info = stat?.match({ Ok: (st) => st, Err: () => null });
    if (!info) continue; // listed but not installed
    const real = info.realPath && info.realPath.startsWith("/") ? info.realPath : path;
    if (seen.has(real)) continue;
    seen.add(real);
    found.push({ path, available: true });
  }
  if (!found.some((s) => baseName(s.path) === "bash")) found.push({ path: "/bin/bash", available: false });
  return found.sort((a, b) => baseName(a.path).localeCompare(baseName(b.path)));
}

export async function startShell(
  piloti: { processes: Pick<Piloti["processes"], "spawn"> },
  /** A shell path, or a program and its arguments. */
  command: string | readonly string[],
  size: { cols: number; rows: number },
  onOutput: (bytes: Uint8Array) => void,
  onExit: (reason: string, code?: number) => void,
  options: { cwd?: string } = {},
): Promise<BashSession | null> {
  // X11 programs typed in the terminal find the satellite display.
  // (An app module's host has no `run`: it gets no display, as before.)
  const env = "run" in piloti.processes ? await x11Environment(piloti as Piloti) : undefined;
  const spawned = await piloti.processes.spawn(
    ["python3", "-c", PTY_BRIDGE_PY, String(size.cols), String(size.rows), ...[command].flat()],
    { stdin: true, cwd: options.cwd, env },
  );
  const process = spawned.match({ Ok: (p) => p, Err: () => null });
  if (!process) {
    onExit("could not start python3 (needed for a terminal session)");
    return null;
  }
  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    try {
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        onOutput(next.value);
      }
    } catch {
      /* stream closed */
    }
  };
  let stopped = false;
  void Promise.all([pump(process.stdout), pump(process.stderr)]).then(async () => {
    const exit = await process.exited;
    if (stopped) return; // switched away: the new session owns the screen
    onExit(
      exit.match({
        Ok: (e) => (e.code === 0 || e.code === undefined ? "shell exited" : `shell exited (${e.code})`),
        Err: () => "shell ended",
      }),
      exit.match({ Ok: (e) => e.code, Err: () => undefined }),
    );
  });
  return {
    write: (data) => process.write(data),
    resize: (cols, rows) => process.write(`\x1b]777;resize;${cols};${rows}\x07`),
    stop: () => {
      stopped = true;
      process.kill();
    },
  };
}
