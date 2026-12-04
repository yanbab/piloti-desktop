#!/bin/sh
# Build the .deb inside the Linux VM.
#
#   scripts/vm-build.sh run   from the shared folder; the .deb lands in its dist/
#
# The shared folder's node_modules are the host's (macOS binaries), so
# `npm run build:deb` fails there. This copies the sources to a folder of its
# own, installs Linux node_modules in it, builds, and copies the .deb back.
set -eu

if [ "${1:-}" != run ]; then
  sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/try.conf"
[ ! -f "$HERE/try.local.conf" ] || . "$HERE/try.local.conf"
SHARED="${PILOTI_SHARED:-$(cd "$HERE/.." && pwd)}"
BUILD="${PILOTI_BUILD:-$(eval echo "$PILOTI_BUILD_DEFAULT")}"
OUT="${PILOTI_OUT:-$SHARED/dist}"

mkdir -p "$BUILD"
# `rsync --delete` below mirrors into BUILD: it must never be the sources.
if [ "$(cd "$BUILD" && pwd -P)" = "$(cd "$SHARED" && pwd -P)" ]; then
  echo "PILOTI_BUILD must not be the source folder" >&2
  exit 1
fi
# The copy has no .git: count the commits since the release here.
if [ -z "${PILOTI_REVISION:-}" ]; then
  version="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$SHARED/package.json" | head -1)"
  PILOTI_REVISION="$(git -c safe.directory="$SHARED" -C "$SHARED" rev-list --count "v$version..HEAD" 2>/dev/null || true)"
fi
export PILOTI_REVISION
rsync -a --delete \
  --exclude node_modules --exclude dist --exclude .git --exclude _docs \
  --exclude test-results --exclude docs/demo --exclude '/.*' \
  "$SHARED"/ "$BUILD"/

cd "$BUILD"
# Reinstall only when the lock file changed.
if ! cmp -s package-lock.json node_modules/.piloti-lock; then
  npm ci --no-audit --no-fund
  cp package-lock.json node_modules/.piloti-lock
fi
rm -rf dist
npm run build:deb

mkdir -p "$OUT"
cp dist/*.deb "$OUT"/
echo "Copied to $OUT: $(cd dist && ls *.deb)"
