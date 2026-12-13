# Architecture

One React tree (shell and built-in apps) on two engines. Code map:
[GUIDE.md](./GUIDE.md) · Linux, Wayland, XDG: [LINUX.md](./LINUX.md) ·
API: [API.md](./API.md).

```
UI (React)  ─►  piloti: Domicile's desktop + vfs, desktop, settings, plugins
                  ├─ native engine  →  Domicile, the disk, D-Bus, gsettings
                  └─ web engine     →  fake host, browser storage (demo)
```

## Layers

```
src/
  core/        plain TypeScript: ports/ (interfaces), apps/, config/, xdg/,
               files/, windows/, system/, state/, data/, locales/, util/
  platform/    adapters: shared/ (what UI code calls), native/ (Linux), web/ (demo)
  ui/          shared React: components/, context/, hooks/, dnd/, fx/, styles/
  shell/       desktop shell: desktop/, menubar/, dock/, launcher/, overview/, windows/, notifications/, session/, dialogs/, osk/
  apps/        built-in apps: one folder per app, `main.tsx` is its isolated module entry
  piloti-*.tsx entry points: they pick the platform and mount the shell or greeter
```

| Layer | May import | Never |
|---|---|---|
| `core/` | `core/` | `platform/`, `ui/`, `shell/`, `apps/` |
| `platform/` | `core/`, `platform/` | `ui/`, `shell/`, `apps/` |
| `ui/` | `core/`, `platform/shared/`, `ui/` | `shell/`, `apps/`, `platform/native`, `platform/web` (types excepted) |
| `shell/`, `apps/` | `core/`, `platform/shared/`, `ui/` | `platform/native`, `platform/web` (types excepted) |

`tests/unit/engine-boundary.test.ts` checks it.

## Engines

| | Native | Web (demo) |
|---|---|---|
| Entry | `src/piloti-desktop.tsx` | `src/piloti-web.tsx` |
| Code | `platform/native/` | `platform/web/` |
| Files | the disk | browser storage |
| System | D-Bus, gsettings, processes | simulated |

- Check capabilities (`realFilesystem`, `systemServices`, `simulatedHardware`,
  `compositor`),
  not the engine.
- The native bundle never imports the web engine or the demo files:
  `piloti-web.tsx` injects the seed (`setVfsSeed`) and the demo capture.
- Each entry point calls `setEngine()` (`core/ports/engine.ts`).
  `platform/shared/` holds the bridges both engines share.
- Battery, audio, brightness, power profile, Wi-Fi, Bluetooth and media go
  through `hardware()` (`platform/shared/hardware.ts`, shape in `core/ports/hardware.ts`).
- System features use Domicile's `@domicile-desktop/system-*` libraries and
  GNOME/freedesktop services.
- On Linux: Domicile renders the shell, its compositor runs Wayland and
  portals, Piloti draws the desktop. A Wayland bug can sit in any of them.

## Loading

The Linux shell is `shell.js` plus `shell-chunks/`: apps and their libraries
load when first opened, so import them with `React.lazy` from the shell.
Nothing the entry imports up front may read `$HOME` (the build checks).

## Data

| What | API | Stored in |
|---|---|---|
| Files | `piloti.vfs`; views use `useVfsList` / `useVfsText`… | the disk |
| Settings | schema + key (`defineSettings`, `useDesktopSettings`) | desktop: dconf (Linux, schema installed) or `settings.ini`; apps: `apps/<app>.ini` |
| Shell state | `core/state/vfs-state.ts`, read synchronously | `~/.local/state/piloti/`, `~/.cache/piloti/` |

- **A refusal is a value.** Domicile's calls (files, processes, hardware) return
  a result and do not throw when the system says no, so a `.catch` on them never
  sees it. Use `must`, `warnIfFailed` or `readHostText`
  (`core/files/host-result.ts`), and never write a file back after a read that
  failed for another reason than "missing". `domicile.json` changes only through
  `updateCompositorConfig` (`core/config/compositor-config.ts`).
- **Default files, one source.** Whatever a normal install needs (including
  `etc/skel/` for new users) lives in `rootfs/`: the `.deb` stages it
  (`usr/` and `etc/`) and the web demo serves it as `__fs/`. `home/user/` there
  is the demo's seed only; its `Templates/` is also staged into `etc/skel/`.
  Only what the live ISO or installer needs (Calamares, live autologin, quiet
  boot) goes in `packaging/live-iso/config/includes.chroot/`. A path never lives in both
  (`tests/unit/default-files.test.ts` checks).
- **One cache** (TanStack Query) for file reads; one watch per path, shared.
  The shell's own file operations update open views at once.
- **Settings** are what the user chose; window bounds, history and caches are
  state.
- File operations users can undo go through `platform/shared/fs-undo.ts`.
- **`piloti.vfs`** (`core/ports/vfs.ts`) is async, rejects on failure and writes
  through symlinks. `watch` calls once when in place, then on changes. On Linux it
  watches folders only (not recursive), shared and capped: inotify is scarce.
- `platform/shared/fs-bridge.ts` adds naming rules and listings for Folders and Desktop.
- Renames are announced on `platform/shared/renames.ts`; emblems go through
  `platform/shared/emblems.ts` (stored in each file's `metadata::emblems` on Linux, with
  the favorites listed in `favorites.json`). What only the demo does with files (open as a page, zip,
  download) is behind `core/ports/demo-files.ts`, set by `piloti-web.tsx`.
- `web-vfs.ts` (localStorage + IndexedDB) is the demo's storage. On Linux the disk
  is the only copy of files.
- Config and state are the exception held in memory, read through
  `vfs-state.ts`; `platform/native/state-store.ts` follows the disk.

## Shell

- The public `piloti.apps`, `.desktop`, `.settings` and `.plugins` are typed in
  `core/ports/shell-api.ts`; `ui/context/use-shell-api.ts` connects them to the shell.
- Notifications, session lock, power and capture live in `ui/context/backends/`;
  `SystemBackendsContext` joins them with the hardware state.
- Contexts are split and selected (`useWindowManagerSelector`,
  `useDesktopSettings([...])`, `useWindowActions`); the window store is external
  (`window-manager-store.ts`). MenuBar, Dock and Launcher are memoised.
- `DesktopStateProvider` nests settings, system backends, windows and apps.
  Components subscribe to slices, so a change re-renders only what uses it.
- Window manager: `ui/context/WindowsContext.tsx` holds the state and actions;
  its types, derived lists and self-contained hooks are in `ui/context/windows/`,
  pure logic in `core/windows/`. Where windows stand is one record per frame
  (`windows/frame-meta.ts`), what each frame holds is a layout tree of views
  (`core/windows/layout/`: tabs now, splits and the mosaic next). What a launch does is decided by
  `core/windows/launch-plan.ts`; `core/windows/launcher.ts` carries it out on
  what the context lends it. Both are tested.
- Startup notification (the dock bounce while an app starts) is a store in
  `core/apps/startup-notification.ts`. `launchDesktopCommand({ startup })`
  begins it, so every `.desktop` launch shows it whoever asked (Desktop, Dock,
  Launcher, menu bar, Folders, shortcuts); `use-startup-notifications.ts` ends it
  when a ready window of the app appears. Launches the shell does not make need
  Domicile's launch tokens (`_docs/domicile-startup-notification.md`).
- A Folders window waits in advance (`platform/shared/spare-module.ts`,
  `ui/context/windows/use-spare-module.ts`): `openAppModule` gives it the folder
  to open before it starts a process. `WindowsContext` leaves it out of its
  windows until then; its URL says it waits, so a reloaded shell closes the one
  left by the last. One whose page died is closed and another window opens.
- Apps with a single window (`core/windows/single-window-apps.ts`: Calculator, App Store, Selfies, Monitor, Logs) have no tab bar, no
  "New Window" and one instance (`planLaunch` ignores `forceNew`); other apps take tabs and the New Tab menu lists their modules.
- Windows keep their DOM order and are hidden with CSS, so iframes don't reload.
- A window's view, and each web tab's, is rendered once in a flat list and
  shown in its window through a slot (`shell/windows/surface-host.tsx`):
  a tab moving to another window keeps its React state (an iframe moved
  between windows still reloads). Presses and double-clicks in a view are
  handed to its window (`WindowHandle.pointerDown`, `doubleClick`).
- Bounds and workspace are saved per URL, document or app.
- Folders opened on a folder keeps view, sort and zoom per folder
  (`metadata::piloti-view`); opened without one, a single view in
  `apps/folders.ini`, with the info pane (`apps/files/folder-view.ts`).
- New webview windows stay hidden until ready (2.5 s limit).

## Built-in apps

- Described by `core/rootfs/usr/share/applications/piloti-*.desktop`
  (`X-Piloti-*` keys), read at start by `platform/shared/app-catalog.ts`.
- `core/data/catalog.ts` holds their menus. Clicks arrive as `piloti:app-action`
  events; apps publish menu state with `publishWindowMenuState`.
- Shell events are typed in `core/windows/shell-events.ts`.
- `DesktopIconsApp` (the spatial desktop) and Folders share
  `ui/components/ui/icon-grid.tsx`.
- Folders' list view is a tree (`ui/components/ui/folder-tree-view.tsx`): each open
  folder has its own listing and watch, released when it is hidden.
- Item drags find their target by `data-*` attributes (`ui/dnd/item-drop.ts`),
  so grids, the tree, the Dock and windows take each other's drops.

## Backends

Logic any app needs, in the shell or in its own process, is plain TypeScript: no
React, no engine, and a host passed in (`files`, `processes`, `dbus`, which is
all an app module has). Interfaces are in `core/ports/`, code in `core/<domain>/`; a
test keeps it so.

- **Apps** (`core/ports/apps.ts`, `core/apps/`): list the installed applications, ask
  the shell to open one. A module can't launch programs, so `createModuleApps`
  runs `piloti open`; the shell starts them itself.
- **Packages** (`core/ports/package-source.ts`, `core/packages/`): what App Market
  installs. A `PackageSource` (Flatpak, Debian) lists, searches, describes, plans
  (what an action would change) and runs; `can`, `catalog`, `permissions`… say
  what it offers. App Market asks that, never which source it is (a test checks),
  and queues what is asked (`core/packages/operations.ts`): one operation runs at
  a time.

  To add one: write `core/packages/<name>.ts` with a `create<Name>Source(host)`,
  and add it to the list in `core/packages/sources.ts`. With a `catalog` its apps
  join Discover and the categories; without, it has its own page in the sidebar.
  Both are in Updates. Run programs with `runLines` (`run-lines.ts`), ask for
  output that is parsed with `LC_ALL=C.UTF-8`, and pass names as arguments. The
  demo's simulated sources are in `platform/web/package-sources.ts`.

## App modules

Small utilities run in the shell. Heavier apps can run in their own document,
for crash and performance isolation (not a sandbox).

| Host | How |
|---|---|
| In shell (default) | a React component |
| Web, isolated | `IsolatedAppFrame` iframe, messages via `platform/shared/app-bridge.ts` |
| Native, isolated | a Domicile app module in its own window |

Domicile app module:

- Exports `main` (`mount(Component)`); run with `domicile open --app /path/app.js`.
- An app takes what it needs from an `AppHost` (`core/ports/app-host.ts`: files,
  apps, state, close) and settings from `defineSettings`. The shell builds one
  with `platform/shared/app-shell-host.ts`, a module with `platform/shared/app-module-host.ts`.
- Own origin and storage per directory; gets `files`, `processes`, `dbus` only.
  It talks to the shell through files or D-Bus.
- Shown in a `<webview>`; the shell draws its controls and drag strip
  (`core/data/app-modules.ts`).
- Built in chunks next to the entry, so a module loads only what it uses: its
  language (`ensureLocale` in `core/util/i18n.ts`), the Lottie player (only for
  animated icons). Its stylesheet holds only the Tailwind classes of the files
  it imports (`moduleCssSources` in `vite.plugins.ts`). Shared components reach the shell only through small
  contexts (`ui/components/app-icons.ts`, `files-host.ts`), never `ui/context/`.
- Built with `npm run build:apps` → `dist/apps/<id>/` (`app-store`, `calculator`, `files`, `images`, `selfies`, `monitor`, `logs`, `terminal`, `texts`).

A module and the shell talk as in Electron (`core/apps/module-channel.ts`):

| Direction | Carried by |
|---|---|
| Module → shell: menu state, wanted size, what it watches | a shell command, `piloti send piloti-ipc …`, answered |
| Module → shell: close or focus a window, launch an app, open a file | `piloti send piloti-ipc-do …`, answered |
| Shell → module: menu actions, "send again", the windows | the D-Bus signal `org.piloti.Shell.Message` |

After `#` in its URL, a module puts its open file (so opening it again focuses
the window) and the name it goes by. Renames and moves made in the shell are
still left in `~/.cache/piloti/moves/`. On the VM a round trip takes 35–150 ms,
and each module had its own renderer process; Domicile gives no pid for it.
Any program of the session can send these messages: not a security boundary.

In a module, menu state and actions are the same window events as in the shell,
so an app needs nothing of its own. A module that must not close refuses with
`beforeunload` and asks in its own window.

Each app adds only what it needs to `AppHost`; one that holds a file takes
`DocumentHost` (rename, follow renames, ask before closing).

An app that needs the desktop's windows takes a `ShellHost`
(`core/ports/shell-host.ts`: watch the windows, close or focus one). The shell
serves it from its window manager (`ui/hooks/use-shell-host.ts`); a module gets
it from `core/apps/module-shell.ts`: it adds `watch: ["windows"]` to its state
and the shell sends the list when it changes, at most every 250 ms; the demo's
iframe asks the page around it (`platform/shared/app-frame-shell.ts`). Names and
icons of other apps: `core/apps/describe-apps.ts` reads the `.desktop` files and
the icon theme.

The Terminal's module runs its shells and Piloti Shell itself; `set({...})`
writes the desktop settings to dconf, which the shell follows, and `piloti` in
Piloti Shell is the module's own Domicile (`files`, `processes`, `vfs`). In the
demo's iframe it has Piloti Shell only, and asks the page around it for the
settings, launching and opening (`FrameRequest` in `app-bridge.ts`). Every
module should have such an iframe entry, so it can be tried in the demo.

The App Store (`app-store`) takes an `AppStoreHost` (`apps/applications/host.ts`:
settings, icons, launch and open, notifications, plugins), the same way: the shell
provides one from its contexts (`shell-host.tsx`); the module and the iframe build
one with `standalone-host.ts`, which reads the settings, the icon themes, the
plugins and the web apps (`.desktop` files) itself and asks the shell to launch
and open. It reads the built-in apps with `loadAppCatalog`, which the shell does
at its start, and learns `$HOME` first like Folders.
The lists show a page of rows at a time: hundreds of rows with a menu each made
every state change slow.

Folders (`files`, windows of the app `nautilus`) and the views it shares with
the Desktop (icon grid, folder layout, item menu, path label) take a `FilesHost`
(`ui/components/files-host.ts`): settings, apps and icons, launch and open, the
windows. The shell provides it to all its views (`ui/context/ShellFilesHost.tsx`);
the module and the demo's iframe build one with `apps/files/standalone-host.ts`
and ask the shell to launch and open (`launch` and `open` requests), as the
shell's Folders would. Its paths are real ones, so its `main.tsx` learns `$HOME`
before loading the app, which is a chunk of its own (`HOME_FIRST` in
`vite.apps.config.ts`). Items dropped on a module's or a frame's window reach the
app as `piloti:drop-paths:` then `piloti:open-path:` actions
(`core/files/dropped-paths.ts`): Folders moves or copies them into its folder. Items it drags
out of its window: in the demo's iframe the browser keeps the pointer, so it
asks the shell to drop them (`drop-items`, `ui/dnd/drop-from-app.ts`). On
Domicile each pointer move goes to the surface under the pointer, so the
module only reports its drag (`drag-items`). The same for a button in a
module's titlebar: pressed and moved past the threshold, the page sends
`drag-window` and the shell starts the window's move from there (GNOME-style;
`watchControlDrags` in `apps/module-overlay.ts`). Once the pointer leaves the
window the shell owns the drag, as a compositor does: a layer over the whole
screen takes the pointer, the shell draws the items, lights its targets and
drops (`ui/dnd/app-drag.ts`). Over a module window it tells that module where
the drag is and where it was dropped (`drag`: over, leave, drop), so the
module fills the folder under the pointer, its own window included. While the
shell drags anything itself (items, a window), a layer covers each module's
view (`AppModuleSurface`), else the view would take the pointer and the
release; items dragged over it are reported to the module the same way.
Its undo history is its own window's. Folders runs on its own by default on
Linux (checked on the VM: drags into a folder, to and from the desktop, to the
sidebar and the Trash).

**Porting an app:** a `host.ts` with what it needs, a `shell-host.tsx` for the
shell, a `main.tsx` calling `mountModuleApp` (`apps/module-app.tsx`), a line in
`core/data/app-modules.ts` and `run-mode.ts`, and its name in `build:apps`. The
runtime gives every module the desktop's look and language (read from dconf as
the shell does, and followed), its settings and state, notifications
(`org.freedesktop.Notifications`) and its window chrome.

View ▸
Open New Windows Separately sets `run-in=isolated`; without an installed module
it opens in the shell.

Learned in the VM: set `color-scheme: light dark` or the page stays white; no
`SharedArrayBuffer`; the window is 0×0 at first render; dark mode and accent
come from the Settings portal; the file to open is passed in
`~/.cache/piloti/texts-open`.

## Domicile

Chromium as the Wayland compositor; the desktop is a web page. A shell is a
module exporting `Shell`; each window is an `<app app-id>` element placed with
CSS. Piloti is one such shell.

```tsx
import { mount } from "@domicile-desktop/react/mount";
import { useWindows } from "@domicile-desktop/react/windows";

const Desktop = () => (
  <main>{useWindows().map((w) => <app app-id={w.appId} key={w.appId} />)}</main>
);
export const Shell = mount(Desktop);
```

- `domicile ./shell.tsx` runs it; `domicile load-shell` reloads in place and
  keeps windows. A shell that fails keeps the running one.
- React ignores `on…` props on `<app>`: put handlers on a wrapper.
- CSP is `script-src 'self' 'wasm-unsafe-eval'`: no `eval`, no inline scripts.
- Domicile 1.3 sends shell commands as `{ words, sent }` and waits for
  `shell.answer` (SDK 3).

Docs: [how it works](https://domicile-desktop.com/docs/how-it-works) ·
[writing shells](https://domicile-desktop.com/docs/shells/writing) ·
[system access](https://domicile-desktop.com/docs/shells/system-access) ·
[SDK](https://domicile-desktop.com/docs/reference/sdk) ·
[React](https://domicile-desktop.com/docs/reference/react) ·
[CLI](https://domicile-desktop.com/docs/reference/cli) ·
[release notes](https://domicile-desktop.com/docs/release-notes)
