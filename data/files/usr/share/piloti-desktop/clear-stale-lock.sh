#!/bin/sh
# Remove an engine profile lock left under another host name.
#
# Chromium's SingletonLock is a link to "<hostname>-<pid>". After the computer is
# renamed, a lock left by a session that did not close cleanly reads as a browser
# on another computer: the engine refuses to start, and every login returns to
# the greeter. A lock under the current host name is left to Chromium.
#
# Usage: clear-stale-lock.sh [domicile state directory]
set -u

state="${1:-${XDG_STATE_HOME:-${HOME}/.local/state}/domicile}"
host="$(uname -n)"

# Domicile keeps its profiles as profile, profile-2... each with a <name>.lock.
for lock in "${state}"/profile*/SingletonLock; do
  [ -L "${lock}" ] || continue
  owner="$(readlink "${lock}")"
  [ "${owner%-*}" != "${host}" ] || continue
  profile="${lock%/SingletonLock}"
  # A running desktop holds an flock on <profile>.lock: leave its profile alone.
  if [ -f "${profile}.lock" ] && command -v flock >/dev/null 2>&1 && ! flock -n "${profile}.lock" true; then
    continue
  fi
  # So is the profile of an engine still running from before the rename.
  if grep -qF -- "--user-data-dir=${profile}" "/proc/${owner##*-}/cmdline" 2>/dev/null; then
    continue
  fi
  rm -f "${profile}/SingletonLock" "${profile}/SingletonSocket" "${profile}/SingletonCookie"
  echo "piloti: removed the browser profile lock left by ${owner} in ${profile}" >&2
done
