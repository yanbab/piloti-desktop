# Architecture

One React tree (shell and built-in apps) on two engines. Rules and commands:
[AGENTS.md](../AGENTS.md). The `piloti` object: [API.md](./API.md). Paths are under `src/` unless
they exist at the root.

```
UI (React)  ─►  piloti: Domicile's desktop + vfs, apps, desktop, settings, plugins
                  ├─ native engine  →  Domicile, the disk, D-Bus, gsettings
                  └─ web engine     →  fake host, browser storage (demo)
```

## Layers

| Layer | Holds | May import |
|---|---|---|
| `core/` | plain TypeScript: `ports/` (interfaces), `apps/`, `windows/`, `files/`, `xdg/`, `config/`, `state/`… | `core/` |
| `platform/` | adapters: `shared/` (what UI code calls), `native/` (Linux), `web/` (demo) | `core/`, `platform/` |
| `ui/` | shared React: `components/`, `context/`, `hooks/`, `dnd/`, `fx/`, `styles/` | `core/`, `platform/shared/`, `ui/` |
| `shell/`, `apps/` | the desktop, one folder per feature; the built-in apps, one folder each | `core/`, `platform/shared/`, `ui/` |

`tests/unit/engine-boundary.test.ts` checks it (type imports excepted). `piloti-*.tsx` are the entry
points: they pick the platform and mount the shell or the greeter.

## Engines

| | Native | Web (demo) |
|---|---|---|
| Entry | `piloti-desktop.tsx` | `piloti-web.tsx` |
| Files | the disk, the only copy | `web-vfs.ts`: localStorage and IndexedDB |
| System | D-Bus, gsettings, processes | simulated |

- Each entry calls `setEngine()`. Ask for a capability (`core/ports/engine.ts`), not the engine.
- The native bundle never imports the web engine or the demo files: `piloti-web.tsx` injects the seed
  (`setVfsSeed`) and what only the demo does with files (`core/ports/demo-files.ts`).
- Battery, audio, brightness, Wi-Fi, Bluetooth and media go through `hardware()`
  (`platform/shared/hardware.ts`).
- On Linux Domicile renders the shell and runs Wayland and the portals; a Wayland bug can sit in it
  or in Piloti.
- The Linux shell is `shell.js` plus chunks. Nothing the entry imports up front may read `$HOME`
  (the build checks). Import apps and heavy libraries with `React.lazy`.

**The demo's virtual OS** (piloti-webos: `/proc`, `/usr/bin`, commands) is in `platform/web/webos/`,
which only the web engine imports (tested), behind `OsPort` (`core/ports/os.ts`). Decided: on Linux
the real programs win. In the demo `/usr/bin` is in the browser VFS, seeded with piloti-shell
scripts (`webos/bin.ts`) that the Terminal runs for its file commands (`apps/terminal/piloti-bin.ts`).
The Terminal draws sixel pictures (`@xterm/addon-image`; encoder in `core/terminal/sixel.ts`) and loads a
subset of Symbols Nerd Font Mono (`apps/terminal/fonts/`, MIT) as the last font before the fallbacks:
without it, `icons()` is false and `ls` prints no icons.
Not there yet: the Terminal still has its own JavaScript `ls`, `rm`, `top`… on
both engines; it should ask `OsPort`, keeping only desktop verbs (`open`, `windows`, `trash`…), and
`platform/shared/demo-processes.ts` should move to `webos/`.

**Folder sync (demo, Chromium).** Settings ▸ System ▸ "Files on this computer" mirrors the browser VFS
(`~`, `/usr/bin`, `/etc`) into a folder picked with `showDirectoryPicker`, so the files show in the
Finder and can be edited on both sides (the aim: teenagers tinkering with a mini Unix). The algorithm is
plain `core/files/folder-sync.ts` (`syncTrees`, two `SyncSide`s and a manifest of the stamps seen at the
last sync); `platform/web/folder-sync*.ts` are the VFS side, the folder side and the manager, behind
`core/ports/demo-folder-sync.ts`. The handle and manifest are in IndexedDB; after a reload the browser asks
again for access (a click). Rules: a path is only deleted on one side if it came from the sync and did
not change on the other; both sides changed → the folder's file wins and the VFS copy is kept as
`name (conflict).ext`; only the three roots are looked at, whatever else the folder holds. It syncs 2 s
after a change, on focus and every 15 s. Not kept by the File System API: execute bits and links.

## Data

| What | API | Stored in |
|---|---|---|
| Files | `piloti.vfs`; views use `useVfsList`, `useVfsText`… | the disk |
| Settings: what the user chose | `defineSettings`, `useDesktopSettings` | dconf or `.ini` ([API](./API.md#settings)) |
| State: window bounds, history, caches | `core/state/vfs-state.ts`, read synchronously | `~/.local/state/piloti/`, `~/.cache/piloti/` |

- **A refusal is a value.** Domicile's calls return a result and do not throw when the system says
  no, so a `.catch` never sees it. Use `must`, `warnIfFailed` or `readHostText`
  (`core/files/host-result.ts`), and never write a file back after a read that failed for another
  reason than "missing". `domicile.json` changes only through `updateCompositorConfig`.
- **One cache** (TanStack Query) and one watch per path, shared. inotify is scarce (128 per user):
  watches are per folder, not recursive, and polled past the cap (`platform/native/vfs-watch.ts`).
  `platform/shared/fs-bridge.ts` operations update open views at once.
- **Default files have one source**, `rootfs/`: the `.deb` stages `usr/` and `etc/`, the demo serves it
  as `__fs/`. `home/user/` is the demo's seed (its `Templates/` also goes to `etc/skel/`). Only what
  the ISO or installer needs goes in `packaging/live-iso/config/includes.chroot/`. No path is in both
  (tested).
- Renames are announced on `platform/shared/renames.ts`. Emblems go through
  `platform/shared/emblems.ts` (each file's `metadata::emblems` on Linux).

## Shell

- `ui/context/`: `DesktopStateProvider` nests settings, system backends, windows and apps. Subscribe
  to a slice (`useWindowManagerSelector`, `useDesktopSettings([...])`, `useWindowActions`).
- **Windows.** `WindowsContext.tsx` holds state and actions, its hooks are in `context/windows/`, the
  logic in `core/windows/`. A window is a frame (`frame-meta.ts`) holding a layout tree of views
  (`core/windows/layout/`: tabs now, splits next). `launch-plan.ts` decides what a launch does,
  `launcher.ts` does it.
- Windows keep their DOM order and are hidden with CSS, so iframes do not reload. Views are rendered
  once in a flat list and shown through a slot (`shell/windows/surface-host.tsx`): a tab that changes
  window keeps its React state.
- Apps with one window and no tabs are listed in `core/windows/single-window-apps.ts`.
- New web-view windows stay hidden until ready (2.5 s at most).
- **Live icons** (`core/apps/dock-live-icon.ts`): an app replaces its Dock icon with an SVG document it redraws (`apps.setIcon`, ≤ 16 KB, shown as an `<img>`); `null` restores it. Monitor draws the CPU history (`apps/monitor/live-icon.ts`) and clears it on close.
- **Startup notification** (the Dock tile's indeterminate progress bar; a warning after 30 s without a window): `launchDesktopCommand({ startup })` starts it,
  `use-startup-notifications.ts` ends it. Launches by other GIO programs are heard on D-Bus
  (`core/xdg/gio-launch.ts`); a terminal command, a Qt launcher or D-Bus activation sends nothing.
- A **Folders window waits in advance** (`platform/shared/spare-module.ts`), hidden, because starting
  a process and a page takes most of the opening time. It costs 65 to 110 MB: none is kept with less
  than 600 MB available.

**Overview and workspaces** move on the compositor only. A window is never wrapped or moved in React
to animate (it would mount again): the outgoing workspace is offset by its own `transform`, and only the
stage slides (`useWorkspaceSwitch`). The Overview lays out every workspace, not just the one on screen,
so a switch inside it is a plain slide. Its icons don't travel, they fade in once the windows are there.
The strip has no background: the menu bar's surface grows by its height.

**Back screen** (`core/screens/back-screen.ts`, `shell/back-screen/`): a plugin's screen above the
desktop. A pull moves a `transform` on the shell's root, so everything in it (bar, windows, Dock,
Overview) goes down unscaled and clipped, plus the toast layer, which is outside it; the screen is a
fixed layer outside the root, as tall as the screen less the bar. Styles are written directly, not
rendered. Locking closes it at once, since the lock screen is in the root.

## Built-in apps

- Described by `rootfs/usr/share/applications/piloti-*.desktop` (`X-Piloti-*` keys), read by
  `platform/shared/app-catalog.ts`. Menus are in `core/data/catalog.ts`: a click is the window event
  `piloti:app-action`, and apps publish their menu state with `publishWindowMenuState`.
- An app takes what it needs from an `AppHost` (`core/ports/app-host.ts`), a `DocumentHost` if it
  holds a file, a `ShellHost` for the desktop's windows, or its own `host.ts`. The shell builds one
  (`app-shell-host.ts`), a module another (`app-module-host.ts`).
- Logic any app needs is plain TypeScript with the host passed in, since a module only has `files`,
  `processes` and `dbus` (tested for `core/apps/`).
- **Package sources** (App Market): `core/ports/package-source.ts`. App Market asks what a source
  `can` do, never which one it is (tested); one operation runs at a time. To add one: write
  `create<Name>Source(host)` in `core/packages/<name>.ts` and list it in `sources.ts`. Run programs
  with `runLines`, parse output made with `LC_ALL=C.UTF-8`, pass names as arguments. The demo's
  are in `platform/web/package-sources.ts`.
- A catalog app found in another source (`appIds`, Debian's DEP-11 AppStream ids, read with
  `apt-helper cat-file` when the `appstream` package makes apt download them) gets a split Install
  button; once installed from there, its row opens and removes that copy.

## App modules

Heavy apps run in their own document, for crash and speed isolation, not as a sandbox: a Domicile app
module on Linux, an iframe in the demo (`IsolatedAppFrame`, messages in `platform/shared/app-bridge.ts`).
Which app runs where is fixed in `core/windows/run-mode.ts`. A module costs a process and slower
calls to the shell, so only apps that paint a lot or hold much data deserve one.

- Built by `npm run build:apps` to `dist/apps/<id>/`, with its own language, its own Tailwind classes
  and no more. Its code never imports `ui/context/`; shared components reach the shell through
  small contexts (`ui/components/app-icons.ts`, `files-host.ts`).
- It has its own origin and storage. It reads settings, `.desktop` files, icon themes and plugins
  itself, and asks the shell for the rest.
- After `#` in its URL it puts its open file, so that opening it again focuses the window.
- Moves made in the shell are left for it in `~/.cache/piloti/moves/`.
- A module that must not close refuses with `beforeunload` and asks in its own window.
- One that needs `$HOME` before loading is in `HOME_FIRST` (`config/vite.apps.config.ts`).
- The window is 0×0 at first render, there is no `SharedArrayBuffer`, and without
  `color-scheme: light dark` the page stays white.

**To port an app:** a `host.ts` with what it needs, a `shell-host.tsx`, a `main.tsx` calling
`mountModuleApp` (`apps/module-app.tsx`), a line in `core/data/app-modules.ts` and `run-mode.ts`, its
name in `build:apps`, and an iframe entry (`module.tsx`, `frame-host.tsx`) to try it in the demo.

### Module protocol

Types and parsing: `core/apps/module-channel.ts`. A module names itself in its URL. This is not a
security boundary: any program of the session can send these messages.

Module → shell goes through a D-Bus bridge the shell starts
(`rootfs/usr/share/piloti-desktop/piloti-ipc-bridge.py`, `org.piloti.Shell.Send`), or `piloti send`,
slower, until it is ready:

| Message | Says |
|---|---|
| state (sent whole) | menu, wanted size, `ready`, `waiting`, drag regions, titlebar height, what it watches |
| `call` | a call of the [app contract](./API.md#app-contract), answered by `reply` |
| `open` | open a file or folder, with the default app or a chosen one |
| `drag-window` | its titlebar moves the window |
| `window-action` | `new-window`, `new-tab`, `zoom` |
| `popup-opened` | a menu opened in the module: the shell closes its own and the other modules' |

The demo's iframe adds `watch-windows`, `watch-settings` and `update-settings`.

Shell → module is the signal `org.piloti.Shell.Message` (JSON, `to` names the module): `open` (to the
window waiting in advance), `sync` (send the state again), `action` (a menu action), `overlay`
(whether the shell draws its controls over the titlebar), `windows` (at most every 250 ms), `reply`,
`drag`, `close-popups` (a menu opened elsewhere: one popup on screen across all documents).

**Drags.** Every icon drag (Desktop, Folders, folder views) is a native HTML5 drag: Chromium (the
compositor) paints the drag image from the item's real pixels and moves it over every page, so the
shell draws no ghost and runs no drag layer (`ui/dnd/native-items.ts`; the source side, shared by
the grids and the list view, is `ui/dnd/item-drag-source.ts`). The source
only fades until the move shows in its listing. Tried 2026-12-16, after a shell-owned drag (window
picture cut out, background removed, a layer over the screen, arrivals waiting for icons) proved slow
and fragile. The item is pressed with `translateZ(0)` and `isolation: isolate`, else the image has the
page's background, and is faded only after `dragstart` returned, else the image is empty.
`text/uri-list` is blocked (`about:blank#blocked`), so the items go as JSON in
`application/x-piloti-items` (and `text/plain`). Data is only readable at the drop, but types are
readable during `dragover`, so the paths are also hex-encoded in a type name
(`application/x-piloti-peek.<hex>`, up to 16000 characters) for targets to light up on the way.
Targets accept from `dragenter` (a quick release may come before any `dragover`). A view drops its own
drag wherever it ends in its page (window listeners, routed by `routeItemDrop`); another window's
items drop in the shell (`useNativeItemDrop`), a grid, or a folder view (`useExternalFileDrop`: empty
folders, list view). Folders stays a module: in the shell (tried 2026-12-15), scrolling a big folder
made the whole desktop stutter. The demo runs apps in frames with `?isolate=files` (or `?isolate`
for all). Over the titlebar strip the shell draws on a module, the shell gets the drag and passes it on as
`drag` messages (`over`, `leave`, `drop`); while the shell drags anything, a layer covers each module's view, else it would
take the release.

**First paint and early keys.** A module window stays hidden (`markWindowUnready`, 2.5 s fallback) until the
module publishes `ready` (its first frame): `AppModuleSurface` marks the window ready only then, not at
`!view.loading`; the view is `invisible` meanwhile. The module sets `color-scheme: light dark`; the Terminal
builds xterm with theme and fonts from the start. Keys typed meanwhile go to an offscreen field
(`ui/context/windows/app-typeahead.ts`, as the Launcher's), begun when the window appears and handed over as a
`typeahead` message at `ready`; the module dispatches `piloti:typeahead` (`deliverTypeahead`), and the Terminal
queues them with any input before its session exists. When a window takes the focus, the module focuses its
`[data-window-autofocus]` element (`focusWindowAutofocusTarget`); the Terminal forwards that to xterm.

**Logs** reads the shell's trace (`core/devlog/`, a ring of 3000 lines) by polling `devlog.read`.
`debug` lines are only built while the viewer asks for Verbose.

## Domicile

Chromium as the Wayland compositor; the desktop is a web page, each window an `<app app-id>` element
placed with CSS. `domicile ./shell.tsx` runs a shell, `domicile load-shell` reloads it and keeps the
windows; one that fails keeps the running one.

- React ignores `on…` props on `<app>`: put handlers on a wrapper, and use window listeners for drags
  (pointer capture is lost).
- CSP is `script-src 'self' 'wasm-unsafe-eval'`: no `eval`, no inline scripts, no `blob:` or `data:`
  workers (a same-origin file worker loads).
- GTK 3 wants client decorations and loops if it gets the server's; GTK 2 needs the server's. So the
  `GTK` category must not imply client decorations.
- `xdg_toplevel.move` is ignored (`cprussin/domicile#2049`): Alt or Super + drag moves a native
  window. A GTK 4 headerbar drag sends `unset_fullscreen`, which Piloti takes as a move.
- No `displays.setScale`: Settings ▸ Displays writes `output.profiles` in
  `~/.config/piloti/domicile.json`. Never use `--force-device-scale-factor` (black screen).
- On VMware clicks land 6 px right and 4 px down (cursor hotspot omitted by the engine).

Docs: [how it works](https://domicile-desktop.com/docs/how-it-works) ·
[writing shells](https://domicile-desktop.com/docs/shells/writing) ·
[system access](https://domicile-desktop.com/docs/shells/system-access) ·
[release notes](https://domicile-desktop.com/docs/release-notes)

## Linux integration

Piloti is an alternate shell on the stack under GNOME Shell. **Rule:** a D-Bus interface or GSettings
key that GNOME apps use beats parsing a CLI or a private file; each is a port with a native and a demo
adapter. Mutter, the `org.gnome.Shell` service, gnome-session and gsd do not exist here: use Domicile,
which serves notifications, portals, idle, lock and the tray.

- `piloti-session` sets `XDG_CURRENT_DESKTOP=Piloti:GNOME` and reads the system language, which
  greetd does not pass on. Domicile starts apps as `domicile`, so the session's default apps are in
  `rootfs/usr/share/piloti-desktop/xdg/domicile-mimeapps.list`.
- Files copied in Folders reach other apps through `piloti-file-clipboard.py`, as a web page can only
  put text and images on the clipboard.
- Dock and app-grid menus come from the Desktop Actions of the `.desktop` file, as in GNOME Shell.
- Global menu discovery (`core/xdg/xdg-app-menu.ts`): `piloti-appmenu-registrar.py` owns `com.canonical.AppMenu.Registrar` on the session bus, `piloti-session` enables `appmenu-gtk3-module` with `gtk-shell-shows-menubar=1`, Xwayland windows are matched via `_GTK_*`/`_KDE_NET_WM_APPMENU_*` properties, and Domicile Electron windows expose `DomicileBrowserWindow.menu`.
- A keymap xkb cannot compile ends the session: `check-keyboard.py` repairs it at login.

### Portals

Domicile owns the D-Bus side; `shell/dialogs/PortalDialogs.tsx` draws and answers. Decided: keep it
that way, with the GTK backend for what Domicile lacks (`piloti-portals.conf`:
`default=domicile;gtk`); write our own backend only if Domicile cannot expose an interface.

- `piloti-session` sets `GDK_DEBUG=no-portals` until Domicile's Settings portal publishes the icon
  theme: GTK 4 apps then read the files Piloti writes, but use GTK's own file chooser.
- The file chooser has Folders' places and address bar. Missing: Computer and Network, Trash, search
  and new folder, which want one browser pane shared with Folders. A chooser may only return local
  paths: for gvfs, the fuse path, never an `smb://` URI.
- Which backend wins:
  `pkill -f xdg-desktop-portal; /usr/libexec/xdg-desktop-portal --verbose 2>&1 | grep -iE 'portals.conf|using|choosing'`

### Admin prompts (polkit)

`/usr/libexec/piloti-desktop/piloti-polkit-agent` (Python) is Piloti's agent; `PolkitPrompt.tsx` draws
the prompt. If it cannot run, the shell starts a GTK agent from `/etc/xdg/autostart`; with none,
`pkexec` is refused. Never in the greeter. Keep these:

- A separate process, run as the user: the web page never holds a polkit cookie (it sees an opaque
  id) or talks to polkitd. polkit's own `polkit-agent-helper-1` does the PAM conversation.
- It answers only polkitd's current bus name owner, so no other process can raise a prompt.
- The password goes from the field, never in React state, over a private pipe to the helper; it is
  not logged, stored, or put in an argument or the environment. When the shell exits, the agent
  cancels and unregisters.
- Known limit: a plugin in the shell's page could read the field. A prompt in its own module would
  fix it.

### Root commands

- `/etc/sudoers.d/piloti-apt` lets the `sudo` group run exactly `apt-get update`, and `piloti-theme`
  the light/dark switch of root's GTK apps. No wildcards: `apt-get -o …` would run anything as root.
  `core/apt/apt-privilege.ts` must match word for word.
- Package changes run `piloti-packages` through `pkexec`, which asks each time. It knows a few verbs,
  checks names and passes them as arguments. The download can be canceled, dpkg cannot. Changed
  configuration files are kept. `apt-get -s` shows the plan first, which is why it is not PackageKit.
- Offline updates (systemd.offline-updates(7)): `apt-daily` downloads in the background
  (`/etc/apt/apt.conf.d/10piloti-periodic`, nothing installed). "Update at Restart" runs
  `piloti-packages offline-prepare`: download, `/var/lib/piloti/offline-update`, and `/system-update`
  pointing at it. The next boot reaches `system-update.target`, whose drop-in starts
  `piloti-offline-update.service` (`offline-run`): it removes the link first (no boot loop), runs
  `apt-get --no-download upgrade` with its progress on Plymouth (`plymouth system-update
  --progress`), writes `offline-update-result` and reboots. A `/system-update` that points elsewhere
  belongs to another updater and is left alone.
- Root's X apps (Synaptic) are allowed on Xwayland with `xhost +si:localuser:root`, once it runs:
  connecting would start it.

### Boot sequence

Firmware logo, Plymouth (`piloti` theme), greeter, desktop: one black background and the Piloti logo at the
same place and size throughout. `ui/fx/boot-logo.ts` draws Plymouth's `watermark.png` (inline, plain DOM above
React) in the greeter and the shell; the shell fades it out with the desktop's fade-in (`boot-fade.ts`), the
greeter never does. `greetd.service` runs `plymouth quit --retain-splash` so the last frame stays until the
greeter draws. Keep `WatermarkVerticalAlignment` in the theme equal to `VERTICAL_ALIGNMENT`. Not yet tried on the VM.

### Disk, restore points and versions

Piloti installs on Btrfs only, with GRUB on BIOS and UEFI (no ext4, no systemd-boot, no UKI).
`install-disk` makes the subvolumes `@` (`/`, with `/boot` and the kernels, so a snapshot of `@`
always holds the matching kernel), `@home`, `@snapshots` (`/.snapshots`), `@home-snapshots`
(`/home/.snapshots`) and `@log` `@cache` `@tmp` (never snapshotted). `@` is the default subvolume and
`fstab` has no `subvol=` for `/`: that is what lets a snapshot be booted and `rollback` swap `@`.
- `/usr/libexec/piloti-desktop/piloti-snapshot` (root, does nothing off Btrfs) makes, lists, prunes and
  rolls back snapshots; every snapshot is `<snapshots>/N/snapshot` plus `<snapshots>/N/info`. Root ones
  are writable (GRUB boots them) and made by the apt hook `80piloti-snapshot` before packages change
  (one per ten minutes, marked `ok` after); `/home` ones are read-only, hourly and only when something
  changed (`piloti-snapshot.timer`). Retention: 5 system points of at most 30 days (never fewer than 2);
  /home 12 hourly, 7 daily, 4 weekly, 3 monthly, then the oldest go when free space falls under
  15 % or 10 GiB, and no new one under 5 %. `rollback N` keeps the current `@` as a "before return"
  snapshot, clones N as the new `@` and makes it the default; `/home` is never rolled back with it.
- Boot menu: `/etc/grub.d/42_piloti_snapshots` adds the submenu "Piloti: previous states" (the ten newest
  root snapshots, each with its own kernel and `rootflags=subvol=@snapshots/N/snapshot`); `piloti-snapshot`
  runs `update-grub` after changing the list. Booted from one, `piloti-snapshot current` says which, and
  `rollback N` makes it permanent. **Untested on a machine**: GRUB reading `@snapshots` (the entries reset
  `btrfs_relative_path`), `rollback` in the VM, and the ESP stub's prefix on a default subvolume.
- Files: "Previous Versions…" (context menu, single item under `/home`) opens `VersionsDialog`: versions come
  from `core/versions/snapshot-versions.ts` (read-only paths in `/home/.snapshots/N/snapshot`, no root; the
  menu item exists only when snapshots do). "Restore a Copy" copies next to the original as
  "name (version of date).ext"; "Replace Current" trashes the original (undoable) and copies the old one in.
  Settings ▸ System Protection (`ProtectionPane`) lists the root restore points and runs
  `piloti-snapshot create|rollback` through `sudo -n` then `pkexec` (policy `org.piloti.desktop.snapshot`).
  Neither shows in the web demo (no snapshots there): simulating them is not done.
- `tests/functional/piloti-snapshot.test.ts` runs it on a loop-mounted Btrfs image (root only, else skipped).

## Themes

Three interface themes, set by `data-interface-theme`: Piloti (`piloti.css`: compact, solid, no
hover effects; translucent materials in `vibrancy.css`), Adwaita (`adwaita.css`: faithful to GNOME), Cupertino (`cupertino.css`). Style per
theme through `data-slot`, never by editing shared classes.

- **Tokens, not values.** Text `text-ui-{title,body,small,caption}` (they follow the font settings;
  line heights in CSS multiply by `--piloti-font-scale`); `rounded-ui-{control,box,window}`;
  `h-/size-ui-control-{small,medium,large}`; surfaces `--ui-{window,group,sidebar,overlay}`; colours
  `--ui-*`, never `--adw-*`. On controls `hover-fill:` (Adwaita only), never `hover:`.
- Selected sidebar rows, menu highlights and icon labels use `--ui-accent-soft`, controls
  `--ui-accent`.
- Piloti's corners are concentric: outer radius = inner radius + gap, computed from tokens.
- Widgets are leaving Tailwind for plain CSS in `ui/styles/components/<name>.css` (`ui-<name>`,
  `data-variant`, `data-size`), usable without React. Apps only lay out content
  (`tests/unit/app-styling.test.ts`).

**Other toolkits.** `core/theme/` turns the settings into one `ThemeSpec` and writes each target
(`targets.ts`); `platform/native/theme.ts` applies it at startup and after each change.

| Target | Set through |
|---|---|
| GTK 3 and 4 | `settings.ini`, GNOME's gsettings, a managed block in `gtk.css` |
| Qt 5 and 6 | `qt5ct.conf`, `qt6ct.conf`, an accent palette (one the user chose stays). `QT_QPA_PLATFORMTHEME=qt5ct` is the one name both versions read; needs a new login. qt5ct and qt6ct are only suggested: without their plugin, `piloti-session` sets `QT_STYLE_OVERRIDE` at login and `applyTheme` hands the current one to every program the shell starts (`setLaunchEnv` in `platform/native/exec.ts`), so new Qt apps follow light/dark; running ones and the accent palette need the plugin |
| Chromium, libadwaita, the pointer | `theme` in `domicile.json` (accent through the Settings portal, cursor) |
| X11 | `/etc/X11/Xresources/piloti-adwaita-{light,dark}`, merged again at each switch |
| Text rendering (all of them) | fontconfig: `/etc/fonts/conf.d/11-piloti-rendering.conf`, then the user's `~/.config/fontconfig/conf.d/20-piloti-rendering.conf`; GTK's `gtk-xft-*` and GNOME's `font-*` keys hold the same values |

- A GTK theme name is never empty (GTK would fall back to high contrast). High-contrast themes are
  written only when High Contrast is on. Without Adwaita-Qt, Qt gets `Fusion`.
- The image installs without recommends: what theming needs is in the `.deb`'s Depends and in
  `packaging/live-iso/config/package-lists/piloti.list.chroot`.
- **Text rendering.** Chromium, Qt, GTK 3, Firefox and Xft read antialiasing, hinting and subpixel
  order from fontconfig font by font (Chromium lets it override its own defaults), so fontconfig is
  the one source. GTK 4.16+ ignores it unless `gtk-font-rendering=manual`, and draws grayscale only:
  grayscale is the default so GTK 4 looks like the rest. Chromium and Qt drop hinting by themselves
  above scale 1. Qt doesn't read GNOME's `text-scaling-factor`: its point sizes in `qtXct.conf`
  carry it. `-webkit-font-smoothing` does nothing on Linux.
- Known limits: running Qt apps keep their accent until restarted; only Piloti recolours folder icons.
  Chromium never rereads fontconfig: a rendering change reaches the shell and Electron apps at
  their next start.

## Icons

Piloti is not a theme to choose (default Adwaita; an old `Piloti` setting reads as Adwaita; `Hidden=true`). Its folder `rootfs/usr/share/icons/Piloti/` stays as the shell's own layer, last in every chain: animated Lottie icons win in any theme (`lookupAnimatedIconPath`), and `index.theme` holds the accent colours. All candidate names
are tried in one theme before the next. The system provides Papirus and Adwaita: the copies in
`rootfs/usr/share/icons/` are the demo's and are left out of the `.deb`. Names are in
`core/data/catalog.ts`, `core/icons/shell-icon-names.ts` and `core/xdg/xdg-user-dirs.ts`;
`icon-theme-coverage.test.ts` resolves them all.

**App icons.** A built-in app owns its icon: `piloti-<app>.svg` in `hicolor/scalable/apps/`, named in its
`.desktop` (`Icon=`, `X-Piloti-XdgIcons=`) with no generic name behind it, so it looks the same in every
theme (`lookupOwnAppIconPath`; accent still applies). That layer holds only the animated folders, trash and documents, the accent markers
and a few generic names for other apps.

**UI symbols.** Import a Lucide name from `ui/components/ui/symbols.tsx`, or write
`<SymbolicIcon name fallback>` when the meaning differs from its default. Adwaita draws the theme's
symbol; Piloti, Cupertino and missing names draw Lucide. A new name goes in `SYMBOLIC_ICONS`, with its
SVG copied unmodified from an installed system into `rootfs/usr/share/icons/<theme>/symbolic/` (list a
new folder in `index.theme`). Never draw them.

**Accent.** Only marked shapes are recolored (`core/icons/icon-accent-tint.ts`): class `accent`,
`accent-darker` or `accent-lighter` in an SVG (`-stroke` for strokes), `cl` in a Lottie. Unmarked icons
of an inherited theme are listed in `InheritedIcons`, in the `[X-Piloti Accent]` section of
`index.theme`, with the colours to replace. To add an icon:

1. Draw it with `#5294e2`, `#4877b1` (darker), `#8bbcf6` (lighter). Static: add the classes and put it
   in `Piloti/scalable/`, or `hicolor/scalable/apps/` if Adwaita needs it. Animated: add it to `ICONS`
   in `scripts/generate-piloti-icons.mjs`, which marks the colours.
2. Run `npm run generate:icons`, then `bun test tests/unit/icon-theme-coverage.test.ts`.
3. If resolution or marking changed, bump `ICON_CACHE_VERSION` (`ui/context/AppsContext.tsx`).

## Performance

- No task over 50 ms. Throttle what runs at frame rate. One IPC call per user-visible operation:
  batch `stat`, and coalesce system updates.
- What must appear at once is imported directly, not with `React.lazy`: React holds what a Suspense
  fallback reveals for 300 ms.
- Prepare a heavy panel when idle (the Launcher's list), and load pictures at the size drawn, not
  2400 px for a 150 px tile.
- A window that did not change keeps its object, and fast state has its own store (Alt-Tab), so a focus
  change re-renders two frames and no content.
- An app never scans the icon theme at start: the shell leaves the symbols in
  `~/.cache/piloti/symbolic-icons.json`. Show the content first, list the applications later.
- Show long lists a page at a time: hundreds of rows with a menu each make every change slow.
- Decided: Alt-Tab waits 150 ms so a quick tap never flashes the switcher. Blur stays: removing it
  gained at most 7 ms on the VM.
- **Measuring.** Console ▸ Infos ▸ Performance, on the VM. On `domicile://` the engine never names the
  script of a slow frame: only long tasks tell JavaScript from painting. Rounds vary by 20 %:
  alternate before and after, one right after the other.

## Code map

| Area | Files |
|---|---|
| Window manager | `shell/windows/WindowManager.tsx`, `WindowBody.tsx` and `*Surface.tsx`, `ui/components/ui/window.tsx` |
| App registration | `core/data/catalog.ts`, `BUILTIN_APPS` in `WindowBody.tsx`, `BUILTIN_BY_COMMAND` in `core/windows/launch-plan.ts` |
| App chrome | `ui/components/elements/`, fed by `shell/windows/WindowAppChrome.tsx` |
| Menus, popups | `shell/menubar/`, `core/menubar/`, `ui/hooks/popup-layer.ts` (one at a time), `ui/components/ui/point-menu.tsx` |
| Launcher, Dock | `shell/launcher/`, `core/launcher/`; `shell/dock/` |
| Folders and desktop icons | `apps/files/`, `ui/components/ui/{icon-grid,folder-icon-view,folder-tree-view}.tsx`, `core/files/` |
| Drag and drop | `ui/dnd/` (`item-drop.ts` finds targets by `data-*` attributes), `ui/fx/drag-feedback.ts` |
| Browser | `shell/windows/{WebViewSurface,BrowserTabsSurface,BrowserTabBar}.tsx`, `ui/context/windows/use-browser-tabs.ts`; a tab is a Domicile browser window |
| Plugins' windows | `core/windows/{window-presentation,floating-window}.ts`, `shell/windows/PresentationOverlay.tsx` |
| Settings | `ui/context/SettingsContext.tsx`, `core/config/piloti-settings-ini.ts`, `apps/settings/` |
| Clock, date | `shell/menubar/CalendarMonth.tsx`, `core/system/{clock,calendar,time-zones}.ts`, `platform/native/date-time.ts` |
| Clipboard history, on-screen keyboard | `shell/clipboard/`, `core/clipboard/`; `shell/osk/`, `core/osk/` |

## Checking in the demo

- `window.piloti` drives the shell ([API](./API.md)).
- The demo's files are seeded once: a new bundled file is missing from an existing profile. Import it
  with `?raw` and `piloti.vfs.write`. Icons are cached too: check themes on `127.0.0.1` instead of
  `localhost`.
- An error the source does not have may be a stale file: `touch` it and reload.
- Drags: dispatch `PointerEvent`s, down on the element, move and up on `window`. Shortcuts: synthetic
  `KeyboardEvent`s. Alignment: measure with a `Range` around the text.

## Website

A Jekyll page in `docs/`: content in `index.md`, layout in `_layouts/home.html`, style in
`assets/site.css`, plus the UI gallery `ui.html`. `README.md` has the same sections: keep both in step.
Preview: `sh scripts/try.sh . website` (`npm run build` first for `/demo/`). A push to `main` deploys it.
- **Settings search** (sidebar field, like App Market's) ranks panes with the Launcher's `core/launcher/search.ts` over their name, subtitle and `LAUNCHER_SETTINGS_PANES` keywords. Fonts are part of Appearance (`fonts` still opens it); web extensions are the Browser's `about:extensions`, Settings keeps the desktop plugins. `SearchField` has its own clear button.
