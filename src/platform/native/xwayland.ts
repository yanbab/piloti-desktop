import type { Piloti } from "@/platform/shared/piloti";

/**
 * Debug and local fallback paths checked when `xwayland-satellite` is built
 * from source under `$HOME/Projets` or `$HOME/Projects` but not yet in `$PATH`.
 */
export const XWAYLAND_SATELLITE_FALLBACK_PATHS = [
  "$HOME/.local/bin/xwayland-satellite",
  "$HOME/Projets/xwayland-satellite/target/release/xwayland-satellite",
  "$HOME/Projets/xwayland-satellite/target/debug/xwayland-satellite",
  "$HOME/Projects/xwayland-satellite/target/release/xwayland-satellite",
  "$HOME/Projects/xwayland-satellite/target/debug/xwayland-satellite",
] as const;

let cachedDisplay: string | null = null;
let cachedBinaryPath: string | null | undefined = undefined;
/** `$XDG_RUNTIME_DIR/piloti-xresources`, read by Xt programs through `XENVIRONMENT` before they connect. */
let cachedXresourcesFile: string | null = null;
let ensurePromise: Promise<string | null> | null = null;

/**
 * Parses `/tmp/.X11-unix` directory listing lines (e.g. `X0`, `X10`) into sorted display numbers.
 */
export function parseX11DisplaySockets(listing: string): number[] {
  const nums = new Set<number>();
  for (const token of listing.split(/\s+/)) {
    const trimmed = token.trim();
    const m = /^X(\d+)$/.exec(trimmed);
    if (m) {
      nums.add(Number.parseInt(m[1]!, 10));
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

/**
 * Picks the lowest unused X11 display string (e.g. `:0`, `:1`) given occupied `/tmp/.X11-unix/X*` numbers.
 */
export function pickAvailableXDisplay(existingNumbers: readonly number[]): string {
  const used = new Set(existingNumbers);
  for (let n = 0; n < 64; n += 1) {
    if (!used.has(n)) return `:${n}`;
  }
  return ":0";
}

/**
 * Extracts an active `:<N>` display argument from a running `xwayland-satellite` process line.
 */
export function parseRunningSatelliteDisplay(psOutput: string): string | null {
  for (const line of psOutput.split(/\r?\n/)) {
    if (!line.includes("xwayland-satellite")) continue;
    const m = /(?:^|\s)(:\d+)(?:\s|$)/.exec(line);
    if (m?.[1]) return m[1];
  }
  return null;
}

/** Marks the wrapper of `lazySatelliteArgv` in `ps` output (it is part of the script). */
const WRAPPER_MARK = "piloti-x11-wrapper";

/**
 * True when the running satellite line is the wrapper of `lazySatelliteArgv`:
 * the display exists but Xwayland may not have started, so connecting to it
 * (to grant root access) would start it.
 */
export function isSocketActivatedSatellite(psOutput: string): boolean {
  return psOutput.split(/\r?\n/).some((l) => l.includes(WRAPPER_MARK) && l.includes("xwayland-satellite"));
}

/**
 * Shell function `piloti_res [display]`: writes the Adwaita X resources of the
 * current scheme (`/etc/X11/Xresources/piloti-adwaita-<scheme>`, then
 * `~/.Xresources`, which wins) to `$XDG_RUNTIME_DIR/piloti-xresources`, and with
 * a display also merges them into that X server. One line, like its callers.
 */
const XRESOURCES_FUNCTION =
  'piloti_res() { s=dark; case "$(gsettings get org.gnome.desktop.interface color-scheme 2>/dev/null)" in *light*|*default*) s=light;; esac; ' +
  'x="/etc/X11/Xresources/piloti-adwaita-$s"; [ -r "$x" ] || return 0; ' +
  '[ -n "$XDG_RUNTIME_DIR" ] && cat "$x" "$HOME/.Xresources" > "$XDG_RUNTIME_DIR/piloti-xresources" 2>/dev/null; ' +
  '[ -n "${1:-}" ] && command -v xrdb >/dev/null || return 0; ' +
  'for f in "$x" "$HOME/.Xresources"; do [ -r "$f" ] && DISPLAY="$1" timeout 3 xrdb -merge "$f" >/dev/null 2>&1; done; }; ';

/**
 * Command that runs `xwayland-satellite` on `display`. Satellite (0.7 and later)
 * listens on the display socket itself and starts Xwayland only when a first X11
 * client connects: no outside socket activation (a second listener on the same
 * socket made it fail, so X11 apps stayed closed until satellite was run by hand).
 * A background loop grants root the display each time Xwayland is up (see
 * `allowRootOnDisplay`; doing it at once would connect and start Xwayland) and
 * merges the Adwaita X resources so Athena, Motif, Tk and xterm programs match
 * the desktop.
 */
export function lazySatelliteArgv(bin: string, display: string): string[] {
  // One line: `ps` would otherwise cut the argument at a newline.
  const script =
    `: ${WRAPPER_MARK}; bin=$1; d=$2; ` +
    XRESOURCES_FUNCTION +
    "piloti_res; " +
    '"$bin" "$d" & pid=$!; ' +
    'if command -v xhost >/dev/null && command -v pgrep >/dev/null; then ' +
    'while kill -0 "$pid" 2>/dev/null; do ' +
    'if pgrep -x Xwayland >/dev/null; then ' +
    'i=0; while [ "$i" -lt 25 ]; do DISPLAY="$d" timeout 3 xhost +si:localuser:root >/dev/null 2>&1 && break; i=$((i+1)); sleep 0.2; done; ' +
    'piloti_res "$d"; ' +
    'while pgrep -x Xwayland >/dev/null && kill -0 "$pid" 2>/dev/null; do sleep 2; done; ' +
    "fi; sleep 1; done; fi; " +
    'wait "$pid"';
  return ["sh", "-c", script, "sh", bin, display];
}

/**
 * Rewrites the X resources after a light/dark change. Merges them into the
 * running Xwayland only if there is one: connecting would start it.
 */
export function refreshXresourcesArgv(): string[] {
  const script =
    XRESOURCES_FUNCTION +
    'd=""; if pgrep -x Xwayland >/dev/null 2>&1; then ' +
    `d="$(ps -eo args 2>/dev/null | sed -n 's/^[^ ]*xwayland-satellite \\(:[0-9]*\\).*/\\1/p' | head -n 1)"; fi; ` +
    'piloti_res "$d"; true';
  return ["sh", "-c", script];
}

export async function refreshXresources(piloti: Piloti): Promise<void> {
  try {
    await piloti.processes.run(refreshXresourcesArgv());
  } catch {
    // X11 programs keep the previous colors
  }
}

/**
 * Resolves `xwayland-satellite` from `$PATH` first, then standard debug/release build locations.
 */
export async function detectXwaylandSatelliteBinary(
  piloti: Piloti
): Promise<string | null> {
  if (cachedBinaryPath !== undefined) return cachedBinaryPath;
  const script = [
    'command -v xwayland-satellite 2>/dev/null || {',
    ...XWAYLAND_SATELLITE_FALLBACK_PATHS.map(
      (p) => `  [ -x "${p}" ] && echo "${p}" && exit 0`
    ),
    "  exit 1",
    "}",
  ].join("\n");
  try {
    const res = await piloti.processes.run(["sh", "-c", script]);
    const found = res.match({
      Ok: (r) => (r.code === 0 ? r.stdout.trim().split(/\r?\n/)[0] || null : null),
      Err: () => null,
    });
    cachedBinaryPath = found;
    return found;
  } catch {
    return null;
  }
}

export function getCachedXresourcesFile(): string | null {
  return cachedXresourcesFile;
}

export function getCachedXwaylandDisplay(): string | null {
  return cachedDisplay;
}

export function resetXwaylandCacheForTest(): void {
  cachedDisplay = null;
  cachedXresourcesFile = null;
  cachedBinaryPath = undefined;
  ensurePromise = null;
}

/**
 * Lets programs running as root open windows on Piloti's X display: without it
 * `pkexec` apps such as Synaptic ask for a password, then show nothing. Only
 * root is added (it can already read everything). Does nothing without `xhost`.
 */
async function allowRootOnDisplay(piloti: Piloti, display: string): Promise<void> {
  try {
    await piloti.processes.run([
      "sh",
      "-c",
      'command -v xhost >/dev/null && DISPLAY="$1" timeout 3 xhost +si:localuser:root',
      "sh",
      display,
    ]);
  } catch {
    // root apps won't open; everything else works
  }
}

/**
 * Starts `argv` and leaves it running. An app module (the Terminal) has no
 * `processes.launch`: calling it threw, so no X display was ever started from a
 * module window. There `setsid -f` detaches the program from a plain `run`.
 */
async function startDetached(piloti: Piloti, argv: string[]): Promise<void> {
  if (typeof piloti.processes.launch === "function") {
    piloti.processes.launch(argv);
    return;
  }
  await piloti.processes.run(["sh", "-c", 'setsid -f "$@" </dev/null >/dev/null 2>&1', "sh", ...argv]);
}

/**
 * Detects an existing `xwayland-satellite` instance or starts one cleanly on a
 * free X11 display (`:0`, `:1`, ...) under the active Wayland session.
 */
export async function ensureXwaylandSatellite(
  piloti: Piloti
): Promise<string | null> {
  if (cachedDisplay) return cachedDisplay;
  if (ensurePromise) return ensurePromise;

  ensurePromise = (async () => {
    try {
      const probeRes = await piloti.processes.run([
        "sh",
        "-c",
        'printf "ENV_DISPLAY=%s\\nENV_RUNTIME=%s\\n" "$DISPLAY" "$XDG_RUNTIME_DIR"; ls -1 /tmp/.X11-unix 2>/dev/null; echo "---"; ps -eo args 2>/dev/null | grep -i "[x]wayland-satellite" || true',
      ]);
      const probeOut = probeRes.match({
        Ok: (r) => (r.code === 0 ? r.stdout : ""),
        Err: () => "",
      });

      const [topPart = "", psPart = ""] = probeOut.split("---");
      const runtime = /^ENV_RUNTIME=(.+)$/m.exec(topPart)?.[1]?.trim();
      if (runtime) cachedXresourcesFile = `${runtime}/piloti-xresources`;
      const runningDisplay = parseRunningSatelliteDisplay(psPart);
      if (runningDisplay) {
        // Our wrapper grants root and loads the X resources itself, once Xwayland is up
        // (connecting would start it). A satellite started by hand gets neither without this.
        if (!isSocketActivatedSatellite(psPart)) {
          await allowRootOnDisplay(piloti, runningDisplay);
          await refreshXresources(piloti);
        }
        cachedDisplay = runningDisplay;
        return runningDisplay;
      }

      const envMatch = /^ENV_DISPLAY=(.*)$/m.exec(topPart);
      const existingEnvDisplay = envMatch?.[1]?.trim();
      const sockets = parseX11DisplaySockets(topPart);
      if (existingEnvDisplay && /^:\d+/.test(existingEnvDisplay)) {
        const num = Number.parseInt(existingEnvDisplay.slice(1), 10);
        if (sockets.includes(num)) {
          cachedDisplay = existingEnvDisplay;
          return existingEnvDisplay;
        }
      }

      const bin = await detectXwaylandSatelliteBinary(piloti);
      if (!bin) return null;

      const display = pickAvailableXDisplay(sockets);
      const sockPath = `/tmp/.X11-unix/X${display.slice(1)}`;
      await startDetached(piloti, lazySatelliteArgv(bin, display));

      // Wait briefly for Xwayland socket creation so first X11 app succeeds immediately
      let ready = false;
      await piloti.processes
        .run([
          "sh",
          "-c",
          `i=0; while [ ! -S "${sockPath}" ] && [ "$i" -lt 25 ]; do sleep 0.08; i=$((i+1)); done; [ -S "${sockPath}" ]`,
        ])
        .then((r) =>
          r.match({
            Ok: (ran) => {
              ready = ran.code === 0;
            },
            Err: () => undefined,
          })
        )
        .catch(() => undefined);

      if (ready) {
        cachedDisplay = display;
      }
      return display;
    } catch {
      return null;
    } finally {
      ensurePromise = null;
    }
  })();

  return ensurePromise;
}

