# Isolating piloti-webos (design study)

Status: **Option A chosen** (2026-12-07): real commands win on native Linux; piloti-webos stays isolated. Step 1 of section 4 is next. Goal: basic commands (`ls`, `mkdir`, `rm`,
`top`, ...) run the **real** programs on native Linux and **virtual** ones in
the browser demo. The virtual side is a small OS of its own, called
**piloti-webos**, kept apart so the native bundle never carries it.

## 1. Where things stand today

### The virtual OS is spread over four places

| Piece | Where | Notes |
| --- | --- | --- |
| Files | `platform/web/web-vfs.ts` (1.6k lines), `vfs.ts` adapter, `vfs-seed.ts`, `demo-files.ts` | Browser store under `VFS_HOME`, `/media/user`. `/etc` is seeded. There is **no `/usr/bin`**: nothing in the VFS is a program. |
| `/proc` | `platform/web/webos/proc.ts` (moved in step 2; fake `stat`, `meminfo`, `<pid>/stat`), routed by `inProc()` in `platform/web/vfs.ts` | Process list comes from `platform/shared/demo-processes.ts`, which lives in `shared/` but is only meaningful for the demo. |
| "Commands" | `apps/terminal/piloti-commands.ts` (`cd ls cat echo touch mkdir cp mv ln rm rmdir trash open alias`), plus `top`, `chmod`, `about`, `windows`, `focus`, `close` defined inline in `XtermTerminalApp.tsx` `scope()` | Plain JS functions on `piloti.vfs`. They are **not** programs and not tied to the web engine. |
| Process spawning | `platform/web/domicile.ts` fake `spawn` (opens a fake window) | Returns a window, never a program's output. |

### How native vs web is chosen today

- `core/ports/engine.ts`: `webEngine` / `nativeEngine` with capabilities
  (`realFilesystem`, `systemServices`, `simulatedHardware`, `compositor`).
- Terminal: `simulatedProcesses = !systemServices` (`apps/terminal/shell-host.tsx`),
  then `bashAvailable = !simulatedProcesses`. When false the Terminal offers
  Piloti Shell only. When true it offers the login shells (PTY via
  `platform/native/pty-bridge.ts`) **and** Piloti Shell.
- `top` and `about` read `/proc` through `readSystemSample`, which on native
  runs one `sh` and in the demo reads the fake `/proc` through the VFS.

### Mix-ups found (native using virtual, or the reverse)

1. **Virtual commands shadow real ones on native.** In Piloti Shell mode the
   REPL looks in `scope()` first, so `ls`, `mkdir`, `rm`, `top`, `chmod` are the
   JS versions even on Linux. `ls -l` has no modes, `chmod` supports only
   `+x`/`-x`, `rm` is not `/bin/rm`. This is by design for Piloti Shell, but it
   is the main thing the request wants to change: there is no way to say
   "use the real one when it exists".
2. **`piloti-top.ts` and `piloti-commands.ts` live in `apps/terminal/`** and are
   imported by the native-capable Terminal module. They are "virtual OS"
   code shipped in every build, native `.deb` included.
3. **`platform/shared/demo-processes.ts`** (demo-only data) sits in `shared/`
   and is imported by `XtermTerminalApp` (`setDemoApps`), so the Terminal module
   bundle contains a demo-only table.
4. **`system-info.ts`** parses `/proc/cpuinfo` and runs `uname -m/-r` with
   per-call fallbacks (`probeComputerInfo(piloti, simulated)`): the OS identity
   is decided by a boolean argument, not asked of the OS.
5. **`chmod` forks on `bashAvailable`**: on web it writes a `#!/usr/bin/env piloti-shell`
   line to stand for the exec bit (a fake `/usr/bin/env` that exists nowhere).
6. `platform/web/domicile.ts` special-cases `env` / `/usr/bin/env` for fake spawn:
   the closest thing to a virtual `/usr/bin`.
7. Tests already track old importers (`engine-native-importers.json`,
   `web-vfs-importers.json`), so the boundary exists for `platform/web` and
   `platform/native`, but **not** for the demo-only code that lives in `apps/` and
   `platform/shared/`.

## 2. Proposed architecture

### 2.1 A port: `OsPort` (`core/ports/os.ts`)

One small contract, consumed by the Terminal and System:

```ts
export interface OsIdentity {
  /** `uname -s`: "Linux" or "piloti-webos". */
  sysname: string;
  release: string; machine: string; nodename: string;
}
export interface OsCommand {
  name: string;                       // "ls"
  /** Flags the command promises; the contract test checks them. */
  flags: readonly string[];
  run(ctx: CommandContext, argv: string[]): Promise<number>; // exit code
}
export interface OsPort {
  identity(): Promise<OsIdentity>;
  /** Names runnable now (native: $PATH scan; webos: the registry). */
  listCommands(): Promise<string[]>;
  /** Run to the terminal. Native: PTY or exec. webos: JS command. */
  exec(argv: string[], io: TerminalIo, opts: { cwd: string }): Promise<number>;
  /** System sample for top / System (/proc text or virtual). */
  sample(): Promise<SystemSample | null>;
}
```

Implementations:

- `platform/native/os.ts`: `identity` = `uname`, `listCommands` = existing
  `listPathPrograms`, `exec` = `startShell` / `processes.run`, `sample` =
  `readSystemSample` (already there).
- `platform/web/webos/` (new folder, **the only home of the virtual OS**):

```
platform/web/webos/
  index.ts          createWebOs(): OsPort, identity = "piloti-webos"
  commands/         ls.ts mkdir.ts rm.ts cp.ts mv.ts cat.ts touch.ts ln.ts top.ts uname.ts ...
  proc.ts           (moved in step 2)
  processes.ts      (moved from shared/demo-processes.ts)
  bin.ts            registry: name -> OsCommand; mounted read-only at /usr/bin
```

`/usr/bin` becomes a real (virtual) directory in the web VFS listing each
registered command, so `ls /usr/bin`, tab completion, `which`, and `command -v`
behave like Linux. `/proc` is served by `webos/proc.ts` through the same
`inProc()` hook. `uname` returns `piloti-webos`.

### 2.2 Terminal dispatch

The Terminal asks the `OsPort`, never `simulatedProcesses`:

1. Piloti Shell keeps its **own** JS builtins (`cd`, `alias`, `open`, `source`,
   `windows`, `focus`, `launch`, `settings`). These are desktop verbs, not OS
   commands, and exist on both engines.
2. Names like `ls mkdir rm cp mv cat touch ln top chmod` are removed from the
   Piloti Shell scope and resolved through `os.exec` instead: real binaries on
   Linux, `webos/commands/*` on the demo. One code path, no `bashAvailable` forks.
3. Because shell-typed commands should keep their nice table output and
   undo/Trash integration, the native `exec` path keeps `runInTerminal` (JSON
   array to table) and `rm` stays a Trash-aware alias only if the user wants
   it (see decision below).

### 2.3 Isolation (bundle-level)

- The native shell and every app module import `OsPort` only, plus
  `platform/native/os.ts`. They never import `platform/web/webos/**`.
- `platform/web/index.ts` is the single importer of `webos/`. It already is the
  web engine's entry; add a test beside `engine-boundary.test.ts`:
  *"nothing outside `platform/web/` imports `platform/web/webos/`"*, and a build
  check that `dist/shell.js` and `dist/apps/*` contain no string `piloti-webos`.
- The Terminal module is built for the native bundle and for the demo iframe.
  The demo supplies the port through its host (`TerminalHost.os`), as it
  already does for `system`, so no dynamic import is needed there. The webos
  command bodies reach the Terminal only inside the web build.
- Move out of shared/native code: `demo-processes.ts`, `piloti-top.ts`
  demo path, the `setDemoApps` call, `proc.ts`.

### 2.4 One small contract so both sides agree

- Each command declares `flags` and a table of **golden cases**
  (`tests/os-contract/<cmd>.cases.ts`: argv, files in, expected stdout/files out).
- The same cases run twice: webos in unit tests (pure TypeScript, fast),
  and against the real binary in a VM or Linux CI job (`bun test` with `sh`).
  A case marked `gnu-only` is skipped on webos; a webos command may implement
  a documented subset (`rm -r -f`, `ls -a -l -h`, as today), and anything else
  prints `piloti-webos: <cmd>: unsupported option` and exits 2.
- `uname -s` is the only identity check: UI code that needs to know calls
  `os.identity()`. Capabilities in `core/ports/engine.ts` stay for hardware and
  compositor questions, not for command choice.

## 3. Decision (Option A chosen)

**Option A (recommended): real commands win on native, no Piloti Shell
shadowing.** `ls`, `rm` etc. run the real binaries on Linux in both modes.
Piloti Shell keeps only desktop verbs. Pros: honest Linux behaviour, flags
work, one code path. Cons: lose today's Trash-aware `rm`/`undo` and table
output of `ls` in Piloti Shell unless re-added as explicit commands
(`trash`, `ls --json`); the JS `ls` colors and `~` handling need to be
reproduced by the real thing (`ls --color=auto` via alias).

**Option B: keep the JS commands as Piloti Shell builtins on both engines**,
add real ones only in bash mode (what happens today), and just move the
code under `webos/` for the demo's bash-less mode. Pros: almost no behaviour
change, small. Cons: native Piloti Shell still does not run real `ls` or
`top`, which is the point of the request.

## 4. Migration, in small PRs

| # | PR | Size | Notes |
| --- | --- | --- | --- |
| 1 | `core/ports/os.ts` + native adapter (`identity`, `listCommands`, `exec`, `sample`); no behaviour change | S | Wraps existing `exec.ts`, `pty-bridge.ts`, `system-stats.ts`. |
| 2 | Move `proc.ts`, `demo-processes.ts` under `platform/web/webos/`; add importer boundary test | S | Mechanical; fixes mix-ups 2, 3. |
| 3 | `webos` registry: move the `piloti-commands.ts` file commands and `piloti-top.ts` into `webos/commands/` behind `OsCommand`; keep the Piloti Shell scope calling them | M | Behaviour identical on web. |

Step 3 as built: the webos file commands (`ls cat echo pwd touch mkdir rm rmdir cp mv ln`) are new, argv-in/stdout-out `OsCommand`s in `platform/web/webos/commands/files.ts`. The Piloti Shell JS versions in `apps/terminal/piloti-commands.ts` are untouched for now, because the Terminal may not import `webos/`; step 5 switches the Terminal to `os.run` and deletes them, and `top` follows then.
| 4 | Virtual `/usr/bin`, `uname` -> `piloti-webos`, `which`/`command -v` | S | VFS hook next to `inProc()`. |

Step 4 as built: `webos/bin.ts` is the read-only `/usr/bin` of the web VFS (stubs, one per command; `WEBOS_COMMAND_NAMES` is kept equal to the registry by a test). `uname` (`piloti-webos`) and `which` are webos commands. The Terminal does not see them until step 5.
| 5 | Terminal dispatch through `os.exec`; drop `simulatedProcesses` / `bashAvailable` forks; Option A or B applied here | M | The risky one: touches `XtermTerminalApp.tsx` (724 lines) and `piloti-repl.ts`. |
| 6 | Contract tests: golden cases, run on webos always and on real binaries in a Linux job | M | Needs the VM or a Linux CI step; start with `ls mkdir rm cp mv cat touch`. |
| 7 | `system-info.ts`: ask `os.identity()` instead of the `simulated` flag; bundle check for no `piloti-webos` string in native output | S | |

Total: about 2 M, 4 S, 1 M (6 PRs worth of review), roughly 4 to 6 working days.

## 5. Risks

- **Behaviour regressions in Piloti Shell** (Option A): users lose undoable `rm`
  and tables. Mitigate with explicit `trash` and keep `runInTerminal` tables.
- **Tab completion and aliases** (`ll`, `la`, `less`) depend on the scope list;
  the program index (`createProgramIndex`) must merge OS commands with builtins.
- **Real commands need a PTY or pipe**: output streaming and Ctrl+C already work
  for programs (`runInTerminal`), but `rm` prompts (`-i`) and `top` need a full
  TTY, so `exec` must allocate a PTY for them, not `processes.run`.
- **Demo iframes**: Terminal runs as an iframe module in the demo; the webos
  port must reach it through the host, not via a global.
- **Divergence over time**: webos commands drift from GNU behaviour; the
  contract tests in step 6 are the guard, and "unsupported option" is explicit
  rather than silently different.
- **Demo path `/usr/bin`** collides with the real `/usr/bin` when the VFS cache
  mirrors disk on native: the mount is webos-only (`realFilesystem` is false
  there), and a test asserts it.
