# Portals, polkit and file dialogs: audit and plan

Investigation first; stages 1, 2 (partly) and 4 are now implemented (see `docs/LINUX.md`). Written from the repository only: nothing was
run on the VM (economy mode), so the points marked **to verify** need a check
there (commands at the end).

## 1. Current state

### Portals

- Domicile (the compositor/engine) owns the D-Bus side of the portals and
  pushes each request to the shell as a `PortalRequest`; the shell draws the
  dialog and answers with `PortalAnswer` (`src/shell/dialogs/PortalDialogs.tsx`
  through `usePortalRequests`, `docs/LINUX.md` "Portals"). Covered: Screenshot,
  ScreenCast, PickColor, Access, Account, Wallpaper, InputCapture, USB,
  Inhibit, FileChooser, AppChooser, GlobalShortcuts, DynamicLauncher,
  RemoteDesktop, Print. So Piloti already has "its own portal backend": it is
  Domicile's, with Piloti's React dialogs on top.
- The `.deb` does not depend on `xdg-desktop-portal`. The image
  (`debian/iso/config/package-lists/piloti.list.chroot`) installs
  `xdg-desktop-portal` and `xdg-desktop-portal-gtk`, under "Flatpak (installed
  without recommends, so portal and mime helpers are named)". The GTK backend
  is therefore there as a fallback and for what Domicile does not implement
  (it is a GTK-drawn FileChooser, AppChooser, Settings, Print...).
- `GDK_DEBUG=no-portals` is set for the live session (commit `b977fec`) until
  Domicile publishes the icon-theme setting through the Settings portal.
- **To verify:** which `*.portal` file and `portals.conf` (`/usr/share/xdg-desktop-portal/`,
  `/etc/xdg-desktop-portal/`) are installed, i.e. which backend wins per interface
  (`FileChooser`, `Settings`, `Print`...). The repo ships no `portals.conf`.
  If Domicile registers `org.freedesktop.impl.portal.desktop.domicile` and the
  GTK backend is also present, a missing `portals.conf` makes the choice
  implicit (alphabetical order of `.portal` files). Piloti should state it.
- The Settings portal is only *read* by the shell (`org.freedesktop.portal.Settings`,
  colour scheme etc.). The demo simulates the dialogs (`platform/web/portal-simulator.ts`);
  `core/portals/portal-tests.ts` + `platform/native/portal-request.ts` fire real
  portal calls from Settings ▸ Advanced to try them.

### Polkit

- No Piloti agent. `ensurePolkitAgent` (`platform/native/autostart.ts`) starts the
  first installed agent found through `/etc/xdg/autostart/*polkit*.desktop`
  (`mate-polkit | lxpolkit | lxqt-policykit | polkit-kde-agent-1`). The `.deb`
  *recommends* them plus `pkexec`; the image installs `mate-polkit` and `pkexec`.
  Never started in the greeter.
- Why mate-polkit: small GTK3 agent, no GNOME Shell or Qt dependency, shipped
  by Debian, autostart entry not limited to one desktop (the others use
  `OnlyShowIn`, which Piloti works around by reading `Exec` itself).
- The password dialog is therefore a foreign GTK window that the WM must place
  and size (a sibling thread is fixing its cut-off sizing; not touched here).
- The live image's installer is launched without pkexec on purpose
  (`launch-installer`).

### File dialogs

- Three different file pickers exist, none uses Folders:
  1. `FileChooserPortalDialog` (`PortalDialogs.tsx`, ~300 lines): a modal with a
     fixed list of seven places, a flat entry list from `useVfsList`, an "Up"
     button, a hidden-files toggle and filters. No address bar, no search, no
     views, no Computer/Network (gvfs), no trash, no bookmarks, no create-folder.
  2. `BrowserFileChooser` wraps the same component for `<input type="file">`.
  3. GTK/Qt apps that bypass Domicile's backend get `xdg-desktop-portal-gtk`'s
     own dialog (or the toolkit's, with `GDK_DEBUG=no-portals`).
- Folders (`src/apps/files/FilesApp.tsx`, 2.8k lines) is an app module with its
  own `FilesHost` (`ui/components/files-host.ts`), sidebar with bookmarks and
  gvfs places (`core/files/gvfs-locations.ts`), unified address bar, tree view,
  `*WithUndo` operations. All of that lives in the app, not in a reusable pane.

## 2. Offering our own dialogs

| Option | What | Pros | Cons | Effort |
|---|---|---|---|---|
| A. Keep Domicile as the backend (today) | Extend the shell's dialogs, make the choice explicit | Already works, same React/Adwaita UI, no extra process | Depends on Domicile exposing each interface; unknown interfaces fall to the generic fallback (`describePortalKind`) | S |
| B. Own `xdg-desktop-portal-piloti` (D-Bus service in TS/Bun or Python) | Implements `org.freedesktop.impl.portal.*` itself, talks to the shell over IPC | Independent of Domicile's portal coverage; testable alone | A second source of truth next to Domicile; window parenting, focus and modality must be rebuilt; a daemon to package and supervise | L |
| C. Keep GTK backend as fallback only | `portals.conf` prefers `domicile`, then `gtk` | Cheap, covers gaps (Print, Settings details) | The GTK dialogs look foreign and are the cut-off ones | S |

Recommendation: **A + C**. Write a `portals.conf` shipped in the `.deb`
(`default=domicile;gtk` with per-interface lines for FileChooser, AppChooser,
Settings, Print), so the order is deliberate, and keep improving the shell's
dialogs. Option B only if Domicile cannot expose an interface Piloti needs (ask
upstream first, reports live in `_docs/_REPORTS/`).

### Polkit: our own agent?

A polkit agent is a small D-Bus service (`org.freedesktop.PolicyKit1.AuthenticationAgent`,
registered per session with `RegisterAuthenticationAgent`) that answers
`BeginAuthentication` by asking for a password and calling the setuid helper
`polkit-agent-helper-1`. The shell can draw the prompt as a `ModalSheet`.

- Pros: same look, correct size and placement by construction (no GTK window to
  fit), themeable, can show the app icon and action text; no GTK dependency.
- Cons: security-sensitive (it handles passwords: must run in a separate
  process, not in the web shell page; the prompt must not be spoofable by a
  page or plugin); needs a root-owned helper protocol (`polkit-agent-helper-1`
  stdin/stdout) and a PAM-aware flow with retries, fingerprint/smartcard
  messages, "identities" choice; needs `libpolkit-agent` or a direct D-Bus
  implementation; greeter must keep refusing.
- Effort: M for a prompt-only agent (TS daemon + shell modal + `.deb` autostart),
  plus review. Not urgent while mate-polkit works.

Recommendation: **keep mate-polkit now**, stage an own agent later (stage 4).

## 3. FileChooser that reuses Folders

Goal: same UI, places, address bar and gvfs locations in the picker as in Folders.

Options:

1. **Extract a `FolderBrowser` pane** from `FilesApp.tsx` (sidebar places, address
   bar, list/icon view, navigation history) into `ui/components/` with a
   `mode` prop (`browse | open | save | pick-folder`), then use it in both Folders
   and `FileChooserPortalDialog`. Pros: one code path, features come for free.
   Cons: `FilesApp.tsx` is 2.8k lines mixing the app and the pane; needs a
   careful split. Effort: M-L.
2. **Open Folders itself in "picker mode"** as a module window (app module,
   `?mode=open&multiple=1&filters=...` in its launch args), modal to the parent
   window, answering the portal request through a shell IPC message
   (`picker-result`). Pros: least UI code, true Folders. Cons: needs a modal
   child window in the WM and a result channel; the picker window must be small
   and chrome-less; undo, drag and drop, context menus must be disabled in
   picker mode. Effort: M. Interacts with the WM sizing thread.
3. **Improve the current dialog** (add address bar, gvfs places, bookmarks) by
   copying logic. Cheap but duplicates Folders: rejected.

Recommendation: **option 1 in two moves**, because the dialog must also work in
the browser demo (where Folders runs in the shell, not as a module window):

1. Reuse what already exists as shared code: `core/files/gvfs-locations.ts`,
   `core/address/*` (address bar), `use-gtk-bookmarks.ts`, `folder-view.ts`,
   `ui/components/ui/folder-tree-view.tsx`, `ui/hooks/use-drives.ts`. The picker
   uses these in its sidebar and header (quick win, stage 1).
2. Move the list/icon view and header of `FilesApp` into a shared
   `ui/components/folder-browser/` component that takes a `FilesHost`
   (stage 2), so both consumers show the same pane. The picker adds: filter
   dropdown, name field (save), choices, Open/Save buttons, single/multiple
   selection rules, and hides file operations.

gvfs paths: choosers receive fuse paths (`/run/user/<uid>/gvfs/...`); a
`computer://` or `smb://` location must be mounted and resolved to its local
path before returning (as `core/files/open-file.ts` does). Portal `uris` for
non-`file://` locations are not valid for sandboxed apps: only return fuse paths.

## 4. Staged plan

1. **Make the choice explicit (S).** Ship `portals.conf` in the `.deb` and the
   image; add `docs/LINUX.md` lines; record the VM check results here.
2. **Picker gets Folders' places (S-M).** Sidebar from gtk bookmarks + gvfs
   (Computer, Network), address bar, trash/recent, create-folder, search by
   name; fuse path resolution; tests on `core/` parts.
3. **Shared FolderBrowser pane (M-L).** Extract from `FilesApp.tsx`, use it in
   Folders, the portal picker and the browser's `<input type="file">`.
   Delete the duplicated list code in `PortalDialogs.tsx`.
4. **Own polkit agent (M), optional.** Separate process, shell modal, keep
   mate-polkit as fallback when the agent is off.
5. **Own portal daemon (L), only if needed** (Domicile gap).

## 5. Checks to run on the VM

```sh
ls /usr/share/xdg-desktop-portal/ /usr/share/xdg-desktop-portal/portals /etc/xdg-desktop-portal 2>&1
cat /usr/share/xdg-desktop-portal/*portals.conf /etc/xdg-desktop-portal/*portals.conf 2>/dev/null
busctl --user list | grep -i -E 'portal|polkit'
busctl --user tree org.freedesktop.impl.portal.desktop.domicile 2>&1 | head
pgrep -a -f polkit
```

## 6. What Piloti offers itself, and what we rely on

"Own" means Piloti's React UI or Domicile's compositor; "borrowed" means a
system package or tool we call. Based on `docs/LINUX.md` and the code; items
marked (?) are unverified on the VM.

| Area | Own (Piloti / Domicile) | Borrowed | Note |
|---|---|---|---|
| Portal dialogs (screenshot, screencast, colour, access, account, wallpaper, print, app chooser...) | Domicile backend + `PortalDialogs.tsx` | `xdg-desktop-portal` (the frontend), `xdg-desktop-portal-gtk` as fallback (?) | No explicit `portals.conf` |
| File chooser | Basic modal in `PortalDialogs.tsx` | GTK portal for apps that skip ours (?) | Not Folders (section 3) |
| Admin password prompt | none | `mate-polkit`, `pkexec` | GTK window |
| Notifications | Domicile serves the bus name, shell draws | none | Settings via gsettings |
| Screenshot, screen cast, picker | Domicile capture + shell UI | none | |
| Idle, lock, session power | Domicile; actions via `systemctl`/`loginctl` | logind | |
| Tray, global menu, shortcuts | Domicile + shell | none | |
| Appearance, fonts, wallpaper | shell, written to gsettings/dconf | `dconf-gsettings-backend`, GNOME schemas | GTK apps follow |
| Files, trash, recents, thumbnails, mounts | Folders and `core/xdg/`, UDisks2 adapter | `udisks2`, `gvfs`, `gvfs-fuse`, `gio` CLI | gvfs is the base for network places |
| Network, Wi-Fi | Settings pane | `nmcli`/NetworkManager | D-Bus later |
| Bluetooth | none | BlueZ | not started |
| Audio volume | Settings, panel | `wpctl`, `pactl` | |
| Battery, power profiles, brightness | Settings, panel | UPower, power-profiles-daemon, `brightnessctl` | |
| Media keys / MPRIS | panel | `playerctl` | |
| Install and update | App Market | `apt` via `pkexec piloti-packages`, `flatpak` | see LINUX.md, System packages |
| X11 apps | Domicile | `xwayland-satellite`, `xhost` | root apps need `xhost` |
| Login | `greetd` greeter (own) / SDDM on the VM | SDDM or greetd | |
| Keyboard layouts | Settings writes Domicile config | `/etc/default/keyboard` | |
| Terminal, browser, texts, images | Own modules | Browser engine from Domicile | |

## 7. Work to do, by priority

| # | Item | Cost | Why |
|---|---|---|---|
| 1 | Verify on the VM which portal backend wins; ship an explicit `portals.conf` (section 5 commands) | S (about half a day) | Removes a guess behind every dialog bug |
| 2 | Passwordless `apt update` / `apt upgrade` for sudo users (section 8) | S | Asked by the user |
| 3 | Give the file chooser Folders' places, address bar and gvfs | S-M | Most visible inconsistency |
| 4 | Shared `FolderBrowser` pane used by Folders, portal chooser and the browser's file picker | M-L | Ends the duplicated list code |
| 5 | Done without PackageKit: own helper and polkit action (LINUX.md, System packages) | | Progress, cancel, exact simulation |
| 6 | Own polkit agent in a separate process | M | Consistent look and sizing; high review cost |
| 7 | Bluetooth pane (BlueZ), D-Bus for network | M each | Gaps in Settings |
| 8 | Own portal daemon | L | Only if Domicile lacks an interface |

## 8. Passwordless `apt update` and `apt upgrade` for sudo users

Decided: only `apt-get update` is passwordless ([LINUX.md](./LINUX.md)); the
upgrade asks. What follows is the earlier study.

Yes, with a sudoers drop-in, not by changing polkit (apt itself does not go
through polkit; only `pkexec` and PackageKit do). Put it in the `.deb` or the
image as `/etc/sudoers.d/piloti-apt` (mode 0440, check with `visudo -cf`):

```
%sudo ALL=(root) NOPASSWD: /usr/bin/apt-get update, /usr/bin/apt-get -y upgrade, /usr/bin/apt update, /usr/bin/apt -y upgrade
```

Exact command lines only, no wildcards: with `*`, a user could pass
`-o APT::Update::Pre-Invoke::=...` and run any command as root. Upgrades run
maintainer scripts as root, so this is "sudo users may update the system
without a password", which is a policy choice. Piloti's code must then call
`sudo -n apt-get update` (falling back to `pkexec`) instead of `pkexec apt update`
(`core/packages/debian.ts`). The alternative for
GUI use is PackageKit with a polkit rule granting
`org.freedesktop.packagekit.system-update` to `sudo` members (item 5).
