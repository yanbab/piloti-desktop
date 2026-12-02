# Bugs

Finished work lives in `piloti-docs/_ARCHIVES/BUGS-2026-12-02.md`. This file holds only what is left.

## Working rules

- Per domain: a **Suggestions:** line (3 or 4 short ideas, Adwaita/GNOME first, then macOS) and **Tests VM** lines.
- Tick a task when it is committed, put the ones in progress in **bold**. Mark Claude's suggestions with `💡`; the cheaper, the better.
- Fixed side bugs are added already ticked, prefixed `FIXED:`. At the end of a batch, move ticked items to the archive.
- Do not keep a task that needs clarifying: ask, or delete it.
- One thread per domain, Sonnet medium by default (Opus only for architecture, with approval). One VM test pass per batch, one release per batch.

---

## To do / Open

### 1. Open bugs

| Domain | Item |
|--------|------|
| Window Manager | Resizing up or down enlarges the window in height, like Windows |
| Window Manager | Compositor: no shadow on GTK app menus |
| Portals | Launching synaptic (or another app) shows a Qt6 dialog, not a Piloti one; review our support |
| Upstream apps | yelp: content so small it is unreadable |
| Upstream apps | GNOME apps: no icon theme support in Piloti (falls back to high contrast / hicolor) |
| Chrome rendering | Check native tooltips and selects in GNOME and Chromium |
| Startup notification | Launches the shell does not make (terminal, `xdg-open`, D-Bus) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`) |
| Shell: Alt-Tab | Ensure it only hides/shows, like the other core components (control panel, launcher) |
| Shell: Launcher | Review positioning and resizing |

### 2. Open features

- **Theme engine:** `piloti.desktop.themes`; support table by toolkit; accent colour for GTK and for Qt (how?).
- **Design:** fix Adwaita CSS window/content background (dark/light), add a Piloti demo section, use fewer background colours; Piloti colours change back to Adwaita.
- **VFS:** `apps://` with duplicate names: add the command in parentheses (e.g. Settings (qt6ct)), overridable in `/etc/skel/.local/share/applications/`; Tracker/Sparql support for emblems (parked).
- **Tabs:** all apps that support our tabs in the browser can also manage their own tabs.
- **Piloti shell:** `&&`, `>>`; prompt support (ps1); rename or keep `autoexec.psh`; system-wide default ini in the `.deb`, per-app ini files, GUIDE-ADMIN.md page.
- **Devtools:** move Infos, Storage and Apps from the Console into Logs (one panel per change, Apps first, each needs a `devtools.*` call; ConsoleApp.tsx is ~1800 lines); log a module's own VFS operations.
- **Devtools Advanced pane:** remove Restart piloti (in main menu); GTK Inspector button; GNOME Settings and QT settings buttons (`apps://`); drop GNOME settings panes support (keep the env var for XDG DESKTOP piloti).
- **Texts:** session handling tests (multi-document tabbed window).
- **Session manager limits:** tab order is active-first after restore; pinned state and closed-tab list not kept; a frame whose active tab is an app module returns as a separate window.

### 3. Tests VM waiting

- **Settings:** Wallpaper has no "Wallpapers" section; Colors starts with the accent; Unie/Linéaire/Circulaire/Animé switch the preview and Animé drifts, in light and dark, on the desktop too. Menubar (was Control Panel): clock, date, battery options apply.
- **Themes:** after logout/login `QT_QPA_PLATFORMTHEME` is `qt6ct`; Dark makes pcmanfm/synaptic dark and sets `color-scheme` to `prefer-dark`, Chromium "use GTK" follows; with `adwaita-qt6`, a Qt6 app follows Dark/Light (`qt6ct.conf` `style=Adwaita-Dark` / `Adwaita`).
- **VFS:** Computer in the sidebar lists File System and mounted volumes (USB, CD mounts on double-click, NVMe via `gio mount -d`); guest share `smb://localhost/` lists, opens, Guest button works, wrong password asks again once; `network://`, `smb://host/share`, `sftp://user@host/` open and ask for login when needed; with gvfs stopped, Computer still lists File System and Home.
- **Session manager:** Browser with three tabs survives logout/login; Ctrl+Shift+T reopens a closed Folders/Texts tab; "restore windows on login" off restores nothing.
- **Piloti shell:** `about` matches Settings ▸ About, `[startup] about=true` prints it first; `alias gs='ls -la'` persists, `unalias ll` stays gone; history survives closing the Terminal.
- **Devtools:** `piloti-logs` / Console ▸ Logs opens its own process; window lines (`launch`, `window created`, `ready`, `closed`), Files `write`/`move`, Verbose `list`/`stat`, every `watch` has its `unwatch` and Watchers returns to its start (also for the templates menu); Startup, API and Modules lines on app launch. DevTools tabs are Infos, Apps, Advanced; View ▸ Logs opens Logs; window list follows open/close.
- **Folders/Desktop:** list view rubber band (Shift/Ctrl add); type-to-select cycles names; "Moved 1 item" snackbar with Undo in the focused Folders window.
- **Terminal:** choose zsh or Piloti Shell, close, reopen: it starts with that shell.

### 4. Suggestions kept (by domain)

- **Settings:** wallpaper by time of day; speed slider for Animated; "Random colour each day"; per-display wallpapers.
- **Themes:** support table by toolkit in Settings ▸ Appearance; GTK 4 accent via generated `gtk.css`, Qt via palette file; "Restart apps to apply" hint; ship `adwaita-qt6` in the image.
- **Tabs / Sessions:** Ctrl+Shift+T reopens last closed tab, also across restarts; long press on + opens the chevron list; "Move Tab to…"; Tab Overview; exact tab order and pinned tabs; scroll/zoom per page; Reopen Closed Window.
- **Piloti shell:** `history` with `!n` / `!!` and Ctrl+R; `export` saved in the ini; `[prompt]` with `{cwd}`, `{git}`; `/etc/piloti-shell/piloti-shell.ini` defaults; completion for `unalias`.
- **Devtools:** export log / "Copy as issue report"; timeline grouped by correlation id; per-window filter; slow-operation highlight (>100 ms).
- **Menubar:** global search in menus; recent items per app; clock popover with calendar; quick toggles (Wi-Fi, volume, night light).
- **Folders/Desktop:** per-folder sort and view memory; filter-as-you-type bar; selection summary in a status bar; Redo in the snackbar; toast for copy and rename.
- **Alt-Tab:** live previews; Alt-` same-app cycling; type to filter; Q / H on the highlighted entry.
- **Launcher:** inline calculator and units; clipboard history; window search; per-app quick actions.
- **Startup notification:** spinner on the dock icon; timeout with "Failed to start" toast and "Show log"; cancel button; compositor launch tokens.
- **Lock Screen:** blurred wallpaper with clock and media controls; hidden notification contents; fingerprint/smartcard via PAM; idle auto-lock with dim warning.
- **Terminal:** profiles; "Open in Terminal" keeps the last shell; find bar (Ctrl+Shift+F); bell or finished-command notification.
- **Texts:** auto-save with crash recovery; Markdown preview split; bracket matching and indent guides; distraction-free mode.
- **Keyboard:** searchable "Add Input Source" with preview; translated layout names; Super+Space switch with indicator; per-window layout memory.
- **Monitor:** expand Desktop into shell, windows, compositor, helpers; Background Apps group; per-app history graph; per-window figures once Domicile gives a pid.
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
