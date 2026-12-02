# Bugs

## Working rules

- Add 3 or 4 short feature suggestions per domain, drawn from modern and innovative practices (Adwaita/GNOME first, then macOS).
- Tick a task when it is committed, put the ones in progress in **bold**.
- Move ticked tasks and tests to **Done** at the end, under their domain. Keep every domain heading in **Todo**, even when empty.
- Do not keep a task that needs clarifying: ask, or delete it.
- Mark the tasks suggested by Claude (for example `💡`). The cheaper they are, the better.
- If important bugs are fixed along the way, add them already ticked, prefixed with `FIXED:`.
- One thread per domain, not per bug: the thread loads the context once and chains the fixes.
- Sonnet medium by default. Opus only for architecture bugs, with the user's approval.
- A single VM test pass per batch, at the end, not after each fix.
- A domain thread keeps going rather than starting a new one that has to re-read all the context.
- One release per batch of domains, not per fix.

## Recommended plan (from least to most expensive)

| # | Thread (domains) | Points | Model / effort |
|---|------------------|--------|----------------|
| 1 | Branding + website | ~3 | Sonnet 5.5 medium |
| 2 | Shell UI: Alt-Tab, Launcher, Menubar, Startup notification, Lock Screen | ~12 | Sonnet 5.5 medium |
| 3 | Folders/Desktop + Texts | ~14 | Sonnet 5.5 medium |
| 4 | Settings + upstream apps | ~3 | Sonnet 5.5 medium |
| 5 | Window Manager + Tabs + Sessions | ~9 | Sonnet 5.5 high |
| 6 | Themes | ~10 | Sonnet 5.5 high |
| 7 | Devtools + Piloti shell | ~14 | Sonnet 5.5 high |
| 8 | VFS and virtual protocols | ~8 | Opus 5.5 high, **user approval required** |
| 9 | Portals | ~2 | Opus 5.5, **user approval required** |

Threads 1 to 3 are released; what is left of them is under Todo.

Duplicates to merge:

- Tab manager "session manage…" and Session manager "Store app opened tabs…": same item.
- Themes: "piloti colors change back to adwaita" overlaps with the design item just above.
- The GNOME icon theme is in both Themes and upstream apps.

---

## In Progress


---

## Todo

### Settings

- [x] Wallpaper: the gradients section is gone; the swatches start with the accent colour; the colour mode has a fourth choice, Animated (Aurora Drift's glow in the chosen colour)
- [x] "Control Panel" is called "Menubar" in Settings

**Suggestions:** Wallpaper that changes with the time of day (sunrise to night) from a colour pair; a speed slider for the Animated mode; a "Random colour each day" switch; per-display wallpapers in Settings ▸ Displays.

**VM tests:**

- [ ] 💡 Settings ▸ Wallpaper: no "Wallpapers" section; Colors starts with the accent colour; Unie, Linéaire, Circulaire and Animé switch the preview; Animé drifts slowly in light and dark, and the desktop shows it too.
- [ ] 💡 Settings ▸ Menubar (was Control Panel): clock, date and battery options still apply.

### VFS

- [x] install /etc/skel under /home/user on first start in webvfs
- [x] virtual protocols : piloti://protocol becomes protocol://
- [x] add virtual protocols in a modular way :
  - [-] apps:// if 2 or more apps have the same name add app command in parentheses, ex: Settings (qt6ct) or better Settings Qt6. We can add this info in /etc/skel/.local/share/applications/ desktop file to override similar names (Files, Settings) so they become Settings (GNOME) Settings (Domicile) etc
  - [x] computer:// which lists mounts (Folders sidebar "Computer", `gio list computer://`; first step, no mounting yet)
    - Tests VM: open Computer in the sidebar: File System plus each mounted volume appear; double-click opens it; plug a USB stick and it shows up.
    - Tests VM: insert a CD: it is listed (not only mounted volumes); double-click mounts it (`gio mount computer:///<name>`) and opens its folder.
    - Tests VM: a guest share (`[public] path=/srv/piloti-guest guest ok = yes` in smb.conf): `smb://localhost/` lists its shares, a share opens, the login prompt's Guest button connects; a wrong password asks again once, with a message.
    - Tests VM: reopening an already mounted location works; an NVMe disk or the CD in Computer mounts (`gio mount -d`).
    - Tests VM: stop gvfs (`gio list computer://` fails): Computer still lists File System and Home.
  - [x] network:// (Folders sidebar "Network", `gio list network://`; opening an entry runs `gio mount` then browses its gvfs-fuse folder)
    - Tests VM: open Network in the sidebar: the servers and shares gvfs finds are listed (needs gvfs-backends and a reachable SMB/SFTP host).
    - Tests VM: type `smb://host/share` or `sftp://user@host/` in the Folders address bar: it mounts and opens (sftp with an ssh key needs no password).
    - Tests VM: a server that wants a login shows an "Authentication Required" prompt (user, domain for smb, password); a wrong password asks again.
    - Tests VM: `network://` and `computer://` typed in the address bar open those listings.
    - Tests VM: double-click one: it mounts (a password may be needed, which is not asked yet: a failure is notified) and opens its folder under /run/user/1000/gvfs.
  - [x] other I forgot, suggest. Also is there a de facto standard or something, I see pcmanfm has menu:applications and us apps: and they use gio like us, did I miss something
- [-] Tracker/Sparql support for emblems

### Theme engine (piloti.themes)

- [ ] piloti.desktop.themes
- [ ] make a support table by toolkit :
- [x] GTK3
  - [x] Dark mode does nothing for :
    - [x] gtk3 (synaptic, pcmanfm): `gtk-application-prefer-dark-theme` written to the GTK 3/4 `settings.ini` (restart the app)
    - [x] chromium on "use gtk": GNOME `color-scheme` (prefer-dark / prefer-light) set through gsettings
  - [ ] Accent color support ? how ? dynamic CSS?
- [x] QT6
  - [x] qt6ct reports: QT_QPA_PLATFORMTHEME is now `qt6ct` (Qt5 apps no longer use qt5ct)
  - [x] dark/light sets the qt5ct/qt6ct style to Adwaita-Dark / Adwaita (High contrast: Adwaita-Highcontrastinverse / Adwaita-Highcontrast), unless the user picked a non-Adwaita Qt style. Needs `adwaita-qt` / `adwaita-qt6`.
  - [ ] Accent color support in qt6 ? How ?
**Suggestions:** Support table by toolkit (GTK3, GTK4, Qt5, Qt6, Chromium, Electron) in Settings ▸ Appearance; accent color for GTK 4 via a generated `gtk.css` override and for Qt via a palette file; a "Restart apps to apply" hint when a toolkit only reads its theme at start; ship `adwaita-qt6` in the image so Qt dark mode works out of the box.

**VM tests:**

- [ ] 💡 Log out and in, then `echo $QT_QPA_PLATFORMTHEME` in a Terminal prints `qt6ct`, and qt6ct shows no warning.
- [ ] Set Dark in Settings ▸ Appearance, relaunch pcmanfm or synaptic: dark; `gsettings get org.gnome.desktop.interface color-scheme` prints `'prefer-dark'`; Chromium "use GTK" turns dark.
- [ ] With `adwaita-qt6` installed, relaunch a Qt6 app (e.g. qBittorrent) in Dark then Light: it follows; `~/.config/qt6ct/qt6ct.conf` has `style=Adwaita-Dark` then `Adwaita`.

- [ ] DESIGN
  - [ ] Fix adwaita CSS window/content bg. dark/light version, Add/Update Piloti demo section. Decrease our number of color used on background/material. Begin by only set for those component, try to adapt only those colors Update demo
  - [ ] Also piloti colors change back to adwaita

### Window Manager

- [ ] resizing up or down enlarges the window in height, like Windows
- [ ] Compositor
  - [ ] no shadow on gtk apps menus

#### Tab manager

- [x] Terminal, Texts, Images and Folders: the + in the tab bar opens another tab of the same app; only the Browser has "New Tab With…"

**Suggestions:** Ctrl+Shift+T in any tabbed app reopens the last closed tab; a long press on the + button opens the same list as the chevron; "Move Tab to…" in the tab menu, listing the other windows of the app; a Tab Overview (grid of every tab of the window) like GNOME Web.

**VM tests:**

- [x] 💡 (needs the `.deb`) In a Texts, Folders or Terminal window, the tab bar has a + button and a chevron, both 24px, centred in the 36px bar.
- [x] 💡 The chevron lists Web Page, then Folders, Terminal, Texts and Images, each with its symbolic icon as in the window menu, and no greyed entries.
- [x] 💡 Calculator, App Store, Selfies and Monitor: no tab bar (the header has the window controls), no "New Window" in the Dock menu, and a second launch from the Launcher or the Dock focuses the open window.

- [x] New Tab menu shows the symbolic app icon, like the window menu
- [x] Single-window apps (Calculator, App Store, Selfies, Monitor): no tab bar, not in the New Tab menu, no "New Window" in the Dock menu, one instance. 💡 Images counts as a document app (tabs, several windows), like Texts.
- [x] The + button (and chevron) now also show in the tab bar of the other tabbed apps, not only the Browser
- [x] Disabled entries (Folders, Terminal) removed from the New Tab menu: they are listed once the modules are installed
- [x] + and chevron are smaller (24px) in the tab bar
- [ ] all apps that support our tabs in browser can also manage their own tabs.
- [x] session manage application restoring their tabs and URI, like we save windows position. 💡 A Browser window saves all its tabs (in `session.json`, `tabs`) and brings them back after a restart; the active tab is opened first, the others follow. Ctrl+Shift+T now also works when an app tab (not only a web page) has focus.

### Session manager

- [x] Store app opened tabs and window positions and urls, workspace, size etc (we do some already): see the tabs item above. Limits: tab order is active-first after a restore, pinned state and the closed-tab list are not kept, and a frame whose active tab is an app module comes back as a separate module window.

**Suggestions:** keep the closed-tab list across restarts (Ctrl+Shift+T after login); restore the tab order and pinned tabs exactly; save the scroll position and zoom of each page; a "Reopen Closed Window" command (Ctrl+Shift+N) for whole frames.

**VM tests:**

- [ ] 💡 Open a Browser window with three tabs, log out and back in: the window returns at the same place with the three pages.
- [ ] 💡 With a Folders or Texts tab focused, close a tab and press Ctrl+Shift+T: it comes back.
- [ ] 💡 Turn off "restore windows on login" in Settings, restart: no window or tab returns.

### Portals

- [ ] When I launch synaptic or another app, I don't get a piloti dialog box but a qt6 one (I think)
- [ ] review our support

### Piloti shell

- [ ] support extending shell functionality via js/ts modules
  - [ ] &&, >> etc
  - [x] alias, saved in the `[alias]` section of `~/.config/piloti-shell/piloti-shell.ini`; defaults `l la ll less more` until the file has that section. (Still open: a system-wide default file shipped in the `.deb`, per-app `.ini` files, a GUIDE-ADMIN.md page.)
  - [x] `about` command: the About Computer window's facts, neofetch style; `about=true` under `[startup]` in the same file prints it when a session starts.
  - [ ] Prompt support (ps1 in app ini file)
  - [x] history in `~/.config/piloti-shell/piloti-shell-history.ini` (500 lines).
  - [ ] piloti-shell-autoexec.psh (exists as `~/.config/piloti-shell/autoexec.psh`: rename or keep?)
  - Tests VM: in Terminal ▸ Piloti Shell, run `about`: OS, host, kernel, CPU, GPU, memory and version match Settings ▸ About; add `[startup]` `about=true` to `~/.config/piloti-shell/piloti-shell.ini` and open a new Terminal: it is printed first.
  - Tests VM: `alias gs='ls -la'`, close the window, open a new one: `gs` still works and `~/.config/piloti-shell/piloti-shell.ini` has `[alias]` with `gs`; `unalias ll` stays gone after a restart.
  - Tests VM: type a few commands, close and reopen the Terminal: the up arrow brings them back, in order; `~/.config/piloti-shell/piloti-shell-history.ini` lists them.
**Suggestions:** `history` command with `!n` / `!!` and Ctrl+R search; `export`/environment variables saved in the same ini; `[prompt]` section (the `ps1` item above) with `{cwd}`, `{git}`; ship `/etc/piloti-shell/piloti-shell.ini` defaults that the user file overrides; tab completion for alias names in `unalias`.

### Devtools

- [x] 💡 DevTools out of the shell: new **Logs** app (module `logs`, iframe in the demo) reading the shell's trace over the app contract (`devlog.read`); the Console's header has a Logs button. The shell keeps only a 3000-line ring buffer.
  - Tests VM: `piloti-logs` (or Console ▸ Logs) opens its own window; `domicile list-windows` shows a separate process; open and close a Folders window and the lines `launch`, `window created`, `ready`, `closed` appear under Windows.
  - Tests VM: rename a file in Folders: a `write`/`move` line with its time appears under Files; turn on Verbose and open a folder: `list`/`stat` lines appear; closing Logs turns Verbose off again.
  - Tests VM: with Verbose on, open then leave several folders in Folders: each `watch` has its `unwatch`, and the Watchers count in Logs returns to its starting value after closing the Folders windows.
  - Tests VM: with Verbose on, open a folder: no `list ~/Templates` line; right-click the background ▸ New…: it is listed once, the templates appear, and its watch is released when the menu closes (Watchers back to its value; hover the count to list the watched paths).
  - Tests VM: open Monitor or Calculator from the launcher: Startup shows `begin`/`end` with the duration, API shows `apps.launch("…")`, Modules shows `<id> is ready`.
- [ ] Move Infos, Storage and Apps of the Console into Logs' window too (they need window and storage inspection calls, `devtools.*`); then the Console app can go. Not done: ConsoleApp.tsx is ~1800 lines reading the shell's window manager, VFS backing storage and installed apps directly, so each panel needs a `devtools.*` contract call first (windows, storage keys, apps) and a port of its UI; best one panel per change, Apps first.
- [x] 💡 DevTools simplified (plan: `docs/LOGS-DEVTOOLS-PLAN.md`, steps 1 to 3): unused REPL code removed; the Events tab is gone (Logs is the one log, the menu entry "Logs" opens it); the Infos sections System Backends, Installed Apps and Notifications are gone (Monitor, About this computer and Settings cover them).
  - Tests VM: open DevTools (`piloti-devtools`): the tabs are Infos, Apps, Advanced; Infos lists Windows, Displays, Settings, State, Performance only.
  - Tests VM: menubar of DevTools ▸ View ▸ Logs opens the Logs app in its own window; a saved tab id of the old Events tab opens Infos.
  - Tests VM: open and close a Folders window with DevTools open: the window list updates, and Logs shows the matching `window` lines.
- [ ] Log a module's own VFS operations (each module has its own `piloti.vfs`).
**Suggestions:** Export the visible log to a file (`~/.local/state/piloti/logs/`) and "Copy as issue report" with version and build; a timeline view that groups one user action (click, API call, VFS writes, window events) by correlation id; per-window filter ("only what Folders did"); a slow-operation highlight (VFS or API call over 100 ms).

- [ ] Advanced pane
  - [ ] remove Restart piloti (it's in the main menu)
  - [ ] GTK Inspector line, button that opens it
  - [ ] Gnome Settings line, appstream/apps button
  - [ ] QT settings. Appstream:// or apps://qt6qconfig button as appropriate.
  - [ ] remove Gnome settings panes support. Always full. keep env var so it launches ok XDG DESKTOP piloti

### Chrome rendering

- [ ] check native Tooltips, selects in gnome, chromium

### Bugs in upstream apps, see what we can do

- [ ] yelp: content so small it's unreadable
- [ ] GNOME : no icon theme support in piloti, defaults to the high contrast or hicolor something if installed. I tried everything (env etc)

### Menubar

**Suggestions:** Global search field in the menu (type to find any menu item, like macOS Help); recent items submenu per app; clock popover with calendar and notifications; quick toggles (Wi-Fi, volume, night light) in the system menu.


### Folders/Desktop

- [x] "Open With" submenu: solid background (a blurred menu inside a blurred menu showed the desktop through it)
- [x] Info pane: the big icon shows the tag emblems (favorite, important, work, personal)
- [x] Folders and Browser: no Forward and Reload buttons in the toolbar (Alt+Left/Right, F5 and Ctrl+R still work)

**Suggestions:** Per-folder sort and view memory; a find bar that filters the current folder as you type (Ctrl+F already searches); selection summary in a status bar ("3 items selected, 12 MB"); Redo in the snackbar after an Undo; a toast for copy and rename too.

**VM tests:**

- [ ] 💡 List view: press on the empty space under the rows and drag up: a band appears and the rows it touches are selected; with Shift or Ctrl held, they are added to the selection.
- [ ] 💡 Type `pro` quickly in the icon view and in the list view: the selection jumps to the first name starting with `pro`; pause, then type `p` twice: it cycles through the names starting with `p`.
- [ ] 💡 Move a file to the Trash, then drag one into a folder: "Moved 1 item to Trash" / "Moved 1 item" with an Undo button shows at the bottom of that Folders window for a few seconds; Undo puts it back. Only the focused Folders window shows it.
- [x] 💡 Drag a GTK app from `apps://` to the desktop and to a folder: a link with the app's name appears, and the desktop one launches it.
- [x] 💡 Drag an app between two Dock icons, with Folders in the shell then in its own window: the icons part to make room and the app is pinned there, never opened with the icon under it.
- [x] 💡 Info pane: the location (Home ▸ Documents) is under the name, not in a "Where" row, for a folder and for a file.

- [x] Folder info pane: the path is under the name (the "Where" row is gone)

### Shell: Window Switcher (Alt-Tab)

**Suggestions:** Live window previews (thumbnails) in the switcher; Alt-` to cycle windows of the same app; type-to-filter by title while switcher is open; close or minimize a window with Q / H on the highlighted entry.

- [ ] ensure simply hiding/showing, like other core components (control panel, launcher)

### Shell: Launcher

**Suggestions:** Inline calculator and unit conversion; clipboard history search; window search (jump to open window); quick actions per app (new window, private window) from .desktop actions.

Review positioning and resizing

### Startup notification

**Suggestions:** Spinner on the dock icon that matches the notification; timeout with a "Failed to start <app>" toast and a "Show log" action; cancel button on the notification; use the compositor's launch tokens (see `domicile-startup-notification.md`) so that terminal and `xdg-open` launches show it too.

**VM tests:**

- [x] 💡 Launch an app from a Desktop icon, from a Dock context-menu action (e.g. "New Window") and from the menu bar: each shows the bounce until its window is ready.
- [x] 💡 Press Super+Return (kitty): the dock bounces until the terminal shows.

- [x] startup notification starts in `launchDesktopCommand` (every `.desktop` launch: Desktop, Dock, Launcher, menu bar, Folders, shortcuts), not per screen
- [ ] launches the shell does not make (terminal, `xdg-open`, D-Bus activation) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`)

### Lock Screen

**Suggestions:** Blurred wallpaper with clock and media controls; notification summary hiding contents; fingerprint or smartcard unlock via PAM; auto-lock after idle with a short dimming warning.

### Terminal

- [x] The Terminal starts with the shell used last (`~/.config/piloti/apps/terminal.ini`, key `shell`)

**Suggestions:** Profiles (shell, folder, colours, font size) in the header menu; "Open in Terminal" from Folders keeps the last shell; a find bar (Ctrl+Shift+F) in the scrollback; a bell or finished-command notification when the window is in the background.

**VM tests:**

- [ ] 💡 Choose zsh (or Piloti Shell) in the header menu, close the window, open a new Terminal: it starts with that shell.

### CI

- [x] The image is no longer built on each release: start "Build image" by hand (tick `attach_to_release` to attach the ISO)

### Texts

**Suggestions:** Auto-save with crash-safe recovery of unsaved buffers; Markdown preview split view; syntax-aware bracket matching and indent guides; distraction-free mode (hide chrome, centered column).

- [ ] session handling tests. Useful for our multidocument tabbed window

### Keyboard

**Suggestions:** Searchable "Add Input Source" list with a layout preview (like GNOME); translated layout names from xkeyboard-config's catalogs; a shortcut to switch layouts (Super+Space) with a small on-screen indicator; per-window layout memory.


### Monitor

**Suggestions:** Expand the Desktop line into shell, app windows, compositor and helpers (like GNOME System Monitor's process tree); show background apps without a window in their own group, as GNOME's "Background Apps"; a per-app history graph on selecting a line, as GNOME System Monitor does for the whole machine; per-window figures once Domicile gives app windows a process id.

### dconf changes

**Suggestions:** Re-read the settings after a compositor restart (signals sent meanwhile are lost); follow a folder reset (`dconf reset -f`) by dropping its keys; write through dconf's D-Bus service instead of the `dconf` command.

### Branding

**Suggestions:** Dark/light switch on the site following the system preference; animated logo (Lottie) in the hero; screenshots carousel generated from the demo; auto-generated changelog page from CHANGELOG.md.

---

## Done

VM tests ticked here went out with their release; not every one has a recorded run.

### Menubar

[PR 7](https://github.com/yanbab/piloti-desktop/pull/7) (0.11.2); the other desktop menus and `apps://` drags: [PR 15](https://github.com/yanbab/piloti-desktop/pull/15), not released yet.

- [x] remove the Desktop menu when no window is selected (it is the only case where there is no menu, just the main menu, or 'piloti menu'
- [x] apps:// VFS
  - [x] apps icon can be dragged to the dock or a folder/desktop (create link with same name).

**VM tests:**

- [x] 💡 With no window selected, the Desktop menu no longer appears: only the Piloti menu remains.
- [x] 💡 Select a window then click the desktop: the app menu disappears without flickering.

### Folders/Desktop

[PR 8](https://github.com/yanbab/piloti-desktop/pull/8) (0.11.2).

- [x] duplicate handling: start at '(2)'
- [x] Can execute on right click if 'x' perm
- [x] infopane
  - [x] default Infos card : all date (Opened/Modified/Created)
  - [x] other cards have a title with expandable arrow on right
  - [x] tags in a card
  - [x] Permissions card : Owner/Read/Write/Execute. Owner is a menu (owner username (username ((you) if is owner)/group (groupname)/others) which change toggles accordingly. Folder has "change permissions of included files" button
- [x] List View
  - [x] Align "Name" header label to icon
  - [x] table header
    - [x] reorderable rows (except name) by drag/drop
      - [x] Add all three date type

**VM tests:**

- [x] 💡 Copy a file twice in the same folder: the copies are named "name (2)", "name (3)".
- [x] 💡 Right-click a script with the x permission: "Run" is offered, and absent without that permission.
- [x] 💡 Info pane: the Opened/Modified/Created dates are shown, the cards collapse, and changing the owner updates the permission toggles.
- [x] 💡 List view: the "Name" header is aligned with the icons, and reordering a column by drag and drop keeps the order.

### Shell: Window Switcher (Alt-Tab)

[PR 7](https://github.com/yanbab/piloti-desktop/pull/7) (0.11.2).

- [x] should register single alt-tab superfast, before the switcher shows.

**VM tests:**

- [x] 💡 A very quick Alt-Tab (under 150 ms) switches to the previous window without showing the switcher.
- [x] 💡 Hold Alt-Tab: the switcher appears, Tab/Shift-Tab cycle, releasing Alt activates the chosen window.

### Shell: Launcher

[PR 7](https://github.com/yanbab/piloti-desktop/pull/7) (0.11.2).

- [x] the first time it opens, it flashes and closes. The second time it's fine.
- [x] it can only be resized once at the start, then the behavior is buggy, or it can only shrink, to review. Also save the position in the session, and always use the same location.
- [x] offer "open in terminal" if search value is a command in path
- [x] offer "open in <app>" with default app if file path

**VM tests:**

- [x] 💡 First Alt+Space after startup: the launcher stays open, with no flash or closing.
- [x] 💡 Type a command from the PATH: "Open in terminal" is offered, and runs the command.
- [x] 💡 Resize the launcher several times, close it then reopen it: size and position are kept.

### Startup notification

[PR 7](https://github.com/yanbab/piloti-desktop/pull/7) (0.11.2).

- [x] if app fail (ex: qt5ct) it doesnt stop

**VM tests:**

- [x] 💡 Launch an app that fails at startup (e.g. a broken qt5ct): the startup notification stops by itself.
- [x] 💡 Launch a normal app: the notification disappears as soon as its window appears.

### Lock Screen

[PR 7](https://github.com/yanbab/piloti-desktop/pull/7) (0.11.2).

- [x] transition on unlock

**VM tests:**

- [x] 💡 Lock then unlock: the fade chains smoothly, with no stutter or flash.
- [x] 💡 Unlock with a wrong password: no transition, error message shown.

### Texts

[PR 8](https://github.com/yanbab/piloti-desktop/pull/8) and the info pane commit (0.11.2).

- [x] Code mirror
  - [x] Find
    - [x] Style Ctrl-F floating search with our stylesheet / design system
    - [x] standard piloti search (reuse/factorize) in header bar like folders,
- [x] Save button and title/rename on the left. Remove dot (there's the save icon state)
- [x] infopanel (with sidebar toggle button) like gnome-text-editor

**VM tests:**

- [x] 💡 Edit a file then Save: the save icon state changes, with no dot next to the title.
- [x] 💡 Ctrl-F in a document: the search opens with Piloti's style and finds the matches.
- [x] 💡 Open the Info pane with the sidebar button: it shows the current document's info.

### Keyboard

[PR 10](https://github.com/yanbab/piloti-desktop/pull/10) (0.11.2).

- [x] FIXED: an invalid keymap in domicile.json ends the session at startup
- [x] FIXED: with SDDM, Log Out leaves an empty screen (no greeter, no autologin)
- [x] FIXED: a keymap without `xkb_layout` (es) types US
- [x] FIXED: after renaming the computer, a leftover browser profile lock sends every login back to the greeter
- [x] Keyboard selection panel with the system's layouts, variants and models

**VM tests:**

- [x] 💡 Settings ▸ Keyboard: add a German keyboard, type in the test field (y and z are swapped), then remove it: the menu bar follows each time.
- [x] 💡 Switch between "French" and "French (Macintosh)" from the menu bar: @ # < > match the labels of the physical keys with one of the two.
- [x] 💡 After installing the .deb: log out, rename the computer (`hostnamectl set-hostname`), reboot and log in: the session starts, even if a profile lock was left behind.
- [x] 💡 With SDDM autologin: Log Out shows the SDDM greeter with `Relogin=false`, and logs in again with `Relogin=true`. With GDM, Log Out returns to GDM.
- [x] 💡 After installing the .deb: set `"xkb_variant": "fr-mac"` in domicile.json, log out and in: the session starts and a `domicile.json.invalid-*` copy exists.

### Monitor

[PR 11](https://github.com/yanbab/piloti-desktop/pull/11) (0.11.3).

- [x] Desktop and System lines under the apps
- [x] App renamed to Monitor (`piloti-monitor`)
- [x] Swap box; no title above the list, which takes the remaining height

**VM tests:**

- [x] 💡 (needs the `.deb`) Open Monitor: "Desktop" (Piloti icon) and "System" (computer icon) sit under the apps, and their memory plus the apps' is close to the total used.
- [x] 💡 Open Console and run `yes > /dev/null`: its CPU shows on the Console line, not on Desktop.
- [x] 💡 Maximize Monitor: the list takes the extra height; the swap box matches `free -h`.

### dconf changes

[PR 12](https://github.com/yanbab/piloti-desktop/pull/12) (0.11.3).

- [x] No `dconf watch` processes: the shell and app windows listen to dconf's signal

**VM tests:**

- [x] 💡 (needs the `.deb`) `pgrep -af "dconf watch"` prints nothing, with the shell and app windows open.
- [x] 💡 `gsettings set org.piloti.desktop.<key>` from a terminal still applies at once to the shell and an open app window.

### Branding

[PR 6](https://github.com/yanbab/piloti-desktop/pull/6) (0.11.2).

- [x] rename Piloti to Pilôti or Piløti or Pilöti? (just a test on the site/logo)
- [x] Web site: Jekyll one-pager, content in `docs/index.md` (replaces the custom template parser)

**VM tests:**

- [x] 💡 `cd docs && bundle exec jekyll serve`: the three sections of `docs/index.md` (Features, Apps, Tech) appear, light and dark.
- [x] 💡 Open the site on mobile and desktop: the layout is correct and the links work.
