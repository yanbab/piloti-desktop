# gnome-settings-daemon (gsd) outside GNOME: evaluation

Question: could Piloti run `gnome-settings-daemon` (gsd) next to Domicile, instead
of doing the same work itself? Read-only study, no code changed.

Sources: the Piloti repo (checked) and what is known about gsd upstream
(**from memory, not re-read for this report**). Anything about gsd that was not
run on the VM is marked **unknown**; the checks are listed in "How to verify".

## Verdict

**Skip for now; revisit one narrow case.** gsd is built around a GNOME session:
Mutter D-Bus services, `org.gnome.SessionManager` and `org.gnome.Shell`
accelerators, none of which Piloti has. Most of its plugins would either fail to
start or duplicate what Piloti and Domicile already do. The two problems that
motivated the question (GTK 3 dark mode, icon theme in GNOME apps) are not
things gsd fixes on Wayland. The one plugin worth a test later is
`a11y-settings`, if accessibility becomes a goal.

## What Piloti does today (checked in the repo)

- **Theme, icons, cursor**: Piloti writes `gtk-3.0/settings.ini` and
  `gtk-4.0/settings.ini` and gsettings `org.gnome.desktop.interface`
  (`gtk-theme`, `icon-theme`, `color-scheme`) and `qt5ct`/`qt6ct` files
  (`src/platform/native/gsettings.ts`, called from `SettingsContext.tsx`).
- **Session**: `XDG_CURRENT_DESKTOP=Piloti:GNOME` (`piloti-session`), no
  gnome-session.
- **Keyboard**: layouts live in Domicile's config (Settings ▸ Keyboard); media
  keys, shortcuts and `GlobalShortcuts` go through Domicile (`docs/LINUX.md`
  says "gsd media keys: use Domicile's APIs").
- **Power**: `systemctl`, `loginctl`, `brightnessctl`; target UPower and logind
  D-Bus. Idle and lock are served by Domicile (`session.idle`, `idleHolds`).
- **Night Light**: setting `night-light`, applied by Piloti through
  `setColorTemperature(4200 | 6500)` (hardware LUT in Domicile).
- **Sound**: volume through PipeWire/PulseAudio (`system-audio`, `wpctl`).
- **Thumbnails, trash**: Piloti's own (Folders).

## Plugin by plugin

The plugin list is the usual GNOME 4x set; the exact list in the Debian version
on the VM is **unknown** (see "How to verify").

| Plugin | What it does in GNOME | Overlap / conflict here | Runs outside GNOME? |
|---|---|---|---|
| **xsettings** | Publishes gsettings (theme, icons, fonts, cursor, scaling) to X11 clients as XSETTINGS | Only X11/XWayland apps read XSETTINGS. Wayland GTK 3/4 apps read gsettings or `settings.ini` directly. It would help XWayland apps only (the "X11 apps" row in `THEMES.md` is "Not set"). Needs an X server (XWayland) and a selection owner; may conflict with nothing today | Needs `org.gnome.Mutter` XWayland integration? **unknown**. Probably starts, but useful only with X11 apps |
| **color** (Night Light, colord) | Night Light schedule and temperature; ICC profiles via colord | **Overlaps** Piloti's Night Light. Gamma is applied through Mutter's display D-Bus (`org.gnome.Mutter.DisplayConfig`), which Domicile does not provide: **unknown**, likely fails. Conflict: two owners of the colour temperature | Needs Mutter's colour/gamma interface and colord. **Unknown**; likely no |
| **power** | Brightness (keys, idle dim, ambient light), lid and battery actions, screen blank on idle, power profiles, session idle | **Overlaps** Domicile (idle, lock) and Piloti (brightness, power profiles). Uses `org.gnome.Mutter.IdleMonitor` and `org.gnome.SessionManager`. Would fight Domicile over idle and logind inhibitors | Needs Mutter IdleMonitor and SessionManager: not present. Likely fails or does nothing |
| **media-keys** | Volume, brightness, media, launcher keys, screenshots, custom keybindings | **Conflicts** with Domicile's keyboard grabs (one owner per key). Grabs keys through the `org.gnome.Shell` accelerator API, which Domicile does not serve | **No**: `docs/LINUX.md` already lists it as not available |
| **keyboard** | Num/caps lock state, applies XKB options, input sources (X11 mostly) | **Overlaps** Domicile's keyboard config (Piloti repairs it at login with `check-keyboard.py`). On Wayland Mutter, not gsd, applies input sources | Would do nothing useful on Domicile. **Unknown** |
| **a11y-settings** | Starts/stops the screen reader and keeps `org.a11y.Bus` in sync with the `org.gnome.desktop.a11y` keys | **No overlap**: Piloti does nothing here. Simple, few dependencies | **Probably yes** (gsettings and AT-SPI bus only). **Unknown**; the best candidate to test |
| **housekeeping** | Low disk space warnings; purges old thumbnails, temporary files and trash per `org.gnome.desktop.privacy` | Partial overlap with Folders (trash, thumbnails, `fail/piloti/`). Notifies through the notification service Domicile serves | Likely runs: standalone. **Unknown** |
| **sound** | Keeps the sound theme cache primed (`libcanberra`); no mixer | **No overlap** with volume. Little value | Likely runs. **Unknown** |
| **sharing** | Starts Rygel, vino, gnome-user-share per `org.gnome.desktop.sharing` | Nothing in Piloti; Settings has no Sharing pane. Needs the matching packages | Standalone; but needs a "Sharing" UI first. **Unknown** |
| **datetime** | Automatic timezone (geoclue), timedated sync | Piloti reads files today (`timedate1` is the target in `LINUX.md`) | Needs geoclue and polkit. **Unknown** |
| **wacom**, **smartcard**, **rfkill**, **wwan**, **orientation**, **print-notifications**, **usb-protection**, **screensaver-proxy**, **subman** | Hardware and device helpers | Out of scope for the desktop today. `screensaver-proxy` would clash with Domicile's inhibit/lock. `usb-protection` relates to GNOME's lock-screen/USBGuard | Mostly standalone but each needs its own service. **Unknown** |

## What it needs to run outside GNOME

All **unknown** until checked on the VM; this is the list to check:

- **Systemd user units**: since GNOME 3.38 (and more strongly in 49) each plugin
  is a user unit `org.gnome.SettingsDaemon.<Plugin>.service` ordered after a
  target such as `gnome-session-initialized.target`. Outside gnome-session,
  Piloti would have to start those targets itself.
- **D-Bus peers**: `org.gnome.SessionManager` (power, housekeeping, a11y),
  `org.gnome.Mutter.IdleMonitor` and `org.gnome.Mutter.DisplayConfig` (power,
  color), `org.gnome.Shell` accelerators (media-keys). Domicile provides none of
  these. A stub implementation would be more code than the plugins save.
- **Libraries and services**: UPower, colord, geoclue, NetworkManager, polkit,
  libgweather, libnotify. Debian's `gnome-settings-daemon` package depends on
  many of them (its dependency list and installed size on Debian stable: **unknown**).
- **Image size**: the `.deb` for gsd plus its Depends: **unknown**.

## Would it fix the theme issues?

- **GTK 3 dark mode in synaptic and pcmanfm** (`THEMES.md`, known issues):
  **No evidence it would.** On Wayland, GTK 3 reads `settings.ini` and gsettings
  directly; xsettings does not feed it. Cause not identified (hard-coded theme,
  missing dark variant, or `GTK_THEME`). gsd would only add XSETTINGS for X11
  clients. If these two apps run through XWayland, xsettings could matter:
  **unknown**, check with `xprop -root _XSETTINGS_SETTINGS` and the app's window
  class.
- **Icon theme not used by GNOME apps** (`BUGS.md`, "Upstream apps"): the icon
  theme is already written to `settings.ini` and gsettings and marked **Works**.
  A GNOME app falling back to high contrast or hicolor suggests the theme is
  missing the icon or `gtk-icon-theme-name` differs: not a gsd job.
- **Accent colour, Qt, Chromium**: gsd sets none of them.

## How to verify on the VM

Needs the user's agreement for a Remote Control session. All read-only, over
`ssh yanbab@192.168.162.248`:

1. `apt-cache show gnome-settings-daemon | grep -E 'Version|Installed-Size|Depends'`
   then `apt-get install -s gnome-settings-daemon | tail -3`: version, size,
   what it pulls in.
2. `dpkg -L gnome-settings-daemon | grep -E 'libexec|systemd'`: the real plugin
   list and the unit files.
3. In a throwaway copy of the session, start a single plugin by hand, for
   example `/usr/libexec/gsd-a11y-settings` and `/usr/libexec/gsd-color`, and
   read the stderr: which D-Bus names it asks for.
4. `gdbus introspect --session --dest org.gnome.Mutter.DisplayConfig --object-path /org/gnome/Mutter/DisplayConfig`
   (and `org.gnome.SessionManager`, `org.gnome.Shell`): confirm Domicile does
   not own them.
5. For dark mode: start pcmanfm and `xprop -root _XSETTINGS_SETTINGS` /
   `xlsclients` to learn if it uses XWayland.

## gvfs: does Piloti use it?

**Yes, through the `gio` CLI, for six things. It does not talk to the gvfs
daemons directly.** Checked in `src/platform/native/gio.ts`, `vfs.ts`,
`emblem-storage.ts` and `src/core/files/gvfs-locations.ts`.

| Use | How | Needs gvfs? |
|---|---|---|
| `computer://` and `network://` listings in Folders | `gio list` / `gio info` on those URIs | **Yes**: `gvfsd` and its volume monitor (`gvfs-udisks2-volume-monitor`) answer; the network side needs `gvfsd-network` / `gvfsd-dnssd` |
| `smb://`, `sftp://`, other remote addresses | `gio mount` (with the login prompt Piloti answers), then browse the mount as a folder | **Yes**: `gvfsd-smb`, `gvfsd-sftp`, ... per scheme (`gvfs-backends`) |
| Browsing a mounted remote location as a normal folder | the FUSE path `/run/user/<uid>/gvfs/...` | **Yes**: `gvfsd-fuse` |
| Trash and Empty Trash | `gio trash`, `gio trash --empty` (restore reads the `.trashinfo` itself) | Works without the daemons for local files (`gio` falls back to the local trash); trashing on a mounted share is **unknown** |
| Emblems, favourites, per-folder view (`metadata::*`) | `gio set` / `gio info -a metadata::...` | **Yes**: stored by `gvfsd-metadata` (in `~/.local/share/gvfs-metadata`). Without it, `gio set` of metadata fails or is not kept: **unknown** |
| Removable drives and discs | UDisks2 over D-Bus (`drives.ts`), not gvfs | **No** (gvfs-udisks2 only feeds `computer://`) |
| Thumbnails | Piloti's own `thumbnailer.ts` with the system `*.thumbnailer` programs | **No** |
| Open With, default apps | Piloti's own XDG code (`core/xdg/`, mimeapps) | **No** |

Facts about packaging: `debian/control` does not list gvfs in Depends or
Suggests (only `udisks2`). `gio` itself comes from `libglib2.0-bin`. So gvfs is
there on the VM because GNOME apps (Nautilus, synaptic's GTK stack, GTK file
choosers) pulled it in, and D-Bus activation starts the daemons on demand. A
GTK app's file chooser also uses it for Recent, `network:` and trash.

What this means:

- **Do not drop gvfs**: `computer://`, `network://`, `smb://`, `sftp://` and
  emblems in Folders stop working without it. Piloti relies on it today but does
  not declare it: a minimal image without gvfs would silently lose those.
- **Suggestion**: add `gvfs`, `gvfs-backends` and `gvfs-fuse` to `Depends` or at
  least `Recommends` in `debian/control`, and have Folders say "install gvfs"
  when `gio mount` fails with an unknown scheme. Not done here (read-only study).
- **Daemons idle**: the backend daemons (`gvfsd-smb`, `gvfsd-sftp`, ...) exit
  after their mount goes away; `gvfsd`, `gvfsd-fuse`, `gvfsd-metadata` and the
  volume monitor stay up and are small (memory use: **unknown**).
- **Unknown**: whether `gvfs-goa-volume-monitor`, `gvfs-gphoto2-volume-monitor`,
  `gvfs-mtp-volume-monitor` and `gvfs-afc-volume-monitor` are running and
  needed (they matter for phones and cameras, and GOA only with GNOME online
  accounts: probably droppable). Whether Piloti ever shows MTP or camera
  volumes in `computer://`: **unknown**.

How to check on the VM (read-only, over ssh):

1. `ps -eo pid,rss,cmd | grep '[g]vfs'`: which daemons run and their memory.
2. `dpkg -l | grep gvfs` and `apt-cache rdepends --installed gvfs`: who pulls it in.
3. Stop the volume monitors (`systemctl --user stop gvfs-*.service`) and open
   Folders on `computer://`: confirm what breaks.
4. `gio set -t string /tmp/x metadata::test 1 && gio info -a metadata::test /tmp/x`
   with `gvfsd-metadata` stopped: tells whether emblems need it.
5. `gio trash` a file on a mounted `smb://` share: trash on remote mounts.

## Recommendation

**Skip.** Do not ship gsd in the `.deb` or the image.

- Keep writing `settings.ini` and gsettings from Piloti (it already works for
  GTK 4 and icons).
- To close the gaps gsd would cover, add them in Piloti or Domicile, per
  `docs/LINUX.md`: XSETTINGS for XWayland apps (if the check above shows XWayland
  apps matter), brightness and idle through logind/UPower, media keys through
  Domicile.
- Keep gvfs (and declare it in `debian/control`): Folders depends on it.
- Optionally test `gsd-a11y-settings` alone (cheap, no overlap) when
  accessibility is on the roadmap.
