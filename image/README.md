# Debian image with Piloti

Builds a bootable Debian ISO (live system, optional installer) with Piloti
Desktop, [Domicile](https://domicile-desktop.com/), greetd (Piloti's own
login screen, autologin on the live system) with the Piloti session, a French Mac keyboard, and your own packages and files.

It does **not compile anything**. The image is assembled from `.deb` files that
already exist: Debian's packages, Domicile's apt repository
(`https://packages.domicile-desktop.com/apt current main`) and the
`piloti-desktop` `.deb` of a GitHub release. Tool: [live-build](https://live-team.pages.debian.net/live-manual/)
(chosen over debos: it makes the bootable hybrid ISO with GRUB/EFI, a package
list, hooks and an `includes.chroot` folder out of the box; debos makes disk
images for VMs, and everything here would be hand-written).

## Easiest: GitHub builds it for you

*Actions ▸ Build image ▸ Run workflow* (`.github/workflows/build-image.yml`).
It does not run on a release: start it by hand. Tick `attach_to_release` to attach
the ISO to a release. The ISO comes out under *Artifacts* of the run (kept 14 days). Nothing runs on your
computer. This repository is public: standard runners are free there
(4 vCPU, 16 GB RAM, 14 GB SSD according to GitHub's docs). A private repository
gets 2 vCPU / 8 GB and a monthly money allowance instead.

- Choose `check_only` first: a few minutes, builds no ISO, tells whether the
  `.deb` and your package list install on the suite.
- `distribution`: `trixie` (Debian 13, stable, default) or `sid`.

## On your own machine

Needs Docker, or Debian 13 / sid with root. About 15 GB of free disk.

```sh
image/build-image.sh --docker --check          # quick: do the packages install?
image/build-image.sh --docker                  # the ISO, in image/output/
image/build-image.sh --docker --distribution sid --installer live
```

Without `--docker`, run it on Debian 13 or sid: it installs `live-build` and
asks for sudo. Ubuntu is refused (its live-build is too old). On a Mac, Docker
Desktop works only if its VM has the disk and `--privileged` (not tried).

Time (estimates, **not measured yet**): 20 to 60 minutes, mostly downloading
about 1 GB of packages and compressing the filesystem. Output: an ISO of about
1.5 GB.

## What is where

```
image/
├── build-image.sh            the build (and --check, --docker)
├── README.md                 this file
├── config/                   the base: change it only to change every image
│   ├── package-lists/piloti.list.chroot     Debian packages every image gets
│   ├── includes.chroot/etc/…                quiet console settings, systemd unit for the autologin
│   └── hooks/live/0100-piloti-session.hook.chroot   makes greetd the display manager
│   └── hooks/live/0090-piloti-plymouth.hook.chroot  sets the Piloti boot splash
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

Defaults: user `user` / password `live` (live-build's), French locale and
Paris timezone, `fr` layout with the `mac` variant, hostname `piloti`.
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
Welcome. This image was made with image/build-image.sh.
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
desktop shows an **Install Piloti** icon: `piloti-live-autologin.service` copies
`/usr/lib/piloti-image/piloti-install.desktop` to the live user's Desktop folder at
each live boot only, so an installed system never has it. The icon runs
`launch-installer` (`sudo -E calamares`; the live user has passwordless sudo).

- Config: `config/includes.chroot/etc/calamares/` (`settings.conf`, `modules/`,
  `branding/piloti/` with the Piloti logo). It copies
  `/run/live/medium/live/filesystem.squashfs`, partitions (erase disk by
  default), creates the user, installs GRUB for UEFI and BIOS.
- At the end, `shellprocess@cleanup` runs `/usr/lib/piloti-image/installed-cleanup.sh <user>`
  in the new system: removes the live autologin service, drop-ins and launcher,
  purges `live-boot`, `live-config` and `calamares`, writes
  `/etc/greetd/config.toml` with an `initial_session` for the new user (Log Out shows
  Piloti's login screen), and rebuilds the initramfs.
- Installer log: `~/.cache/calamares/session.log` (as root on the live system).

## Debian stable or sid?

Stable (`trixie`) is the default: a given date gives the same packages.
`sid` works with the same config but:

- packages can break from one day to the next (a library is bumped, a package
  is removed), so a build that worked yesterday can fail today;
- two builds a day apart are different images: nothing is reproducible;
- Domicile's repository is built for Debian 13+; on sid a newer library can
  break it (run `--check --distribution sid` first, then boot the ISO);
- sid has no security updates, and no Debian installer: live-build's installer
  step needs `loadlin`, which sid no longer has, so `--installer live` is
  ignored on sid (use trixie for an ISO with the installer).

## X11 apps

Piloti runs X11 apps through `xwayland-satellite` (which needs Debian's
`xwayland`, already in the image). Debian may not package `xwayland-satellite`
for your suite: `--check` prints which of the optional packages exist.
Add the ones that do to `custom/packages.list`.

## Live login

The live user is `user`, password `live` (live-config's default). greetd logs it
in by itself: `piloti-live-autologin.service` runs at every boot after
live-config and before greetd, creates the user if it is missing and writes
`/etc/greetd/config.toml` with an `initial_session` for it (`piloti-session`).
greetd runs that session once; Log Out ends it and greetd shows Piloti's login
screen (`piloti-greeter`, the same `LoginScreenApp` as `piloti-login`). If it
asks for a login, use `user` / `live`, then read
`journalctl -b -u piloti-live-autologin -u greetd`.

## Boot splash

The image boots with Plymouth. Its theme `piloti` lives in
`data/files/usr/share/plymouth/themes/piloti/` (shipped by the `.deb`, so edit
`piloti.plymouth` and the PNGs there, then rebuild the `.deb` and the image; a
missing `piloti.plymouth` is derived from bgrt by the hook, which also copies
any image the folder lacks): it is `bgrt`
(Plymouth's `two-step` module with `UseFirmwareBackground=true`, so the firmware
logo stays) plus the Piloti logo and name as a watermark and a spinner, on the
Piloti dark blue. Optionally regenerate the images with `sh scripts/generate-plymouth-theme.sh`.
The kernel line (`build-image.sh`, `--bootappend-live`) has `quiet splash
loglevel=3 systemd.show_status=false`; `kernel.printk` and systemd's
`ShowStatus=no` are set in `includes.chroot`. The GRUB and isolinux menus are
still shown (their entries use the same quiet line).

## Caveats

- Written without access to Debian's mirrors, so the build itself has **not been
  run yet**: the first run may need a fix (a package name, a live-build option).
  `--check` and the workflow's log say where.
- The autologin user is the live user `user`. A system installed with Calamares logs
  its own user in (see above); a system installed with the Debian
  installer shows Piloti's login screen (greetd).
- The Calamares installer has not been run yet: see the *Tests VM* lines in `docs/BUGS.md`.
