# Linux integration

See also [ARCHITECTURE.md](./ARCHITECTURE.md).

## Wayland notes

Seen with `domicile 1.2.0-1`; recheck on newer releases.

| Client | Behaviour | Status |
|---|---|---|
| GTK2 | Needs server decorations; `GTK` category must not imply CSD | Fixed |
| GTK3 | Wants client decorations, gets server: endless loop | Compositor bug |
| GTK3 | `unset_fullscreen` at startup: ignored unless a press is held | Fixed |
| GTK3, Firefox, Chromium | `xdg_toplevel.move` ignored (`cprussin/domicile#2049`) | Alt/Super + drag |
| GTK4 | Headerbar drag sends `unset_fullscreen`: taken as a move | Worked around |
| `<app>` | Pointer capture is lost: use window listeners | Fixed |
| CSD | Keep inner resize strips narrow | Fixed |

On VMware (`vmwgfx`) clicks land 6 px right, 4 px down: the engine omits the
cursor hotspot (`drmModeSetCursor2`).

## HiDPI

Domicile scales a display from its config, but the shell cannot change it from
Settings yet (there is no `displays.setScale`). By hand, in
`~/.config/piloti/domicile.json` (keep the other keys; a broken file stops the
session):

```json
{ "output": { "profiles": [{ "name": "hidpi", "displays": [{ "display": "drm-1", "scale": 2 }] }] } }
```

A profile applies when all the displays it names are plugged in, and again as
soon as the file is saved. `display` takes the output name or the connector
(`DP-1`). Not tested on `vmwgfx`. Do not use `--force-device-scale-factor`: under
`ozone-platform=drm` it breaks scanout there (cropped output, black screen).

## Feedback for launches the shell does not make

The Dock bounces for programs GLib starts from a desktop entry (file managers,
GTK apps, `xdg-open` through GIO): the shell listens for
`org.gtk.gio.DesktopAppInfo.Launched`. A command typed in a terminal, a Qt
app's own launcher or D-Bus activation sends no such signal.

## Portals

Domicile handles D-Bus and permissions; `PortalDialogs.tsx` draws and answers.
Done: Screenshot, ScreenCast, PickColor, Access, Account, Wallpaper,
InputCapture, USB, Inhibit, FileChooser, AppChooser, GlobalShortcuts,
DynamicLauncher, RemoteDesktop, Print.

The backend order is explicit: `/usr/share/xdg-desktop-portal/piloti-portals.conf`
(`default=domicile;gtk`). The session is `XDG_CURRENT_DESKTOP=Piloti:GNOME`, so
`xdg-desktop-portal` reads that file before `gnome-portals.conf` and
`portals.conf`. A backend that is not installed is skipped. An admin can
override it in `/etc/xdg-desktop-portal/piloti-portals.conf`.

The default apps of a session (Folders for folders, Editor for text…) are in
`/usr/share/piloti-desktop/xdg/domicile-mimeapps.list`: Domicile starts apps
with `XDG_CURRENT_DESKTOP=domicile`, and `piloti-session` puts that folder first
in `XDG_CONFIG_DIRS`. `piloti-session` also reads the system language, which
greetd does not pass on.

Files copied or cut in Folders and on the desktop go to the session's clipboard
through `/usr/share/piloti-desktop/piloti-file-clipboard.py` (a web page can only
put text and images there). It speaks `ext-data-control-v1` to the compositor, in
the formats Nautilus, Dolphin and PCManFM share. Without `python3`, copied files
paste only in the window they were copied in.

Check which backend wins (on the VM, in a Piloti session):

```sh
ls /usr/share/xdg-desktop-portal/portals/        # the .portal files: names the conf can use
pkill -f xdg-desktop-portal; /usr/libexec/xdg-desktop-portal --verbose 2>&1 | grep -i -E 'portals.conf|using|choosing'
busctl --user list | grep -i portal              # who owns org.freedesktop.impl.portal.desktop.*
```

The verbose log names the configuration file it read and, for each interface,
the `.portal` file it picked. The name in the conf must be the `.portal` file's
base name (`gtk` for `gtk.portal`; check Domicile's with the first command).

The file chooser dialog lists the same places as Folders: Home, the GTK
bookmarks file (`~/.config/gtk-3.0/bookmarks`, seeded with the user
directories) and removable drives (mounted on click), and has Folders' address
bar (paths, `~`, folder suggestions). Not yet: Computer and Network (gvfs),
Trash, create-folder, search; they wait for the shared `FolderBrowser` pane
(see `docs/PORTALS-POLKIT.md`).

## Admin prompts

Piloti has its own polkit authentication agent,
`/usr/libexec/piloti-desktop/piloti-polkit-agent` (Python, `python3-gi`). The
shell spawns it with pipes (`platform/native/polkit-agent.ts`) and draws the
prompt as a `ModalSheet` (`shell/dialogs/PolkitPrompt.tsx`). If it cannot run
(missing, no `python3-gi`, another agent already serves the session), the
shell falls back to a GTK agent found through `/etc/xdg/autostart`
(`ensurePolkitAgent`); without any agent `pkexec` is refused. Never started in
the greeter.

Design and security choices:

- A separate process, not shell code: the web page never holds a polkit cookie
  or talks to polkitd. It runs as the user; the PAM conversation is done by
  polkit's own setuid `polkit-agent-helper-1`, as in every other agent.
- It registers on the system bus for this login session and answers only
  `polkitd`'s current bus name owner, so no other process can make the shell
  show a prompt.
- The cookie stays in the agent: the shell sees an opaque id. The password goes
  from the dialog's field (never kept in React state) over the pipe to the
  helper's stdin; it is not logged, stored, or put in an argument or the environment.
- The pipe is private to the shell and the agent. When the shell exits, the
  agent sees EOF, cancels what is open and unregisters.
- Limit: the shell page is one JavaScript context, so a plugin loaded in it
  could read the field. A stronger version draws the prompt in its own app
  module (own origin and process); see Suggestions in `BUGS.md`.

## Updates without a password

`/etc/sudoers.d/piloti-apt` (mode 0440, checked with `visudo -cf` by the
`.deb`'s postinst, which removes it if it is not valid) lets the `sudo` group run
exactly `apt-get update` and `apt-get -y upgrade`, no wildcard. App Market runs
the first through `sudo -n` when `sudo -n -l` says no password is needed, and
through `pkexec` otherwise (`core/apt/apt-privilege.ts`). It no longer uses the
second: everything that changes packages goes through the helper below, and asks.

## System packages

App Market installs, updates and removes Debian packages with apt
(`core/packages/debian.ts`), not PackageKit: apt is always there, and its
simulation (`apt-get -s`) says exactly what will change, which is shown first.

- Changes run `/usr/libexec/piloti-desktop/piloti-packages` (Python) with
  `pkexec`: the polkit action `org.piloti.desktop.packages` asks for an
  administrator's password each time. The helper knows a few verbs, checks the
  names and passes them after `--`.
- It downloads first (can be canceled), then runs dpkg, which nothing stops:
  closing App Market does not leave a package half installed.
- It asks nothing: a changed configuration file is kept (`--force-confdef
  --force-confold`). It waits 60 s for the lock of another apt.
- An interrupted installation (`dpkg --audit`) shows a Repair button:
  `dpkg --configure -a`, then `apt-get -f install`.
- Essential packages are refused, by App Market and by `apt-get -y` itself;
  removing `piloti-desktop` or `domicile` shows a warning.

Root apps (Synaptic) draw through X: Piloti grants `si:localuser:root` on its
Xwayland display with `xhost` (`x11-xserver-utils`).

## XDG coverage

`core/xdg/`: base and user directories, desktop entries, icon themes, MIME apps,
trash, recents, thumbnails (read), autostart, session restore, web apps, global
menus. Also sound cues and a `greetd` greeter.

## Desktop actions

App context menus (Dock, app grid) come from Desktop Actions in the `.desktop`
file, as in GNOME Shell.

```ini
[Desktop Entry]
Type=Application
Name=My App
Exec=my-app %U
Actions=new-window;

[Desktop Action new-window]
Name=New Window
Exec=my-app --new-window
```

- `Actions` sets the order; each id needs its group.
- `Name` can be localised (`Name[fr]`). GNOME ignores an action's `Icon`.
- Actions are static: an app can't change them at runtime.

### GNOME's menu, for reference

1. The app's open windows
2. Its desktop actions
3. Shell items: New Window (unless defined, or `SingleMainWindow=true`), pin or
   unpin, App Details, discrete GPU launch, Quit

## Reusing GNOME

Piloti is an alternate shell on the stack under GNOME Shell. The Domicile
compositor already serves notifications, portals, idle and lock, and the tray.

**Rule:** a D-Bus interface or GSettings key that GNOME apps use beats parsing a
CLI or a private file. Each move is a port with a native and a demo adapter.

| Feature | Now | Target |
|---|---|---|
| Appearance, fonts, wallpaper, WM prefs | `gsettings`, `dconf` | linked keys (`usr/share/piloti/gsettings-links.ini`), dconf's change signal on D-Bus |
| Notification settings | gsettings | done |
| Power actions, brightness | `systemctl`, `loginctl`, `brightnessctl` | logind |
| Battery, power profiles | `upower`, `powerprofilesctl` | UPower, `net.hadess.PowerProfiles` |
| Network | `nmcli` | NetworkManager D-Bus |
| Media player | `playerctl` | MPRIS |
| Removable drives, CDs | UDisks2 (`platform/native/drives.ts`) | done; no automount |
| Volume | `wpctl`, `pactl` | keep; events from `pactl subscribe` |
| Bluetooth | none | BlueZ |
| Time, locale, hostname, user | files or none | `timedate1`, `locale1`, `hostname1`, AccountsService |
| Open or reveal folders | spawns `nautilus` | `org.freedesktop.FileManager1`, OpenURI |
| Launcher search | own index | `org.gnome.Shell.SearchProvider2` |
| Install, update | `flatpak`, `apt` (see System packages) | done |
| Trash, recents, thumbnails | XDG specs | done |
| Keyboard layouts | Domicile config (Settings ▸ Keyboard writes it and `/etc/default/keyboard`; `check-keyboard.py` repairs it at login) | mirror `input-sources` |
| Calendar | none | Evolution Data Server (optional) |
| Own settings | `.ini` files | maybe an `org.piloti` GSettings schema |

### Not available

Mutter, `org.gnome.Shell` (as a service), gnome-session and gsd media keys: use
Domicile's APIs. Nothing documents a shell owning a bus name (ScreenSaver,
SessionManager, inhibitors): ask Domicile first.
