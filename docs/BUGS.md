# Bugs

## Working rules

- Add 3 or 4 short feature suggestions per domain, drawn from modern and innovative practices (Adwaita/GNOME first, then macOS).
- Tick a task when it is committed, put the ones in progress in **bold**.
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
| 4 | Settings + upstream apps | ~3 | Sonnet 5.5 medium (clarify "Gnome settings" first) |
| 5 | Window Manager + Tabs + Sessions | ~9 | Sonnet 5.5 high |
| 6 | Themes | ~10 | Sonnet 5.5 high |
| 7 | Devtools + Piloti shell | ~14 | Sonnet 5.5 high |
| 8 | VFS and virtual protocols | ~8 | Opus 5.5 high, **user approval required** |
| 9 | Portals | ~2 | Opus 5.5, **user approval required** |

Start with threads 1 to 3.

Duplicates to merge:

- Menubar "apps:// VFS, drag to the dock" overlaps with VFS (thread 8).
- Tab manager "session manage…" and Session manager "Store app opened tabs…": same item.
- "Gnome settings" appears in Settings, Devtools and Themes.
- Themes: "piloti colors change back to adwaita" overlaps with the design item just above.
- The GNOME icon theme is in both Themes and upstream apps.

## To clarify

Ambiguous items to settle before starting the relevant thread:

- **Settings**: "Gnome settings:" is empty, and the "Suggestions" line only has placeholders.
- **VFS**: "= WEB" is unclear (section title? web target only?). The Tracker/Sparql line was badly formatted.
- **Alt-Tab**: "remove code/style" does not say what to remove.
- **Launcher**: "Drag Top right => reset position/size to default": which exact gesture?
- **Themes**: "GNOME:" is empty; what should be done there? The Qt note "no qt6 adwaita installed just the H" is cut off.
- **Window Manager**: the tiling/quarters bullets contradict the decision to postpone that work. Keep or remove?
- **Devtools**: "localhost:222" is probably 9222. "Debug mode" mixes a title and a switch, and `appstream://` vs `apps://` is undecided.
- **Piloti shell**: "suggest ideas… powershell/nushell" is a request for suggestions, not a bug.

---

## In Progress

Batches in progress (one PR per batch):

- dconf changes over D-Bus: [PR 12](https://github.com/yanbab/piloti-desktop/pull/12)
- Branding + website: [PR 6](https://github.com/yanbab/piloti-desktop/pull/6)
- Shell UI (Alt-Tab, Launcher, Menubar, Startup notification, Lock Screen): [PR 7](https://github.com/yanbab/piloti-desktop/pull/7)
- Folders/Desktop + Texts: [PR 8](https://github.com/yanbab/piloti-desktop/pull/8)
- Keyboard: [PR 10](https://github.com/yanbab/piloti-desktop/pull/10)
- Monitor (was System: Desktop and System lines, swap): [PR 11](https://github.com/yanbab/piloti-desktop/pull/11)

### dconf changes

**Suggestions:** Re-read the settings after a compositor restart (signals sent meanwhile are lost); follow a folder reset (`dconf reset -f`) by dropping its keys; write through dconf's D-Bus service instead of the `dconf` command.

**VM tests:**

- [ ] 💡 (needs the `.deb`) `pgrep -af "dconf watch"` prints nothing, with the shell and app windows open.
- [ ] 💡 `gsettings set org.piloti.desktop.<key>` from a terminal still applies at once to the shell and an open app window.

- [x] No `dconf watch` processes: the shell and app windows listen to dconf's signal

### Folders/Desktop

**Suggestions:** Rubber-band selection with Shift/Ctrl modifiers; type-ahead find that jumps to a file as you type; undo/redo toast ("Moved 3 items — Undo"); per-folder sort and view memory.

**VM tests:**

- [ ] 💡 Copy a file twice in the same folder: the copies are named "name (2)", "name (3)".
- [ ] 💡 Right-click a script with the x permission: "Run" is offered, and absent without that permission.
- [ ] 💡 Info pane: the Opened/Modified/Created dates are shown, the cards collapse, and changing the owner updates the permission toggles.
- [ ] 💡 Info pane: the location (Home ▸ Documents) is under the name, not in a "Where" row, for a folder and for a file.
- [ ] 💡 List view: the "Name" header is aligned with the icons, and reordering a column by drag and drop keeps the order.

- [x] Folder info pane: the path is under the name (the "Where" row is gone)
- [ ] duplicate handling: start at '(2)'
- [ ] Can execute on right click if 'x' perm
- [ ] infopane
  - [ ] default Infos card : all date (Opened/Modified/Created)
  - [ ] other cards have a title with expandable arrow on right
  - [ ] tags in a card
  - [ ] Permissions card : Owner/Read/Write/Execute. Owner is a menu (owner username (username ((you) if is owner)/group (groupname)/others) which change toggles accordingly. Folder has "change permissions of included files" button
- [ ] List View
  - [ ] Align "Name" header label to icon
  - [ ] table header
    - [ ] reorderable rows (except name) by drag/drop
      - [ ] Add all three date type

### Keyboard

**Suggestions:** Searchable "Add Input Source" list with a layout preview (like GNOME); translated layout names from xkeyboard-config's catalogs; a shortcut to switch layouts (Super+Space) with a small on-screen indicator; per-window layout memory.

**VM tests:**

- [ ] 💡 Settings ▸ Keyboard: add a German keyboard, type in the test field (y and z are swapped), then remove it: the menu bar follows each time.
- [ ] 💡 Switch between "French" and "French (Macintosh)" from the menu bar: @ # < > match the labels of the physical keys with one of the two.
- [ ] 💡 With SDDM autologin: Log Out shows the SDDM greeter with `Relogin=false`, and logs in again with `Relogin=true`. With GDM, Log Out returns to GDM.
- [ ] 💡 After installing the .deb: log out, rename the computer (`hostnamectl set-hostname`), reboot and log in: the session starts, even if a profile lock was left behind.
- [ ] 💡 After installing the .deb: set `"xkb_variant": "fr-mac"` in domicile.json, log out and in: the session starts and a `domicile.json.invalid-*` copy exists.

- [x] FIXED: an invalid keymap in domicile.json ends the session at startup
- [x] FIXED: with SDDM, Log Out leaves an empty screen (no greeter, no autologin)
- [x] FIXED: a keymap without `xkb_layout` (es) types US
- [x] FIXED: after renaming the computer, a leftover browser profile lock sends every login back to the greeter
- [x] Keyboard selection panel with the system's layouts, variants and models

### Startup notification

**Suggestions:** Spinner on the dock icon that matches the notification; timeout with a "Failed to start <app>" toast and a "Show log" action; cancel button on the notification; use the compositor's launch tokens (see `domicile-startup-notification.md`) so that terminal and `xdg-open` launches show it too.

**VM tests:**

- [ ] 💡 Launch an app that fails at startup (e.g. a broken qt5ct): the startup notification stops by itself.
- [ ] 💡 Launch a normal app: the notification disappears as soon as its window appears.
- [ ] 💡 Launch an app from a Desktop icon, from a Dock context-menu action (e.g. "New Window") and from the menu bar: each shows the bounce until its window is ready.
- [ ] 💡 Press Super+Return (kitty): the dock bounces until the terminal shows.

- [x] startup notification starts in `launchDesktopCommand` (every `.desktop` launch: Desktop, Dock, Launcher, menu bar, Folders, shortcuts), not per screen
- [ ] if app fail (ex: qt5ct) it doesnt stop
- [ ] launches the shell does not make (terminal, `xdg-open`, D-Bus activation) show no feedback: needs launch tokens from Domicile (`domicile-startup-notification.md`)

### Menubar

**Suggestions:** Global search field in the menu (type to find any menu item, like macOS Help); recent items submenu per app; clock popover with calendar and notifications; quick toggles (Wi-Fi, volume, night light) in the system menu.

**VM tests:**

- [ ] 💡 With no window selected, the Desktop menu no longer appears: only the Piloti menu remains.
- [ ] 💡 Select a window then click the desktop: the app menu disappears without flickering.

- [ ] remove the Desktop menu when no window is selected (it is the only case where there is no menu, just the main menu, or 'piloti menu'
- [ ] apps:// VFS
  - [ ] apps icon can be dragged to the dock or a folder/desktop (create link with same name).

### Shell: Window Switcher (Alt-Tab)

**Suggestions:** Live window previews (thumbnails) in the switcher; Alt-` to cycle windows of the same app; type-to-filter by title while switcher is open; close or minimize a window with Q / H on the highlighted entry.

**VM tests:**

- [ ] 💡 A very quick Alt-Tab (under 150 ms) switches to the previous window without showing the switcher.
- [ ] 💡 Hold Alt-Tab: the switcher appears, Tab/Shift-Tab cycle, releasing Alt activates the chosen window.

- [ ] should register single alt-tab superfast, before the switcher shows.
- [ ] ensure simply hiding/showing, like other core components (control panel, launcher)
- [ ] remove code/style

### Shell: Launcher

**Suggestions:** Inline calculator and unit conversion; clipboard history search; window search (jump to open window); quick actions per app (new window, private window) from .desktop actions.

Review positioning and resizing

**VM tests:**

- [ ] 💡 First Alt+Space after startup: the launcher stays open, with no flash or closing.
- [ ] 💡 Type a command from the PATH: "Open in terminal" is offered, and runs the command.
- [ ] 💡 Resize the launcher several times, close it then reopen it: size and position are kept.

- [ ] the first time it opens, it flashes and closes. The second time it's fine.
- [ ] it can only be resized once at the start, then the behavior is buggy, or it can only shrink, to review. Also save the position in the session, and always use the same location. Drag Top right => reset position/size to default.
- [ ] offer "open in terminal" if search value is a command in path
- [ ] offer "open in <app>" with default app if file path

### Lock Screen

**Suggestions:** Blurred wallpaper with clock and media controls; notification summary hiding contents; fingerprint or smartcard unlock via PAM; auto-lock after idle with a short dimming warning.

**VM tests:**

- [ ] 💡 Lock then unlock: the fade chains smoothly, with no stutter or flash.
- [ ] 💡 Unlock with a wrong password: no transition, error message shown.

- [ ] transition on unlock

### Texts

**Suggestions:** Auto-save with crash-safe recovery of unsaved buffers; Markdown preview split view; syntax-aware bracket matching and indent guides; distraction-free mode (hide chrome, centered column).

**VM tests:**

- [ ] 💡 Edit a file then Save: the save icon state changes, with no dot next to the title.
- [ ] 💡 Ctrl-F in a document: the search opens with Piloti's style and finds the matches.
- [ ] 💡 Open the Info pane with the sidebar button: it shows the current document's info.

- [ ] Code mirror
  - [ ] Find
    - [ ] Style Ctrl-F floating search with our stylesheet / design system
    - [ ] standard piloti search (reuse/factorize) in header bar like folders,
- [ ] Save button and title/rename on the left. Remove dot (there's the save icon state)
- [ ] infopanel (with sidebar toggle button) like gnome-text-editor
- [ ] session handling tests. Useful for our multidocument tabbed window

### Branding

**Suggestions:** Dark/light switch on the site following the system preference; animated logo (Lottie) in the hero; screenshots carousel generated from the demo; auto-generated changelog page from CHANGELOG.md.

**VM tests:**

- [ ] 💡 Regenerate the site from README.md: the README content appears in the page, with no raw template tags.
- [ ] 💡 Open the site on mobile and desktop: the layout is correct and the links work.

- [ ] rename Piloti to Pilôti or Piløti or Pilöti? (just a test on the site/logo)
- [ ] Web site
  - [ ] build content from readme.md
  - [ ] template is docs/index.template.html, it builds from readme.md with a simple (both syntax and feature) js like tpl language

### Monitor

**Suggestions:** Expand the Desktop line into shell, app windows, compositor and helpers (like GNOME System Monitor's process tree); show background apps without a window in their own group, as GNOME's "Background Apps"; a per-app history graph on selecting a line, as GNOME System Monitor does for the whole machine; per-window figures once Domicile gives app windows a process id.

**VM tests:**

- [ ] 💡 (needs the `.deb`) Open Monitor: "Desktop" (Piloti icon) and "System" (computer icon) sit under the apps, and their memory plus the apps' is close to the total used.
- [ ] 💡 Open Console and run `yes > /dev/null`: its CPU shows on the Console line, not on Desktop.
- [ ] 💡 Maximize Monitor: the list takes the extra height; the swap box matches `free -h`.

- [x] Desktop and System lines under the apps
- [x] App renamed to Monitor (`piloti-monitor`)
- [x] Swap box; no title above the list, which takes the remaining height

---

## Todo

### Settings

**Suggestions:** feature1, feature2, feature3…

- [ ] Gnome settings :

### VFS

- [ ] = WEB
  - [ ] install /etc/skel under /home/user on first start in webvfs
- [ ] virtual protocols : piloti://protocol becomes protocol://
- [ ] add virtual protocols in a modular way :
  - [ ] apps:// if 2 or more apps have the same name add app command in parentheses, ex: Settings (qt6ct) or better Settings Qt6. We can add this info in /etc/skel/.local/share/applications/ desktop file to override similar names (Files, Settings) so they become Settings (GNOME) Settings (Domicile) etc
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
  - [ ] other I forgot, suggest. Also is there a de facto standard or something, I see pcmanfm has menu:applications and us apps: and they use gio like us, did I miss something
- [ ] Tracker/Sparql support for emblems
- [ ] files

### Theme engine (piloti.themes)

- [ ] piloti.desktop.themes
- [ ] make a support table by toolkit :
- [ ] GTK3
  - [ ] Dark mode does nothing for :
    - [ ] gtk3 (synaptic, pcmanfm)
    - [ ] chromium on "use gtk"
  - [ ] Accent color support ? how ? dynamic CSS?
- [ ] GNOME :
- [ ] QT6
  - [ ] qt6ct reports: The environment variable QT_QPA_PLATFORMTHEME is not set correctly (current value: qt6ct:qt5ct, required values: qt6ct or qt5ct).
  - [ ] dark/light should set QT6 to adwaita dark/adwaita light, and high contrast the HighContrast variant. no qt6 adwaita installed just the H
  - [ ] Accent color support in qt6 ? How ?
- [ ] DESIGN
  - [ ] Fix adwaita CSS window/content bg. dark/light version, Add/Update Piloti demo section. Decrease our number of color used on background/material. Begin by only set for those component, try to adapt only those colors Update demo
  - [ ] Also piloti colors change back to adwaita

### Window Manager

- [ ] resizing up or down enlarges the window in height, like Windows
- [ ] If two windows are joined left/right, allow adjusting their width by moving the space between them / their vertical resize zones
- [ ] Quarter resizing with active corners, split in 2 if a window is already maximized vertically, then in 3 if there are already 2 windows. This allows organizing the screen like with sway. We can also drag docked windows to reorder them. Like in VS Code, we can do whatever we want with the panels. Possibly a past thread that added a mosaic but inside the windows, here we do it in the window manager with the windows.
- [ ] Compositor
  - [ ] no shadow on gtk apps menus

#### Tab manager

**Suggestions:** Ctrl+Shift+T in any tabbed app reopens the last closed tab; a long press on the + button opens the same list as the chevron; "Move Tab to…" in the tab menu, listing the other windows of the app; a Tab Overview (grid of every tab of the window) like GNOME Web.

**VM tests:**

- [ ] 💡 (needs the `.deb`) In a Texts, Folders or Terminal window, the tab bar has a + button and a chevron, both 24px, centred in the 36px bar.
- [ ] 💡 The chevron lists Web Page, then Folders, Terminal, Texts and Images, each with its symbolic icon as in the window menu, and no greyed entries.
- [ ] 💡 Calculator, App Store, Selfies and Monitor: no tab bar (the header has the window controls), no "New Window" in the Dock menu, and a second launch from the Launcher or the Dock focuses the open window.

- [x] New Tab menu shows the symbolic app icon, like the window menu
- [x] Single-window apps (Calculator, App Store, Selfies, Monitor): no tab bar, not in the New Tab menu, no "New Window" in the Dock menu, one instance. 💡 Images counts as a document app (tabs, several windows), like Texts.
- [x] The + button (and chevron) now also show in the tab bar of the other tabbed apps, not only the Browser
- [x] Disabled entries (Folders, Terminal) removed from the New Tab menu: they are listed once the modules are installed
- [x] + and chevron are smaller (24px) in the tab bar
- [ ] all apps that support our tabs in browser can also manage their own tabs.
- [ ] session manage application restoring their tabs and URI, like we save windows position

### Session manager

- [ ] Store app opened tabs and window positions and urls, workspace, size etc (we do some already)

### Portals

- [ ] When I launch synaptic or another app, I don't get a piloti dialog box but a qt6 one (I think)
- [ ] review our support

### Piloti shell

- [ ] support extending shell functionality via js/ts modules
  - [ ] &&, >> etc
  - [ ] alias (stored in an alias section in .config/piloti-shell/piloti-shell.ini) defaults: ls la ll l . .deb package ship user defaults where ? add appname.ini files for apps or standard xdg location, also our global settings. Add info in GUIDE-ADMIN.md
  - [ ] about command : prints same info as about computer window, neofetch style. add to shell startup in config
  - [ ] suggest ideas to be more powershell/nushell, and use modern tty ui.
  - [ ] Prompt support (ps1 in app ini file)
  - [ ] history in config piloti-shell-history.ini
  - [ ] piloti-shell-autoexec.psh

### Devtools

- [ ] Advanced pane
  - [ ] remove Restart piloti (it's in the main menu)
  - [ ] Debug mode: becomes the section title with the switch on the right side, which enables or disables the rest of the pane at the same time
  - [ ] Remote devtools -> Chrome DevTools / Enable on localhost:222. Requires a Chromium-based browser. (standard link (accent color underlined) to appstream://chromium, which should open by default in the app store). Button in front of the switch, "Install Chromium DevTools" or "Open Chromium DevTools". Link to appstream://chromium, or to apps://chromium. Switch disabled if not installed.
  - [ ] GTK Inspector line, button that opens it
  - [ ] Gnome Settings line, appstream/apps button
  - [ ] QT settings. Appstream:// or apps://qt6qconfig button as appropriate.
  - [ ] remove Gnome settings panes support. Always full. keep env var so it launches ok XDG DESKTOP piloti

### Chrome rendering

- [ ] check native Tooltips, selects in gnome, chromium

### Bugs in upstream apps, see what we can do

- [ ] yelp: content so small it's unreadable
- [ ] GNOME : no icon theme support in piloti, defaults to the high contrast or hicolor something if installed. I tried everything (env etc)
