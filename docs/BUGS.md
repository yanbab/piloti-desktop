# Bugs

Condensed 2026-12-08 against v0.14.0: resolved and low-value items dropped, duplicates merged.
Cost: S = under half a day, M = a day or two, L = several days or upstream (Domicile) work. Value = visible UI impact.

## 1. Open items, ranked by cost vs value

| Item | Domain | Cost | Value |
|------|--------|------|-------|
| `app-dark-mode` plugin fails in a loop: it reads `piloti.desktop.apps`, but `getSetting`/`setSetting` are on `piloti.apps` | Plugins | S | high |
| Resizing up or down enlarges the window in height, like Windows | Window Manager | S | med |
| Alt-` cycles the windows of one app; count badge on grouped Alt-Tab entries | Alt-Tab | S | med |
| Launcher: review positioning and resizing | Shell | S | med |
| Piloti shell: `export` saved in the ini; `history` with `!!` and Ctrl+R | Piloti shell | S | low |
| Tab bar: drag a tab out of any app; Ctrl+Shift+T reopens the last closed tab, also after restart | Tabs / Sessions | M | high |
| Adwaita CSS window/content background (dark/light) and fewer background colours | Design | M | med |
| Root apps (Synaptic) stay light in dark mode: needs a privileged helper (user approval) | Themes | M | med |
| Devtools: export the log, `category:api` search, copy a State file as JSON | Devtools | M | med |
| Accent colour for GTK 4 (generated `gtk.css`) and Qt (palette file); Chromium, Firefox and cursor cells in [THEMES.md](./THEMES.md) | Themes | M | high |
| GTK app menus (mousepad, nautilus) open upwards (**not reproduced** on the VM: needs the output size and toplevel offset Domicile reports); no shadow on them | Window Manager | M | med |
| Adwaita window/content background (dark/light), fewer background colours | Design | M | med |
| Startup notification: spinner on the dock icon, timeout toast | Startup | M | med |
| Launches the shell does not make (terminal, `xdg-open`, D-Bus) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`) | Startup | L | med |
| Apps launched through a portal (synaptic) show a Qt6 dialog, not a Piloti one (Opus, user approval required) | Portals | L | med |
| Retina: waits for `displays.setScale` from Domicile (see LINUX.md, HiDPI); never `--force-device-scale-factor` (breaks `vmwgfx`) | HiDPI | L | high |
| Apps with their own tabs also get our browser tabs | Tabs | L | med |

- **GNOME apps:** no icon theme support in Piloti (fall back to high contrast / hicolor); **yelp:** content too small. Both upstream.
- **Idle CPU:** gpu-process about 6 % at rest (needs a VM measurement).
- **Devtools Advanced pane:** remove Restart piloti, add GTK Inspector button, drop GNOME settings panes support.
- **Editor:** session handling tests (multi-document tabbed window).
- **Menubar:** global search in menus (to verify).
- **Theme engine:** fill the Unknown cells of the support table in [THEMES.md](./THEMES.md) (Electron, Firefox); accent for GTK 3 and for running Qt apps; folder colour in GTK and Qt file managers.
**Upstream / later:** GNOME apps ignore the icon theme (yelp content too small); idle gpu-process about 6 % CPU (measure on the VM).

**Parked by the user (do not start):** VFS `apps://` duplicates and Tracker emblems; shell `&&`, `>>`, prompt, `autoexec.psh`; tiling/panels in the WM; session manager limits (tab order after restore, pinned and closed-tab state).

## 2. Tests VM (unverified since v0.13/v0.14; the images are not tested)

Run `scripts/try.sh --all full`, then:

1. **Image (v0.13):** the ISO boots with the Piloti splash and greetd auto-login; `vim` and `libgtk3-perl` installed, `htop`/`fastfetch`/`micro` not; Domicile's own apps hidden from the Launcher.
2. **Installer:** "Install Piloti" opens Calamares (Piloti name, dark mode, fonts, Software choices, Erase disk only); install on an empty disk (UEFI, then BIOS) reboots into Piloti logged in; no `live-boot` left.
3. **Themes:** Qt style is `Adwaita-Dark`; dark/light switch and icon theme reach GTK 3/4, Qt and X11 apps (`xterm`, `xcalc`).
   - After a relogin, `pcmanfm-qt` is dark with full-size Adwaita icons; switching to light in Settings changes it while it runs.
   - `qt5ct` (a Qt 5 app) looks the same as `qt6ct`, started from the Launcher.
   - Qt 5 apps start on Wayland: `qt5ct` and `pcmanfm-qt` open with no "no Qt platform plugin Wayland" error; `dpkg -l qtwayland5` is installed (image and `.deb`).
   - On an existing VM: `sudo apt install qtwayland5`, then start a Qt 5 app from the Launcher.
   - A new accent reaches nautilus, Chromium and a newly opened `pcmanfm-qt`; a running `pcmanfm` follows light/dark.
   - With the Adwaita icon theme, Piloti's folders take the accent.
   - `xcalc` and `xedit` use the Terminus font, `xterm` a monospace one; opened after a light/dark switch, they have the new colours.
4. **X11 apps:** `xterm` from the Terminal, Launcher and a Command plugin opens; `Xwayland` exits when the app closes; `pkexec` apps (Synaptic) still open.
   - After a fresh login with no X11 app opened yet, `xcalc` typed in the first Terminal opens without starting anything by hand.
5. **WM / menus:** tab bar appears at two tabs only; File ▸ New Window/Tab; Alt-Tab groups windows of one app; Edit menu (Cut/Copy/Paste/Undo) works in module windows.
6. **Apps (v0.13):** Editor recents, Markdown preview, portal file chooser; Terminal Ctrl+Shift+C/V; Viewer empty state; Browser/Editor icons follow the accent.
7. **Settings:** Wallpapers grid stays responsive, no flash between panes; Sharing install flow; Desktop Tools install buttons.
8. **Monitor / Devtools / Logs:** zram/zswap memory split matches `zramctl`; Devtools sidebar (Tools, Registry, Performance) and Logs badges filter.
9. **Folders:** Hide/Show apps, Uninstall Flatpak, thumbnails, Open With list; `smb://localhost/` guest and login (`scripts/vm-samba.sh`); drive eject fades the tile out.
10. **Dock / Launcher icons:** an app installed with Applications shows its icon without restarting the shell.
11. **Overview:** first opening after login is as quick as the next ones; maximized and minimized windows move straight to their places and back, nothing flies out of the Dock.
12. **Overview thumbnails:** clicking another desktop zooms from its thumbnail without a side slide; clicking the current one only puts the windows back.
13. **Terminal (`.deb`):** no empty strip as a tab or with server-side decorations, the first line can be selected; it comes back when one tab is left.
14. **Portals / polkit / updates:** in Settings ▸ Advanced try File Open: the dialog lists Home, the bookmarks and a plugged USB drive (a click mounts it), and the address bar completes a typed path. `xdg-desktop-portal --verbose` names `piloti-portals.conf` and picks `domicile` before `gtk`.
15. **Admin prompt:** with no `mate-polkit` installed, `pkexec true` shows Piloti's own sheet (correct size, in the shell's style); a wrong password says "try again" and asks again; Cancel and Escape end it; `pgrep -a piloti-polkit` shows one agent, started by the shell, gone after Log Out.
16. **Updates without a password:** as a sudo-group user, Applications ▸ Updates ▸ Check and Upgrade run with no prompt (`sudo -n -l /usr/bin/apt-get update` exits 0, `visudo -c` is clean, `ls -l /etc/sudoers.d/piloti-apt` is 0440); installing a package still asks for the password.
14. **Live session:** the ISO starts in Light mode with the Piloti theme; files open with a double click; Calamares uses the light Adwaita style and follows dark mode when it is on.
15. **Settings ▸ Wallpapers:** sections Piloti / My Images / GNOME / Debian, four previews per row, "Show more" expands; picking a picture keeps the Waves in the list and only changes the picture; GNOME and Debian wallpapers from the packages (`gnome-backgrounds`, `desktop-base`) are listed.
16. **Settings ▸ System:** "Open" on GNOME Settings starts `gnome-control-center`; when it cannot start, the row says so.
17. **Applications ▸ Discover:** the banner shows the tinted gradient with the blurred icon glow and white text, readable in light and dark; slide changes fade.

## 3. Suggestions (by domain, at most two)

- **Window Manager / Tabs:** Alt-` same-app cycling; reopen last closed window.
- **Animations:** warm up the other lazy panels (lock screen, power dialog) at idle, for the same 300 ms; drag a window onto an Overview thumbnail with a live preview.
- **Themes:** recolor Adwaita folders from the accent; a "Fix themes" check in Settings (missing Qt or font packages).
- **Settings:** a search box over all panes; "Reset to defaults" per pane; wallpaper folders watched for new images; "Rotate automatically" like macOS.
- **Applications / Discover:** editor's-pick slides with a short text and screenshots; an "Updates" banner with a count; app of the day.
- **Image / live mode:** a first-run welcome in the live session (language, keyboard, theme); persistence option on the USB stick.
- **Image / installer / greeter:** Piloti slideshow in Calamares; wallpaper and accent on the greeter.
- **X11 apps:** a "Running X11 apps" list in Monitor; notice when `xwayland-satellite` is missing.
- **HiDPI:** auto-pick 200% above 3000 px wide; per-display scale once `setScale` exists.
- **Folders / Desktop:** "Open With ▸ Other Application…" and "Always open with"; per-folder sort and view memory.
- **Dock / Launcher / Startup:** dock spinner while an app starts; inline calculator in the Launcher.
- **Devtools / shell:** export log as issue report; shell `history` with Ctrl+R.
- **Terminal / Editor / Viewer:** Ctrl+click on paths opens them; Editor auto-save with recovery; Viewer PDF page jump.
- **Monitor:** memory history graph; pressure warning from `/proc/pressure/memory`.
- **Portals / polkit:** draw the admin prompt in its own app module (own origin, so plugins in the shell page can't read the field); shared `FolderBrowser` pane with Computer, Network, Trash and create-folder in the file chooser; fingerprint and smart-card messages in the prompt; "remember for 5 minutes" like `sudo`.
- **Updates:** PackageKit instead of `pkexec apt` for installs, with progress and a polkit rule per action.
- **Menubar / Lock screen:** quick toggles (Wi-Fi, volume); idle auto-lock with dim warning.

## 4. Plan for the open threads

| Thread | Domains | Model / effort |
|--------|---------|----------------|
| Shell UI | Alt-Tab, Launcher, Startup notification, plugins | Sonnet 5.5 medium |
| Window Manager + Tabs + Sessions | | Sonnet 5.5 high |
| Themes + Design | | Sonnet 5.5 high |
| Devtools + Piloti shell | | Sonnet 5.5 high |
| VFS, Portals | | Opus 5.5 high, **user approval required** |
14. **Dialogs (GTK/Qt):** `pkexec synaptic` shows the whole "Authenticate" dialog with its buttons (also after opening Details); a Qt dialog with a late layout grows to fit; a dialog you resized by hand keeps its size.
15. **Dialogs:** a GTK file chooser and a message box stay inside the screen and above the dock when they grow.
1. **Image and installer:** the ISO boots to the splash and greetd auto-login; Calamares installs on an empty disk (UEFI, then BIOS) and reboots into Piloti.
2. **Themes:** after a relogin `pcmanfm-qt` is dark with full icons and follows a light/dark switch; `qt5ct` looks like `qt6ct`; `xcalc`/`xedit` use Terminus.
3. **X11 apps:** `xterm` opens from Terminal, Launcher and a Command plugin; `Xwayland` exits with the app; the first `xcalc` after login works; `pkexec` apps (Synaptic) open.
4. **WM / apps:** Alt-Tab groups an app's windows; module Edit menu works; Terminal Ctrl+Shift+C/V and no empty strip (first line selectable); Editor recents and Markdown preview.
5. **Overview:** first opening is as quick as the next; windows move straight to place; clicking a desktop thumbnail zooms from it.
6. **Settings / Monitor / Folders:** Wallpapers grid stays responsive; zram/zswap split matches `zramctl`; `smb://localhost/` guest and login (`scripts/vm-samba.sh`); a newly installed app shows its dock icon without a shell restart.

## 3. Suggestions (one or two per domain)

- **Window Manager / Tabs:** Alt-` same-app cycling; reopen last closed window; remember the size of each dialog per app; centre dialogs on their parent window; a "fit to content" window menu entry for clipped clients.
- **Themes:** folder icons of GTK and Qt file managers follow the accent; a "Fix themes" check in Settings (missing Qt or font packages).
- **WM / Tabs:** reopen last closed window.
- **Themes:** recolor Adwaita folders from the accent; a "Fix themes" check (missing Qt/font packages).
- **Settings:** a search box over all panes; "Reset to defaults" per pane.
- **Folders:** "Open With ▸ Other Application…" and "Always open with"; per-folder sort and view memory.
- **Dock / Launcher:** inline calculator in the Launcher.
- **Terminal / Editor:** Ctrl+click on paths opens them; Editor auto-save with recovery.
- **Monitor / Lock screen:** memory pressure warning; idle auto-lock with dim warning.
- **HiDPI / Image:** auto-pick 200% above 3000 px wide; wallpaper and accent on the greeter.
