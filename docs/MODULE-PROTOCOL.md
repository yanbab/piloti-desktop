# Shell ⇄ app module protocol

How an app module (a Domicile app in its own process) and the shell talk. This
is internal and still changing before 0.11.0; it is not `window.piloti`
([API.md](./API.md)), which stays as it is. Source: `src/core/apps/module-channel.ts`
(types, parsing, the module's end); the shell's end is
`src/ui/context/windows/use-module-channel.ts` and `use-module-open-requests.ts`.
The demo's iframe says the same through `postMessage`
(`src/platform/shared/app-bridge.ts`).

A module names itself in its URL, so the shell knows its window. Not a
security boundary: any program of the session can send these.

## Module → shell

When the shell's D-Bus bridge (`org.piloti.Shell`,
`data/files/usr/share/piloti-desktop/piloti-ipc-bridge.py`) is running, modules
send calls and state via native `dbus.call` (`org.piloti.Shell.Send`, single
JSON string argument `JSON.stringify(words)`) with zero process spawns, falling
back to `piloti send` otherwise:

| What | Carried by | Message |
|---|---|---|
| Window state (sent whole, merged by the module) | `org.piloti.Shell.Send` (fallback `piloti send piloti-ipc <id> <state>`) | `ModuleWindowState`: `menu` (checked, disabled, hidden per action), `size`, `ready`, `dragRegions`, `watch` |
| A request, answered once | `org.piloti.Shell.Send` (fallback `piloti send piloti-ipc-do <id> <request>`) | `ModuleRequest` below |

`ModuleRequest`:

| `do` | Fields | The shell… |
|---|---|---|
| `call` | `callId`, `path`, `args` | runs a call of the app contract and answers with a `reply` message |
| `open` | `path`, `kind?`, `preferApp?` | opens a file or folder with its default app, or the one chosen |
| `drag-items` | `paths`, `icon?` | follows a drag that started in the window (none: it ended there) |
| `drop-items` | `paths`, `x`, `y`, `copy` | drops items released outside the window (iframe) |

The demo's iframe adds `watch-windows`, `watch-settings` and `update-settings`,
and `piloti:notify` and `piloti:set-title` messages.

## Shell → module

By the D-Bus signal `org.piloti.Shell.Message` (emitted directly through the
open bridge connection when ready, falling back to `gdbus emit`; JSON, `to` is
the module):

| `type` | Fields | Meaning |
|---|---|---|
| `open` | `path` | to a window started in advance (its state says `waiting`): what to open, empty for nothing in particular |
| `sync` | | the shell has just met this window: send the state again |
| `action` | `actionId` | a menu action; the module hears it as the window event `piloti:app-action` |
| `overlay` | `visible` | whether the shell lays its window controls over the module's titlebar |
| `windows` | `windows` | the desktop's windows, when the module watches them (at most every 250 ms) |
| `reply` | `callId`, `ok`, `value?` or `error` | the answer to a `call` request |
| `drag` | `AppDragEvent` | a drag the shell owns: `outside`, `ended` (`moved?`), `over`, `leave`, `drop` |

## What a module reads itself

Settings (dconf through `desktop.current/watch/update`), the `.desktop` files and
icon themes, files (`vfs`), plugins (`discoverPlugins`) and web apps (`.desktop`
files). Hosts of the apps: `AppStoreHost`, `FilesHost`
(see ARCHITECTURE.md).

## The app contract (built)

Apps, app modules, the demo's iframes and plugins see one flat `piloti`, typed
as `ShellApi` in `core/ports/shell-api.ts`. In the shell it is the real thing;
in a module or an iframe it is a proxy that sends each call to the shell
(`{call, path, args}` with a reply id) and gets the result back. Domicile's
own members (`piloti.windows`, `piloti.notifications`, `files`, `processes`…)
stay as they are for the shell's engine code and are not part of the contract.

```
piloti.apps       list()  launch(appId, {payload, forceNew})
                  getSetting(appId, key)  setSetting(appId, key, value)
piloti.windows    list  get(id)  focus(id)  close(id)  minimize(id)
                  toggleMaximize(id)  workArea  on("change")
                  each window: { id, appId, title, kind, pid?, path?,
                  workspace, position, size, minimized, maximized }
                  kind: "shell" | "module" | "native" | "web"
piloti.settings   get  set  reset  watch  schemas      (unchanged)
piloti.plugins    list  on("change")                   (unchanged)
piloti.openUrl(url, options)    piloti.notify(notification)
piloti.devlog     read(after?, limit?)  setVerbose(on)   (DevTools' trace, below)
```

- In the shell `piloti.apps`, `.openUrl` and `.notify` are flat too; the
  unified window list stays `piloti.desktop.windows` there, because
  `piloti.windows` is Domicile's. The separate `Apps` port and `ShellHost`
  remain until their consumers move onto the contract.
- Only what the contract names can be called from a module (an allowlist in
  the shell). Arguments and results are JSON. Live lists are a property plus
  `on("change")`, pushed by the shell like the windows list today.
- Needs: a call with reply id on the channel, `watch` keys for `windows` and
  `plugins` (already there), and a mirror in `app-bridge` for the iframe.

Built: `core/ports/shell-calls.ts` holds the allowlist (`SHELL_CALLS`), the
call/reply shapes, `runShellCall` (shell side) and `createCallClient` /
`createShellCalls` (app side). A module calls `module.calls.apps.list()`
(`{do:"call"}` request, `{type:"reply"}` message); an iframe uses
`createFrameShellCalls(windowId)` (`piloti:shell-reply`). The shell runs them
in `use-module-calls.ts` and `IsolatedAppFrame.tsx` against
`platform/shared/shell-contract.ts`. A call that is not named, or that the
shell does not answer within 15 s, is refused or rejects.

Arguments are checked before a call runs (`checkArgs`): only the keys the
contract names, each of its type, else the call is refused with `bad
arguments`. `SHELL_API_VERSION` is 1; a module asks `calls.apiVersion()` at
its start and warns if it differs. Closing and focusing windows, and launching
apps, are calls; what stays a request is what needs the shell's UI (`open`,
`drag-items`, `drop-items`).

## DevTools' trace (`devlog`)

DevTools lives outside the shell: the **Logs** app (`src/ui/apps/logs/`,
app id `logs`, a module on Linux and an iframe in the demo, never drawn by the
shell unless the user chooses "run in the shell"). The shell only keeps a
bounded ring buffer (`core/devlog/devlog.ts`, 3000 lines) and answers two
calls; the viewer polls `devlog.read(after)` once a second while it is open.

| Category | What is written | Level |
|---|---|---|
| `vfs` | writes, moves, copies, trash, chmod… of `piloti.vfs` (with size and time); failures | `info`, `warn`; reads, listings, stat, `watch` and `unwatch` are `debug`; each watch line says how many are active (`devlog.read` also returns `watchers`, shown in Logs), so a missing unwatch shows as a number that only grows |
| `api` | each call of the app contract, with arguments, time and failure | `info`, `warn` |
| `window` | the shell's `[piloti:app]` lines: launch, window created, ready, closed | `info` |
| `module` | a module's window became ready | `info` |
| `startup` | startup notifications begin and end (with the time), the `[piloti:boot]` lines | `info` |
| `ipc` | module ⇄ shell messages other than calls | `debug` |
| `console` | everything the shell prints (`console.*`, uncaught errors) | as printed |

`debug` lines are not recorded (nor built) until the viewer turns on
**Verbose** (`devlog.setVerbose(true)`, off again when the window closes), so
the shell pays for nothing nobody reads. Reading the trace is not traced.
Operations done by a module in its own process (its own VFS) are not in it.
