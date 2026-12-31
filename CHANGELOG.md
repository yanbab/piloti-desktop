# Changelog

Releases of Piloti Desktop, latest first. Dates are the tagged commit's.

## 0.38.3 — 2026-12-31

Changes since v0.38.2.

- `6ab96fed` README: Install section wording
- `ed6af526` Release notes: relative links of the Install sections become absolute
- `32b14d39` Release notes: take the README's "### Install on ..." sections whatever their wording
- `2de5496c` Release notes: leave out a commit and the revert that undoes it
- `1c09bdf5` set-display-manager: refuse an X login screen when no X server is installed

### Install on Debian or Ubuntu

Download and install the `piloti-desktop.deb` package. 
Also `xwayland-satellite.deb` for running X11 apps.

Or use our [APT repository](https://github.com/yanbab/piloti-desktop/blob/main/rootfs/etc/apt/sources.list.d/piloti.sources).
```bash
sudo apt update && sudo apt install piloti-desktop adwaita-colors-icon-theme xwayland-satellite
```

Then simply choose the **Piloti** session when logging in.

### Install on VM or real hardware

Install from our `.iso`, based on Debian GNU/Linux.
Both Trixie and Sid releases available.

## 0.38.2 — 2026-12-31

Changes since v0.38.1.

- `43bb7527` README Install: Debian / Ubuntu and VM / real hardware; the release notes take that section from the README
- `b6929a55` Release notes: Install on Debian / Ubuntu instead of the live images paragraph
- `22a9b428` Settings: Keyboard with the installer's layout, variant and test field, Webcam panel, Accessibility in the last group

### Install on Debian / Ubuntu

Download and install piloti-*.deb package. Also xwayland-satellite.deb for X11 support.

### Install on VM / Real hardware

Install from our .iso, based on Debian GNU/Linux.

## 0.38.1 — 2026-12-31

Changes since v0.38.0.

- `87450ae8` piloti-shell: run on Domicile's Bun, no Node.js package
- `32075d21` Image: nodejs comment on its own line (live-build read it as package names); a test checks the package lists
- `e5a6e0a3` Remove Piloti as an icon theme: Adwaita by default, animated icons and accent kept in every theme

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.38.0 — 2026-12-30

Changes since v0.37.0.

- `e48a4bf5` Release: an icon-theme .deb that cannot be built (Adwaita-colors on macOS) is a warning, not a failure
- `4ea280b7` Settings: sidebar search, fonts in Appearance, web extensions in the Browser; search fields clear button; startup progress bar and 30 s warning
- `48e99137` Own app icons in hicolor: Folders folder, Piloti Browser sphere, App Market 2x2 download
- `bc0e6e52` Piloti Shell: dated history command, --json on every command
- `277d2dec` Packaging: MoreWaita out of the image (published in the APT repo), Debian installer option removed
- `6f72ae70` Clean up: drop the old installer plan, remove Calamares and ext4 leftovers from comments
- `c7d7065c` piloti-shell: Piloti Shell in text consoles (kmscon, VT, ssh), run by Node.js

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.37.0 — 2026-12-29

Changes since v0.36.0.

- `a3f789c0` iso-test: UEFI boots the CD first by bootindex once the disk has its own boot entry
- `3ba50073` Installer: the window can be moved by its top strip
- `a62bf206` piloti-snapshot: no restore point while the system is being installed; iso-test makes a manual one
- `01d77a41` Live session: no Chromium component updates into the RAM overlay
- `0367a58c` Live image: no background apt update or download into the RAM overlay
- `b951e323` iso-test: boot a previous state from the GRUB menu and go back to it; GRUB snapshot entries work in a chroot
- `b393cdb1` Shell launcher: switch off Chromium's local AI model service
- `7fd45263` Settings: System Protection pane (restore points, go back to an earlier state), polkit policy
- `ae988358` Files: Previous Versions of a file or folder under /home from the Btrfs snapshots
- `df2c9190` GRUB submenu of previous system states, rollback regenerates the menu, piloti-snapshot current
- `b5c9b474` piloti-snapshot: system restore points (apt hook), hourly /home points, retention and rollback on Btrfs
- `b2798ec6` Installer: Btrfs only (subvolumes, GRUB on BIOS and UEFI), drop ext4, systemd-boot and UKI; 20 GB minimum
- `98dd4bf0` Installer: Maybe later in German and Chinese
- `197ff3f9` Installer: Maybe later button on the first page; install-disk runs at nice 19 and lowest I/O priority, lighter slice weights
- `3c6150b9` postinst: remove the old quiet system.conf.d file that had ShowStatus=no
- `1f0e94d8` Audit cleanup: dead code, one quiet kernel line, redundant boot settings, unused image packages
- `72c1bb02` Boot: drop ShowStatus=no so Esc in Plymouth shows the text log again
- `c454387f` Ellipsis only where the action opens a window
- `d395ce7b` Add German and Simplified Chinese; one entry for "X" and "X…"; Réglages everywhere in French
- `8511b61e` Merge 14 translation keys that differed only by case
- `01f416ed` Move locales to locales/, drop 299 dead translation keys, test that none stay dead
- `44c01171` Automatic login also for GDM (gdm3 daemon.conf, gdm custom.conf), kept in step with greetd
- `4e80401f` Automatic login: ticked by default in the installer and the first-boot assistant, switch in Settings > Users

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.36.0 — 2026-12-29

Changes since v0.35.3.

- `9b9d0100` Installer: language first, install in the background while the account is asked
- `5cad4b88` Control panel: normal Ethernet pill, Night Light only when available; menu: no Suspend; Plymouth update messages localized
- `52908afe` ISO: kmscon on all VTs (autovt@ -> kmsconvt@)
- `8133b3ab` ISO: install kmscon (trixie-backports on trixie, main on sid)
- `c854aa31` Image: driverless printing and scanning (ipp-usb, sane-airscan)
- `cabb4445` Image: systemd-resolved with DoT, random Wi-Fi MAC, fstrim timer, zswap off
- `4299f6d0` Image: ufw instead of a hand-written nftables ruleset
- `6b2db1a2` Image: default-deny nftables firewall and AppArmor
- `1a0db43b` ISO: systemd-boot-efi only (full package's postinst fails in the chroot), loader copied without bootctl
- `bc3fcf2e` ISO: systemd-boot + one UKI per kernel on UEFI, fwupd in the image
- `b2544aee` Monitor live icon: curve in the CPU widget's style (accent, thin line, light fill)
- `f87f3bcc` Live icon: cleared when the app has no window, full-width curve under a lighter value
- `2699a501` Folders: show macOS .localized folders under their translated name (#132)
- `ff8c0da9` Monitor live icon: dimmer value, smaller % sign
- `1dfba798` Live Dock icons: apps.setIcon, Monitor shows the CPU in its Dock icon
- `0606976a` vm-create: minimal .vmx (virtualHW 20, no USB/sound/slots)
- `f169c102` vm-create: config block at top (2 CPU, 2 GB, 20 GB), SATA disk, no sound, no fixed PCI slots
- `5afd1c27` vm-create: explicit PCI slots, e1000e NIC, no EHCI (Fusion 'no PCIe slot for Ethernet0')
- `c8481798` vm-setup.sh: package config at the top; add vm-create.sh to make the VMware VM from an ISO
- `f70b0b3e` Add vm-setup.sh: set up the VMware test VM after an ISO install
- `3caacaf8` iso-test: print the first-boot screen as a small PNG in the log, lower the blank-screen threshold
- `19519b80` install-disk: cleanup returns 0 (its last test failed the whole install after GRUB)
- `228d726b` install-disk: the copy loop's last test no longer fails the pipeline; rsync status checked on its own
- `b46e80cf` Terminal: img and cat picture are built in where programs exist (Linux)
- `c8df351c` Terminal: inline the icon font and show icons in the built-in ls
- `0587c1a5` Build image: a manual run builds the .deb of this commit (the release's .deb lacked piloti-installer)
- `6a72191a` Install: Wi-Fi page at first boot, QEMU install test (BIOS and UEFI) and its CI step
- `75ecf853` Terminal Screen: grab cursor only while pressing, bar items fade, click leaves the mode
- `42cfd4fb` Install: Piloti installer app (Mac-style, Adwaita), Calamares removed, first-boot account from the greeter
- `88b29aa9` Install: first-boot setup assistant, firstboot service, install-disk engine, disk and field checks
- `a86418d8` Folders: the window shows once sidebar and toolbar are drawn, not after the folder is read
- `af737694` Plan: simplified Debian install ISO and first-boot piloti-login setup
- `11e67901` Terminal: sixel pictures (img, cat) and Nerd Font icons in ls
- `7fcfd3ca` Demo: sync the browser files with a real folder (File System Access API)
- `8c515b3b` Piloti shell (demo): commands are editable scripts in /usr/bin
- `185c876f` Terminal Screen: pull the menu bar down for a screen above the desktop
- `020830d8` App Market: search in the sidebar, Discover like AppFinder, cards everywhere
- `f949f741` fix: main builds again after the papercuts merge
- `dedc2af5` fix: papercuts 0.39.2

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.35.3 — 2026-12-20

Changes since v0.35.2.

- `3e9c6e6a` Window placement: a new window no longer opens over the others
- `cb16b19b` Tabs: the same chords in every tabbed app, and the Window menu switches, moves and merges them
- `42b6e2b5` Menus: one Window menu for the bar and the window, New first and Close last in File, Quit in the app's menu
- `c4c31d52` Global menu: fix appmenu-gtk3-module 25.04 lazy DescribeAll, X11 menubar path, and submenu-action
- `ba20ed0e` Linux windows: come back where they were, not 8 px lower
- `7bdbc6aa` Tests for the everyday gestures, and a check of the desktop on the VM
- `bec678fe` Launcher layout test: use the file's own test function
- `1deb757b` Launcher: stays where it is dropped, its height no longer depends on its place
- `0238d895` Files: drop a duplicate effect dependency (CI lint)
- `72b7ac4a` Toolbars, window menu and Folders: no fill at rest, fewer entries, a truer lasso
- `53de975f` Control panel: Settings last, a compact calendar, one "Settings…" button
- `6c8daa6e` Desktop basics: window menu, per-app light/dark, Ethernet switch, About windows, eject state
- `ab310dcd` Overview and workspaces: compositor-only slides, strip grows out of the menu bar, full keyboard navigation
- `8f6f1e0e` Fix the shell build: the X11 menu parser apart from xdg-app-menu, so the entry loads no translations before $HOME
- `c8abafe7` Global menu: add Canonical AppMenu Registrar, GTK/X11/Flatpak discovery, and Electron app-menu
- `f7079160` Normalize Tailwind v4 classes to canonical syntax across src
- `8ec1cc08` Use canonical Tailwind v4 class syntax across shell and UI
- `bf7d4413` Extract images.css (app-styling baseline 59→0)
- `b7680044` Extract calculator.css (baseline 244→0) and split PortalDialogs.tsx (1702→1029)
- `252b94b8` IconGrid: preview lasso selection in DOM and commit on release
- `08b735fc` Re-apply UI polish reverted in b4f6729d
- `0488d19d` Enable native CSS elastic scroll and log silent write errors

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.35.2 — 2026-12-18

Changes since v0.35.1.

- `b4f6729d` Update live ISO package list and local UI/menubar adjustments

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.35.1 — 2026-12-18

Changes since v0.35.0.

- `2c3960be` installer: disable auto eject
- `c0002be3` Menubar/Overview polish, read-only emblem, InfoPane metadata and compact tags
- `8b9f0180` Control panel, capture picker, About workspace, and Folders InfoPane/list/statusbar
- `44483b50` App Market: show Flatpak downloads in PlanDialog and grey Cancel button
- `5e239f60` Clean up root bun/index.html, finish Wired pill, polish App Market UI
- `827770cd` installer: remove packages choice
- `0dc64316` Built-in app icons in every icon theme; Overview strip slides in and out
- `70d02162` 0.35 papercuts: installer, menubar, dock, info panels, one popup at a time

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.35.0 — 2026-12-17

Changes since v0.34.0.

- **Drag and drop**: icons on the Desktop and in Folders (grid and list) now use the engine's native drag, between windows too. Files dropped on Texts and Images open there.
- **Windows and toolbars**: Ctrl+N, T, W and Q; roomier menus; toolbars without hover effects.
- **Icons**: new Browser, App Market, Logs and DevTools icons.
- **Folders**: the icon view redraws far less with many files.
- **Editor**: reloads a file changed by another program.
- **Installer**: the live desktop stays usable during the install.

Known issue: a drop on an app's window is sometimes ignored on Linux; the file stays where it was. Try again.

- `43fed20e` Item drags: one source for the icon grids and the list view
- `ffc31434` fix: rename css
- `081bc88c` doc: update scripts
- `ec0cc64b` Rename piloti-macos.css to piloti.css and piloti.css to vibrancy.css
- `ab7f3201` Texts and Images only take drops on their own window when they run in the shell's page
- `e519e906` Texts and Images open files dragged onto them
- `ef8a565c` Native drags: group image over all items, fly-back on cancel, dim list rows
- `7834d6a7` Folder list view drags natively too
- `6e35e27f` One native drag for every icon grid
- `65feefb3` Native item drag: hide the source after the engine took its image
- `5a055fa0` Native item drags: empty folders, quick releases, refused drops
- `b7ba1edf` Folders drags items natively across windows
- `da8d6341` Editor: reload on outside change (last write wins), drop the Editor module entry
- `0ec10540` Drag ghost edges unblended two pixels deep (no light rim); a fast drop with no ghost shown still waits for the items' icons
- `7892dd1c` Drag ghost: only the background reached from the cell's edge goes, a white sheet stays; items arriving one by one wait hidden together
- `6a425217` Drag ghost cut from the window without its background; a fast drag released before the next render still ends; arrivals wait for a file seen empty
- `b2d6e8e3` Folders asks for its window's picture at the press on an item, so the drag's ghost is cut out of real pixels when it starts
- `0fb26cd2` Tooltips hide during drags from one root attribute, not body:has(): adding a ghost to the body restyled the whole shell
- `6fff050d` A module drag released before its ghost showed leaves no hidden ghost behind
- `0b0c8e39` Module drags: no stuck layer when released early, arrivals wait for the theme's own icon, a moved selection leaves the count
- `8d05a624` A module's drag ghost is its items as already drawn: cut out of the window's picture from the compositor
- `3b407114` Icon drops without flicker: the shell alone ends a module's drag, arrivals wait for their icon, a drop on nothing flies back
- `38d12ec3` Logs and DevTools icons: Piloti logo with the tool as an accent badge; square icons share the launcher radius and highlight
- `29dde6aa` Folders back to a module; its drags are owned by the shell from the start, as a compositor does
- `57ad5320` Folders runs in the shell on Linux (trial): its drags are plain drags of one page
- `791f951a` Drag out of Folders: the shell shows Folders' ghost as drawn, and a drop lands from where it was let go
- `f4e91868` Menus: roomier macOS proportions (24px rows, 11px side padding, 6px separator margin)
- `b6140d9e` Drag out of Folders: the icon keeps its picture, no blink at the edge; the demo can run Folders as a module
- `dc0d62ee` Drag out of Folders: one ghost, no jump at the window's edge
- `2f1ab78f` Icon grid: measured by layout size, so a window opening with a scale animation no longer leaves one column; the virtualizer stays off for small folders and never renders inside the scroll event
- `13f8e8bf` Icon grid drag: no click after any drag (Escape included), no stray swallowed click later, unmount mid-drag ends it
- `3f2eaaa4` Icon grid: drag with startPointerDrag instead of dnd-kit; the ghost moves by transform with no React state
- `bc358a0b` Drags: the ghost is the item itself, no scale, no shadow, no fade
- `a01ae277` Icons: Browser tab strip aligned with the folder tab, App Market download cell and deeper colors, Dock launcher as an accent-colored 3x3 on a white tile
- `3447b95b` Icon view: icons rebuilt only when their own inputs change (10764 → 1266 builds on 250 icons)
- `5e65abf3` Folders New… menu: template subfolder submenus are no longer clipped by their parent menu
- `26cbcb8a` Icon view: lasso drawn without renders, 3 px drag threshold, optimistic desktop drop, render counters
- `26fce47a` Logs and DevTools icons: the Piloti symbolic logo on the Settings tile
- `870145b2` Browser: tab title follows the page, new tabs grow in; new Browser, App Market, Logs and DevTools icons
- `2bb0eed0` Toolbars without hover, window shortcuts (Ctrl+N/T/W/Q), no + without tab bar
- `01c7a084` Installer: Calamares runs in installer.slice so the live desktop stays usable during the install
- `5c17dbec` AGENTS.md: agents commit and push every change straight to main

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.34.0 — 2026-12-15

Changes since v0.33.0.

- `70223428` App Market: install from Flatpak or Debian, offline updates at restart (#130)
- `eb94c250` Folders and Desktop: New… menu shows each type's icon and extension (#131)
- `e1afbaf2` Fonts: one text rendering for GTK, Qt and Chromium (#129)
- `09b1a73c` 0.33 papercuts: installer and live image, Settings, Folders, shortcuts, Qt theme without qt5ct/qt6ct, template subfolders (#128)
- `dc3da1aa` Color unselected sidebar icons with accent in Piloti theme

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.33.0 — 2026-12-14

Changes since v0.32.1.

- `ce0bf495` Redesign website and update README

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.32.1 — 2026-12-14

Changes since v0.32.0.

- `64ffa219` Dock: a click gives the keyboard to the window; session: tabs stay tabs after a reload, windows still to come back stay saved
- `9f811b0e` Session restore: Folders reopens on its folder, app windows in their place, two windows on one page both come back
- `dc98d3a7` Drags from Folders: a window covered by another no longer takes the drop; the drag keeps its picture over other windows
- `dbdcfffc` PDF, audio and video open in the Browser on Linux too; our own entries no longer outrank the default order
- `ef4749f2` Browser: files dropped on a page open in it; drags from an app's window are followed from their start
- `42cfdc69` Tiled windows: the neighbour's width is remembered too; tests follow apps opening on the current workspace
- `bf000b8a` try.sh vm: leave the live image out, rsync failed on one of its links
- `d4ea3c5c` Menu bar: the missing import that kept the desktop from starting
- `3cd4e54b` A new window gets the keyboard once drawn, even if another opens in the same frame (not yet checked on the VM)
- `bb960e52` A new app window gets the keyboard
- `b5ad0aeb` Windows: the cascade stays above the Dock, a window behind no longer takes the keyboard, desktop shortcuts work from the Terminal (demo)
- `aa0e8179` Web fixes: Adwaita tokens & materials, workspace slide, MenuBar nav, PiP, shell ls /, Launcher units
- `72ce1d41` An app whose process ended says so in its window, and reopens on its document
- `6a51eba4` The last session's windows open together; windows of an app keep each other's state
- `2954e101` AGENTS.md: no new doc file, and the VM's current name and address
- `a21d63c9` The Editor keeps unsaved text per document, and takes files dropped on its Linux window
- `b9878204` TypeScript checks every indexed access (noUncheckedIndexedAccess)
- `8baec6bb` A file dropped on the Editor or the Viewer opens, and never over unsaved text
- `3ab984b7` Docs: two files, API.md and ARCHITECTURE.md
- `2042b40e` The Launcher's list, selection and keys are plain, tested code (core/launcher/)
- `b167aeb9` Docs: FilesApp is smaller
- `29d79433` The menu bar in pieces: which menus show is plain, tested code
- `b2efdc1c` Folders in smaller pieces: location, listing, sidebar and header apart, decisions tested
- `91b76bda` Opening apps, addresses and files is plain, tested code (core/windows/launcher.ts)

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.32.0 — 2026-12-13

Changes since v0.31.0.

- `595b3389` Tile a window with Super+Alt+Left and Right: Alt+[ cannot be typed on a French keyboard
- `0cb1302e` Failures are no longer silent, and no settings file is rewritten after a failed read
- `d3cc0ff0` Launcher and Wallpaper open without a long freeze: list built ahead, tile-sized pictures
- `3d0be75f` Folders opens at once: a window is kept ready in advance, drawn and hidden
- `be3d136c` App windows open faster: icons come from the shell's copy, Folders shows its content in the first frame

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.31.0 — 2026-12-13

Changes since v0.30.0.

- `ed67de4d` Menus of the bar stay open when an app had the keyboard; a shared border pulled from the right keeps both windows tiled
- `5c6f4aa7` Folders opened at once each get their window; keys typed after Super reach the Launcher; the home folder cannot be locked by a click
- `0ca2f85d` Tests: leave the engine as the browser demo, so the file order does not matter
- `5ca333b3` Failed hardware switches, launches and typed keys are logged
- `7f5d3d5c` Window events: listeners and item drags use the typed bus too
- `c5de3117` Remove unused exports and two unused packages
- `ed8adb16` Launcher: placing and resizing in their own hook
- `e8dadf8c` Window events: menu, desktop, Folders and module senders go through the typed bus
- `ac172fcc` Windows: what opening a .desktop entry means is decided in core, tested
- `97b3c318` Menu bar: capture signs, status icons and workspace dots in their own files
- `8be648f7` Windows: closed, detached and moved Browser tabs in core, tested
- `0c8a430d` Failures that went unseen are logged; setting a default app says when it fails
- `3c179dac` Folders: the sidebar title stays whole beside the shell's buttons
- `0a465ee9` A click or drag on a native window's header gives it the keyboard back
- `c6e14796` Dock: folders and drops in their own hook; menu bar: exported menus and state apart
- `551859c3` Launcher: matching and remembered searches in their own files, tested
- `9c2202f7` Folders: shortcuts and menu bar commands, info pane and background menu in their own files
- `46340dbf` Windows: external windows, client requests, Browser tabs and launching in their own hooks
- `9099f4e9` Windows: opening an address and the tiled neighbor in core; a reopened Browser window brings back its tabs
- `bc5363aa` Windows: focus, new-window placement, client requests and reopening in core, tested; a reopened Browser gets its page back
- `656a69f9` System updates ask for the password: only apt-get update stays passwordless
- `f8b36fe2` App Market: sources behind one interface (Flatpak, Debian), a System Packages page, what will change shown first, operations that queue
- `620df1f5` System packages: a root helper for apt behind its own polkit action, asked each time
- `38c6aa5a` Launcher: the calculator reads and writes 3,5, every Settings panel is found, in the desktop's language too
- `17b2cb2a` Date & Time in Settings: time zone, time set from the network or by hand, 12 or 24 hours; the lock screen follows
- `eaa84d23` App Market: a link waits for the running operation, dialogs keep the keyboard, apt and flatpak are read in English, permissions never shown for the wrong app
- `084a2688` Calendar under the clock: month view from the keyboard, week and dates as the language writes them
- `30868285` Clipboard history: Super+Shift+V or the Launcher, searched and pasted from the keyboard, images too

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.30.0 — 2026-12-12

Changes since v0.29.0.

- **Folders:** files copied or cut paste in any other window, on the desktop, in Nautilus and PCManFM-Qt, and back. Select All selects the files. Big folders open faster. Folders stays the default for folders when another file manager is installed.
- **Menus:** Escape, arrows and submenus in Folders; menus stay on the screen. Native apps show their own menus only.
- **Language:** native apps follow the system language; English left in the Launcher, dialogs and notifications is translated.
- **Launcher:** opens faster with many apps, and notices newly installed ones.
- **Windows:** the first click after Alt+W reaches the app. GTK Flatpaks no longer get a second title bar (tested without a real Flatpak).

Not checked in a real session yet: the language of native apps and the default file manager. Known: several monitors are not supported.

- `5f6f7bc6` The core, checked on a real system: files copied in Folders paste anywhere, native apps in the system language with their own menus, Folders opens folders by default, faster Launcher and big folders

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.29.0 — 2026-12-12

Changes since v0.28.0.

- `ca2fc398` App Market, login screen and install: follow installs, download checkmarks, black login with real accounts, system language, console keyboard; menus give the keyboard back, Folders shares favorites

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.28.0 — 2026-12-12

Changes since v0.27.0.

- `35e40113` Folders in its own process saves emblems into the file
- `c9e34ddd` Menus close on a click in a module or web view
- `16910883` Stability: per-part error boundaries, window order in core with tests, emblem write errors, lint in CI, unused imports removed; openssh-client recommended

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.27.0 — 2026-12-12

Changes since v0.26.0.

- `62857a05` Folders: emblems stay, batched icon redraws, open feedback, no double icons after the first start; app icons in Applications settings; wired pill

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.26.0 — 2026-12-12

Changes since v0.25.0.

- `ccec6321` Windows and menu bar: fixed run mode, tighter shortcuts, maximize and tiling touch the Dock, shared-border resize, menus close on app clicks

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.25.0 — 2026-12-11

Changes since v0.24.0.

- `aa24edd4` Browser: about: pages (new tab, history, bookmarks, downloads, settings, version, license), History menu, Stop, View Source, Duplicate Tab
- `54058930` Icon-theme .debs: piloti-icon-theme, MoreWaita, Adwaita-colors, MoreWaita-colors

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.24.0 — 2026-12-11

Changes since v0.23.0.

- `a21b39d` Accessibility pane: larger text, high contrast, reduce motion, screen reader; sample files script

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.23.0 — 2026-12-11

Changes since v0.22.0.

- `9045395` Launcher file search by name and content; Printers settings pane

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.22.0 — 2026-12-11

Changes since v0.21.0.

- `4f5fb53` System settings: wired network and VPN, default apps, users, Unlock in Sharing

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.21.0 — 2026-12-11

Changes since v0.19.0.

- `2379b28` Sound: live volume sliders, mute buttons and level meters
- `a6fc363` List view headers on one line; Monitor columns: Application first, Wait last

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.19.0 — 2026-12-11

Changes since v0.18.0.

- `ab1029e` Monitor groups and CPU wait, launcher on Super and resizable, full-height snap preview

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.18.0 — 2026-12-11

Changes since v0.17.0.

- `27e72c6` Folders: icons and emblems as other file managers draw them
- `affb71f` Folders: draw folders with the icon theme's own

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.17.0 — 2026-12-11

Changes since v0.16.0.

- `09034b8` Settings: a Sound panel

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.16.0 — 2026-12-10

Changes since v0.15.4.

- `8f9ce70` Dock menus and badges, Appearance rework, icon theme variants

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.15.4 — 2026-12-10

Changes since v0.15.3.

- `2a52ae5` docs: the upstream reports are numbered by priority
- `4b398cd` Start apps in their own systemd scope
- `60a48b7` Applications: say when the full catalog is downloading or unavailable
- `11f7d07` Module windows: keep them covered until their app has drawn

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.15.3 — 2026-12-10

Changes since v0.15.2.

- `4cb565d` Applications: download the Flathub catalog with curl when the page is refused

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.15.2 — 2026-12-10

Changes since v0.15.1.

- `e54052b` 0.15.2: Devtools layout, Monitor details, title bar double click
- `23abf6a` refactor: move debian/ to packaging/{debian,live-iso} and data/files/ to rootfs/
- `e36aaaf` Logs and DevTools: simpler toolbars, a category menu, boot read once

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.15.1 — 2026-12-10

Changes since v0.15.0.

- `f5a7e0f` Fix 0.15.1 bugs: menu paste, title bar and window menu, overview, desktop menus, system tuning
- `0cdd509` feat: top 5 suggestions (Alt-` reverse & reopen window, Open With Other/Always, Fix Themes check, Overview live preview, Terminal Ctrl+click)
- `e0274f2` fix: display scale control in Settings Displays and THEMES.md updates
- `6668efe` fix: launcher sizing, universal tab drag-out, startup spinner/toast, unthemed dock icon
- `7cfc650` feat: add system display manager selection and configuration settings
- `e4b1bb0` App Store: never cache a partial Flathub catalog, search it locally
- `6e7e41e` Fix 0.15.0 bugs: copy and paste, wallpaper and startup fades, Piloti icons, quiet boot

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.15.0 — 2026-12-10

Changes since v0.14.0.

Fixes the administrator password prompt (it never registered with polkit, and could not use polkit 127+'s helper socket). Programs run as root, like Synaptic, now follow dark mode. The Dock bounces for apps started from file managers and `xdg-open`. Also: full-height window resize, Alt-` to cycle an app's windows, `export`, `!!` and Ctrl+R in Piloti Shell, log export, and a new Logs table.

- `1bea9ab` Fix the admin password prompt, dark root apps, launch feedback, and open bugs
- `d123fc8` Logs table with grouping and filters, kernel pauses, new Logs and Devtools icons
- `4378845` Fix Devtools Rendering freezing the desktop
- `fd61894` Rework Devtools, Monitor storage, boot logs and app installs
- `4682c8e` Fix merge leftovers after merging open PRs (#127)
- `4090232` Install qtwayland5 so Qt 5 apps start on Wayland (#126)
- `5e4ef4e` Portals.conf, passwordless apt upgrade, file chooser places, own polkit agent (#125)
- `517cbc5` Polish live mode, Discover banner, Settings wallpapers and GNOME Settings (#122)
- `a093c7d` Fix cut-off GTK/Qt and portal dialogs (#123)
- `f457c27` Themes: accent for Qt and the portal, live GTK 3 dark mode, Adwaita folder colours (#120)
- `cb37611` docs: VM timing of the Overview's first opening (#121)
- `ec6c3c2` Docs: consolidate BUGS.md (99 to 50 lines) (#119)

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.14.0 — 2026-12-08

Changes since v0.13.0.

- **Performance:** lighter window switching and focus changes; Folders runs on its own, out of the shell.
- **Workspaces:** the overview opens at once and moves cleanly; no empty Terminal strip.
- **Themes:** Adwaita and dark mode in Qt apps, full-size icons, readable fonts in X11 apps; X11 apps start from the Terminal.
- **Keyboard:** a new user's desktop and the login screen have the keyboard chosen at install; Settings ▸ Keyboard also writes the system keyboard.
- **VMware:** the host's shared folders are mounted in `/mnt/hgfs` and listed in Folders.
- **Docs:** reorganized, with an index.

**The built images are not tested.** Type check, unit tests and build pass.

- `9638d95` Themes: fix Qt Adwaita style, dark mode, icons and the Athena apps font (#117)
- `c9055a4` Overview opens at once and moves cleanly; no empty Terminal strip (#118)
- `58cbfa6` Performance: lighter window switching, Folders out of the shell (#116)
- `f76f65f` Docs: fold RESPONSIVE-UI into PERFORMANCE, drop outdated studies, add docs index (#115)
- `6e36685` WM: Wayland popups on the top layer, above the dock (#113)
- `68911bf` Condense docs/BUGS.md: rank by cost vs value, short VM checklist (#111)
- `87fe299` VMware shared folders: mounted by the image, listed in Folders (#107)
- `e85353f` One system keyboard: from the installer, kept by Settings (#106)
- `ed9650a` Installer: slideshow QML modules, fullscreen window, dock entry; GTK2 theme; double-click default (#105)
- `8458f81` docs: VM baseline for Alt-Tab, focus, blur and idle CPU
- `c99b407` Performance study (docs/PERFORMANCE.md); grab global shortcut chords once, not on every focus change

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.13.0 — 2026-12-08

Changes since v0.12.1.

- **Windows:** the tab bar shows from two tabs (the Browser keeps it), File ▸ New Window / New Tab, window shortcuts, Alt-Tab with one entry per app.
- **Apps:** the Edit menu works in app windows, Terminal copy/paste, Editor recent documents and Markdown preview, a Viewer empty state, new Browser and Editor icons.
- **Image and themes:** Adwaita for GTK, Qt and X11 apps, `vim` and a graphical debconf, `htop`, `fastfetch` and `micro` removed, X11 apps start through a simpler `xwayland-satellite` wrapper.

**Not tested on a VM or a built image.** Type check, unit tests and build pass.

- `023df3a` v0.13 apps: Edit menu, Terminal copy/paste, Editor recents and Markdown preview, Viewer empty state, icons (#110)
- `14c4476` v0.13 image packages and theming (#109)
- `1761c80` WM: tabs from two, File New Window/Tab, Alt-Tab grouping (#108)

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.12.1 — 2026-12-08

Changes since v0.12.0.

- `fba0a4b` 0.12.0 UI bugs: Alt-Tab, Settings polish, fresh-install defaults (#104)
- `8d383a3` Installer: Calamares UX, fonts, software choices, popup layering (#103)
- `8e131f7` image: ssh on by default on the live ISO (password for the live user) (#102)

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.12.0 — 2026-12-07

Changes since v0.11.22.

- `25e1a4c` piloti-webos: virtual /usr/bin, uname, which (step 4) (#101)
- `8704967` piloti-webos file commands as OsCommands (step 3) (#100)
- `9c120e3` Improve Calamares branding and slideshow (#99)
- `0c5df14` image: ship only the listed firmware (#96)
- `7752a3a` Move fake /proc under piloti-webos and feed OsPort.sample (step 2) (#98)
- `1f5b08b` Add OsPort with native and piloti-webos scaffolding (step 1) (#97)
- `7247aa6` Design study: isolate piloti-webos from native commands (#95)
- `2f28c16` Folders Applications: hide/show apps, hide utility entries, dedupe built-ins, uninstall Flatpaks (#94)

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.11.22 — 2026-12-07

Changes since v0.11.21.

- `918bfb5` test: match the new default Dock pins and flatpak install command
- `dd69bb5` Polish Dock, Menubar, Flatpak/terminal launching, and Applications store
- `68efda6` image: build sid after trixie on release, add Intel GPU and audio firmware (#93)
- `e1e0dce` image: slim the live ISO (explicit firmware, zstd, squashfs blocks, prune docs/locales) (#91)

Live images: **trixie** (Debian 13) is the recommended ISO and is attached first. **sid** is a testing build from Debian unstable: it is attached later, may be broken, or may be missing. An ISO over 2 GB comes in `.iso.part-NN` files (rejoin with `cat <name>.iso.part-* > <name>.iso`).

## 0.11.21 — 2026-12-07

Changes since v0.11.20.

- `fb186a5` fix(iso): show the boot menu for 5 s and add two debug entries (#92)

## 0.11.20 — 2026-12-07

Changes since v0.11.19.

- `b03270b` fix(iso): silence Calamares Qt debug logs and simplify partition/user options

## 0.11.19 — 2026-12-06

Changes since v0.11.18.

- `59160d6` fix(x11): X11 programs started from the Terminal, plugins and the Launcher get DISPLAY on demand (#89)
- `e757d66` perf: decode wallpapers at the screen's size, tiles at 640 px (#90)
- `5e77a1e` Wallpaper tiles: use the XDG thumbnail before reading the full image
- `95f22c3` perf(windows): windows of other workspaces skip rendering, and come back one by one
- `e059ca2` perf: stall monitor names the input before a stall and the page size (#88)
- `8da4b73` feat(settings): Adwaita is the default icon theme
- `c89350b` perf(icons): a resting Lottie icon is one image, not a dozen SVG nodes
- `6d711a3` Replace the Piloti demo app with a docs/ui.html page; align README and site (#87)
- `bc5e38f` Redesign DevTools with a full-height sidebar and refresh the Logs toolbar (#85)
- `ad92935` fix(settings): window-colour placeholder behind wallpaper tiles
- `a356ca3` Fix missing icons of newly installed apps (#81)
- `0161a0e` Monitor: show zram, zswap, shared and cache in the Memory card (#83)
- `b052ef1` perf: thumbnail placeholder, one drop-shadow per icon (#86)
- `9600679` perf: skip rendering for other workspaces and wallpaper tiles (#84)
- `cc88384` fix(icons): fall back to Papirus when the chosen theme lacks an app icon
- `d2debb0` perf: stall monitor, minimized windows skip rendering, bounded link stats (#82)

## 0.11.18 — 2026-12-05

Changes since v0.11.17.

- `578e243` fix(session,iso): keep compositor in logind scope and include release version in ISO filename

## 0.11.17 — 2026-12-05

Changes since v0.11.16.

- `b5b4a38` fix(iso,shell): polish ISO packages/Calamares, earlyoom notify, and Control Panel Dark Mode pill

## 0.11.16 — 2026-12-05

Changes since v0.11.15.

- `51a40a5` perf(iso,session): add centralized zram, sysctl, earlyoom, and session priority configs

## 0.11.15 — 2026-12-05

Changes since v0.11.14.

- `54745a6` chore: reorganize debian/iso and config/, add sidebar fx dnd & About rendering
- `d5fe2d5` feat: overhaul files app sidebar with default XDG bookmarks and drag-and-drop support

## 0.11.14 — 2026-12-05

Changes since v0.11.13.

- `0715e0e` fix(image,session): enable vmwgfx 3D flags, SSH host keys, rtkit, and user groups
- `832f6e3` chore(files): move git status and note emblems out of main (kept on folders-git)

## 0.11.13 — 2026-12-04

Changes since v0.11.12.

- `4a8edcc` fix(image,apps): drop chvt ExecStartPost race and complete locale strings
- `71377f3` feat: add extensible file preview system with archive support and boot fade in login screen
- `94cd078` style: format code with prettier in files app and icon grid
- `4969538` feat: add git status emblems and file preview in files app
- `2798eca` feat: add support for file annotations, directory access flags, and bookmark reordering in Files app
- `4cb22ee` feat: add System info/tools, Applications details, and MIME app discovery
- `bf21861` refactor: remove security pane and integrate app permissions into applications view
- `dd18844` fix(menubar): restore Desktop menu when no window is focused
- `72162ac` feat: add Sharing settings pane, apt:// install links, and image fixes

## 0.11.12 — 2026-12-04

Changes since v0.11.11.

- `06f9cc8` fix: default to Adwaita Sans 10 and enlarge Calamares window to 1024x640
- `85918d0` fix(image): make Flathub remote-add non-fatal during ISO build

## 0.11.11 — 2026-12-04

Changes since v0.11.10.

- `7e7eeb8` docs: update README and website index
- `1f215d5` fix(image): fix VT1 hand-off, Calamares installer, networking, and Plymouth splash
- `2e1db0a` feat(apt): add signed GitHub Pages APT repository and deb source

## 0.11.10 — 2026-12-04

Changes since v0.11.9.

- `7b44544` fix: remove temporary HiDPI scale workaround that breaks DRM output
- `60c4851` ci: build trixie only on published releases

## 0.11.9 — 2026-12-04

Changes since v0.11.8.

- `fc0d985` image: add kbd package for chvt on VT 1
- `8b2b9d1` Add software selection page (packagechooser) to Calamares installer (#80)

## 0.11.8 — 2026-12-04

Changes since v0.11.7.

- `12dc0bb` feat: add persistent D-Bus bridge for module-shell IPC
- `79a9f0f` feat: add Flatpak-only Applications app, ISO Flathub support, and Desktop Reload menu item
- `a738c1d` Remove animated wallpapers, default to the waves (#78)
- `def87be` Image: system-wide Qt/GTK appearance defaults for the installer, greetd on VT 1 (#79)
- `15882f8` Start xwayland-satellite only when the first X11 client connects (#77)
- `95cc8a8` Image: build xwayland-satellite in CI, install Adwaita-colors variants (#76)
- `5bf4e9d` Launch Calamares as the live user through sudo, not pkexec (#75)

## 0.11.7 — 2026-12-04

Changes since v0.11.6.

- `2bf21db` release: list the files that make the tree dirty; ignore try.sh worktrees (#73)
- `724a04a` image workflow: take ownership of image/output before attaching the ISO (#74)

## 0.11.6 — 2026-12-04

Changes since v0.11.5.

- `39579a3` feat: restructure desktop environment with modular apps and shell components
- `3724df9` Release builds the images, site and demo on GitHub; add the missing scripts/release.mjs (#72)
- `20c27f6` Build the image when a release is published (#71)
- `72cb335` Image: Qt 6 Wayland plugin, Adwaita-Qt6, theme defaults; installer launcher names the Qt platform (#69)
- `08a8ae1` Move theme sync into one core/theme engine
- `7a7540e` Add npm run release; remove vm-update.sh and vm-dev.sh; scripts print help by default
- `ef28dc9` image: drop fonts-ubuntu (not available in Debian sid main)

## 0.11.5 — 2026-12-04

Changes since v0.11.4. The image and boot changes (Calamares, Plymouth, greetd, live autologin) are untested on hardware.

- HiDPI: a temporary interface scale setting (100/150/200%) until Domicile ships setScale.
- Calamares installer with an Install Piloti icon on the live desktop; sidebar and tab contrast fixes.
- Plymouth boot splash (Piloti theme based on bgrt), quiet boot, greetd with piloti-greeter instead of SDDM.
- Live image: autologin and live user password fixes; sid builds without the Debian installer.
- Default files consolidated: skel config and Templates come from `data/files`.
- Silent boot: hidden menus, no console output, Domicile logs to the journal.
- Web demo: dropped the shared chunk group that left the demo blank.
- `try.sh` website mode (serves a branch's Jekyll site).
- Dialogs and portals unified on ModalSheet and ui-material-menu; window fullscreen and always-on-top; file conflict handling; suspend and inhibitor pause.

- `d83f550` web: drop shell-shared chunk group that left the demo blank (#66)
- `9fc2b4b` Make boot silent: hidden menus, no console output, Domicile logs to the journal (#63)
- `470b15a` try.sh: add a website mode (serve the Jekyll site of a branch) (#64)
- `37fc4a8` ui: unify dialogs and portals on ModalSheet and ui-material-menu
- `492ed82` style: fix code indentation and formatting across UI components
- `74ad6e6` Single source for default files: skel config and Templates come from data/files (#62)
- `2acfe6c` web: collapse shared micro-chunks and parallelize startup
- `f0d41c9` image: fix Calamares unselected sidebar and tab text contrast
- `7f827d1` refactor: support demo app URL prefix and unified virtual file system listings
- `05893fa` image: Plymouth theme in data/files (black, bgrt spinner), installer icon linked to Calamares (#61)
- `7e896d4` ui: move new dialog, empty-state and replace-bar styles to component CSS
- `36fbf9f` image: fix the Plymouth hook's module check, fall back to bgrt on error
- `3d5621d` image: derive the Plymouth theme from bgrt, install plymouth-themes
- `d3b2f5e` refactor: clean lint warnings, centralize fx curves, complete i18n, extract hooks, and add location column
- `82acd2b` image: Plymouth boot splash (Piloti theme based on bgrt), quiet boot, greetd with piloti-greeter instead of SDDM
- `e76ff76` image: install with Calamares, add an Install Piloti icon on the live desktop
- `41c3bd6` feat: upgrade Terminal, Texts, Images, and native state store
- `3498db1` image: always set the live user's password to "live" at boot
- `162a755` image: configure SDDM autologin at boot for the live user
- `c454101` feat: add suspend, inhibitor pause, SNI tray fixes, focus traps, and iframe a11y sync
- `87f2c27` feat: add window fullscreen and always-on-top management support
- `b4bef59` feat: add file conflict handling, folder size computation, and broken symlink support
- `6b6aa70` fix: improve file system error handling, keyboard navigation, and dialog components for desktop apps
- `904104f` image: install and set the Maldives SDDM greeter theme with its QML modules
- `b53ce7a` refactor: remove legacy storage fallback paths, settings, and gnome panels support
- `85550fa` fix: repair locale files after merging main
- `03c5b9c` image: build sid without the Debian installer (no loadlin package)
- `72a7b53` fix: sanitize inputs and arguments for flatpak, vfs, and system commands
- `a3f88cd` feat: temporary HiDPI interface scale (100/150/200%) until Domicile ships setScale
- `2984ca8` refactor: optimize performance in dock component and desktop app state management
- `f028b7d` refactor: optimize performance and caching across core files and utilities
- `6da93cf` Logs draws its own title bar; module apps show title tooltips
- `6cc4ac9` image: install ca-certificates in the chroot so Domicile's https apt repo resolves
- `c1ff15f` Login dialog text colour; hide smb shares ending in $
- `8f3fa34` Logs: title at the start, DevTools as an icon button
- `1b9a8f3` Dock: no gap after a drive is removed; Folders: network errors, gvfs in the package, Samba test script
- `5363f86` Settings: no description on the Alternating List Rows row
- `c0195ee` Logs: no appearance classes in the app (watcher count in the Verbose tooltip)
- `db707d7` Interface theme only changes the stylesheet; icons follow the icon theme; Advanced is a standard row
- `f5e0f83` piloti-session: correct the no-portals comment
- `b977fec` Logs: search, pause, verbose in the header bar; Settings: Advanced is the last row of Appearance; session: GDK_DEBUG=no-portals until Domicile publishes icon-theme
- `9a2fe6e` Papirus is a theme of its own in the icon theme list
- `84649f3` Icon theme chosen in Settings wins over the interface theme; Logs toolbar: icon buttons, Verbose switch, DevTools button
- `088f5b7` Use the shared XDG thumbnail cache for system wallpaper previews
- `1621239` MenuBar: keep one empty menu-state object so a focus change doesn't re-render for nothing
- `3882b42` docs: evaluate gnome-settings-daemon and gvfs for Piloti
- `70b979a` docs: theme support table by toolkit (THEMES.md)
- `015f962` Themes: always name the GTK and icon themes (no high-contrast fallback); Wallpapers: list GNOME and Debian system wallpapers (#44)
- `bef3f8b` Monitor header fill, Logs: search field, chip selection, API/IPC/window lines; Infos: Windows in Performance, no Displays, lazy .ini accordion (#45)
- `431e23d` Folders: XDG thumbnails (cache, on-demand generation) and a MIME-accurate Open With menu (#43)
- `cee7bee` DevTools step 6: Logs polish (#42)
- `5efa75f` DevTools: split ConsoleApp.tsx into one file per section (#41)
- `60fcf70` DevTools step 4: one State view, Apps folded into Performance (#40)
- `08b4d2d` Fix .deb build when an app module directory has subdirectories
- `e462cce` UI batch: Editor/Viewer rename, PDF viewer, icons, Folders split view button, startup flash (#37)
- `3c8fbaa` docs: update bug tracker and task list in BUGS.md
- `a01e352` Clean up BUGS.md: open items first, done work archived in piloti-docs (#36)
- `aa62cb2` Pause the animated wallpaper when the page is drawn by the CPU (#35)
- `578ea60` DevTools: remove System Backends, Installed Apps and Notifications sections
- `8173112` DevTools: remove the Events tab, Logs is the one log
- `6ec3684` Remove unused REPL code from DevTools and console-store
- `e9c685b` Add plan to simplify and unify Logs and DevTools
- `4f9f2b2` HiDPI: request displays.setScale from Domicile, note on icons
- `6205578` Add HiDPI support notes
- `7cdba32` Fix a batch of Folders, Terminal, Browser and Settings bugs
- `b897a47` Piloti Shell: saved aliases, about command, persistent history
- `7e4f588` Restore Browser tabs after a restart; Ctrl+Shift+T reopens a closed tab from app tabs too
- `6fd1916` Folders: rubber-band and type-to-find in the list view, multi-letter type-ahead, Undo snackbar
- `c81f086` Follow light/dark in GTK 3, Chromium and Qt6; set QT_QPA_PLATFORMTHEME=qt6ct (#25)

## 0.11.4 — 2026-12-02

Changes since v0.11.3.

- Logs app: a shared trace of the shell, with unwatch logging, a watched-paths tooltip and a DevTools button.
- Folders and Desktop: Templates are listed when the New menu opens.
- Folders: Computer and Network places (gvfs); path shown under the name in the info pane.
- Desktop menu bar and app drops onto folders, the desktop and the Dock.
- Startup notification begins in `launchDesktopCommand`.
- Single-window apps; New Tab menu with symbolic icons.
- Website rebuilt with Jekyll from `docs/index.md`.
- Debian live image configuration (live-build).

## 0.11.3 — 2026-12-01

Changes since v0.11.2.

### Monitor (#11)

- The System app is renamed Monitor (`piloti-monitor`).
- Two totals under the apps: Desktop (compositor, browser engine, shell, app windows and helpers) and System (the rest of the machine's use).
- A swap box under memory, hidden without swap. Memory of apps and totals is measured as PSS.
- No migration: widget places and sort order start from the defaults, and a Dock pin of the old app has to be added again.
- Piloti app windows still have no figures of their own.

### Settings (#12)

- The shell and app windows no longer run `dconf watch` processes; they hear dconf's changes on D-Bus.

### Session (#14)

- `run-session.sh` keeps its standard input under dash.

## 0.11.2 — 2026-12-01

Test release built from the `vm` branch (not yet in `main`): shell and file manager polish, a real Keyboard panel, and fixes for logging in and out.

### Keyboard panel and session fixes (#10)

- Settings ▸ Keyboard lists every layout, variant and model of the machine; input sources can be added, picked, edited, removed and tried in a test field.
- An invalid keymap in the user config is repaired at login, after a backup, instead of ending the session.
- A browser profile lock left under another host name (after renaming the computer) no longer sends every login back to the greeter.
- Log Out brings back SDDM's greeter.
- The menu bar keyboard menu shows xkb's names.

### Mac keyboard layouts (#9)

- French (Mac) and English (US, Mac) layouts, listed in the menu bar switcher and in Settings.

### Folders, Desktop and Texts (#8)

- Duplicates are numbered from `(2)`; Run on right click for executable files.
- Info pane: opened, modified and created dates, collapsible cards, tags and permissions.
- List view: columns can be reordered, shown and hidden; new Opened and Created columns.
- Texts: Save button and file name on the left, search in the header bar with highlighted matches, info pane with file details, indentation settings and statistics.

### Shell (#7)

- A quick Alt+Tab switches at once, without showing the switcher.
- Launcher: no longer closes on its first keyboard opening; opens file paths and runs commands in the Terminal.
- No Desktop menu when no window is selected; a failed launch ends its startup notification; fade out on unlock.

### Website (#6)

- The website is built from `README.md` and a template.

### Not verified at release time

- A real SDDM Log Out with `Relogin` false and true.
- The keymap repair during a real login.
- `domicile log-out` and a plain Domicile session still have the SDDM log out problem.

## 0.11.1 — 2026-11-29

Bugfixes, and the global menu and Dock brought up to real apps.

- Global menu: menus exported over D-Bus are found by unnamed connections and
  unusual paths (LibreOffice, GNOME apps, dconf Editor) and shown as the app
  exports them. Firefox, Chromium, Geany and qpdfview get menus that type their
  shortcuts. Menus that don't fit go under an overflow button; submenus open as
  submenus.
- Menu bar: Help is the command search, the app's own help and the issue link;
  the shortcuts window and the universal Print are gone. Debug mode names the
  window kind and menu source.
- Windows: the Window menu and the Dock list windows by document or folder, the
  active one checked.
- Dock: a click raises all of an app's windows; right-click shows its desktop
  actions and Unity LauncherEntry badges, progress and quicklist, and
  Information opens it in the App Store.
- Links: `appstream://<id>` opens the App Store, `apps://<id>` opens Folders'
  Applications.
- Folders: favorites are a star emblem, Applications in list view, aligned list.
- Appearance: Advanced section; GTK, Qt, icon and cursor theme lists read the
  XDG theme folders; Adwaita fixes. The session sets the Qt platform theme.
- Renamed apps (Settings, System, Images, Browser); Hello World and seven web
  apps removed; About Computer shows the build.
- Fixes: tab drag and tear-off, drag stuck after a missed release, native first
  paint, menus open without fade.
- Development: `scripts/try.sh` tries a branch, or all unmerged work
  (`--all`), on the VM and in the web demo.

### Commits

- `8c9dfb9` Menu bar: overflow button and real submenus; submenu rows keep their spacing
- `b0451cb` Folders: favorites are a star emblem, Applications in list, list aligned; Adwaita group titles on the group edge
- `5f02223` Window list, titles and Dock: checkmark, document titles, apps' own entries, app links
- `77a6898` Remove Welcome.html default file; menus open without fade, only closing fades
- `bc2a278` feat(settings): Advanced is an accordion like Security permissions; theme default reads Default
- `60aa972` try.sh: full mode (deb, then web)
- `f81dfbd` try.sh --all: merge every branch with unmerged work in a scratch worktree, then vm and web
- `e0ae10c` try.sh: one command tries the work in progress on the VM (shell and modules) and the web demo
- `4e96516` About Computer shows the build (branch, commit, time); GNOME Settings button on Appearance only; Settings naming
- `86b9a75` fix(settings): theme lists: icon themes that only inherit, Qt styles without lib prefix, GTK needs gtk.css
- `f3640ba` fix(settings): theme lists read the XDG theme folders (core/xdg/xdg-themes); add Adwaita GTK themes
- `3c1e565` docs: try.sh deb needs a terminal for sudo; how to finish the install
- `d076687` fix(deb): build-deb Recommends qt5ct and qt6ct like debian/control
- `b1dac00` feat(settings): Advanced section in Appearance; Qt platform theme set by the session
- `c0b0dcc` Global menu: show discovered menus as exported; trim the shell's own entries
- `b457c2a` Global menu: find unnamed and unusual D-Bus exports; shortcut menus for apps without any
- `297f017` All VM scripts read their paths from scripts/try.conf
- `f843e99` try.sh settings in scripts/try.conf (+ ignored try.local.conf)
- `cf44efa` README: Images
- `e1b5dfc` Rename apps (Settings, System, Images, Browser), drop Hello World and 7 web apps, Reload desktop, pinned web apps open in the Browser
- `205cd02` Fix drag stuck when its release was missed before any move
- `df4bd98` Torn window keeps its size while carried
- `e851029` Torn window opaque; dragged tab keeps its bottom line and left hairline
- `5ea045d` Torn tab: window appears at once, no lift or settle animation
- `b12f31f` Dock a single-tab window by carrying it onto another window's tab bar
- `19c358e` Fade in from transparent and out to transparent; no hard-coded page colour
- `7f9b0a3` Tab bar always shown (constant ALWAYS_SHOW_TAB_BAR); a lone tab moves the window
- `d6aea43` Tab bar: tabs slide sideways only, vertical pull past the threshold detaches
- `63e5bb9` try.sh: reinstall when the cloned node_modules do not match the lock file
- `f9c75c4` Native first paint: html and body transparent from the first statement
- `3d3c484` Packaging: AppStream metadata and description from package.json

## 0.11.0 — 2026-11-29

The architecture release: heavy apps run as separate app modules, with a demo
iframe each, and apps reach the shell through one small contract.

- App modules: System Monitor, Terminal, Folders and App Store can run as their
  own processes (System Monitor, Terminal and App Store separately by default
  on Linux; Folders stays in the shell). Each has an iframe entry in the demo.
- Module windows: Window Controls Overlay (`navigator.windowControlsOverlay`,
  `--titlebar-area-*`), steady window buttons, titlebar buttons that also drag
  the window, drops from and to module windows, and the shell owns drags that
  cross them.
- App contract: modules and iframes call the shell through a checked allowlist
  (`piloti.apps`, `openUrl`, `notify`, window focus and close), with an API
  version. The shell API is flat: `piloti.apps.list()`, `piloti.desktop.windows`
  with a `kind` (shell, module, web, native). See `docs/MODULE-PROTOCOL.md` and
  `docs/API.md` (module calls are slow for now, noted there).
- Windows: views are rendered once and shown in their window; browser tabs are
  layout trees; one default minimum size.
- Browser: address bar shared with Folders, suggestions, history, bookmarks,
  site permissions and dialogs, Back and Forward lists, new tab look.
- On-screen keyboard drawn by the shell; piloti-fx effects grouped.
- Settings stays in the shell; its panes load on demand and its changes ignore
  the echo of their own write.
- Known: Alt/Super+drag does not move app module windows yet (needs a binding
  in Domicile's compositor).

### Commits

- `aca3f9c` Folders in its own process: leave room to drag the window, and let a tall region drag only by its top
- `7174b18` App Store runs on its own by default on Linux
- `43eeba8` Settings: changes read the current state and run their effects once, ignore the echo of their own write; share module state sends; public window kind in one place
- `5e3cb11` API.md: note that module calls are slow, and how to fix it
- `23eaf13` Remove the shell state channel and the Settings host: no consumer
- `3c75f4e` Check contract arguments, add an API version, close and focus windows through the contract
- `d63c2ec` Window kind: isolated demo windows are modules, Wayland clients native
- `2b3e16a` Launch apps from modules and iframes through the app contract
- `0245efb` Rename window kind linux to native
- `2047929` Flatten the shell API: piloti.apps (with list), openUrl, notify; windows get a kind
- `e23735f` Add contract calls from app modules and iframes to the shell, with an allowlist
- `8278896` Add a shell-to-module state channel (notifications, plugins) and document the module protocol
- `1c72e16` Settings: each pane loads on demand; App Store host tests; docs
- `ba85fc6` Settings: panes read the shell through a SettingsHost
- `d09a2eb` Terminal module learns $HOME before loading; Piloti Script template in /etc/skel
- `f57d69c` Module titlebar buttons drag the window, Texts bottom room, only the trash icon may overflow
- `0cee392` App Store: one info pane, using the shared InfoPane
- `c4d0c11` Piloti shell: run .psh without eval, run executables from Folders, chmod/focus/close
- `3761fa8` App Store as an app module with an iframe entry (AppStoreHost)
- `4ee05e2` Launcher: the list never runs past the screen, so its resize grip stays reachable
- `fce2926` Animated icons may draw past their canvas (the full bin's lid was cropped)
- `7d72bef` App Store: lists show pages of 60 rows, data moved to store-data.tsx
- `849ac6c` Windows: one default minimum size, 360x260, for shell, module and web windows
- `5c54912` Browser: the Back and Forward lists in the web demo too
- `db4982a` Browser: a press on Back or Forward that drags the window no longer opens their list
- `ff03474` Browser toolbar: buttons share the header button's look (pressed and open states)
- `3fc8df5` Menu bar: app modules get their whole menus back (View for Folders)
- `a52c031` Toolbars: one control height for every header bar, search in the address bar's place
- `8cd534e` Toolbars: one address bar for Browser and Folders, steady window buttons
- `739c738` Redesign the look of browser tabs (#1)
- `0012c44` A click raises a window again, and dropped icons stay hidden
- `700c979` Module windows: a click in the page raises them; drops land at the release
- `99ae37d` UX polish: shared fade and scale FX, animation speed, info pane, focus and dialogs
- `7646256` Module windows take drops, and never swallow a shell drag
- `c5d38fa` Menus take the keyboard from the app while open
- `f8f3617` Drags across a module window: the shell owns them, as a compositor does
- `e6599fd` Folders module: the shell takes over a drag that leaves the window
- `516a627` Folders module: drag items out of its window
- `5bc5d88` DevTools: show how each window runs (shell, iframe, app module, web, Wayland, X11)
- `336e263` App modules: a stylesheet with only the Tailwind classes they use
- `d930f4b` Slimmer app modules: languages and Lottie on demand, no shell contexts
- `f1e1146` fix(dnd): Escape or a missed release ends any drag
- `b35b352` fix(windows): an app module sizes its window only when alone in it
- `41628ae` Folders module: usePiloti() accepts the module's own Domicile
- `6cdd4b8` Folders as an app module (and a demo iframe), still in the shell by default
- `9a1bc54` docs(agents): VM DevTools over a plain WebSocket, not Playwright
- `28d7a8a` docs(agents): one VM checking section, modules need deb
- `16118c2` docs(agents): how to reach and check the running shell on the VM
- `87ac7db` docs(agents): scripted checks on the Linux VM
- `76d230d` fix(windows): an app module alone in its window is a tab view too
- `8317a37` feat(windows): views rendered once, shown in their window
- `9198b08` chore(apps): remove the "hello" test app module
- `f14517b` feat(apps): the Terminal runs separately by default on Linux
- `49126c0` fix(windows): a module tab that can't start opens the app in the shell
- `4811e9f` refactor(windows): one placement record per frame
- `52c0588` refactor(windows): browser tabs as layout trees
- `3ad4c97` feat(address): inline completion in the address bar, as in the Launcher
- `11a1e1c` fix(osk): even spacing between rows, keys on one grid
- `ceb3f12` feat(windows): layout model for tabs and splits of any window
- `971bca0` feat(osk, fx): the keyboard panel and piloti-fx, with the files the previous commit missed
- `543671b` feat(osk): on-screen keyboard drawn by the shell; group effects in piloti-fx (ui/fx)
- `2f0a42a` feat(apps): the Terminal runs separately in the demo too, in its iframe
- `fc5c372` feat(apps): the Terminal can run separately, as an app module
- `04a134d` feat(address): one address bar for the Web Browser, Folders and the Launcher
- `d53ea70` feat(apps): System Monitor runs separately by default on Linux
- `f43ee2f` feat(apps): Window Controls Overlay for app modules: navigator.windowControlsOverlay, --titlebar-area-*, drag regions sent to the shell
- `6bea1ea` feat(browser): the tab bar is the window's titlebar; each tab keeps its own header
- `13d8a79` fix(scripts): vm-try.sh uses its own clone on the VM's disk, refuses shared folders, shows progress
- `97ea008` feat(apps): ShellHost for the desktop's windows; System Monitor runs separately
- `7142e7d` fix(scripts): vm-try.sh fetches the branch into a named ref, not FETCH_HEAD
- `186ab4b` feat(browser): app modules open and live as tabs of a Web Browser window
- `d0567ef` fix(scripts): vm-try.sh fetches from GitHub, not the VM clone's origin
- `5842e1b` feat(scripts): try.sh tries a branch in the web demo or on the VM; scripts/README.md
- `660d48f` feat(browser): drop a carried tab on another window's tabs to move it there
- `54617df` fix(plugins): move the showcase plugin to the new API
- `80150bf` feat(browser): Back and Forward list their pages on right-click or long press
- `b0ab784` feat(browser): site panel behind the lock: permissions (ask/allow/block), camera and microphone choice, reset
- `41b043c` feat(browser): site permission requests, page dialogs, richer tab menu
- `a2a7a00` fix(browser): a dragged tab keeps its size; feedback when pulling and tearing it off
- `6522f96` feat(browser): address suggestions, history, bookmarks menu, page context menu
- `fd63544` feat(browser): downloads on the desktop; demo Back/Forward follow links
- `9c183da` fix(browser): tabs stay in the bar; pulling one off makes a window that follows the pointer
- `49f6e79` feat(browser): forward, reload/stop, zoom, find in page, shortcuts

## 0.10.17 — 2026-11-28

- Overview: a dragged window follows the pointer, instead of only its icon.
- Internal: the rules for opening apps, workspaces, tiling, moving and resizing
  windows are out of React, in `core/windows/`, and tested. `core/` no longer
  uses React at all.

### Commits

- `db4cf49` refactor(windows): move and resize rules in core/, with tests
- `33b5c7a` refactor(windows): maximize and tile rules in core/, with tests
- `9772ddf` fix(overview): the window follows the pointer when dragged, not only its icon
- `401636c` refactor(windows): one way to change a window; workspace rules in core/
- `8f2b9d1` refactor(windows): decide launches and new windows in core/, with tests
- `9e13b36` refactor: no React in core/, and a test for it

## 0.10.16 — 2026-11-28

- Image Viewer and Selfies can run as separate apps, like Texts and Calculator.
  Separate apps follow the desktop's theme, fonts and language (dconf
  included) and can send notifications.
- Texts and Image Viewer now run separately by default; choose otherwise in
  Devtools ▸ Apps or View ▸ Open New Windows Separately.
- Devtools has a new Apps tab: which apps run separately, with their start time
  and memory, and GNOME Calculator to compare.
- Settings ▸ Advanced moved to Devtools ▸ Advanced.
- Fixed: separate app windows are started again on login.

### Commits

- `a0f963f` feat(devtools): run apps separately from Devtools, with their cost
- `dcaeecb` feat(apps): one runtime for app modules; Image Viewer and Selfies run separately

## 0.10.15 — 2026-11-28

- Window switcher (Alt+Tab) is faster: kept ready, without transitions or ring.
- Launcher: no jump when it opens; the search text can be selected, and the
  header still drags.
- Internal: the sources are now in three layers, `core/` (plain TypeScript),
  `platform/` (adapters) and `ui/` (React). `core/` imports nothing above it.

### Commits

- `5abd79a` fix(launcher): keep input cursor and preserve selection during drag
- `18ace37` refactor: core/ imports nothing from platform/ or ui/
- `8bc7d91` fix(launcher): restore header drag over input with default cursor
- `f955ac1` refactor!: src/ in three layers: core, platform, ui
- `3bb35ec` fix(launcher): prevent opening jump and allow selecting search text
- `d50967f` perf(alttab): keep switcher mounted and remove transitions/ring

## 0.10.14 — 2026-11-28

**For plugin and script authors: the API changed, without aliases.** `piloti` is
now the same object everywhere, with `desktop`, `settings` and `plugins`; see
`docs/API.md`. `piloti.desktop.launchApp` is `desktop.apps.launch`, window calls
are under `desktop.windows`, `settings.get()` and `update()` are gone, and a
plugin's `ctx.windows`, `ctx.apps` and `ctx.notifications` moved to
`ctx.piloti.desktop` and `ctx.notify`.

- Calculator can run as a separate app, like Texts (View ▸ Open New Windows
  Separately). Separate apps now get menu bar actions and checkmarks, and
  follow the desktop theme and their settings.
- Removable drives and CDs in Folders and the Dock: mount on click, eject.
- Settings: a Remote DevTools switch, an Inspect button, Restart Piloti in the
  header and collapsible startup services.
- Faster startup: apps load when first opened, and plugins reload only when
  something changed.
- Fixed: power profile changes made outside Piloti were not shown.
- Fixed: the drive list refreshed on every system property change.
- Fixed: apps that run in a terminal started two terminals.
- Fixed: Calculator's menu bar items did nothing.
- Internal: window manager split into modules, plain backends under `lib/apps/`.

### Commits

- `c46274b` docs: one backlog, and the plain backend rule
- `320b1ee` feat(apps): plain apps backend, and Texts and Calculator as app modules
- `fdee9a9` feat(api)!: one piloti with desktop, settings and plugins
- `7c2060a` fix(system): read the signal from what a D-Bus match hears
- `a2937a8` feat(settings): add Inspect button, Restart Piloti header button, and collapsible Startup services
- `71c33e2` refactor(windows): split the window manager and context, fix hook dependencies
- `0d56f54` perf(demo): fetch system files and the login screen when first needed
- `053228f` feat(settings): add Remote DevTools toggle for session launcher
- `f8f46ab` chore(windows): load built-in apps eagerly and format WindowManager
- `51201b9` perf(plugins): resync only on real changes, discover in parallel, never overlap
- `c553b7d` perf: faster startup, and apps loaded on demand
- `c2a85d9` refactor: engine boundary cleanup, and removable drives with UDisks2

## 0.10.13 — 2026-11-27

- Piloti demo: Elements, Colors and Icons panes, with code beside each sample.
- Folders: new toolbar; a folder opened on its own keeps its view, sort and
  zoom; the info pane is remembered.
- Menu bar: keyboard menu; Control Center and Launcher aligned like the Piloti
  menu; orange battery in power saver mode.
- Notifications: same width and place as in the Control Panel, new silent and
  urgent looks, tooltips above panels.
- Piloti theme: softer accent, better menu and sidebar spacing.
- Text Editor is now Texts and Camera is Selfies. Settings, pins and default
  apps saved under the old names are still read.
- Apps without their own symbolic icon use the theme's generic one in the
  window menu button.
- Volume and brightness sliders are no longer empty at desktop start.
- Focus follows a workspace switch: an empty workspace no longer names the
  app of another.
- Texts says when the open file was trashed or deleted.
- Settings ▸ Advanced can show each portal dialog; the Piloti demo has a
  Dialogs pane.
- Missing French and Spanish translations added.
- Internal: smaller engine boundary, ports for hardware and media.

### Commits

- `6208c0d` chore: name the shell module for Domicile in package.json
- `5195314` test(e2e): split the desktop spec by area
- `b4391c3` feat: Dialogs pane in the demo and portal tests in Settings
- `017bb72` fix: capsule sliders show their value before they are measured
- `29b6a38` fix(texts): say when the open file was trashed or deleted
- `e090ffe` fix: focus follows a workspace switch
- `0780031` fix(i18n): translate the missing fr and es strings, and test coverage
- `43ecff7` docs: add CHANGELOG.md and update the release notes in AGENTS.md
- `212c8ff` refactor: move the demo's file code out of fs-bridge
- `bc233b2` refactor: route Terminal, Flatpak and app lists through engine
- `cb50233` refactor: rename Text Editor to Texts and Camera to Selfies
- `99f4d13` fix(piloti): softer accent; menu and sidebar spacing and alignment
- `e40b0f5` refactor: move pure code out of engine-native
- `9372ab1` refactor: reach hardware and media through hardware()
- `214fd44` feat: demo, Folders, Control Panel and notification rework
- `f650fd8` refactor: take most views off web-vfs
- `ff61a64` refactor: group apps and shell by feature at the top of src
- `89bf152` fix(linux) : security policy script-src 'self' crashes plugins
- `0b9a4f7` fix: badges follow renames and moves on Linux
- `e423805` revert: drop the Lucide-converted app symbolic icons

## 0.10.12 — 2026-11-27

- Text Editor never saves over another file: a new document takes an
  unused name, and a file changed on disk asks to Overwrite, Reload or
  Cancel. Closing an unsaved new document asks.
- The editor and Image Viewer follow renames and moves, of a parent folder
  too. Opening an open file focuses its window. This also works with the
  editor as a separate process.
- Folders' list view is a tree with a Modified column and drag and drop.
  Apps dropped on the Dock are pinned.
- Settings gains System and Extensions panes. Switching workspaces slides
  the windows in. Adwaita Sans is the UI font.
- Admin apps such as Synaptic open: Piloti starts a polkit agent and lets
  root use its Xwayland display.
- Agents asking to drive the desktop get a permission dialog, for the whole
  desktop or checked windows; the menu bar shows the agent and a stop
  button.
- Files and desktop launchers opened with installed apps give startup
  feedback and honour Terminal=true.
- Fixes for the Dock Trash, Text Editor's Dock icon, window buttons and
  focus rings.
- Faster start: desktop icons show before thumbnails, and icon caches are
  only rewritten when icons change.

### Commits

- `6a7765b` Release v0.10.12
- `9ea64c1` fix: Text Editor as a separate process keeps and follows its file
- `ad377ee` feat: permission dialog for agents driving the desktop
- `cc54376` fix: ask before saving over a file changed on disk
- `ae66a68` fix: open documents follow moves; never save over another file
- `c412ea2` doc: update
- `6be5939` revert: drop session icons from the Login Screen
- `e360e07` perf: rebuild the icon index only when icon folders change
- `4d191e5` perf: don't rewrite unchanged icon caches at each start
- `345e3a6` perf: desktop icons show before thumbnails and emblems
- `ed8d010` feat: session icons on the Login Screen, Piloti symbol in the theme selectors
- `63ddf65` fix: launch feedback for Open With, admin prompts and root apps
- `9a9a192` fix: Dock Trash path, app module windows, 16px tree triangles
- `874b716` feat: System and Extensions panes, workspace transition, soft accent, fonts and icons
- `16ab05f` feat: Folders list view is a tree; dropped apps pin to the Dock

## 0.10.11 — 2026-11-27

- Folders on Linux: image thumbnails, file sizes, a working location bar
  and info pane, the localized Templates folder, Recents with sizes that
  refreshes live, and saving through a dangling link keeps the link.
- Outside drops are written to disk, on the desktop too, and can be undone.
- Focus stays in the window after using a context menu.
- Desktop settings live in dconf (GSettings), linked to GNOME's keys.
- Piloti Shell: file commands, programs, completion and scripts; on Linux,
  JavaScript is limited to expressions (the shell forbids eval).
- Themed symbolic icons everywhere, one folder renderer, drive icons;
  Wi-Fi and speaker icons follow signal and level.
- Cupertino theme refinements; type follows the font settings.
- libarchive-tools is now a dependency; Domicile SDK 3.
- Compress and Extract are hidden without bsdtar; an archive holding one
  file or folder extracts to it, with no extra folder.
- Names that are taken are numbered "name (1)", "name (2)".
- Internal: one boundary for system commands, backends split by concern,
  ESLint.

### Commits

- `63a3dad` fix: archives without bsdtar, lone entries, numbered names
- `2424e66` Release v0.10.11
- `56c8fdb` doc: agent instructions in AGENTS.md only; architecture details in ARCHITECTURE.md
- `85a7ab9` refactor: split SystemBackendsContext
- `eab9a2e` chore: ESLint with the React hooks rules (npm run lint)
- `4316f0f` fix: drops, renames, Calculator keys and loading folders
- `3550649` feat: theme and icons pass: symbolic icons everywhere, one folder renderer, colour tokens, no app gradient, drive icons, translatable plugin entries
- `f42eba5` feat: Wi-Fi icon follows signal strength, speaker icon follows sound level
- `becefdd` fix: demo symbolic icons are Adwaita's and Papirus's own files; window menu falls back to application-x-executable
- `0837c7f` feat: \<SymbolicIcon\> draws the icon theme's symbolic icons; menubar, control panel, window bars and Settings sidebar use it
- `a63b717` fix: bugs found on the VM
- `5a798e2` fix: window menu icon in collapsed and unfocused windows; Apps permissions without descriptions
- `960605e` fix: Folders on Linux; refactor: system commands behind engine/
- `16161c3` feat: type roles follow font settings; button, switch and settings polish
- `f2fc403` doc: api update
- `249fba5` feat: loop checks in Piloti Shell; demo /proc for top and System Monitor
- `bc880c3` feat: Piloti Shell scripts as one program; six-column tables, ls -l table, shorter prompt
- `c617605` fix: stat of shipped files and folders never answered in the demo
- `8951335` feat: Piloti Shell commands, programs and completion; piloti theme
- `f1f9ae9` feat: link desktop settings to GNOME keys (gsettings-links.ini)
- `8d4e45d` feat: desktop settings in dconf (GSettings) on Linux; SDK 3
- `95858a1` feat: Cupertino checkbox, popup button and tooltip
- `e9b7717` refactor: fewer type, radius and surface tokens
- `21bd01e` refactor: three button sizes, named as CupertinoUI does
- `0df3a07` fix: demo icons; three control heights, 16px icon steps, dock 24-96px
- `f4e6916` feat: Cupertino traffic lights and capsule search field
- `45abaeb` feat: Elements demo with React/HTML tabs; Cupertino tabs and sidebar blur

## 0.10.10 — 2026-11-26

- Files: one API (piloti.vfs) on both engines, the disk as the only copy;
  views share one cache and one watch per folder, and the shell's own
  file operations show at once. Changes made by other programs appear
  live in Folders and on the desktop.
- Settings: schema + key, one file per owner (settings.ini for the
  desktop, apps/<app>.ini for an app); settings.ini edits apply live;
  window.piloti.settings get/set/reset/watch.
- Fewer re-renders: components subscribe to the settings they read.
- Cupertino interface theme; buttons, switches, menus, sidebar and window
  frame styled with plain CSS and ui tokens.
- Folders and desktop share one icon view (View > As Desktop); Open With
  submenu; Select All, Move to Trash and Eject in the File menu.
- Keyboard settings pane, System Monitor, Text Editor in its own process
  (optional), Compress and Extract Here.
- piloti CLI commands work with Domicile 1.3.
- Fixes: undo after opening a file or a numbered move; Trash restore in
  the demo could move the home folder; missing application folders no
  longer use inotify instances.

### Commits

- `43177b4` Release v0.10.10
- `e582f41` fix: piloti CLI commands on Domicile 1.3; reorganise the docs
- `2048b97` refactor: menus and segmented control in plain CSS; HTML samples in the demo
- `1527b57` refactor: components ask for the settings they read
- `2aaeb2f` refactor: sidebar and grouped form in plain CSS; fix Cupertino menus
- `23f5b91` feat: views read files through shared VFS queries
- `e2979d4` feat: Cupertino interface theme
- `37c5c6c` refactor: window frame styled by plain CSS
- `2298d8c` refactor: use the ui prefix for theme tokens, classes and utilities
- `06c7376` refactor: switch, checkbox and input styled by plain CSS
- `a7ba21e` refactor: button styled by plain CSS, and a theme token test
- `6f694ba` refactor: rename adw tokens and classes to shell
- `ac6829a` feat: typed settings layer and a shared query cache
- `a5d0059` feat: show the app's symbolic icon on the window menu button
- `31c1470` fix: undo after opening a file or after a numbered move
- `b37b3ec` refactor: stop importing web-vfs where core modules do, and hold the line
- `834da88` feat: file operations go through piloti.vfs, no write-through mirror
- `893c743` feat: Text Editor and viewers use piloti.vfs
- `cb67de8` feat: add piloti.vfs and move config files to a watched state store
- `261570b` fix: apply settings.ini edits live on Linux
- `47ebdc3` feat: Keyboard settings pane, monitor settings file, About Computer and dock badge fixes
- `9a43e74` feat: Open With submenu, window menu opposite the controls, fitted System Monitor with quit
- `46e62a3` fix: keep focus on the icon after rename; sidebar row selected only for the folder itself
- `06b66e3` fix: control panel shadow clipping; notification More/Clear on top; no counts in file context menu
- `ab92cd8` doc: updates
- `735410f` standalone calculator crash
- `6d40557` app: piloti hello world
- `78db2dd` fix: sidebar blur and About header; add Select All, and Move to Trash / Eject in Folders' File menu
- `d327d22` feat: one folder icon view for the desktop and Folders, with View \> As Desktop
- `21ee7cd` feat: texteditor can be run inShell or out of process.
- `4cad6a7` feat: wire SystemMonitor
- `c9b8d6a` ci: scripts/vm-update.sh
- `f7931bf` Fix the website deploy: keep empty demo folders in git, restore /etc/issue, deploy from main only
- `b400ca8` Add the piloti global extending Domicile; rename domicile to piloti
- `f7ac57e` Absent Wi-Fi/Bluetooth hardware shows as absent
- `9b7fea0` Release number in builds; fix three Linux bugs; Flathub list as a file
- `2c0a888` Built-in apps described in their .desktop files (X-Piloti-\* keys), read at start; apps listed once
- `9be0e26` Reach files outside the engines only through engine/host-files, checked by a test
- `ed22ad2` Web demo and landing page read data/files over HTTP from \_\_fs/ (copied on build:web); drop the JSON pack
- `7e3f506` Web demo reads data/files from one generated pack; drop the generated TS and fetch fallbacks
- `2432293` scripts/vm-build.sh: build the .deb inside the Linux VM from its own copy
- `9f0329d` Shell log in ~/.local/state/piloti, emptied at start; window menu dot; drop a duplicated startup command and log read-back
- `62fe30e` Debug mode (show the desktop as it loads) and startup profiling: app launch logs and a report of steps, host calls and stalls
- `0c820a8` Drag windows while a menu is open; sidebar and window chrome polish
- `6ffc2fc` Linux shell and greeter start dark from their first line
- `05b0d77` Compress and Extract Here on the Linux desktop (bsdtar), undoable in both engines
- `149dfe4` Mobile demo: meta tags, no double-tap zoom, shell fits the visible viewport; no sidebar collapse animation
- `d5b2ce3` Menubar Launcher button uses the layout-grid icon
- `0ffe7ab` Web search: address bar searches when the text is not an address, Launcher search and new tabs use DuckDuckGo Lite (web demo: Wikipedia)
- `9aed679` Shared header search and info pane, Permissions pane, per-app About windows, Restart Piloti Desktop
- `e7710f8` Favicon: Piloti symbol fills 14x14 of 16px with a 1px margin
- `94b4d4c` Displays header like Wallpaper (laptop + demo external monitor, name and resolution); favicon tile is a muted accent at 25% opacity
- `32e5f64` Sortable list view for Folders and System Monitor, icon size scale, About window header, website update
- `93b92ab` System Monitor app (first version), Piloti Devtools, new Piloti Demo icon
- `47284de` Docs: project management (TODO with checkboxes, roadmap, issues) lives in local \_docs/; reference docs reorganized in docs/ (ARCHITECTURE rewritten, API removed, native, GNOME reuse, app modules, web apps moved in)

## 0.10.9 — 2026-11-24

- Terminal (xterm.js): bash on a real PTY or the piloti-shell, chosen in
  the header bar; piloti-terminal is its desktop file and command.
- Web Browser: tabs as grouped windows; reorder by dragging (horizontal,
  same feel as the Dock), pull a tab out to detach it, pin tabs, reopen the
  last closed tab (Ctrl+Shift+T).
- Wi-Fi asks for the password of secured networks without a saved profile.
- Power profile and media players (MPRIS) follow D-Bus signals.
- Faster Launcher and window switching: the VFS cache is never serialized
  on native, the Launcher opens at once, windows no longer force a layout
  on every render.
- Menus close when a check or radio item is picked; fr/us keyboard
  switcher; Desktop Console without the JS REPL.
- Under the hood: engine split (web and native), capabilities,
  FileService/FileStore for every file operation.

### Commits

- `9aeb7f6` Release v0.10.9
- `1924bb8` Browser tabs: pin tab, reopen closed tab (Ctrl+Shift+T), tab context menu; other pending shell changes
- `1d6b007` Web demo favicon follows the desktop: window color background, accent house, updated live
- `16157e3` TODO: small improvement ideas, checked against the code
- `d8860db` Power profiles and MPRIS over D-Bus: live signals instead of powerprofilesctl/playerctl polling
- `f6567ca` Text Editor module host: unit tests for save, preload, Desktop folder, prefs
- `35751ec` TODO: drop the Launcher list check
- `9103910` TODO: refresh refactoring status
- `5b9b33e` fs-bridge no longer shells out: metadata read/write goes through FileService and the native FileStore
- `28663bb` App Store slider: list radius, two-line description room, bolder app name
- `ad5ad53` One menu system, Launcher A-Z, Browser in the dock, App Store slider, Piloti control panel and dock geometry
- `1288b18` TODO: capabilities status
- `cf0cf76` Mark remaining isBrowserRuntime uses with FIXME : Capabilities
- `99b2cf2` Capabilities: Folders and the spatial desktop ask for realFilesystem
- `e02cd94` TODO: capability migration progress
- `030a778` Capabilities: Desktop, Settings panes, keyboard switcher, Alt+Tab, Console and file context menu
- `503cd6d` Capabilities: Camera, Login screen, portal dialogs and Security settings
- `179bddd` Agent guide: browser tab strip, reorder and detach
- `fd64323` Capabilities: useCapabilities hook; Launcher, Displays settings and icon grid use it instead of isBrowserRuntime
- `fa5d17b` Dark Mode per App plugin, new dock and wallpaper defaults, Piloti menu and list styling
- `25c210e` Browser tabs: reorder with the Dock's sortable behaviour (horizontal only) and detach by pulling a tab out of the bar
- `7dd0b89` Perf: Window no longer forces a layout after every render; it measures its frame only when zoom flips
- `f6978b2` About window uses the vibrant material; Overview close buttons follow the button layout; PiP windows get the hover close button; New Tab split button (placeholder app list)
- `4bcacac` Wi-Fi: ask for the password of secured networks without a saved profile
- `2a59eb0` Terminal: remove the old terminal; rename to Terminal with piloti-terminal desktop file, command and bin
- `82a3219` Agent guide: one worktree per session; browser tabs in the code map; TODO focus on stabilization
- `29125fa` Web Browser: tabs as grouped web view windows, bookmarks, piloti-browser launcher and .desktop entry
- `7ffa41e` Engine capabilities instead of isBrowserRuntime in open-path, Text Editor host and system backends
- `c661408` Track remaining work in 'TODO - Code.md'
- `dd8722b` TODO.md: remaining refactoring and pending features
- `53d2a91` Launcher opens its panel at once and fills the list on the next frame (shows Loading… meanwhile)
- `523c721` Launcher no longer refreshes apps or icons when opened; the .desktop directory watchers keep them current
- `68e0108` Perf: native never serializes the VFS entry cache; opening the Launcher no longer rebuilds the icon index
- `826b754` Web Browser uses our web view windows; PiP restore follows the click setting; floating windows snap within 28 px; Piloti buttons without hover or colour transitions; heart emblem no longer covers others; Calculator resizes back to basic; docs/AGENT-GUIDE.md
- `729b8be` Menus: checkbox and radio items close the popup on click; terminal header clicks do not steal focus
- `e45f204` Desktop Console: drop the JS REPL tab (piloti-shell replaces it; run() and apps() moved there); terminal keeps keyboard focus while its window is focused
- `fd843f0` Terminal menu sorted a-z, piloti-shell included
- `1469d4a` Terminal menu: names without paths; the web demo lists bash disabled
- `1aa8696` Terminal: the shell menu is the title in a single header bar (GNOME-style); no second bar
- `73ec463` Terminal shell list: one entry per real program, sorted a-z, bash shown disabled when missing
- `2ff2a84` Aligned titles in both themes; Finder-like icon grid
- `b9f0f7b` Default Piloti session config: fr and us keymaps (the menubar switcher lists them)
- `99ad6e5` fs-bridge and the XDG file helpers ask the engine (realFilesystem capability) instead of taking an isBrowserRuntime flag
- `eda17dd` Terminal: shell picker menu in the header bar (piloti-shell + /etc/shells); no stale exit message when switching
- `f5a889a` Theme tokens for type, radius and heights; Piloti-free hover fills; Piloti demo app
- `ebef02d` Terminal on xterm.js with a bash / piloti-shell switch: bash on a real PTY (Linux), piloti-shell a JS REPL over the desktop
- `2690ed1` CLAUDE.md: engine, ports and VM dev loop
- `8442390` Engine split: each entry point picks its engine (Engine + capabilities); native bundle drops the web engine and the demo tree; demo seed is injected by piloti-web

## 0.10.8 — 2026-11-24

- Battery, brightness, Wi-Fi, volume and Bluetooth use Domicile's
  system-battery, system-backlight, system-network, system-audio and
  system-bluetooth libraries (UPower, logind, NetworkManager/iwd, BlueZ,
  PulseAudio/PipeWire) and follow changes made elsewhere, e.g. GNOME
  Settings. Bluetooth lists paired devices in the Control Center.
- Folders: sidebar bookmarks shared with Nautilus; favorites and emblems
  stored as gio metadata::emblems; Open With also for folders; XDG
  folder names (Bureau, Images...) used everywhere.
- Desktop Shell runs a real shell over the real disk on Linux.
- Native: state files read back from $HOME at boot; no browser storage.
- Rename, move, copy and trash reach the disk even for files the cache
  has not listed.

### Commits

- `c129b03` Release 0.10.8
- `367eb8f` Bluetooth through Domicile's system-bluetooth: live power state and paired devices in the Control Center, connect/disconnect
- `61d0a7d` Audio through Domicile's system-audio (live volume, mute and output devices); wpctl/pactl parsing removed
- `e00f6c1` Folder animations shared by desktop and Folders; Sort Manually
- `5ae33ce` Console Events: VFS Diff button stays on one line and ellipsizes
- `8ef0db5` Wi-Fi through Domicile's system-network (NetworkManager or iwd over D-Bus) with live updates; nmcli parsing removed
- `be9ffda` Favorite hearts: direct toggle on icons and list rows
- `a7e4002` Battery and brightness use Domicile's system-battery (UPower) and system-backlight (logind) and follow system changes
- `d9781cd` Emblems and favorites stored as gio metadata::emblems on native (shared with other file managers); listings and the Favorites view read them back
- `efc53b8` Folders: Nautilus-style view split button sharing the menu bar View menu
- `10054c7` Files: compact bottom bar with item count and zoom slider; neutral small slider
- `7a40803` Native: favorites and emblems persist on disk again; Favorites view stats the real files; Home no longer selects with Downloads
- `7aa811d` Folders: sidebar bookmarks shared with Nautilus (~/.config/gtk-3.0/bookmarks), Add/Remove from Bookmarks on folders
- `315a691` Open With also for folders: drop the directory gate
- `c839a4e` Open With also for folders (offers Nautilus)
- `fc37869` Launcher: Ctrl+A selects all, Alt+Space toggles from the field, dock tile toggles
- `5e380ef` FileService: rename, move, copy, trash, restore, remove and empty trash go through the FileStore (native renames no longer depend on the cache)
- `4d759b2` Terminal completion and Camera capture naming list the real directory first on Linux
- `6e1d777` Desktop Shell: real shell over the real disk on Linux (builtins stay for desktop commands)
- `e6c51c4` Shared drag feedback and pointer-drag helper

## 0.10.7 — 2026-11-24

- Native: Files sidebar and Camera use the real XDG folders (Bureau,
  Images...) instead of hardcoded English names.
- Native VFS is a memory cache of the disk: no localStorage/IndexedDB, no
  demo tree; Piloti state files are read back from $HOME at boot.
- The Piloti session uses ~/.config/piloti/domicile.json, so the plain
  Domicile session starts Domicile's default shell.
- Text Editor as a Domicile app module (CSD); real $HOME as VFS root.
- FileStore port and core FileService; engine/ports refactor under way.

### Commits

- `4562a12` Release 0.10.7
- `9fbaf2b` Fix drop jumps, single desktop menu, one popup surface at a time
- `7487965` Native: real XDG folders in Files and Camera, memory-only VFS cache hydrated from disk
- `1242e2e` Picture in Picture plugin and floating windows
- `17daa7f` FileStore port + core FileService (list/read/write/create) with native adapter; fs-bridge delegates to it
- `3cb05ab` Icon theme: accent markers declared by the theme, cleaner lookup
- `09eec56` App module spike: read the Settings portal over D-Bus
- `0cf4c47` VFS: clipboard and media/type helpers move to core (engine-neutral)
- `ccfa404` VFS: path model in core/vfs-paths, demo seed and defaults top-up in engine-web/vfs-seed
- `28a2773` VFS sync port: change propagation, cross-window broadcast and flush hooks behind VfsSync
- `9f3306a` VFS persistence port: localStorage/IndexedDB behind VfsPersistence, injectable (memory adapter + test)
- `c89610a` VFS root is the real $HOME on native (VFS\_HOME), resolved before the desktop loads
- `d947ac3` App module: real Desktop dir for new files, controls on both sides, header insets
- `4314621` Text Editor app module: Domicile host, entry, CSD frame with shell drag strip and controls
- `7584f4b` Text Editor: talk to its host through a TextEditorHost port (in-shell host, no behaviour change)
- `db59738` App module windows: live page title, ready state; drop unsupported --id
- `63717d3` Frame Domicile app module windows with the standard titlebar (no address bar)
- `3a189b0` App module spike: fix probes, record VM results in doc

## 0.10.6 — 2026-11-23

- Camera app (piloti-camera): Photo / Cam / Mic with a red record button,
  saves to Desktop with metadata in the file name; screen captures use the
  same naming. Menubar dot: red when a camera is live, orange for mic only.
  Sound recorder removed from the menubar and control panel.
- Dock and desktop reordering rebuilt on dnd-kit: icons slide aside to make
  room for the dragged item (spring animation).
- Image Viewer uses the standard title bar, Save icon in the header bar.
- Files: Sort & Filter menu and grid/list toggle back in the toolbar;
  Launcher web search restored; no hover highlight on sidebar resize handle.
- Touch Mode and its settings removed.
- Piloti theme: translucent menus, popovers, panel and dock.
- New: test Domicile app module (App Module Test) and build:apps, to
  evaluate running heavy apps in their own document.
- Fix test-order leak in the web VFS unit tests.

### Commits

- `259e44a` Release v0.10.6
- `4ee5c46` Add test Domicile app module (hello) with build:apps and .deb staging
- `ad9962b` Help menu: no focus ring on the search field, placeholder "Search commands"
- `7d60e53` Piloti: restore translucent menus, popovers, panel and dock
- `4d7f7c7` Ignore root dot files
- `167b3d2` Switch dock and desktop reordering to dnd-kit; Camera header and capture tracking; Image Viewer standard titlebar
- `ab53644` Scope macOS look to the Piloti theme; restore Adwaita; Cupertino UI tokens
- `61f8b58` Icons: full-size terminal, new Desktop Console icon, Text Editor matches text file, light accent shade
- `6fd32a7` Expect Piloti App Store icon override in XDG icon lookup test
- `3ce1593` Accent-tint Text Editor badge, App Store arrow; tint icons with the UI accent shade
- `2afc5e6` Reset web-vfs cache between tests to fix order-dependent CI failure
- `40adc80` Match macOS Ventura spacing: 20px inset, 8px groups, inset separators, 28px sidebar items
- `2a56df6` Compact controls: 36x20 switch, 28px segmented switchers, 36px rows
- `bc604f1` Compact Settings layout: Ventura-style density and title alignment
- `5ed0dab` Align Settings content and section titles with the headerbar title
- `d3b84d9` Rebuild Select as a popup menu button and simulate portal dialogs in web demo
- `dc6b267` Fix clipped control panel shadows and use popup selects in portal dialogs
- `5fb4d41` Show Bluetooth and Power Saver indicators in menu bar
- `4236ed0` feat: add Camera app and file operation undo history
- `f477c2b` feat: add camera application and file operation undo support
- `e21df17` Mark landing page as Alpha
- `ce84342` Replace landing page with new Adwaita-style design

## 0.10.5 — 2026-11-23

- Render performance: window-manager selector store and stable actions,
  chrome settings without drag-churned fields, memoized shell chrome,
  CodeMirror compartments in the Text Editor (undo survives theme and
  preference changes), debounced settings.ini, inotify watches for Trash
  and Desktop, typed shell events.
- Link files (.desktop Type=Link, .url, .webloc) and "Make Link".
- One shared opener for Folders, Desktop and dock stacks: mimeapps.list,
  installed apps, launcher files, packages; .deb and .flatpakref open in
  the App Store with an install confirmation.
- Wider XDG mime inference and Open With from installed apps; fix App
  Store launcher mapping (piloti-appstore).
- Dock folder stacks always show icons.
- App Store: simpler toolbar, sort in the View menu, Sources menu fixed,
  "System (Debian)".
- Folders: sort order and view mode in the View menu.
- Accent-colored selected sidebar items; duplicate Edit menu removed.

### Commits

- `aa7878f` Release v0.10.5: render performance, link files, shared file opener, App Store polish

## 0.10.4 — 2026-11-22

* Release v0.10.4 (includes unreleased 0.10.3):
  - VFS performance: in-memory writes with coalesced localStorage flushes
    (250 ms debounce, flushed on pagehide/beforeunload), path-aware change
    events, and path-filtered subscribers (Folders, Desktop, Dock, Text
    Editor, Settings web-app sync); reads no longer re-fetch the whole VFS.
  - Console > Infos > Performance: VFS writes/flushes, flush time, JSON
    size and listener wake-up counters.
  - Nice file paths ("Desktop > Screenshot.png", "USB > Doc.pdf") with
    SSD/HDD, USB, CD-ROM and SD Card device icons in notifications and the
    Folders info pane.
  - Help > Search menus (Cmd/Ctrl+K): search and run any menu command with
    its shortcut; the Launcher stays on Alt+Space.
  - Spatial Image Viewer: zoom, pan, rotation and unsaved crop restored per
    file; no Save/Discard prompt on close for spatial apps (opt-in via
    ~/.config/piloti/general.ini); Text Editor code folding.

### Commits

- `0061fb2` Release v0.10.4: VFS performance, path-filtered change events, perf counters
- `8a5f9f8` feat: add device icons and shell enhancements including menu commands and path labeling
- `079fe2b` feat: add device icons and shell enhancements including menu commands and path labeling
- `72a0775` Update focus ring, floating notifications under Control Panel, shared keyboard switcher, Linux Force Quit, Wallpaper Colors/Pictures, and App Store piloti-appstore/Web Extensions/Plugins/Fonts
- `6fb1596` Add Touch Mode, BSOD bug report, Text Editor state/HTML Design/INI/JSON polish, accented Calculator/Notepad icons, Web Window back/URL/theme-color/per-window Dark Reader/PDF/Print, and popup dismissal
- `dd25ec3` Complete App Store AppFinder layout/Infos/Web Apps/progress, Dock folder stacks & progress/urgency, Security Apps/Permissions switch, VFS .json/.config/piloti migrations, Welcome/single-instance fix, and About window drag
- `6bfa0a9` Unify Console tabs with Chrome DevTools event counter/filters and use blue-on-white HTML icon
- `68b0f64` Add App Store Updates/Collections/Sources, XDG dock badges, Settings Security tab, web power/login flow, and UI fixes
- `7016949` Add inline autocomplete to Shell/Console and polish Console Events/Logs/Infos
- `2debb0a` Notifications: accent only for urgent; Wallpaper: fixed macOS-style preview header with screen name; Expander row: active state when open
- `08e1d5d` Normalize flathub-popular main\_categories arrays, per-window error boundary, and BSOD-on-preload debug toggle
- `74cd85d` USB & Text Editor Lottie icons, centered sidebar headerbar title, auto-hiding scrollbars, animated accent wallpaper + 3 nature wallpapers, About More info button, laptop wallpaper preview
- `fe8e576` Accent-derived Aurora Drift, global Dock-style tooltips, Advanced sidebar + Testing notifications, Wallpaper expander row, icon-only Open Folder buttons, Chrome Web Store web app + extension install
- `8a1ba03` macOS accent colors, restore XDG folder emblems, AppIndicator system plugin + compact sizing, left window menu, System settings pane + Full GNOME Settings toggle
- `b8e640d` Rename Applications to App Store, cancelable Flatpak install, remove Align Icons Right, web-only Fullscreen, 512 popular Flathub apps
- `7dd28ad` Share AuthPasswordCard layout between LoginScreenApp and LockScreen

## 0.10.2 — 2026-11-22

- Files (`piloti://apps`): hide icon zoom slider on Applications view while
  keeping zoom controls active in directory views.
- Web Apps: contrast-aware tinted headerbar colors (dark title and window
  controls on light `theme-color` websites) and focus shield for unfocused
  iframe windows.
- Help Menu: dynamic Keyboard Shortcuts popup reading live built-in and
  GTK/D-Bus menus, plus per-app website (`#<app>`) and GitHub Issue links.
- Chrome Extensions: uBlock Origin Lite and Dark Reader support (native Web
  Store config + Web-mode Dark Reader preview), popup `activeTab` activation,
  correct `~/.config/domicile/domicile.json` persistence, and managed local
  sample extension (`/usr/share/piloti/extensions/piloti-demo`).
- Text Editor & Image Viewer: explicit Save, shared Unsaved Changes dialog,
  INI preview via JSON viewer, Image Viewer toolbar fixes, white/blue-globe
  HTML mimetype icon, and capture Open notifications + IndexedDB VFS store.

### Commits

- `9b8d5a0` Release v0.10.2: apps zoom slider, theme-color contrast, dynamic Help menu, Chrome extensions support
- `8bd32e3` IndexedDB store for large VFS media, native image loading, shared unsaved dialog (editor+viewer), capture helpers, locale sync, tests
- `fd6f503` Text editor: close inline window via shell close event
- `01197c3` Fix editor close confirm, image viewer toolbar clicks, white html icon, focus shield for iframe windows
- `52852fb` Text editor: explicit save, unsaved-close prompt, INI preview; image viewer header/save fixes; capture Open action and webm saving
- `1578438` feat(fs-bridge,editor): wire gio set / gio info (gvfsd-metadata) for persistent file metadata on engine:native
- `1f2b362` fix(calc,windows,launcher,editor,menubar): wait for app DOM load before open anim, fix Calc resize & View menu, keep notification bell until cleared, preserve/select Launcher search & Esc-clear search fields, and save/restore TextEditor cursor/scroll in file metadata
- `b869e60` feat(files,desktop,shell): support .hidden and XDG Templates with New... submenu, constrain ControlPanel above dock, and hide System Settings in engine:web

## 0.10.1 — 2026-11-22

- Refactor src/lib/ into clean domain layers (engine-native, engine-web,
  engine, xdg, config, shell, plugins, core).
- Linux performance optimizations: pre-warm Domicile shell/greeter cache in
  postinst, compact deduplicated XDG icon index (~13x smaller) + SWR warm
  boot for icon index and XDG desktop apps, batch GSettings startup reads
  and consolidate 3 gsettings monitors into one `dconf watch`, lazy Xwayland,
  and skip heavy/looping GNOME autostart daemons (`user-dirs-update-gtk`,
  `org.gnome.Software`, conditional `orca`).
- Display Manager (`greetd`) fixes: terminate greeter compositor on session
  handoff, use `vt = 7` on Debian, honor `/etc/default/keyboard` layout +
  live keymaps, skip desktop session daemons in greeter mode, and clean up
  orphaned Chromium engine processes before session launch.

### Commits

- `480bd1c` fix(types): use GnomeInterfaceSnapshot in SystemBackendsContext
- `3e12a34` release: v0.10.1 — batch GSettings + dconf watch, XDG apps SWR cache, Linux perf & greetd polish
- `102b810` perf(linux,xdg): compact icon index cache (~35x smaller), SWR warm boot, lazy Xwayland, skip heavy autostart daemons
- `d67e0ef` refactor(lib): organize src/lib into engine-native, engine-web, engine, xdg, config, shell, plugins, core
- `9f68b88` fix(autostart): skip user-dirs-update-gtk.desktop on login
- `c6dfe11` feat(login-screen): align greeter card style with LockScreen, fix rounded border glitches, and declutter UI
- `6137d39` feat(files,icons,engine): refine Folders layout/context menu/info pane, restrict app icon accent tinting, and rename engine:system to engine:native
- `2e5529f` fix(greeter,session): clean up orphaned chrome engine on login and honor /etc/default/keyboard layout in greeter
- `d24e869` fix(greeter): exit domicile on greetd handoff, use vt=7 on Debian, skip desktop daemons in greeter mode
- `0593e87` perf(deb,linux): pre-warm Domicile shell & greeter cache in postinst to skip first-run Vite build and splash
- `e3bc8fd` fix(autostart): honor AutostartCondition, NotShowIn across Piloti:GNOME, and TryExec so Orca screen reader does not auto-launch
- `4310755` docs(website): update light and dark screenshots with Piloti Waves wallpaper

## 0.10.0 — 2026-11-22

* Release v0.10.0: Full XDG Desktop Portals, XDG Autostart/Recents/Thumbnails/Sound
  cues, standalone greetd Display Manager greeter (`piloti-greeter`, `greeter.js`,
  `piloti-greetd-client`, `greetd.toml`), LockScreen polish, and updated Roadmap.

### Commits

- `bf7336f` feat(portals,xdg,dm,linux): complete XDG portals & specs, greetd Display Manager greeter, Linux polish, and release v0.10.0
- `e9ab528` docs(website): use SVG sun/moon theme icons and 6-card 3x2 features grid
- `0b92256` feat(icons,wallpaper,docs): dynamic accent tinting across folder/file/app icons, animated trash icon, horizontal sliders, 16px wallpaper badge, plugin button size & system-adaptive website screenshots
- `5d7f48c` feat(ui,fonts,lock,login): 500 bold weight & live font style propagation, narrower browser/fallback windows, toggle search & left titles, LockScreen cleanup, GDM-style Login Screen app
- `94996d9` fix(ui,shell,icons,apps): unify glass material, menu borders, header button alignment, Papirus icons, Calculator resize & fade close
- `564e18e` feat(ui,wallpaper,plugins): Papirus dock/settings icons, reworked wallpaper + CSS/HTML animated standard, sample plugins, control panel & dock/fonts polish
- `5df73ef` feat(ui,theme): unify sidebar panel material, merge Piloti theme/icons, single-click default
- `b04c7e5` fix(ci): include cross-platform oxide and lightningcss lockfile entries
- `197148d` fix(ui): keep AdwSplitView sidebar item height compact
- `07fb9d0` fix(tests): handle Ubuntu zstd deb archives and isolate window mock in usb-and-engine test
- `9543bf9` style: format code changes across components and apps
- `53c6284` feat: add desktop environment file structure and system assets
- `6fc80fc` feat: add desktop environment file structure and system assets
- `22ccca1` feat: Papirus animated/empty-text/Loupe icons, .ini settings, engine split, xwayland-satellite, SSD dialog fix
- `ab184d6` Store settings and app states through VFS with live editing
- `d5d1f16` feat(icons,xdg): add Lottie animated icon support and Piloti animated/ icon theme
- `83645c7` feat(m4,m5,m6): pure Adwaita base + Piloti vibrant layer, PWA manifest metadata, ARIA listbox, chunk splitting & tests
- `a115985` fix(files): match macOS Finder zoom slider sizing (100px track, 4px height, 16px round thumb)
- `009dbd0` fix(files): give floating zoom slider explicit w-28 track width and full thumb
- `a92f50a` fix(files): floating bottom-left status badge and bottom-right compact zoom slider
- `5de1644` feat(m7,files,docs): XDG portals/autostart/recents/globs2/sound-theme, Files bottom zoom slider, inline help & docs

## 0.9.0 — 2026-11-21

* Initial Debian package release of Piloti Desktop.
* Install /usr/bin/piloti, /usr/bin/piloti-session, /usr/bin/piloti-webapp,
  and built-in piloti-* app launcher commands.
* Install Wayland session descriptor /usr/share/wayland-sessions/piloti.desktop,
  system desktop entries, Piloti icon theme, and bundled Domicile shell.

### Commits

- `abeb1a9` chore(release): v0.9.0 — multi-icon drag offsets, Files sort/emblems, reduced-motion parity, CI gate
- `90398c0` feat(vfs,devtools,launcher): GVfs mime/thumbnail metadata for webm, background VFS/events, console footer & launcher polish
- `b0fa81c` fix(ui,settings): restore window menu toggle, compact swatches, scale-only animations, dock menu & order
- `d10810b` docs: add native engine guide (docs/native.md) and M7 milestone to ROADMAP
- `90d83b9` feat(ui): Piloti/Adwaita themes, Fitt's law borders, movable launcher, es i18n
- `4f83f45` feat(icons,shell): Papirus mini-theme, dock 64px max, calc fixed header, fast quit fade
- `4ae8327` fix(wayland): omit pointerId on client-initiated window moves/resizes
- `0e1537a` fix(wayland): restore GTK4 headerbar drag via held-press gated Unfullscreen (kind 3)
- `c2b4420` fix(window): trim resize handle overlap and fix SSD popup height; document DRM cursor hotspot bug
- `acdf13d` docs: document live VM Wayland CSD/SSD and domicile findings in docs/BUGS.md
- `a685ccb` Fix GTK2 pcmanfm SSD detection, add heldPress + pointerId capture for Wayland client drags, and track bugs in docs/BUGS.md
- `4fe09ea` Fix Calculator resize/close via WindowManager, block tile/maximize, and auto-watch newly installed XDG apps
- `17ab8bb` Render Calculator directly for sidebar vibrancy, keep Favorite emblem red, propagate settings.ini live with E2E test
- `b090c1e` Mac App Store ambient hero backdrop, remove WindowMenuButton, make Calculator headerbar transparent
- `904e507` Restore scale-150 on AppStore featured slider backdrop icon
- `b700837` Fix Calculator drag/vibrancy/mode-switch, add Download/Compress/Extract to WebVFS, update SDK types
- `d2b022b` Redesign Calculator, add showWindowMenu setting opposite window controls, enlarge desktop icons
- `6d96329` Position AppStore slider icon top-left, deduplicate piloti://apps, fix Launcher web app icons, and cache VFS & XDG icon lookups
- `49a8210` Inline dynamic imports into dist/shell.js for Linux Domicile shell
- `c544a0b` Make App Store featured slider backdrop colors more vivid
- `36d9c40` Consolidate tests under tests/, restore vite configs to root, fix launcher webapp icons, add Applications folder in Files, and dim open files
- `0b73785` Spatial window persistence, open/close zoom polish, and Playwright E2E tests
- `2b323f7` fix(session): preserve window payload and restore all builtin apps on reload; add functional test
- `bfceee4` feat(wm,ui,ci): icon-origin zoom animations, sleeker ControlPanel sliders, About Computer version, functional test, and Pages CI
- `30a000e` fix(vfs,grid,i18n): remove VFS cache, fix rubber-band selection, and add Japanese (ja) CJK locale
- `8734eb1` perf(wm,context,apps): fix 2.5s unready stall for Notepad/ImageViewer and eliminate shell-wide re-renders
- `f32e195` perf(vfs,bridge): add in-memory VFS cache and direct in-process FS bridge fallback
- `36ebc64` fix(apps): native WindowControls/WindowMenuButton for Notepad & Image Viewer, outside-click dismissal for inline edit
- `d1ca00d` fix(wm,apps): render TextEditorApp and ImageViewerApp directly for native headerbar interaction
- `4734af4` fix(headerbar): forward center title clicks through IsolatedAppFrame CSD drag overlay for inline rename
- `5914e04` fix(vfs,apps): cross-iframe BroadcastChannel rename sync, spatial Desktop slot preservation, and ImageViewer headerbar rename
- `c591c2a` fix(web-apps): route piloti-webapp .desktop entries to openWebUrl instead of simulated Wayland surface

## 0.7.1 — Extensions, Plugins, metadata::emblems & Web Demo — 2026-11-20

- **GVfs `metadata::emblems`**: Files VFS now stores and syncs emblems under `metadata::emblems` (`emblem-favorite`, `emblem-important`, `emblem-work`, `emblem-personal`) on `WebVfsEntry` records for future Nautilus compatibility.
- **Website Demo**: Updated `docs/demo/` with the latest build including Chrome Extensions preview, Tier 1 & manifestless CSS/JS User Plugins, inline scrollable menus, `.config/Piloti/*.ini` persistence, and `.local/share/applications/*.desktop` entries.
- **Versioning**: Adopted `0.7.x` incremental minor/patch numbering (`0.7.1`, `0.7.2`, ...).
- **Docs**: Updated `README.md` and `docs/PLUGINS.md`.

### Commits

- `f40830a` chore(release): v0.7.1 — metadata::emblems VFS support, updated docs & web demo

## 0.8.0 — Extensions, User Plugins & Shell Refinements — 2026-11-20

- **Chrome Extensions in Web Windows**: Toolbar action icons, badges, activation, and auto-sized popup webviews via `domicile.extensions`, plus a Manifest V3 demo extension (`extensions/piloti-demo/`) and Web preview toggle in Settings → Advanced.
- **User Plugins (`~/.config/piloti/plugins/`)**: Tier 1 & manifestless single-file `.css` / `.js` plugins, MenuBar status items, Launcher commands, `window.__PILOTI__` shell bridge, and Settings → Advanced management UI.
- **VFS & App Persistence**: `createDir`, `writeFile`, and `stat` in Web VFS; `.config/Piloti/<app>.ini` persistence for Settings pane and Notepad preferences; standard XDG `.desktop` entries in `.local/share/applications/`.
- **UI & Menu Fixes**: Replaced floating submenus with inline scrollable accordions; fixed Files sidebar ancestor selection; made hidden dotfiles clearly translucent (55% opacity); updated App Store & DevTools icons; pinned all built-in apps to the Dock by default.

### Commits

- `39b12d0` chore(release): v0.8.0
- `7928c9d` fix(menus,files): replace submenus with inline scrollable accordions and make hidden files 55% opacity
- `0b3db74` fix(shell): web-vfs file ops, .config/Piloti ini prefs, .desktop entries, sidebar selection, icons & submenus
- `e4e59ce` feat(plugins): implement Tier 1 & manifestless CSS/JS user plugins with Settings UI
- `7b3a6fd` feat(extensions): add Browser Extensions settings in Advanced and Piloti Demo Extension
- `c5c2f47` feat(browser): add Chrome extensions toolbar actions and popup webview support
- `d691302` feat(capture): sequential Screenshot/Screencast naming and one-click audio recording
- `9be36c6` feat(files): 85% hidden file opacity, emblem hover tint, and smooth arrange/zoom transitions
- `c393805` fix(wm): light website default, submenu z-index, headerbar double-click zoom, and multi-window dock toggle

## 0.7.0 — Design & Shell Refinements — 2026-11-20

Notepad live rename & sync, proportional icon labels, larger default Files grid, App Store hero slider redesign, compact collapsed sidebars, opaque unfocused sidebars, Auto day/night & OS theme, Alt-Tab 64px icons, Dock 64px max, and Piloti website in-app window.

### Commits

- `df9e3c5` chore: release v0.7.0
- `4ad7eea` feat(shell): refine sidebars, AppStore slider, Alt-Tab, Dock max size, auto theme, and web links
- `b62218d` feat(files): scale icon labels with font size, bump default grid size, and tint emblem buttons
- `e114521` feat(notepad): default prefs, cursor toggle, icon toolbar buttons, and live file rename sync

## 0.6.1 — Refined UI and Bugfixes — 2026-11-20

Refined UI, desktop/WM interactions, VFS FreeDesktop integration, Console VFS & Event Inspector, Terminal pipes/history, and Adwaita High-Contrast theme.

### Commits

- `1589b91` feat(theme): add Adwaita high-contrast variant and custom accent color picker
- `0aa15f7` feat(terminal): add pipes, redirects, grep, Ctrl+R reverse search, and persistent history
- `2243be7` feat(devtools): add live VFS diff and WindowEvent inspector tab
- `5f5017e` feat(vfs): add /etc/issue terminal banner and XDG mimeapps.list Open With support
- `cbaa5c1` feat: refine window menu, icon drag/emblems/badges, overview transitions, JSON preview, and terminal curl/piloti
- `ec74e8b` fix: polish sidebars, emblems, icon drag FLIP, menus, sliders, overview, and dock bounce
- `0da18ce` feat: refine WM drag, Files/TextEditor menus, desktop icon drop, and XDG web app storage
- `e15aa50` feat: add advanced settings pane and update desktop environment components and demo build
- `72e10f3` feat: update desktop environment components, apps, and documentation

## 0.6.0 — 2026-11-19

App Store, fixed settings, window management bugs.

### Commits

- `516ee54` refactor: update desktop environment components and apps

## 0.5.0 — 2026-11-18

No release notes.

### Commits

- `5d1ec13` feat: release v0.5.0

## 0.4.0 — 2026-11-18

No release notes.

### Commits

- `f526361` feat: release v0.4.0

## 0.3.0 — 2026-11-17

- **Window Manager & Edge Snapping**: Unified Adwaita `WindowTitlebar` (`46px` height) and circular monochrome `WindowControls` respecting GNOME `buttonLayout` (`:close` default), added titlebar double-click maximize/restore, staggered multi-window cascade (`+24px, +24px`), fixed left/right edge snapping reverting to pre-tile size (and tightened snap zone to `12px` left/right, `10px` top), and clamped window bounds cleanly.
- **Web Apps & Icons**: Renamed built-in web apps (`Settings (Web)`, `Files (Web)`, `Terminal (Web)`, `Text Editor (Web)`), added custom app icons and aligned web app icons vertically on the Dock, added webview URL bar and loading state, and removed icon drop shadows for a crisp desktop.
- **Terminal (Web)**: Updated prompt to `<path>> `, kept entered commands white, styled folders in bold blue in `ls`, added `Tab` command autocompletion, `ArrowUp`/`ArrowDown` history navigation, and full-page text cursor.
- **Global MenuBar & Keyboard Navigation**: Updated Desktop menu (`Piloti -> Desktop`, `File` with New Window / New Text File / Screenshot / Record / Restart Desktop, `View` with Launcher / Control Panel / Settings (Web) / DevTools, `Help` with Shortcuts / Report Issue), added `Ctrl+Esc` to open the Piloti menu, and fixed continuous `ArrowLeft`/`ArrowRight` navigation across menus, Launcher, and Control Panel.
- **Launcher**: Split `Apps` and `Web apps` categories, renamed `Recent` and `Actions`, muted and aligned inline autocomplete text (`InlineCompletionInput`), and added `ArrowUp`/`ArrowDown` search query history navigation.
- **Control Panel & Notifications**: Moved brightness/volume sliders above quick toggles with OSD overlay feedback, hid empty notifications section, removed hover states on controls, matched active pill feedback (`color-mix` lighter accent), locked notification banners to top-right, and added real Web Audio chime playback (`sound-effects.ts`) for **Play Test Alert**.
- **Desktop, Files & Settings**: Updated Desktop context menu (`New Folder`, `New Text File`, `Align Icons`, `Change Wallpaper`), switched icon/file selection to `onPointerDown`, added `useSidebarKeyboardNav` for arrow/Tab sidebar navigation, removed row descriptions in Settings panes, and removed CSS transitions on active states.
- **DevTools & Architecture**: Set Console & Logs background to white/black, added DevTools tables, extracted `NotificationsContext`, modularized `src/lib/gnome/`, added `storage-cache.ts` debounced `localStorage` persistence, switched BSOD background to black, and updated `docs/ARCHITECTURE.md`, `docs/API.md`, and `docs/WELCOME.html`.

### Commits

- `3c7f76b` feat: release v0.3.0
- `ba7590b` feat: polish window bounds, webview URL bar & loading state, DevTools tables, and custom app icons

## 0.2.0 — 2026-11-16

No release notes.

### Commits

- `336c96f` feat: release v0.2.0
- `5019f35` refactor: update demo assets and xdg nodejs implementation
- `4fd8163` feat: add console app and web demo build output

## 0.1.0 — 2026-11-11

No release notes.

### Commits

- `7d58785` initial commit
