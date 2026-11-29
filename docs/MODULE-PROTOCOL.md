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

| What | Carried by | Message |
|---|---|---|
| Window state (sent whole, merged by the module) | `piloti send piloti-ipc <id> <state>` | `ModuleWindowState`: `menu` (checked, disabled, hidden per action), `size`, `ready`, `dragRegions`, `watch` |
| A request, answered once | `piloti send piloti-ipc-do <id> <request>` | `ModuleRequest` below |

`ModuleRequest`:

| `do` | Fields | The shell… |
|---|---|---|
| `close-window`, `focus-window` | `windowId` | closes (it may ask first) or focuses that window |
| `launch` | `appId`, `payload?` | opens an app as it would: built-in, a `.desktop` id, a program; `browser` with a URL as payload opens the page |
| `open` | `path`, `kind?`, `preferApp?` | opens a file or folder with its default app, or the one chosen |
| `drag-items` | `paths`, `icon?` | follows a drag that started in the window (none: it ended there) |
| `drop-items` | `paths`, `x`, `y`, `copy` | drops items released outside the window (iframe) |

The demo's iframe adds `watch-windows`, `watch-settings` and `update-settings`,
and `piloti:notify` and `piloti:set-title` messages.

## Shell → module

By the D-Bus signal `org.piloti.Shell.Message` (JSON; `to` is the module):

| `type` | Fields | Meaning |
|---|---|---|
| `sync` | | the shell has just met this window: send the state again |
| `action` | `actionId` | a menu action; the module hears it as the window event `piloti:app-action` |
| `overlay` | `visible` | whether the shell lays its window controls over the module's titlebar |
| `windows` | `windows` | the desktop's windows, when the module watches them (at most every 250 ms) |
| `drag` | `AppDragEvent` | a drag the shell owns: `outside`, `ended` (`moved?`), `over`, `leave`, `drop` |

## What a module reads itself

Settings (dconf through `desktop.current/watch/update`), the `.desktop` files and
icon themes, files (`vfs`), plugins (`discoverPlugins`) and web apps (`.desktop`
files). Hosts of the apps: `AppStoreHost`, `FilesHost`, `SettingsHost`
(see ARCHITECTURE.md).

## Shell state

State only the shell holds is pushed to a module that asks. A module calls
`shellState.watchState(key, listener)` (`createModuleShellState`; in the demo
iframe `createFrameShellState`). The first listener of a key puts it in the
window's `watch` list; the shell's `useModuleShellState` then sends a
`{type:"state", key, value}` message (D-Bus `org.piloti.Shell.Message`, or
`piloti:shell-state` over postMessage) at once and on each change. Keys:
`notifications`, `plugins` (`ShellStateMap` in `core/ports/shell-state.ts`).
The wallpaper preview stays a shell component; Settings will ask for it later.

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
```

- In the shell `piloti.apps`, `.openUrl` and `.notify` are flat too; the
  unified window list stays `piloti.desktop.windows` there, because
  `piloti.windows` is Domicile's. The separate `Apps` port and `ShellHost`
  remain until their consumers move onto the contract.
- Only what the contract names can be called from a module (an allowlist in
  the shell). Arguments and results are JSON. Live lists are a property plus
  `on("change")`, pushed by the shell as the state channel does today.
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
