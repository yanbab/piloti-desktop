# Piloti API

`piloti` is Domicile's desktop (SDK 3.0.0) plus what the shell adds.

| Member | What |
|---|---|
| `.vfs` | files |
| `.apps`, `.openUrl`, `.notify`, `.desktop`, `.settings`, `.plugins` | what the shell adds |
| `.files`, `.processes`, `.dbus`… | Domicile, left as it is |

It is one object: `usePiloti()`, the `piloti` argument in engine code, a
plugin's `ctx.piloti`, and `window.piloti` for scripts and the console. App
modules only have `vfs` of the additions.

The additions are typed in `src/core/ports/shell-api.ts`; changing them is an
API change. Live lists are a property plus `on("change", fn)`, as in Domicile, so
`useWatch` works. Actions return nothing, and an unknown id does nothing.

## vfs

`src/core/ports/vfs.ts`. Absolute paths, async, rejects with a `VfsError`
(`not-found`, `exists`, `failed`).

```
readText(path)  read(path)          content, or null if missing
write(path, data)                   folder must exist; follows symlinks
stat(path)  list(dir)               null if missing; list includes hidden
watch(path, onChange)               returns stop
createDir(path)                     with parents
move(from, to, {overwrite?})        `to` is the full new path
copy(from, to)  symlink(target, link)
trash(path)  restore(trashPath)     restore returns the path
remove(path)  emptyTrash()          for good
metadata(path, keys)  setMetadata(path, patch)
thumbnail(path)                     data URL or undefined
fileInfo(path)                      mode, owner, group, opened/modified/created dates, or null
entryDates(dir)                     opened and created dates of a folder's entries, by name
chmod(path, mode, { recursive })    permission bits; recursive keeps plain files non-executable
```

- `watch` calls once when in place (load there), then on changes. Not recursive.
- Views use the file hooks, not `watch` (tested). Other code uses
  `retainVfsWatch()` (`platform/shared/vfs-query.ts`) to share watches.
- Undoable operations go through `platform/shared/fs-undo.ts`.
- `platform/shared/fs-bridge.ts` operations update cached listings at once.

## settings

Schema id plus typed keys (`string`, `number`, `boolean`, `string[]`). Schema
ids and key names are public.

```
get(schema, key)  set(schema, key, value)  reset(schema, key)
watch(schema, key, fn)    returns stop
schemas                   defined schemas
```

In shell code (`core/state/settings.ts`):

```ts
const calc = defineSettings("org.piloti.calculator", { scientific: false });
calc.get("scientific");   // also set, reset, subscribe
```

| Schema | Stored in |
|---|---|
| `org.piloti.desktop[.*]` | dconf on Linux when Piloti's schema is installed (`gsettings get org.piloti.desktop.dock icon-size`); otherwise `~/.config/piloti/settings.ini` |
| `org.piloti.<app>[.*]` | `~/.config/piloti/apps/<app>.ini` |
| other | `~/.config/piloti/apps/<schema>.ini` |

The `.deb` installs `/usr/share/glib-2.0/schemas/org.piloti.desktop.gschema.xml`,
generated from the settings table (`bun scripts/generate-gschemas.ts`; a test
checks it is current). The first start with it copies settings.ini into dconf;
after that settings.ini is no longer read on Linux.

**GNOME links** (Linux). `data/files/usr/share/piloti/gsettings-links.ini`
(installed to `/usr/share/piloti/`) lists the Piloti keys that follow a GNOME
key: appearance, clock, fonts, wallpaper, window buttons, notifications. While
`org.piloti.desktop.system sync-gnome-settings` is on, a linked key reads
GNOME's value once one is set, and a change writes both. First-run values are
not sent to GNOME. The icon theme is sent only. Needs `dconf`; the file's
header gives the format.

An app file's `[General]` section holds keys the shell applies to the app
(`getAppSetting`, `setAppSetting`, `piloti.apps`). Unknown schemas read as text.
Remembered state (window bounds, history) is not a setting.

## apps, windows and the desktop

```
apps.list(options?)                     the installed apps a menu shows (async)
apps.launch(appId, { payload?, forceNew? })
apps.getSetting(appId, key)             keys the shell applies to an app
apps.setSetting(appId, key, value)      null removes it

openUrl(url, { title?, asApp? })
notify({ summary, body?, urgency?, appName?, launch? })  // launch: an app to offer opening, with a button
toggleLauncher()  toggleOverview()

desktop.windows.list  .get(id)          { id, appId, kind, workspace, title,
desktop.windows.on("change", fn)          position, size, minimized, maximized }
desktop.windows.focus(id)  close(id)  minimize(id)  toggleMaximize(id)
desktop.windows.workArea                what a maximized window fills
```

`kind` is `shell` (a built-in app), `module` (an app module), `web` or `native` (a Linux client).
`piloti.windows` is Domicile's own (Linux client windows, the compositor's
plumbing), so the desktop's every window is `desktop.windows` in the shell.
An app outside the shell (an app module, a demo iframe) sees a flat contract
instead, with `windows` meaning `desktop.windows`: see
[MODULE-PROTOCOL.md](./MODULE-PROTOCOL.md). That contract also has
`devlog.read(after?, limit?)` and `devlog.setVerbose(on)`, the shell's trace
for the Logs app (not on `window.piloti`).

## plugins

```
list  on("change", fn)      { id, name, kind, version?, enabled, error? }
```

Writing one: [PLUGINS.md](./PLUGINS.md).

## Domicile

Types: `node_modules/@domicile-desktop/sdk/dist/desktop/`.

- Fallible calls return a `Result`; errors are `{ kind, message }`.
- State (`list`, `current`) may be `undefined` at first; `x.on("change", fn)`.
- Relative paths start at home.

| Namespace | Members |
|---|---|
| `files` | `read`, `readText`, `write`, `createDir`, `readDir`, `stat`, `watch`, `search`. Prefer `vfs`; else `hostFiles(piloti)` (tested) |
| `processes` | `run(argv)`, `spawn(argv)`, `launch(argv)`. No shell; check `code` |
| `dbus` | `call(…)`, `match(…)` |
| `windows` | `list`, `focused`, `focus`, `focusShell`, `close`, `setBounds`, `setStates`, `requests`, `syncFrames` |
| `displays`, `capture`, `pointer` | `list`, `addVirtual`, `setColorTemperature`; `screenshot`, `screenRecord`, `preview`; `warp` |
| `keyboard`, `gestures` | `grab`, `ungrab`, `modifiers`, `keymaps`, `selectKeymap` |
| `session` | `idle`, `locked`, `lock`, `unlock`, `idleWarnings`, `idleHolds`, `unlockRefusals` |
| `notifications`, `tray` | `list`, `dismiss`, `invoke`, `reply`; `items`, `activate`, `menu` |
| `clipboard`, `downloads` | `entries`, `copy`; `list`, `cancel`, `remove`, `clear` |
| `portals` | `requests`, `capturing`, `boundShortcuts`, `wallpaper`, `answer`, recording |
| `theme`, `appearance` | `current`, `set`; `accentColor`, `highContrast`, `reducedMotion` |
| `browser` | `windows`, `open`, `openPrivate`, `openApp`, `close`, `fetch`, `countMatches` |
| `extensions`, `googleCast`, `shell` | `list`, `activate`; `receivers`, `cast`, `stop`; `options`, `commands` |

## Command line

`piloti` is a wrapper that sends commands to the running shell
(`domicile send-shell`). Commands it doesn't have go to
[`domicile`](https://domicile-desktop.com/docs/reference/cli): `status`,
`list-windows`, `list-displays`, `logs`, `list-shell-commands`…

| `piloti` command | Does |
|---|---|
| `session [args]` (default), `greeter` | start the desktop or the greeter |
| `reload [shell.js]`, `which-shell` | reload, or print, the shell |
| `open [--app] <app\|url\|file> [arg]` | open an app, URL or file |
| `settings [pane]` | open Settings |
| `theme dark\|light\|system\|toggle` | change Piloti's color scheme |
| `launcher`, `overview` | open the Launcher; toggle the Overview |
| `screenshot [file]`, `record` | capture |
| `lock`, `logout`, `restart`, `poweroff` | session and power |
| `install <url>`, `remove <url\|id>`, `list` | web apps (aliases `add`; `del`, `uninstall`) |
| `send <word...>` | send a raw shell command |
| `help`, `version` | usage, version |

Shell commands live in `shell/desktop/shell-commands.ts`.

Where names differ, Piloti's win (`open`, `lock`, `screenshot`). Prefer
`piloti theme` to `domicile theme`, which the shell does not follow.

## Piloti shell

The Terminal's JavaScript mode (menu: Piloti Shell). A line is read as:

| Line | Runs |
|---|---|
| `name arg 'other arg'` | `name("arg", "other arg")`, for a function of the shell |
| `git status` | the program of `$PATH`, or a path (`./run.sh`), Linux only |
| anything else | JavaScript, `await` included |

**Arguments.** Bare and quoted words are text; `*` and `?` match file names.
`$name`, `$(expression)`, `{…}` and `[…]` are JavaScript values. For shell
functions other than file commands, bare numbers, `true`, `false` and `null`
keep their type. `name(…)`, `name = …` and `name + …` stay JavaScript.

**On Linux** the shell's security policy forbids `eval`, so JavaScript is limited
to expressions and simple statements (calls, `await`, `const`). A `.psh` script
there runs line by line, with `const`/`let`, `x += …`, `for (const x of …) {`,
`while (…) {` and `if (…) { … } else { … }` blocks (one construct per line, no
functions). In the browser demo a script is one JavaScript program.

**Programs** run on a pseudo-terminal in the current folder, so interactive ones
work. Shell names win over programs (`ls` is the shell's; `/bin/ls` is not).
There are no pipes, redirections or `&&`: use `sh -c '…'`.

**Tab** completes command names, file paths and object members
(`piloti.desktop.`); twice lists the choices.

**Prompt.** The folder in the accent color: from home inside it
(`Documents/files> `, just `> ` in home), else absolute (`/etc> `).

**`ls`** takes `-a`, `-A`, `-l`, `-h`, with the usual colors (also in the string
`await ls()` returns). `-l` is a table of type, size, date and name: the VFS has
no permissions or owners, so executables are not colored.

**Aliases.** `alias name='value'`, `alias`, `unalias name`. They live in the
`[alias]` section of `~/.config/piloti-shell/piloti-shell.ini` and are saved on
each change. While the file has no such section the defaults apply: `l`
(`ls -a`), `la` (`ls -a`), `ll` (`ls -la`), `less` and `more` (`cat`). Setting
`about=true` under `[startup]` prints `about` when a session starts.

**`about`** prints what the About Computer window shows (OS, host, kernel, CPU,
GPU, memory, Piloti version), neofetch style.

**History.** The commands typed are kept, 500 at most, in
`~/.config/piloti-shell/piloti-shell-history.ini` (`[history]`, numbered, oldest
first), and the up arrow reaches them in new windows.

**Scripts** (`.psh`) run with `source file` or `./file.psh`. A script is one
JavaScript program in which a line may be a command, so variables, `if` and
loops work across lines:

```
# backup.psh
const folder = 'backup'
mkdir -p $folder
for (const name of ['a.txt', 'b.txt']) {
  cp $name $folder
}
```

- A command takes a whole line; `if (x) { ls }` on one line is JavaScript.
- Commands print their result; JavaScript lines do not (use `echo`).
- To keep a command's result, call it: `const text = await cat('a.txt')`.
- A line starting with a name the script declares is JavaScript.
- `#` starts a comment line. The first error ends the script; a program's exit
  code does not. Ctrl+C stops it.

**Loops** in scripts and typed lines are checked, so they cannot freeze the
desktop: they pause every 50 ms and Ctrl+C stops them. In a function that is not
`async` a loop cannot pause, and is stopped after 5 s.

**Running a file from Folders.** Opening an executable file (Linux: its execute
bit; demo: a `#!` first line) named `*.sh`, `*.psh`, `*.py`, `*.AppImage`… or
without extension runs it in a Terminal window (`launchApp("terminal",
{ payload: "run:<path>" })`): a `.psh` in Piloti Shell, from its folder, any
other file as a program. A folder as payload opens the Terminal there.

`~/.config/piloti-shell/autoexec.psh` runs when the shell starts, and goes on
after a failed command (not after a JavaScript error): put aliases and `cd`
there.

**`top`** lists processes by CPU, from `/proc`, every 2 s; `q` or Ctrl+C quits.
`/usr/bin/top` is the system's. The browser demo's `/proc` is made up
(`stat`, `meminfo`, `<pid>/stat`), with a process per running app.

**Tables.** A non-empty array of objects, or its JSON text (a result, `cat`, a
program's output), prints as a table with a line under its header. It shows six
columns at most (`id`, `name`, `title` first) and cuts wide cells with `…`.
`-a` shows every column (`apps -a`, `cat list.json -a`), wrapping if need be;
a program's `-a` is its own. `x.map(JSON.stringify)` avoids the table.

| Functions | |
|---|---|
| `cd`, `pwd`, `ls [-alh]`, `cat`, `echo` | look around |
| `touch`, `mkdir [-p]`, `cp [-r]`, `mv`, `ln -s` | create and move, on `piloti.vfs` |
| `rm [-r] [-f]`, `rmdir`, `trash` | `rm` is for good; it refuses `/`, home and the current folder |
| `open`, `clear`, `help` | open with its app; clear; list functions |
| `windows`, `focus`, `close`, `settings`, `set`, `apps`, `launch`, `notify` | the desktop |
| `chmod +x/-x file…` | make runnable (demo: a `#!` line) |
| `alias`, `unalias`, `about`, `source`, `top` | see above |
| `run(cmd)` | a `sh -c` command, returns `{ code, stdout, stderr }` |
| `files`, `piloti` | Domicile's files; the desktop |

File operations are not in the Folders undo history. Code:
`apps/terminal/piloti-{repl,commands,programs,run,completion,table,top,script,loops}.ts`.

## React hooks

| Hook | Gives |
|---|---|
| `usePiloti()` | `piloti` |
| `useWatch(obj, "change", read)` | live Domicile state |
| `useCapabilities()` | engine capabilities |
| `useVfsList(dir)`, `useVfsText(path)`, `useVfsStat(path)` | cached, live file data (TanStack Query result) |
| `useVfsWatch(path, fn)` | change calls |
| `useVfsQuery(key, watchPath, load)`, `useVfsRefresh()` | own loader; refresh a `vfsKeys` key |
| `useSetting(calc, "key")` | `[value, set]` |
| `useDesktopSetting("dockSize")`, `useDesktopSettings([…])` | desktop settings, re-render on those only |
| `useUpdateSettings()`, `useSettingsSelector(fn)` | patch; derived value |
| `useApps()`, `usePlugins()` | apps, plugins |
| `useOpenPath()` | open a file or folder |
| `useWindowActions()`, `useWindowManagerSelector(fn)` | window actions, window state |
| `useFileUndoState()` | undo and redo labels |

`useSettings()` re-renders on any change and is for contexts only (tested).

## Notes on app-module IPC

- **Calls from an app module** use a persistent D-Bus bridge
  (`data/files/usr/share/piloti-desktop/piloti-ipc-bridge.py`), started once by
  the shell (`connectModuleIpc` in `platform/shared/module-ipc.ts`). Modules
  send via native `dbus.call` to `org.piloti.Shell.Send` (no process spawn) and
  receive replies/events via `dbus.match` on `org.piloti.Shell.Message`, which
  the bridge emits directly over the open session bus connection. Before the
  bridge is ready or in tests, `createModuleChannel` falls back to
  `piloti send` and `sendToModule` falls back to `gdbus emit`.
  Previously, every call spawned `piloti send` (~95 ms) and every reply spawned
  `gdbus emit`; `stateQueued` still coalesces overlapping state updates.
