# Debian image with Piloti

Builds a bootable Debian ISO (live system, optional installer) with Piloti
Desktop, [Domicile](https://domicile-desktop.com/), SDDM autologin into the
Piloti session, a French Mac keyboard, and your own packages and files.

It does **not compile anything**. The image is assembled from `.deb` files that
already exist: Debian's packages, Domicile's apt repository
(`https://packages.domicile-desktop.com/apt current main`) and the
`piloti-desktop` `.deb` of a GitHub release. Tool: [live-build](https://live-team.pages.debian.net/live-manual/)
(chosen over debos: it makes the bootable hybrid ISO with GRUB/EFI, a package
list, hooks and an `includes.chroot` folder out of the box; debos makes disk
images for VMs, and everything here would be hand-written).

## Easiest: GitHub builds it for you

*Actions ▸ Build image ▸ Run workflow* (`.github/workflows/build-image.yml`).
It also runs when a release is published, and attaches the ISO to it. The ISO
comes out under *Artifacts* of the run (kept 14 days). Nothing runs on your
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

## Your packages and files: `image/custom/`

| What | Where |
|---|---|
| Debian packages | `packages.list`, one name per line |
| Your own `.deb` files | `debs/` (installed with their dependencies) |
| Files copied into the system | `files/`, as the system tree: `files/etc/…`, `files/etc/skel/…` |
| Scripts run while building | `hooks/*.sh` (run in the image, as root) |
| Other apt repositories | `archives/<name>.list.chroot` + `<name>.key.chroot` (binary key) |
| Settings | `image.conf`: suite, locale, timezone, keyboard, installer |

`image/config/` is the base (package list, SDDM autologin, the session hook);
change it only to change every image. The repository is public: anything in
`custom/` you commit is public too. For private files, keep them uncommitted
and build locally.

Defaults: user `user` / password `live` (live-build's), French locale and
Paris timezone, `fr` layout with the `mac` variant, hostname `piloti`.
The VMware ISO-key swap (`90-mac-iso-swap.hwdb`) is not in the repository:
put it in `custom/files/etc/udev/hwdb.d/` if you want it.

## Debian stable or sid?

Stable (`trixie`) is the default: a given date gives the same packages.
`sid` works with the same config but:

- packages can break from one day to the next (a library is bumped, a package
  is removed), so a build that worked yesterday can fail today;
- two builds a day apart are different images: nothing is reproducible;
- Domicile's repository is built for Debian 13+; on sid a newer library can
  break it (run `--check --distribution sid` first, then boot the ISO);
- sid has no security updates; the Debian installer (`--installer live`) is the
  least tested there.

## X11 apps

Piloti runs X11 apps through `xwayland-satellite` (which needs Debian's
`xwayland`, already in the image). Debian may not package `xwayland-satellite`
for your suite: `--check` prints which of the optional packages exist.
Add the ones that do to `custom/packages.list`.

## Caveats

- Written without access to Debian's mirrors, so the build itself has **not been
  run yet**: the first run may need a fix (a package name, a live-build option).
  `--check` and the workflow's log say where.
- The autologin user is the live user `user`; a system installed with the Debian
  installer has its own user, so SDDM shows its greeter instead.
