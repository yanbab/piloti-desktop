# Debian image with Piloti

Builds a bootable Debian ISO (live system, optional installer) with Piloti
Desktop, [Domicile](https://domicile-desktop.com/), greetd (Piloti's own
login screen, autologin on the live system) with the Piloti session, a US keyboard, and your own packages and files.

It does **not compile anything**. The image is assembled from `.deb` files that
already exist: Debian's packages, Domicile's apt repository
(`https://packages.domicile-desktop.com/apt current main`) and the
`piloti-desktop` `.deb` of a GitHub release (which also ships
`/etc/apt/sources.list.d/piloti.sources` and `/usr/share/keyrings/piloti-archive-keyring.gpg`
so installed systems update Piloti from `https://yanbab.github.io/piloti-desktop/apt`
via `apt upgrade`). Tool: [live-build](https://live-team.pages.debian.net/live-manual/)
(chosen over debos: it makes the bootable hybrid ISO with GRUB/EFI, a package
list, hooks and an `includes.chroot` folder out of the box; debos makes disk
images for VMs, and everything here would be hand-written).

## Easiest: GitHub builds it for you

*Actions ▸ Build image ▸ Run workflow* (`.github/workflows/build-image.yml`).
A published release (`npm run release`) starts it by itself: it builds `trixie` and
attaches the ISO to that release, then `sid` (Debian unstable, a testing build allowed to fail). To build by hand, or again, run it from
there and tick `attach_to_release` to attach the ISO to a release. The ISO comes out under *Artifacts* of the run (kept 14 days). Nothing runs on your
computer. This repository is public: standard runners are free there
(4 vCPU, 16 GB RAM, 14 GB SSD according to GitHub's docs). A private repository
gets 2 vCPU / 8 GB and a monthly money allowance instead.

- Choose `check_only` first: a few minutes, builds no ISO, tells whether the
  `.deb` and your package list install on the suite.
- `distribution`: `trixie` (Debian 13, stable, default) or `sid`.

## On your own machine

Needs Docker, or Debian 13 / sid with root. About 15 GB of free disk.

```sh
debian/iso/build-image.sh --docker --check          # quick: do the packages install?
debian/iso/build-image.sh --docker                  # the ISO, in debian/iso/output/
debian/iso/build-image.sh --docker --distribution sid --installer live
```

Without `--docker`, run it on Debian 13 or sid: it installs `live-build` and
asks for sudo. Ubuntu is refused (its live-build is too old). On a Mac, Docker
Desktop works only if its VM has the disk and `--privileged` (not tried).

Time (estimates, **not measured yet**): 20 to 60 minutes, mostly downloading
about 1 GB of packages and compressing the filesystem. Output: an ISO of about
1.5 GB.

## What is where

```
debian/iso/
├── build-image.sh            the build (and --check, --docker)
├── README.md                 this file
├── config/                   the base: change it only to change every image
│   ├── package-lists/piloti.list.chroot     Debian packages every image gets
│   ├── includes.chroot/etc/…                live-only: quiet console, autologin unit, Calamares (installed-system defaults go in data/files)
│   └── hooks/live/0090-piloti-plymouth.hook.chroot  sets the Piloti boot splash
│   └── hooks/live/0095-piloti-icon-themes.hook.chroot  installs MoreWaita, Adwaita-colors and MoreWaita-colors
│   └── hooks/live/0100-piloti-session.hook.chroot   makes greetd the display manager
│   └── hooks/live/0105-piloti-flatpak.hook.chroot   adds Flathub (--system and --user in /etc/skel)
├── custom/                   YOURS: what you add
│   ├── image.conf            suite, locale, timezone, keyboard, installer
│   ├── packages.list         your Debian packages, one per line
│   ├── debs/                 your own .deb files (installed with dependencies)
│   ├── files/                copied into the system as is: files/etc/…, files/etc/skel/…
│   ├── hooks/                your scripts, run while the image is built
│   ├── archives/             other apt repositories (<name>.list.chroot + <name>.key.chroot)
│   └── installer/            preseed.cfg for the Debian installer (--installer live)
├── build/                    scratch folder of a build (not in git)
└── output/                   the ISO and its .sha256 (not in git)
```

`build-image.sh` copies `config/` then `custom/` into `build/config/`, the
layout live-build reads, so your files end up next to the base ones. The
repository is public: anything in `custom/` you commit is public too. For
private files, keep them uncommitted and build locally.

Defaults: user `user` / password `live` (live-build's), English locale, UTC,
`us` keyboard layout, hostname `piloti` (change them in `custom/image.conf`).
The VMware ISO-key swap (`90-mac-iso-swap.hwdb`) is not in the repository:
put it in `custom/files/etc/udev/hwdb.d/` if you want it.

## Scripts before and after the install

There are three moments, and three places. Pick by when it must run.

| When | Where | Runs |
|---|---|---|
| **While the image is built**, inside the system being made (install a config, enable a service, delete a file) | `custom/hooks/NAME.sh` | as root in the chroot, once, at the end of the build. A file without a suffix becomes `NAME.sh.hook.chroot`; name it `NAME.hook.binary` to run on the ISO's own files instead (boot menu, extra files on the disc), outside the system |
| **On every boot of the live system** | a service or script you put in `custom/files/` (for example a systemd unit in `files/etc/systemd/system/`, enabled by a hook) | at each start |
| **When the Debian installer installs to disk** (`--installer live`) | `custom/installer/preseed.cfg` | `d-i preseed/late_command`: after the install, before the reboot |

Hooks run in file-name order, after the base ones (`0100-…`): number yours
`0500-…`, `0600-…`. Packages and files are in place when they run. A hook that
fails (`set -e`) stops the build.

Example, `custom/hooks/0500-my-setup.sh`: a package setting, a service, a file.

```sh
#!/bin/sh
set -e
# Runs in the chroot, as root.
systemctl enable ssh.service
echo "piloti-lab" > /etc/hostname
mkdir -p /etc/skel/Desktop
cat > /etc/skel/Desktop/README.txt <<'TXT'
Welcome. This image was made with debian/iso/build-image.sh.
TXT
```

Example, `custom/installer/preseed.cfg`, run after the installer wrote the disk
(`in-target` runs the command inside the new system):

```
d-i preseed/late_command string \
    in-target systemctl enable ssh.service ; \
    in-target sh -c 'echo "installed by the Piloti image" > /etc/motd'
```

`preseed.cfg` can also answer the installer's questions (user, disk, locale);
see Debian's [preseed documentation](https://www.debian.org/releases/stable/amd64/apb.html).
Not tried here: the installer path is the least tested part of the image.

## Installing Piloti to a disk (Calamares)

Every ISO carries [Calamares](https://calamares.io/) (the same installer on trixie
and sid; the old Debian installer option stays but is no longer needed). The live
desktop shows an install icon: `piloti-live-autologin.service` writes
`piloti-install.desktop` on the live user's Desktop folder at each live boot only,
so an installed system never has it. Its `Exec` is `launch-installer`, which runs as
the live user (never pkexec: it drops the session environment, so Qt finds no display)
and starts Calamares with `sudo env WAYLAND_DISPLAY=… XDG_RUNTIME_DIR=… calamares -d`
(the live user has passwordless sudo). Log: `/tmp/piloti-installer.log`; to see errors,
run `/usr/lib/piloti-debian/iso/launch-installer` in a terminal on the live system.

Calamares runs under `systemd-run --scope --slice=installer.slice`
(`etc/systemd/system/installer.slice`, live only): CPU and disk weight 20 against the
session's 100, and `MemoryHigh=30%` so the copy's page cache is reclaimed before the
desktop's pages. The desktop stays usable during the install; idle CPU still goes to
the install. Check it on the live system with `systemctl status piloti-installer.scope`.

### Choosing software at install

After the user page, Calamares shows a **Software** page (module `packagechooser`,
method `packages`): Piloti (minimal, default), Piloti (LXQt) or Piloti (GNOME). The chosen set's packages go
to the `packages` module (apt, inside the new system), run right after `networkcfg`.
Everything is in `config/includes.chroot/etc/calamares/modules/packagechooser.conf`.

**It uses the network.** The ISO only carries the base system, so the chosen packages are
downloaded from the apt mirrors during the install (the Welcome page already tests the
internet). Offline, the page shows and the packages step is skipped
(`skip_if_no_internet`), which gives a Minimal system. To make something available
offline and on every install, put it in `config/package-lists/piloti.list.chroot` or
`custom/packages.list` (it then grows the ISO).

To customize, edit `packagechooser.conf`:

- **Add or remove a package**: edit the item's `packages:` list. Use names that exist on
  both trixie and sid (`apt-cache policy name`): an unknown name fails the install step.
- **Add an option**: copy an `items:` block (`id`, `name`, `description`, `packages`).
  Optional `screenshot: /etc/calamares/branding/piloti/x.png` shows an image.
- **Default**: `default: <id>`. **Selection mode**: `mode: required` (exactly one),
  `optional` (one or none), `requiredmultiple` / `optionmultiple` (checkboxes).
- **Remove the page**: delete `- packagechooser`, `- shellprocess@network` and `- packages`
  from `settings.conf`.

Related files: `modules/packages.conf` (apt options), `modules/shellprocess-network.conf`
(gives the chroot a `resolv.conf`). `installed-cleanup.sh` runs after `packages` and only
purges live-only packages, so the selection is kept.

To test on the ISO: the Software page shows the 3 options with minimal selected; install
LXQt with network and check `dpkg -l lxqt-core`; install GNOME and check `gnome-core`;
install minimal; install with the network off and check it
still finishes; check `/etc/resolv.conf` and login still work.

## Boot splash

The image boots with Plymouth, on the installed system too (the theme comes from
the `.deb`, so the Calamares copy of the live system has it). Its theme `piloti`
lives in `data/files/usr/share/plymouth/themes/piloti/`: static files, edit
`piloti.plymouth` and `watermark.png` there, then rebuild the `.deb` and the image.
It is black, with a white logo and "Pilöti" as the watermark, and bgrt's own
spinner (Plymouth's `two-step` module with `UseFirmwareBackground=true`, so the
firmware logo stays). The hook copies bgrt's spinner frames and fallback image
into the theme folder at build time.
Silent boot: the kernel line (`build-image.sh`, `--bootappend-live`) has `quiet
splash loglevel=0 consoleblank=0 vt.global_cursor_default=0 systemd.show_status=true
fsck.mode=skip` and more; the installed system gets the same line, a hidden GRUB
(`etc/default/grub.d/20-piloti-quiet.cfg`), `kernel.printk=0` and systemd
`ShowStatus=no` (the kernel line wins: the splash hides the messages, Esc shows
them). `getty@tty1` is masked, greetd logs to the journal, and
`piloti-greeter` and `piloti-session` send Domicile's output to the journal too
(`journalctl -t piloti-greeter`). The ISO boot menu is hidden: Esc or Shift (GRUB),
any key (isolinux) within 2 seconds shows it, else the silent entry boots; `hooks/live/0110-piloti-hide-menu.hook.binary`
sets this and adds the two debug entries below.

greetd runs on VT 1 (where the boot leaves the user; `getty@tty1` is masked and
greetd waits for Plymouth), so no Alt+F7 is needed. Qt and GTK appearance defaults
(Adwaita style, Papirus icons, Adwaita Sans 10) are system-wide in `/etc/xdg`
(`data/files/etc/xdg`), so the installer started as root through sudo follows them.

Debugging: the boot menu has three extra entries, "Debug: no splash, desktop" (no
Plymouth, kernel and systemd log on screen, `piloti.verbose`), "Debug: no splash,
text mode" (`systemd.unit=multi-user.target`: no desktop; switch to tty2 and log in as
`user` / `live`) and "Debug: ssh enabled" (the normal silent boot; ssh is on everywhere, see
below). On any entry you can also press `e` (GRUB) or Tab (isolinux) to edit the
kernel line, add `piloti.verbose`, press Esc in Plymouth for the text log, or use
Ctrl+Alt+F2 for a login prompt.

### ssh into the live system

On the live medium sshd runs at every boot, with password login for the live user: `ssh
user@piloti.local` (avahi) or `ssh user@<address>`, password `live`; root cannot log in.
`piloti-live-ssh.service` (only with `boot=live`, so never on an installed system) runs
`usr/lib/piloti-image/live-ssh.sh` before sshd: it generates the host keys (the build deletes
them) and writes `/etc/ssh/sshd_config.d/10-piloti-live-debug.conf`, at boot, so nothing of
it is in the squashfs that Calamares copies; `installed-cleanup.sh` removes the unit and the
script from the installed system too, whose ssh is then Debian's. The address is shown above
the login prompt of the text consoles (Ctrl+Alt+F2), or run `ip -4 a` there.
**Security:** the live password is public and the live user has passwordless sudo, so anyone
on the same network can log in: use the live ISO on a network you trust, or add `piloti.ssh=0`
to the kernel line (`e` in GRUB, Tab in isolinux) to turn it off. The boot menu entry "Debug:
ssh enabled" is the normal boot with `piloti.ssh=1`, which changes nothing now; it is kept as
the obvious entry to pick. Logs, from the Mac: `ssh user@piloti.local 'journalctl -b --no-pager' > boot.log`;
the session logs are `journalctl -b -t piloti-session -t piloti-greeter -u greetd`, and
`sudo dmesg`, `ls /dev/dri`, `loginctl list-sessions` tell about the graphics and the seat.

Untested (no build was run): the binary hook and the Plymouth hand-over to greetd.

## Caveats

- Written without access to Debian's mirrors, so the build itself has **not been
  run yet**: the first run may need a fix (a package name, a live-build option).
  `--check` and the workflow's log say where.
- The autologin user is the live user `user`. A system installed with Calamares logs
  its own user in (see above); a system installed with the Debian
  installer shows Piloti's login screen (greetd).
- The Calamares installer has not been run yet.

## xwayland-satellite and icon themes

Debian packages neither.
- **xwayland-satellite** (X11 apps): `.github/workflows/build-image.yml` builds a
  `.deb` from upstream's source with `debian/iso/xwayland-satellite/build-deb.sh`
  (version pinned in the workflow), feeds it to the image through `custom/debs`
  and attaches it to the release. To build it by hand: run the script in a
  `rust:1-trixie` container, then copy the `.deb` into `debian/iso/custom/debs/`.
- **MoreWaita, Adwaita-colors, MoreWaita-colors** (icon themes):
  `hooks/live/0095-piloti-icon-themes.hook.chroot` downloads pinned upstream
  tags, installs MoreWaita, runs Adwaita-colors' `setup -i -g` on the Adwaita
  theme of the image, then its `morewaita.sh`. It never fails the build.
  Yaru comes from Debian (`yaru-theme-icon` in the package list).

### Installer branding

`config/includes.chroot/etc/calamares/branding/piloti/`: `branding.desc` (strings, colours),
`stylesheet.qss`, `welcome.png`, a four-page QML slideshow (`show.qml` + `Page.qml`; fr/es texts
are in `show.qml`). The PNG/JPG images (about 150 KB in all) are generated from the repo's
wallpaper, icons and screenshots by `node scripts/gen-calamares-branding.mjs`.
