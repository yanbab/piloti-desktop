# Bugs


## To do / Open

### 1. Open bugs

| Domain | Item |
|--------|------|
| Window Manager | Resizing up or down enlarges the window in height, like Windows |
| Window Manager | Compositor: no shadow on GTK app menus |
| Portals | Launching synaptic (or another app) shows a Qt6 dialog, not a Piloti one; review our support |
| Upstream apps | yelp: content so small it is unreadable |
| Upstream apps | GNOME apps: no icon theme support in Piloti (falls back to high contrast / hicolor) |
| Startup notification | Launches the shell does not make (terminal, `xdg-open`, D-Bus) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`) |
| Shell: Launcher | Review positioning and resizing |
| Window Manager | GTK menus (mousepad, nautilus) open upwards: GTK flips a popup that does not fit below it inside the output; needs a VM look at the output size and toplevel offset Domicile reports (not reproducible from the shell code) |

### 2. Open features

- **Theme engine:** `piloti.desktop.themes`; accent colour for GTK and for Qt (how?). Support table by toolkit: done, see [THEMES.md](./THEMES.md) (known issues and VM tests there; fill its Unknown cells).
- **Design:** fix Adwaita CSS window/content background (dark/light), add a Piloti demo section, use fewer background colours; Piloti colours change back to Adwaita.
- **Tabs:** all apps that support our tabs in the browser can also manage their own tabs.
- **Devtools:** log a module's own VFS operations. Ideas: export the log as a file; regex or `category:api` search syntax; a timeline of window and IPC events; copy a State file as JSON.
- **Devtools Advanced pane:** remove Restart piloti (in main menu); GTK Inspector button; GNOME Settings and QT settings buttons (`apps://`); drop GNOME settings panes support (keep the env var for XDG DESKTOP piloti).
- **Editor:** session handling tests (multi-document tabbed window).

#### DO NOT DO : 

- **VFS:** `apps://` with duplicate names: add the command in parentheses (e.g. Settings (qt6ct)), overridable in `/etc/skel/.local/share/applications/`; Tracker/Sparql support for emblems (parked).
- **Piloti shell:** `&&`, `>>`; prompt support (ps1); rename or keep `autoexec.psh`; system-wide default ini in the `.deb`, per-app ini files, GUIDE-ADMIN.md page.
- **Session manager limits:** tab order is active-first after restore; pinned state and closed-tab list not kept; a frame whose active tab is an app module returns as a separate window.

### 3. Tests VM waiting

- **Terminal:** no toolbar (a strip for the controls only when not a tab); Ctrl+Shift+H (or File ▸ Find…) opens a floating search at the top right; Shell is in the right-click menu, without `sh`; Ctrl+Shift+T / N open a tab / window.
- **Viewer:** as a tab, the header keeps its buttons but not the file name.
- **"+" button:** in a single-tab Editor, Folders, Terminal, Viewer window the "+" sits next to the window menu and opens a tab; the bar then appears. The controls do not jump.
- **Dock:** a click on a running app only brings it to the front (decided); New Window stays in its menu.
- **Launcher:** typing an app name for Terminal / Folders / Editor / Viewer opens a new window each time; Calculator or Monitor is only focused.

- **Tab bar:** open Editor, Viewer, Terminal, Folders: no tab bar with one tab, it appears at two tabs (File ▸ New Tab) and goes at one; the Browser keeps its bar. Window controls stay in place when it appears.
- **Menus:** File ▸ New Window and New Tab on those four apps; the Browser's "+" menu icons line up with the labels; opening a menubar menu draws in one frame (no fade or background flash).
- **Alt-Tab:** with two Terminal windows and one Folders window, the switcher shows two entries (64px icons, tighter); choosing Terminal raises both windows.

- **X11 apps:** in the Terminal run `xterm` (or `xeyes`): it opens without launching `xwayland-satellite` by hand, `echo $DISPLAY` shows `:N`, and `ps -eo args | grep -i xwayland` shows the satellite wrapper (`piloti-x11-wrapper`) from the start, then `Xwayland` only once the app is open (satellite listens on the display socket itself: no `systemd-socket-activate` any more).
- **X11 apps:** open an X11 app from the Launcher and from a Command plugin (`spawnProgram`): both open; close it and check with `ps` that `Xwayland` exits (the satellite wrapper stays, as a cheap listener); open another X11 app: it starts again.
- **X11 apps:** a `pkexec` app (Synaptic) still opens after the satellite was started from the Terminal first.
- **Image / packages (v0.13):** boot the new ISO: `vim` and `libgtk3-perl` are installed, `htop`, `fastfetch` and `micro` are not; `vim` and Domicile's own apps (`ls /usr/share/applications/domicile* ` → each has `NoDisplay=true`, original kept as `*.piloti-orig`) are absent from the Launcher.
- **Image / debconf:** `sudo dpkg-reconfigure keyboard-configuration` from a Piloti Terminal opens the GTK 3 window (`debconf-show debconf` / `debconf-get-selections | grep frontend` says `Gnome`); in a text console it falls back to a text dialog.
- **Themes / Qt:** after login `grep style ~/.config/qt6ct/qt6ct.conf` says `Adwaita-Dark` (not `Fusion`) and `qt6ct` lists Adwaita styles; switching dark/light in Settings changes pcmanfm-qt, Nautilus and pcmanfm (controls and icons); changing the icon theme changes the icons of all three, and the Icon Theme select shows the theme's folder in its button.
- **Themes / X11:** `xcalc`, `xedit`, `xeyes`, `xload` and `xterm` open with Adwaita dark (light when the desktop is light) colors; `xrdb -query` shows `piloti-adwaita` values; a line in `~/.Xresources` wins.
- **Image / boot:** boot the live ISO (UEFI and BIOS): no kernel or systemd text between the firmware logo and the desktop, only the Piloti splash (logo, name, spinner on dark blue; the firmware logo stays on machines that have one); `journalctl -b -u plymouth-start` shows no error and `plymouth-set-default-theme` prints `piloti`.
- **Image / greeter:** the live ISO logs `user` straight into Piloti through greetd (`initial_session`); Log Out shows Piloti's own login screen (`piloti-greeter`), and logging in again works with `user` / `live`; `journalctl -b -u greetd` shows no error.
- **Image / autologin:** after Log Out and log in, Piloti starts again and the session exits with code 0 so greetd does not loop; `--check` for trixie and sid still passes with `greetd`, `plymouth`, `plymouth-label` and `fonts-cantarell`.
- **Image / installer:** `--check` (trixie, then sid) passes with `calamares` and the grub/partition packages added; then boot the ISO in the VM: an "Install Piloti" icon shows on the live desktop, and a click opens Calamares with the Piloti name and logo.
- **Image / installer:** install to an empty virtual disk (UEFI, then BIOS): the system reboots into Piloti with the new user logged in by greetd (`initial_session`); no "Install Piloti" icon, no `live-boot`/`live-config` (`dpkg -l`), `piloti-live-autologin.service` gone, `/etc/greetd/config.toml` has an `initial_session` for the new user and no `piloti-install`/`live` reference.
- **Image / installer:** Log Out on the installed system shows the greeter; `~/.cache/calamares/session.log` (live) has no failed module.
- **Image / installer UX:** open "Install Piloti": the window sits a few pixels under the top bar and its bottom (Next/Back) is above the dock; the language list shows Arabic, Hebrew, Thai, Chinese, Korean names with no empty boxes (`fc-list | grep -i noto`); the language combo and keyboard combos open above the dock, next to their field.
- **Image / installer UX:** the Software page offers Piloti (minimal, selected), Piloti (LXQt), Piloti (GNOME); Partitions offers only Erase disk (check the boot loader combo stays on the disk's MBR/EFI); Location starts on the language's zone, else Europe/Paris; with the shell in dark mode the installer is dark and the Summary sections have no white background.
- **Image / installer UX:** `/tmp/piloti-installer.log` has no `qt.*`/`QStandardPaths` warning lines after an install; at "Restart now" the CD/ISO is ejected and the machine reboots into the installed system (no boot loop).
- **Editor / Terminal / Viewer (v0.13):** in the Editor select text, then Edit ▸ Cut, Copy, Paste and Undo/Redo from the menu bar (module window, separate process): each acts on the text, also in the Find field and in other apps' input fields; the same in the Folders address bar and a Settings field.
- **Editor:** the Open button (folder icon, left of Save) lists recent documents, then Open…; a file saved or opened here appears in `~/.local/share/recently-used.xbel` and in the list; opening a recent file with unsaved changes asks first. Preview of a `.md` file shows headings, lists, code, tables and links (dark and light); a `<script>` in the Markdown does nothing.
- **Editor / Viewer:** in the separate-process Editor, Open… (and Ctrl+O) shows the portal's file chooser (the shell's dialog, `journalctl` shows no D-Bus error); picking a file opens it, Cancel changes nothing; same for the Viewer's "Open Files…" button. Run in the shell (not separate) the old in-app dialog still shows.
- **Terminal / Viewer / icons:** Ctrl+Shift+C/V (and Super+C/V) copy and paste in the Terminal, also from the right-click menu and the Edit menu; the shell list has no `sh`. The Viewer with no image shows the empty state (icon, "Drag and drop files here", "Open Files…") and the button opens the file dialog; dropping an image opens it. The Browser and Editor icons are square with an accent-coloured detail that follows Settings ▸ Appearance in Dock, Launcher and Alt-Tab.

The previous batch passed on 2026-12-02 (archive: `piloti-docs/_ARCHIVES/BUGS-2026-12-02-tests-vm.md`).

- **Settings / Wallpapers:** open Pictures with the system wallpapers (GNOME and Debian): the window stays responsive while thumbnails fill in; `~/.cache/thumbnails/large` gains PNGs for them (same as Folders); reopening is instant.
- **Settings / Wallpapers:** a slideshow `.xml` shows the thumbnail of its first image; a `.jxl` with no thumbnailer still shows (slower, one at a time) via `~/.cache/piloti/wallpapers`.
- **Settings / Wallpapers:** scroll fast through the grid: at most two `*.thumbnailer` processes run at once (`ps`), and applying a wallpaper still uses the full-size image.
- **Settings / Wallpapers, Displays, System:** switch between the three panes: the laptop picture stays in place with no flash or reload; changing a wallpaper cross-fades with no bare colour in between (picture to picture, picture to colour, colour to colour); the Pictures grid has no Debian or GNOME wallpapers; the section is named "Advanced" with no description.
- **Settings / Sharing:** Web Sharing offers only apache2 (no Python server) and Media Sharing only rygel (no minidlna); "Install" in a popover closes it and opens Applications; once the package is installed the row switches to installed without reopening Settings (focus or about 3 s); CUPS is installed on a fresh image (`dpkg -l cups`) and Printer Sharing shows installed.
- **Settings / System, Appearance, fresh install:** Desktop Tools comes before About, with an Install button (no icon) for missing tools that turns into Open after install; Appearance has Icon Theme in the main group with a 24 px folder picture before each name; on a fresh install (new user) folders in Folders, Desktop and Dock follow the icon theme, a Qt 6 app (e.g. `qt6ct`) opens dark with the Adwaita style, and `~/.config/{qt5ct,qt6ct,gtk-3.0,gtk-4.0}` come from `/etc/skel`.
- **Alt-Tab:** the switcher shows 64 px icons in a tighter row; the selected title sits just under the tile.
- **Devtools:** full-height sidebar with Tools (first, the old Advanced), Registry (the old State: settings, state files, demo-only browser storage; one line per file) and Performance (Windows and the Apps start-time table); no Info/Advanced switch; the Logs icon button in the header opens Logs; a saved `advanced`, `inspector`, `state`, `apps` or `storage` tab still opens the right section.
- **Logs:** the window title and the Errors tab show the error count; Copy visible copies only the filtered lines; Search is the first header button; the Verbose (list-plus icon) and Pause buttons look pressed while on.
- **Devtools / Logs on the VM:** the Tools and Registry rows keep the standard font at HiDPI; the Logs button in DevTools opens the Logs window; the Performance stall monitor still reports in the new layout.
- **Monitor / Memory:** on a Debian with zram (`sudo apt install systemd-zram-generator`, or `modprobe zram` + `zramctl`) the Memory bar shows Apps and system, Shared, Compressed, Cache; Compressed matches `zramctl` TOTAL plus `Zswap:` in `/proc/meminfo` (within a few MB); hover each segment for its size.
- **Monitor / Swap:** with zram swap in use the Swap bar splits On disk / zram / zswap, and the zram tooltip shows the stored size, the RAM cost and the ratio (compare `zramctl` DATA/TOTAL); with zswap on (`echo 1 | sudo tee /sys/module/zswap/parameters/enabled`) a zswap part appears once the system swaps.
- **Monitor / Memory:** a machine with no zram or zswap shows no Compressed part and a plain Swap bar with no legend; with no swap there is no Swap box; the numbers still add up to the total (apps + shared + compressed + cache + free).
- **Monitor:** the window's titlebar has no fill (the page colour shows under it), light and dark.
- **Logs:** no All/Info/Errors bar; Search filters as you type; click a badge = only it, Ctrl+click = all but it, Shift+click = add or remove; API (shell calls from any app), IPC (module requests, state changes, messages to modules) and Windows (open/close) lines appear without Verbose.
- **Devtools / Infos:** Performance now shows the Windows list; no Displays section; State: open `.ini` files one by one (several can stay open).
- **Devtools / Logs:** Infos ▸ Performance render counts still update, and Logs keeps polling after closing and reopening DevTools.

- **Folders / Applications:** right click an app ▸ Hide: it leaves the list and `~/.local/share/applications/<id>.desktop` appears with `NoDisplay=true` (the system file is untouched); Ctrl+H (or View ▸ Show Hidden Files) lists it again, dimmed, and right click ▸ Show brings it back; the app also leaves the Launcher.
- **Folders / Applications:** by default no Domicile or Piloti utility entry (settings, log out, login screen) is listed; Editor and Viewer appear once each (the built-in ones, no "Editor (module)" or second "Editor"); the same holds in the French session.
- **Folders / Applications:** right click a Flatpak app ▸ Uninstall…: Applications opens on Installed with that app selected and the confirm dialog (with "Remove application data"); when Applications is already open it comes to the front and shows the dialog; Cancel keeps the app, Uninstall removes it and it leaves Folders ▸ Applications.

- **Folders / thumbnails:** icons, list and info pane show the XDG thumbnail (`~/.cache/thumbnails/large|normal`, matched by URI and modification second); missing ones for images, video and PDF are made on demand for the visible items with the system's `*.thumbnailer` programs (failures in `fail/piloti/`).
- **Folders / Open With:** the list only holds apps whose `.desktop` declares the file's type (or an alias or parent), the default comes first and a separator follows it.

- **Themes / GTK:** after a login, `~/.config/gtk-3.0/settings.ini` and `gtk-4.0/settings.ini` hold `gtk-theme-name` (Adwaita, never HighContrast unless High Contrast is on) and `gtk-icon-theme-name`; `gsettings get org.gnome.desktop.interface icon-theme` and `gtk-theme` match; a GTK 3 and a GTK 4 app (gedit, Nautilus) follow light/dark and use the Piloti icons.
- **Settings / Wallpapers:** Pictures also lists the wallpapers of GNOME and Debian packages (`/usr/share/gnome-background-properties/*.xml`, `/usr/share/backgrounds`, `/usr/share/desktop-base`), loaded when they scroll into view; light/dark pairs show the sun/moon badge; a slideshow `.xml` shows its first image and applies.

- **Dock / drives:** unmount or eject a CD (and a USB stick) from the dock menu and from Folders: its tile fades out and the others close up with no gap, and plugging it back brings it back; leave the shell idle 10 s afterwards: no invisible tile appears.
- **Folders / network:** run `scripts/vm-samba.sh` on the VM, then open `smb://localhost/`: it lists `public` and `private`; `public` opens with Guest; `private` asks for a login, a wrong password shows "Wrong user name or password", `piloti`/`piloti` opens it; without gvfs installed, Network shows a "Network is not available" notification.
- **Package:** `apt install ./piloti-desktop_*.deb` pulls `gvfs`, `gvfs-backends` and `gvfs-fuse` (Recommends); Folders ▸ Computer and Network work on a fresh install.

- **Dock / Launcher icons:** install an app with Applications (apt): its icon shows in the Launcher and, once running, in the Dock without restarting the shell; `apt install` of an icon theme or `.deb` that adds icons (outside the Applications module) also shows after reopening the Launcher.
- **Dock / Launcher icons:** install an app, open it, then remove its `.desktop` and reinstall: the Dock icon is still there and does not disappear after the next refresh.
- **Dock / Launcher icons:** `~/.local/share/state/piloti` icon index stamp changes after an install (Infos ▸ Performance shows "icon index rebuilt" only when icon folders changed, not on every Launcher open).

### 3b. On hold

- **Devtools:** the next step is excluded for now.
- **Menubar:** global search in menus (to verify).
- **Idle CPU:** the gpu-process uses about 6 % at rest (needs a VM measurement).
- **Retina:** waits for `displays.setScale` from Domicile (see HIDPI.md); the temporary `--force-device-scale-factor` workaround was removed because it breaks DRM output on `vmwgfx`.
- **Qt portals:** architecture decision (Opus, user approval required).

### 4. Suggestions kept (by domain)

- **X11 apps:** a "Running X11 apps" list in Monitor (from `xwayland-satellite` clients); `DISPLAY` set for the Piloti Shell sessions at login, not at first use; a Settings switch "Start X11 support only when needed"; a notice when `xwayland-satellite` is missing, with an install button.
- **Image / installer:** a Piloti-branded slideshow in Calamares with real screenshots; offer an encrypted-disk (LUKS) choice; an OEM mode for pre-installed machines; an offline-install option and a language list limited to Piloti's translations.
- **Image / installer UX:** screenshots for each Software choice; a real boot loader / dual-boot page for advanced users (hidden behind a switch); a "Try Piloti" vs "Install" welcome choice; follow the live session's accent colour in Calamares; a language list limited to the languages with fonts installed.
- **Image / greeter:** wallpaper and accent from the default Piloti theme on the greeter; a boot-menu entry "Install Piloti" next to the live entry; a hidden GRUB/isolinux menu (Shift to show it); a Plymouth progress ring tinted with the user's accent colour; a shutdown/reboot splash with the same theme.
- **Settings:** a "Reset to defaults" button per pane; a search box over all panes; a section for default apps; show which package a Desktop Tool needs; a live progress bar for the install started from Sharing and System; read the slideshow durations of timed `.xml` wallpapers and play them; filter system wallpapers by package; wallpaper by time of day; speed slider for Animated; "Random colour each day"; per-display wallpapers; pre-warm the thumbnail cache in the background after an install; virtualize the grid (render only visible cards); a 'Refresh thumbnails' action.
- **HiDPI:** per-display scale in Displays once Domicile has `setScale`; auto-pick 200% when the output is above 3000 px wide; live preview of the scale without logging out; scale XWayland apps natively instead of `GDK_SCALE`.
- **Themes:** recolor the Adwaita folders system-wide from the accent (a hook that regenerates `Adwaita-<color>` for the chosen accent, GTK/Qt file managers included); Xresources regenerated from the accent and merged live on a light/dark switch; a "Fix themes" check in Settings that lists missing GTK/Qt/icon/cursor packages; Papirus-style folder color choice per folder; a "Reset GTK theme" button; warn when `GTK_THEME` is set in the environment; show the [support table](./THEMES.md) in Settings ▸ Appearance; GTK 4 accent via generated `gtk.css`, Qt via palette file; "Restart apps to apply" hint; ship `adwaita-qt6` in the image.
- **Tabs / Sessions:** Ctrl+Shift+N / Ctrl+Shift+T bound in the shell for every multi-window app; drag a tab out of any app's bar; Ctrl+Shift+T reopens last closed tab, also across restarts; long press on + opens the chevron list; "Move Tab to…"; Tab Overview; exact tab order and pinned tabs; scroll/zoom per page; Reopen Closed Window.
- **Piloti shell:** `history` with `!n` / `!!` and Ctrl+R; `export` saved in the ini; `[prompt]` with `{cwd}`, `{git}`; `/etc/piloti-shell/piloti-shell.ini` defaults; completion for `unalias`.
- **Devtools:** export log / "Copy as issue report"; timeline grouped by correlation id; per-window filter; slow-operation highlight (>100 ms); a `piloti logs` Terminal command on the same log; split AdvancedPane.tsx (398 lines) into one file per group; a filter box in Registry; Logs: Verbose level picker instead of a switch.
- **Menubar:** global search in menus; recent items per app; clock popover with calendar; quick toggles (Wi-Fi, volume, night light).
- **Folders/Network:** remember passwords (keyring) with a "Remember" checkbox; a "Connect to Server…" entry with recent servers; unmount button next to mounted shares in the sidebar; hide `computer://` disks without a volume; show a mounted-share badge in Network.
- **Folders/Applications:** a "Hidden apps" manager in Settings (list, show again, reset to defaults); "Keep in Dock" and "Add to Desktop" on the right-click menu; "Show in Applications" for web apps and a Rename that edits `Name` in the override; Uninstall also for `.deb` apps through Applications.
- **Folders/Desktop:** "Open With ▸ Other Application…" with the full app list, and "Always open with" on the menu; clean up thumbnails of deleted files; thumbnail size follows the zoom level (normal or large); remember grid or list per folder (the new view button); address field with recent paths; per-folder sort and view memory; filter-as-you-type bar; selection summary in a status bar; Redo in the snackbar; toast for copy and rename.
- **Dock / Launcher icons:** watch the icon folders (not only `.desktop` dirs) so icons installed after the entry appear at once; a generic placeholder icon with retry instead of an empty tile; a "Rescan icons" action in Settings ▸ Appearance; per-app custom icon override in the Dock menu.
- **Alt-Tab:** Alt-` to cycle the windows of one app; show a count badge on grouped entries; icon size in Settings (48/64/80); live previews; Alt-` same-app cycling; type to filter; Q / H on the highlighted entry.
- **Launcher:** inline calculator and units; clipboard history; window search; per-app quick actions.
- **Startup notification:** spinner on the dock icon; timeout with "Failed to start" toast and "Show log"; cancel button; compositor launch tokens.
- **Lock Screen:** blurred wallpaper with clock and media controls; hidden notification contents; fingerprint/smartcard via PAM; idle auto-lock with dim warning.
- **Terminal:** profiles; "Open in Terminal" keeps the last shell; bell or finished-command notification; Ctrl+click on paths opens them in Editor or Folders; paste warning for multi-line text.
- **Viewer:** empty state with the folder's recent images; PDF page jump and thumbnails sidebar; text search in PDFs (pdf.js text layer); fit width / fit page; slideshow over the folder's images.
- **Editor:** auto-save with crash recovery; Markdown preview beside the text (split) with scroll sync; recent documents in the Launcher;  bracket matching and indent guides; distraction-free mode.
- **Keyboard:** searchable "Add Input Source" with preview; translated layout names; Super+Space switch with indicator; per-window layout memory.
- **Monitor:** memory history graph with the same stacked parts; a zram/zswap settings page (algorithm, size, swappiness); a pressure warning from `/proc/pressure/memory`; show `Zswapped` pages vs disk writeback; expand Desktop into shell, windows, compositor, helpers; Background Apps group; per-app history graph; per-window figures once Domicile gives a pid.
- **dconf:** re-read after a compositor restart; follow `dconf reset -f`; write through the D-Bus service.
- **Branding:** dark/light switch on the site; animated Lottie logo; screenshots carousel from the demo; changelog page from CHANGELOG.md.

---

## Plan for the open threads (least to most expensive)

| Thread | Domains | Model / effort |
|--------|---------|----------------|
| Shell UI | Alt-Tab, Launcher, Startup notification | Sonnet 5.5 medium |
| Window Manager + Tabs + Sessions | | Sonnet 5.5 high |
| Themes + Design | | Sonnet 5.5 high |
| Devtools + Piloti shell | | Sonnet 5.5 high |
| VFS | | Opus 5.5 high, **user approval required** |
| Portals | | Opus 5.5, **user approval required** |
