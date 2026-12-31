# Piloti API

`piloti` is Domicile's desktop (SDK 3.0.0) plus `vfs`, `apps`, `openUrl`, `notify`, `desktop`,
`settings`, `plugins`, `toggleLauncher` and `toggleOverview`. It is one object: `usePiloti()`, the
`piloti` argument in engine code, a plugin's `ctx.piloti`, and `window.piloti` for scripts and the
console. Inside: [ARCHITECTURE.md](./ARCHITECTURE.md).

The additions are typed in `src/core/ports/shell-api.ts`; changing them is an API change (a test
checks this page names every member). Live lists are a property plus `on("change", fn)`, as in
Domicile, so `useWatch` works. Actions return nothing, and an unknown id does nothing.

## vfs

`src/core/ports/vfs.ts`. Absolute paths, async, rejects with a `VfsError` (`not-found`, `exists`,
`failed`).

```
readText(path)  read(path)          content, or null if missing
write(path, data)                   the folder must exist; follows symlinks
stat(path)  list(dir)               null if missing; list includes hidden files
watch(path, onChange)               returns stop
createDir(path)                     with parents
move(from, to, {overwrite?})        `to` is the full new path
copy(from, to)  symlink(target, link)
trash(path)  restore(trashPath)     restore returns the path
remove(path)  emptyTrash()          for good
metadata(path, keys)  setMetadata(path, patch)
thumbnail(path, {generate?})        data URL or undefined
fileInfo(path)                      mode, owner, group and dates, or null
entryDetails(dir)                   dates and sizes of a folder's entries, by name
chmod(path, mode, {recursive?})     recursive keeps plain files non-executable
```

- `watch` calls once when in place (load there), then on changes. Not recursive.
- Views use the file hooks, other code `retainVfsWatch()` (`platform/shared/vfs-query.ts`), which
  share watches; only engine code calls `vfs.watch` (tested).
- Operations the user can undo go through `platform/shared/fs-undo.ts`.

## settings

A schema id plus typed keys (`string`, `number`, `boolean`, `string[]`). Schema ids and key names
are public.

```
get(schema, key)  set(schema, key, value)  reset(schema, key)
watch(schema, key, fn)              returns stop
schemas                             the schemas defined so far
```

In code: `const calc = defineSettings("org.piloti.calculator", { scientific: false })`
(`core/state/settings.ts`), then `calc.get`, `set`, `reset`, `subscribe`.

| Schema | Stored in |
|---|---|
| `org.piloti.desktop[.*]` | dconf on Linux with Piloti's schema installed (`gsettings get org.piloti.desktop.dock icon-size`), else `~/.config/piloti/settings.ini` |
| `org.piloti.<app>[.*]`, others | `~/.config/piloti/apps/<app or schema>.ini` |

- The first start with the schema copies `settings.ini` into dconf; it is then no longer read.
- An app file's `[General]` section holds keys the shell applies to the app (`getSetting`,
  `setSetting` below). Unknown schemas read as text.
- **GNOME links** (Linux): `rootfs/usr/share/piloti/gsettings-links.ini` lists the Piloti keys that
  follow a GNOME key (format in its header). While `sync-gnome-settings` is on, a linked key reads
  GNOME's value once one is set, and a change writes both. First-run values are not sent to GNOME;
  the icon theme is only sent.

## apps, windows, the desktop

```
apps.list(options?)                           installed apps a menu shows (async)
apps.launch(appId, { payload?, forceNew? })
apps.getSetting(appId, key)                   keys the shell applies to an app
apps.setSetting(appId, key, value)            null removes it

openUrl(url, { title?, asApp? })
notify({ summary, body?, urgency?, appName?, launch? })   launch: an app to offer opening
toggleLauncher()  toggleOverview()

desktop.windows.list  .get(id)  .on("change", fn)
desktop.windows.focus(id)  close(id)  minimize(id)  toggleMaximize(id)
desktop.windows.workArea                      what a maximized window fills
```

A window is `{ id, appId, kind, title, workspace, position, size, minimized, maximized }`; `kind` is
`shell` (a built-in app), `module` (an app module), `web` or `native` (a Linux client).
`piloti.windows` is Domicile's own list (Linux clients only).

## App contract

An app outside the shell (app module, demo iframe) does not get the object above but
`SHELL_CALLS` (`core/ports/shell-calls.ts`), each returning a promise:

```
apiVersion()
apps.list  apps.launch  apps.getSetting  apps.setSetting
apps.setBadgeCount(appId, n)  apps.setProgress(appId, 0..1 | null)
apps.setIcon(appId, svg | null)     a live Dock icon: an SVG document (≤ 16 KB) redrawn as often as needed
windows.focus  windows.close  windows.minimize  windows.toggleMaximize
openUrl  notify
devlog.read(after?, limit?)  devlog.setVerbose(on)      the shell's trace, for the Logs app
```

- `SHELL_CALLS` is an allowlist. Arguments are JSON and checked (`checkArgs`): anything else is
  refused. A call without an answer rejects after 15 s.
- Raise `SHELL_API_VERSION` for a change old apps cannot follow; a module warns if it differs.
- What needs the shell's UI (opening a file, drags) is a request:
  [module protocol](./ARCHITECTURE.md#module-protocol).

## plugins

`plugins.list` and `.on("change", fn)`: `{ id, name, kind, version?, enabled, error? }`.

Plugins live in `~/.config/piloti/plugins/` (user) and `/usr/share/piloti/plugins/` (system), with no
build step: a `name.css`, a `name.js`/`.mjs`, or a folder with an optional `manifest.json` (else
`style.css`, `index.js` or `index.mjs`). Settings ▸ Extensions manages them; `?safe-mode=1` skips
JavaScript. They are not sandboxed.

**On Linux** the security policy only runs the shell's own code: scripts work only in the plugins
built into it (`core/plugins/bundled.ts`). Yours can use CSS and manifest entries; their scripts run
in the demo only.

Manifest, all optional (`core/plugins/types.ts`): `id`, `name`, `version`, `description`, `type`
(`plugin`, `theme`), `style`, `script` or `main`, `gtk3Style`, `gtk4Style`, `wallpapers`, `commands`:

```json
{ "name": "Notes", "style": "style.css", "script": "index.js",
  "commands": [{ "id": "notes", "title": "Quick Notes", "exec": ["gnome-text-editor", "notes.md"] }] }
```

A command takes `exec`, `url` or `appId`.

```js
export function activate(ctx) {            // deactivate() is optional
  const item = ctx.menubar.addStatusItem({
    id: "hello", label: "Hello", onClick: () => ctx.notify({ summary: "Hello" }),
  });
  ctx.onCleanup(() => item.remove());
}
```

| `ctx` | Members (undone when the plugin stops) |
|---|---|
| `menubar`, `launcher` | `addStatusItem`; `registerProvider` |
| `commands`, `wallpapers` | `register` |
| `windows` | `setPresentation`, `getPresentation`, `addMenuItem` |
| `screens` | `setBackScreen` |
| `storage` | `get`, `set` |
| `notify`, `pluginId`, `piloti`, `onCleanup` | `notify` is in the plugin's name |

`setPresentation(id, box)` shows a window moved and scaled (work-area coordinates) without changing
its geometry; `null` restores it. `interactive: false` sends the pointer to `onPointerDown` and
`onDoubleClick`; `above: true` keeps it on top; `floating: { resizable?, minWidth?, maxWidth? }` lets
the shell drag, snap and resize it, reported to `onChange`. Example: the bundled
`picture-in-picture`.

`screens.setBackScreen({ id, content: "terminal" })` puts a screen above the desktop: dragging the
menu bar's empty parts down (or a double-click) slides the whole desktop down, unscaled, and shows it;
the bar is the edge between the two. One at a time, the same on every workspace. It returns `open`,
`close`, `toggle`, `isOpen` and `remove`. Example: the bundled `terminal-screen` (Super+`).

## Command line

`piloti` sends commands to the running shell (`shell/desktop/shell-commands.ts`); the ones it does
not have go to [`domicile`](https://domicile-desktop.com/docs/reference/cli) (`status`,
`list-windows`, `logs`…). Use `piloti theme`, not `domicile theme`, which the shell does not follow.

| Command | Does |
|---|---|
| `session [args]` (default), `greeter` | start the desktop or the greeter |
| `reload [shell.js]`, `which-shell` | reload, or print, the shell |
| `open [--app] <app\|url\|file> [arg]` | open an app, URL or file |
| `settings [pane]`, `launcher`, `overview` | open Settings, the Launcher; toggle the Overview |
| `theme dark\|light\|system\|toggle` | change the color scheme |
| `screenshot [file]`, `record` | capture |
| `lock`, `logout`, `restart`, `poweroff` | session and power |
| `install <url>`, `remove <url\|id>`, `list` | web apps (aliases `add`; `del`, `uninstall`) |
| `send <word...>`, `help`, `version` | raw shell command; usage; version |

## Piloti Shell

The Terminal's JavaScript mode; `help` lists its functions, Tab completes. In a text console
(kmscon, a VT, ssh) run `piloti-shell`: the same shell, on Domicile's Bun (`/usr/libexec/domicile/bun`), on the real files, without the
desktop names (`windows`, `launch`, `settings`…), with programs on the console itself. `piloti-shell file.psh [args]`
runs a script. Source: `src/apps/terminal/console.ts`, built by `npm run build:console`. A line is read as:

| Line | Runs |
|---|---|
| `name arg 'other arg'` | `name("arg", "other arg")`, for a function of the shell |
| `git status`, `./run.sh` | a program, on Linux only, on a pseudo-terminal |
| anything else | JavaScript, `await` included |

- Bare and quoted words are text; `*` and `?` match file names; `$name`, `$(expression)`, `{…}` and
  `[…]` are JavaScript values. Outside file commands, bare numbers, `true`, `false` and `null` keep
  their type.
- Shell names win over programs (`/bin/ls` is the system's). No pipes, redirections or `&&`: use
  `sh -c '…'`, or `run(cmd)` for `{ code, stdout, stderr }`.
- **`--json`:** any command (not a program) takes it and prints its result as JSON instead of text or a
  table: `ls --json` (`name`, `path`, `type`, `size`, `modified`, `target`), `history --json`
  (`[{ "command": "date -h", "date": "2026-12-30T19:12:03.000Z" }]`, `date` is `null` for older entries),
  `alias`, `export`, `windows`, `apps`… A command gives its own data with a `json` property
  (`ls.json`), else its return value is printed.
- **`history [n] [-c]`** lists the commands typed, with date and time (kept in `[times]` of
  `~/.config/piloti-shell/piloti-shell-history.ini`, next to `[history]`); `-c` clears it.
- File commands run on `piloti.vfs`, outside Folders' undo history. `rm` is for good and refuses `/`,
  home and the current folder; `trash` is not. `ls -l` shows no permissions.
- Arrays of objects print as tables of six columns at most; `-a` shows all.
- **On Linux** the policy forbids `eval`: JavaScript is limited to expressions and simple statements,
  and scripts run line by line with `const`/`let`, `for…of`, `while` and `if…else` blocks (one
  construct per line, no functions). In the demo a script is one JavaScript program.
- **Scripts** (`.psh`): `source file` or `./file.psh`. A command takes a whole line and prints its
  result; JavaScript lines do not (use `echo`). To keep a result, call it:
  `const text = await cat('a.txt')`. `#` starts a comment. The first error ends the script, a
  program's exit code does not.
- **Commands as files (demo only).** `/usr/bin` holds `ls`, `cat`, `echo`, `pwd`, `touch`, `mkdir`,
  `rmdir`, `uname`, `which` (and `cp`, `mv`, `ln`, `rm`, which call the built-in) as scripts one can
  read and edit; `ls` runs `/usr/bin/ls`, and any new file there is a command. A file runs only if its
  first line is `#!/usr/bin/env piloti-shell`; without one, the built-in answers. `cd`, `alias`,
  `unalias`, `export` and `unset` stay built-in. A script gets `args`, `vfs`, `resolve(path)`,
  `getopt(args, "al")` (`{ flags, rest }`), `table(rows, paint?)`, `ansi(code, text)`, `icons()`
  (the Nerd Font symbols are loaded: `ls` then draws file icons, else plain names), `sixel(path, columns?)`
  (a picture as sixel text: `img pic.png`, `cat pic.png`) and `builtin` (the original commands), and prints what it `return`s (`source file arg…` passes `args` too).
  Stock scripts not edited are updated with the demo; a deleted one comes back on the next load. On
  Linux `/usr/bin` is the system's: never read as scripts.
- Loops pause every 50 ms so they cannot freeze the desktop (Ctrl+C stops them); one in a function
  that is not `async` is stopped after 5 s.
- Opening an executable file from Folders runs it in a Terminal
  (`launchApp("terminal", { payload: "run:<path>" })`; a folder as payload opens there). In the demo
  a `#!` first line stands for the execute bit.

Files in `~/.config/piloti-shell/`: `piloti-shell.ini` (`[alias]`, `[env]`, `about=true` under
`[startup]`), `piloti-shell-history.ini` (500 commands), `autoexec.psh` (runs at start, goes on after
a failed command).

## React hooks

| Hook | Gives |
|---|---|
| `usePiloti()`, `useCapabilities()` | `piloti`; what the engine can do |
| `useWatch(obj, "change", read)` | live Domicile state |
| `useVfsList(dir)`, `useVfsText(path)`, `useVfsStat(path)` | cached, live file data (TanStack Query result) |
| `useVfsWatch(path, fn)`, `useVfsQuery(key, watchPath, load)`, `useVfsRefresh()` | changes; own loader; refresh a `vfsKeys` key |
| `useSetting(calc, "key")` | `[value, set]` |
| `useDesktopSetting("dockSize")`, `useDesktopSettings([…])` | desktop settings; re-render on those only |
| `useUpdateSettings()`, `useSettingsSelector(fn)` | patch; derived value |
| `useApps()`, `usePlugins()`, `useOpenPath()` | apps; plugins; open a file or folder |
| `useWindowActions()`, `useWindowManagerSelector(fn)` | window actions; window state |
| `useFileUndoState()` | undo and redo labels |

`useSettings()` re-renders on any change and is for contexts only (tested).

## Domicile

Types: `node_modules/@domicile-desktop/sdk/dist/desktop/`.
[SDK reference](https://domicile-desktop.com/docs/reference/sdk).

- Fallible calls return a `Result` and do not throw: see
  [a refusal is a value](./ARCHITECTURE.md#data). Errors are `{ kind, message }`.
- State (`list`, `current`) may be `undefined` at first. Relative paths start at home.
- `processes.run`, `spawn` and `launch` take an argv, with no shell: check `code`.
- `files`: prefer `vfs`, else `hostFiles(piloti)` (tested).

Namespaces: `files`, `processes`, `dbus`, `windows`, `displays`, `capture`, `pointer`, `keyboard`,
`gestures`, `session`, `notifications`, `tray`, `clipboard`, `downloads`, `portals`, `theme`,
`appearance`, `browser`, `extensions`, `googleCast`, `shell`.
