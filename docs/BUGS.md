# Bugs

Condensed 2026-12-08. Resolved items and low-value ideas were dropped; the VM test batches that passed are in the archive (`piloti-docs/_ARCHIVES/`).
Cost: S = under half a day, M = a day or two, L = several days or needs upstream (Domicile) work. Value = visible UI impact.

## 1. Open items, ranked by cost vs value

### Quick wins (S, med/high value)

| Item | Domain | Cost | Value |
|------|--------|------|-------|
| `app-dark-mode` plugin fails in a loop (`getSetting`/`setSetting` undefined) | Plugins | S | high |
| Resizing up or down enlarges the window in height, like Windows | Window Manager | S | med |
| Launcher: review positioning and resizing | Shell | S | med |
| Alt-` cycles the windows of one app; count badge on grouped entries | Alt-Tab | S | med |
| `export` saved in the ini; `history` with `!!` and Ctrl+R | Piloti shell | S | low |

### Worth doing (M, med/high value)

| Item | Domain | Cost | Value |
|------|--------|------|-------|
| GTK menus (mousepad, nautilus) open upwards; **not reproduced** on the VM (now 192.168.162.248): needs the output size and toplevel offset Domicile reports | Window Manager | M | med |
| No shadow on GTK app menus (compositor) | Window Manager | M | med |
| Tab bar: drag a tab out of any app; Ctrl+Shift+T reopens the last closed tab, also after restart | Tabs / Sessions | M | high |
| Adwaita CSS window/content background (dark/light) and fewer background colours | Design | M | med |
| Accent colour for GTK 4 (generated `gtk.css`) and Qt (palette file) | Themes | M | high |
| Devtools: export the log, `category:api` search, copy a State file as JSON | Devtools | M | med |
| Startup notification: spinner on the dock icon, timeout toast | Startup | M | med |

### Costly (L)

| Item | Domain | Cost | Value |
|------|--------|------|-------|
| Launches the shell does not make (terminal, `xdg-open`, D-Bus) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`) | Startup | L | med |
| Launching synaptic (or another app) shows a Qt6 dialog, not a Piloti one; review portal support (Opus, user approval required) | Portals | L | med |
| Retina: waits for `displays.setScale` from Domicile (see LINUX.md, HiDPI); do not use `--force-device-scale-factor` (breaks `vmwgfx`) | HiDPI | L | high |
| Tabs: apps that support our browser tabs also manage their own tabs | Tabs | L | med |

### Later / upstream / on hold

- **GNOME apps:** no icon theme support in Piloti (fall back to high contrast / hicolor); **yelp:** content too small. Both upstream.
- **Idle CPU:** gpu-process about 6 % at rest (needs a VM measurement).
- **Devtools Advanced pane:** remove Restart piloti, add GTK Inspector button, drop GNOME settings panes support.
- **Editor:** session handling tests (multi-document tabbed window).
- **Menubar:** global search in menus (to verify).
- **Theme engine:** fill the Unknown cells of the support table in [THEMES.md](./THEMES.md).

### Parked by the user (do not start)

- VFS: `apps://` duplicate names, Tracker/Sparql emblems; Piloti shell `&&`, `>>`, prompt, `autoexec.psh`, per-app ini, GUIDE-ADMIN.md; tiling/panels in the WM.
- Session manager limits: tab order is active-first after restore; pinned state and closed-tab list not kept.

## 2. Tests VM (essential checklist)

Run `scripts/try.sh --all full`, then:

1. **Image (v0.13):** the ISO boots with the Piloti splash and greetd auto-login; `vim` and `libgtk3-perl` installed, `htop`/`fastfetch`/`micro` not; Domicile's own apps hidden from the Launcher.
2. **Installer:** "Install Piloti" opens Calamares (Piloti name, dark mode, fonts, Software choices, Erase disk only); install on an empty disk (UEFI, then BIOS) reboots into Piloti logged in; no `live-boot` left.
3. **Themes:** Qt style is `Adwaita-Dark`; dark/light switch and icon theme reach GTK 3/4, Qt and X11 apps (`xterm`, `xcalc`).
   - After a relogin, `pcmanfm-qt` is dark with full-size Adwaita icons; switching to light in Settings changes it while it runs.
   - `qt5ct` (a Qt 5 app) looks the same as `qt6ct`, started from the Launcher.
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

## 3. Suggestions (by domain, at most two)

- **Window Manager / Tabs:** Alt-` same-app cycling; reopen last closed window.
- **Animations:** warm up the other lazy panels (lock screen, power dialog) at idle, for the same 300 ms; drag a window onto an Overview thumbnail with a live preview.
- **Themes:** recolor Adwaita folders from the accent; a "Fix themes" check in Settings (missing Qt or font packages).
- **Settings:** a search box over all panes; "Reset to defaults" per pane.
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
