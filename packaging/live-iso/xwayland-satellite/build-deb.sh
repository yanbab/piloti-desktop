#!/usr/bin/env bash
# Builds a small xwayland-satellite .deb (Debian has no package for it).
# Run it in a Debian trixie container with a recent Rust (rust:1-trixie), as in
# .github/workflows/build-image.yml:
#   debian/iso/xwayland-satellite/build-deb.sh [VERSION] [OUTDIR]
# Source: https://github.com/Supreeeme/xwayland-satellite (MPL-2.0).
# Needs Rust >= 1.88 (trixie's own rustc is too old, hence rustup/the rust image).
set -euo pipefail

VERSION=${1:-0.8.3}
OUT=$(mkdir -p "${2:-.}" && cd "${2:-.}" && pwd)
REVISION=1piloti1
PKG="xwayland-satellite_${VERSION}-${REVISION}_amd64"

work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  ca-certificates curl clang pkg-config dpkg-dev binutils \
  libxcb1-dev libxcb-composite0-dev libxcb-randr0-dev libxcb-res0-dev \
  libxcb-util-dev libxcb-cursor-dev

curl -fsSL "https://github.com/Supreeeme/xwayland-satellite/archive/refs/tags/v${VERSION}.tar.gz" \
  | tar -xz -C "$work"
src="$work/xwayland-satellite-${VERSION}"

# systemd: notify readiness when started as a unit. The decoration font is
# embedded in the binary (no fontconfig feature), so no runtime font needed.
( cd "$src" && cargo build --release --locked --features systemd )

root="$work/$PKG"
install -Dm755 "$src/target/release/xwayland-satellite" "$root/usr/bin/xwayland-satellite"
install -Dm644 "$src/xwayland-satellite.man" "$root/usr/share/man/man1/xwayland-satellite.1"
gzip -9n "$root/usr/share/man/man1/xwayland-satellite.1"
install -Dm644 "$src/LICENSE" "$root/usr/share/doc/xwayland-satellite/copyright"
strip --strip-unneeded "$root/usr/bin/xwayland-satellite"

# Shared-library dependencies, found from the binary itself.
mkdir -p "$work/shlibs/debian"
printf 'Source: x\n\nPackage: x\nArchitecture: any\n' > "$work/shlibs/debian/control"
deps=$(cd "$work/shlibs" && dpkg-shlibdeps -O -e"$root/usr/bin/xwayland-satellite" 2>/dev/null \
  | sed -n 's/^shlibs:Depends=//p')
echo "shared-library dependencies: $deps"

mkdir -p "$root/DEBIAN"
cat > "$root/DEBIAN/control" <<CONTROL
Package: xwayland-satellite
Version: ${VERSION}-${REVISION}
Architecture: amd64
Maintainer: Piloti Desktop <noreply@users.noreply.github.com>
Depends: ${deps:+$deps, }xwayland (>= 2:23.1)
Section: x11
Priority: optional
Homepage: https://github.com/Supreeeme/xwayland-satellite
Description: Rootless Xwayland for Wayland compositors without it
 xwayland-satellite grants rootless Xwayland integration to any Wayland
 compositor implementing xdg_wm_base and viewporter. Built from the upstream
 source for Piloti Desktop, because Debian does not package it.
CONTROL

dpkg-deb --root-owner-group --build "$root" "$OUT/$PKG.deb"
dpkg-deb -I "$OUT/$PKG.deb" | sed -n '1,12p'
echo "built $OUT/$PKG.deb"
