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
