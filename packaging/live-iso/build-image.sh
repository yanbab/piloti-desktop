#!/usr/bin/env bash
# Build a Debian live image (ISO) with Piloti Desktop, using live-build.
# Needs root, a Debian host (or Docker: --docker), ~15 GB free disk.
# See packaging/live-iso/README.md.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../.." && pwd)

# Defaults. Override in packaging/live-iso/custom/image.conf, or with the flags below.
DISTRIBUTION=trixie            # trixie (Debian 13, stable) or sid (unstable)
LOCALE=en_US.UTF-8
TIMEZONE=Etc/UTC
KB_LAYOUT=us
KB_VARIANT=
HOSTNAME=piloti
INSTALLER=none                 # none (live only) or live (adds the Debian installer)
MIRROR=http://deb.debian.org/debian/
RELEASE=latest                 # GitHub release to take piloti-desktop_*.deb from
PILOTI_REPO=yanbab/piloti-desktop
DOMICILE_APT=https://packages.domicile-desktop.com/apt
DOMICILE_KEY=https://packages.domicile-desktop.com/domicile.asc
DOMICILE_SUITE=current         # Domicile's suite for Debian 13+ (and sid)

[ -f "$here/custom/image.conf" ] && . "$here/custom/image.conf"

PILOTI_DEB=""
OUTPUT="$here/output"
MODE=build
USE_DOCKER=0
args=("$@")

usage() {
  cat <<USAGE
Usage: packaging/live-iso/build-image.sh [options]
  --check                 do not build: bootstrap a minimal system of the suite and
                          check that the .deb and the package lists install (minutes)
  --distribution SUITE    trixie (default) or sid
  --installer none|live   live adds the Debian installer to the ISO
  --release TAG|latest    piloti-desktop release to download (default: latest)
  --piloti-deb FILE       use this .deb, no download
  --output DIR            where the ISO goes (default: packaging/live-iso/output)
  --docker                run all this in a debian:trixie container (--privileged)
  -h, --help
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --check) MODE=check ;;
    --distribution) DISTRIBUTION=$2; shift ;;
    --installer) INSTALLER=$2; shift ;;
    --release) RELEASE=$2; shift ;;
    --piloti-deb) PILOTI_DEB=$(realpath "$2"); shift ;;
    --output) mkdir -p "$2"; OUTPUT=$(realpath "$2"); shift ;;
    --docker) USE_DOCKER=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

case "$DISTRIBUTION" in trixie|sid) ;; *) echo "DISTRIBUTION: trixie or sid (got $DISTRIBUTION)" >&2; exit 2 ;; esac
case "$INSTALLER" in none|live) ;; *) echo "INSTALLER: none or live" >&2; exit 2 ;; esac
# live-build's installer step needs the loadlin package, which sid no longer has
# ("Package 'loadlin' has no installation candidate"): build without it there.
if [ "$DISTRIBUTION" = sid ] && [ "$INSTALLER" = live ]; then
  echo "warning: the Debian installer is not available on sid (no loadlin package): building without it" >&2
  INSTALLER=none
fi

if [ "$USE_DOCKER" = 1 ]; then
  # Re-run this script, without --docker, inside a Debian container. Paths given
  # with --piloti-deb/--output must be under the repository to be visible there.
  exec docker run --rm --privileged -v "$repo:/work" -w /work debian:trixie \
    bash packaging/live-iso/build-image.sh $(printf '%q ' "${args[@]}" | sed 's/--docker//')
fi

if [ "$(id -u)" != 0 ]; then
  exec sudo -E "$0" "${args[@]}"
fi

log() { printf '\n==> %s\n' "$*"; }

# live-build must be a recent Debian one: Ubuntu's is years older and its options differ.
host_check() {
  . /etc/os-release
  if [ "${ID:-}" != debian ]; then
    echo "This host is ${PRETTY_NAME:-not Debian}: run with --docker (or on Debian 13 / sid)." >&2
    exit 1
  fi
}

need() {
  host_check
  local missing=()
  for tool in "$@"; do command -v "$tool" >/dev/null 2>&1 || missing+=("$tool"); done
  [ ${#missing[@]} = 0 ] && return 0
  command -v apt-get >/dev/null 2>&1 || { echo "missing: ${missing[*]} (use --docker)" >&2; exit 1; }
  log "Installing build tools"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    live-build debootstrap gnupg curl ca-certificates xorriso squashfs-tools zstd \
    dosfstools mtools grub-pc-bin grub-efi-amd64-bin isolinux syslinux-common
}

# --- The piloti-desktop .deb ---------------------------------------------------
fetch_piloti_deb() {
  local dest=$1 api json url
  if [ -n "$PILOTI_DEB" ]; then cp "$PILOTI_DEB" "$dest/"; return; fi
  if compgen -G "$here/custom/debs/piloti-desktop_*.deb" >/dev/null; then
    echo "using the piloti-desktop .deb from packaging/live-iso/custom/debs"; return
  fi
  if [ "$RELEASE" = latest ]; then api="https://api.github.com/repos/$PILOTI_REPO/releases/latest"
  else api="https://api.github.com/repos/$PILOTI_REPO/releases/tags/$RELEASE"; fi
  log "Downloading piloti-desktop ($RELEASE) from GitHub"
  json=$(curl -fsSL ${GITHUB_TOKEN:+-H "Authorization: Bearer $GITHUB_TOKEN"} "$api")
  url=$(printf '%s' "$json" | grep -o '"browser_download_url": *"[^"]*piloti-desktop_[^"]*_all\.deb"' | head -1 | sed 's/.*: *"//; s/"$//')
  [ -n "$url" ] || { echo "no piloti-desktop .deb in release $RELEASE" >&2; exit 1; }
  curl -fsSL -o "$dest/${url##*/}" "$url"
  echo "got ${url##*/}"
}

# Packages from packaging/live-iso/custom/packages.list, comments stripped.
custom_packages() {
  [ -f "$here/custom/packages.list" ] && sed 's/#.*//; /^[[:space:]]*$/d' "$here/custom/packages.list" || true
}

# kmscon is not in Debian 13 (trixie): it is installed from trixie-backports, pinned
# so that only kmscon and libtsm come from there. sid has it in main.
kmscon_pin() {
  printf 'Package: kmscon libtsm*\nPin: release n=trixie-backports\nPin-Priority: 990\n'
}

# --- --check: does it install on this suite? -----------------------------------
if [ "$MODE" = check ]; then
  need debootstrap gnupg curl zstd
  work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
  mkdir -p "$work/debs"; fetch_piloti_deb "$work/debs"
  [ -n "$(ls "$work/debs" 2>/dev/null)" ] || cp "$here"/custom/debs/piloti-desktop_*.deb "$work/debs/"
  # Your .debs (xwayland-satellite...) are checked too, as the build installs them.
  find "$here/custom/debs" -name '*.deb' ! -name 'piloti-desktop_*' -exec cp {} "$work/debs/" \;
  log "Bootstrapping a minimal $DISTRIBUTION"
  debootstrap --variant=minbase --include=ca-certificates,gnupg "$DISTRIBUTION" "$work/root" "$MIRROR"
  sed -i 's/[[:space:]]main$/ main contrib non-free-firmware/' "$work/root/etc/apt/sources.list"
  if [ "$DISTRIBUTION" = trixie ]; then   # kmscon comes from trixie-backports (see kmscon_pin)
    echo "deb $MIRROR trixie-backports main" > "$work/root/etc/apt/sources.list.d/backports.list"
    kmscon_pin > "$work/root/etc/apt/preferences.d/piloti-kmscon.pref"
  fi
  curl -fsSL "$DOMICILE_KEY" | gpg --dearmor > "$work/root/etc/apt/trusted.gpg.d/domicile.gpg"
  echo "deb $DOMICILE_APT $DOMICILE_SUITE main" > "$work/root/etc/apt/sources.list.d/domicile.list"
  cp "$work/debs/"*.deb "$work/root/tmp/"
  { sed 's/#.*//; /^[[:space:]]*$/d' "$here/config/package-lists/piloti.list.chroot"; custom_packages; } > "$work/root/tmp/list"
  chroot "$work/root" sh -ec '
    apt-get update
    echo "--- What the domicile package really depends on:"
    apt-cache show domicile | grep -E "^(Version|Architecture|Depends|Recommends):" || true
    echo "--- Optional packages Piloti uses, in this suite (none = not in Debian):"
    for p in xwayland xwayland-satellite fonts-adwaita tecla wvkbd; do
      printf "%-20s %s\n" "$p" "$(apt-cache policy "$p" | sed -n "s/^  Candidate: //p")"
    done
    echo "--- Simulated install:"
    apt-get install -s --no-install-recommends /tmp/*.deb $(cat /tmp/list)'
  log "OK: the .deb and the package lists install on $DISTRIBUTION"
  exit 0
fi

# --- Build ----------------------------------------------------------------------
need lb debootstrap gnupg curl
build="$here/build"
log "Preparing $build"
rm -rf "$build"; mkdir -p "$build/config" "$OUTPUT"
cp -a "$here/config/." "$build/config/"

# Your files, hooks, packages and repositories.
if [ -d "$here/custom/files" ]; then cp -a "$here/custom/files/." "$build/config/includes.chroot/"; fi
for hook in "$here"/custom/hooks/*; do
  [ -f "$hook" ] || continue
  name=$(basename "$hook"); case "$name" in .gitkeep) continue ;; esac
  case "$name" in *.hook.chroot|*.hook.binary) ;; *) name="$name.hook.chroot" ;; esac
  install -m 0755 "$hook" "$build/config/hooks/live/$name"
done
{ echo "# from packaging/live-iso/custom/packages.list"; custom_packages; } > "$build/config/package-lists/custom.list.chroot"
# Debian installer files (preseed.cfg, ...), used with --installer live.
if [ -d "$here/custom/installer" ]; then
  mkdir -p "$build/config/includes.installer"
  cp -a "$here/custom/installer/." "$build/config/includes.installer/"
  rm -f "$build/config/includes.installer/.gitkeep"
fi
for f in "$here"/custom/archives/*; do [ -f "$f" ] && cp "$f" "$build/config/archives/" || true; done
rm -f "$build/config/includes.chroot/.gitkeep"

# Domicile's apt repository, in the build and in the finished system.
mkdir -p "$build/config/archives" "$build/config/packages.chroot"
curl -fsSL "$DOMICILE_KEY" | gpg --dearmor > "$build/config/archives/domicile.key.chroot"
cp "$build/config/archives/domicile.key.chroot" "$build/config/archives/domicile.key.binary"
echo "deb $DOMICILE_APT $DOMICILE_SUITE main" > "$build/config/archives/domicile.list.chroot"
cp "$build/config/archives/domicile.list.chroot" "$build/config/archives/domicile.list.binary"

# trixie: kmscon from trixie-backports (the live-build suite switch below adds the source).
if [ "$DISTRIBUTION" = trixie ]; then
  kmscon_pin > "$build/config/archives/piloti-kmscon.pref.chroot"
  cp "$build/config/archives/piloti-kmscon.pref.chroot" "$build/config/archives/piloti-kmscon.pref.binary"
fi

# The .deb files: piloti-desktop, then yours (packaging/live-iso/custom/debs).
fetch_piloti_deb "$build/config/packages.chroot"
find "$here/custom/debs" -name '*.deb' -exec cp {} "$build/config/packages.chroot/" \;

lb_args=(
  --distribution "$DISTRIBUTION" --architectures amd64
  --archive-areas "main contrib non-free-firmware"
  --mirror-bootstrap "$MIRROR" --mirror-chroot "$MIRROR" --mirror-binary "$MIRROR"
  --binary-images iso-hybrid --debian-installer "$INSTALLER"
  --apt-recommends false
  # live-build would otherwise install every firmware package of the archive
  # (several hundred MB): the image gets the ones named in the package list.
  --firmware-chroot false --firmware-binary false
  # Domicile's apt repository is https: the chroot needs the CA certificates
  # before live-build adds it, or apt fails with "certificate verify failed".
  --debootstrap-options "--include=ca-certificates,gnupg"
  --chroot-squashfs-compression-type xz
  --image-name piloti --iso-volume PILOTI --iso-application "Piloti Desktop"
  --bootappend-live "boot=live components quiet splash loglevel=0 vt.global_cursor_default=0 consoleblank=0 systemd.show_status=true rd.systemd.show_status=true systemd.log_level=emerg rd.udev.log_level=0 udev.log_level=0 fsck.mode=skip zswap.enabled=0 plymouth.ignore-serial-consoles locales=$LOCALE keyboard-layouts=$KB_LAYOUT keyboard-variants=$KB_VARIANT timezone=$TIMEZONE hostname=$HOSTNAME"
)
# sid has no security or updates suites.
if [ "$DISTRIBUTION" = sid ]; then lb_args+=(--security false --updates false --backports false)
else lb_args+=(--backports true); fi

# Smaller squashfs: 1 MiB blocks with xz (live-build adds the x86 BCJ filter itself).
# Passed through the environment; ignored by live-build versions that do not read it.
export MKSQUASHFS_OPTIONS="-b 1M -Xdict-size 100%"

cd "$build"
log "lb config ($DISTRIBUTION, installer: $INSTALLER)"
lb config noauto "${lb_args[@]}"
log "lb build (downloads packages: 20-60 min)"
lb build 2>&1 | tee "$build/build.log"

iso=$(ls "$build"/*.iso | head -1)
deb=$(ls "$build/config/packages.chroot"/piloti-desktop_*.deb 2>/dev/null | head -1 || true)
ver=""
if [ -n "$deb" ] && command -v dpkg-deb >/dev/null 2>&1; then
  ver=$(dpkg-deb -f "$deb" Version 2>/dev/null | sed 's/-.*//' || true)
fi
if [ -z "$ver" ] && [ -n "$deb" ]; then
  ver=$(basename "$deb" | sed -n 's/^piloti-desktop_\([^_-]*\).*/\1/p')
fi
if [ -n "$ver" ]; then
  out="$OUTPUT/piloti-live_${ver}-${DISTRIBUTION}.iso"
else
  out="$OUTPUT/piloti-live-${DISTRIBUTION}-$(date +%Y%m%d).iso"
fi
mv "$iso" "$out"
( cd "$OUTPUT" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256" )
log "Done: $out ($(du -h "$out" | cut -f1))"
