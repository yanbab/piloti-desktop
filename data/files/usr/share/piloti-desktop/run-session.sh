#!/bin/sh
# Run the desktop as a display manager session, with an exit status the display
# manager can act on.
#
# SDDM reads a session's exit status 1 as a failed login: it keeps the screen of
# the ended session, with no greeter and no new autologin. Domicile exits 1 when
# it is asked to stop. `loginctl terminate-session` ends the same way, because it
# hangs up SDDM's own session helper. So Log Out signals this script
# (PILOTI_SESSION_PID), which stops the desktop, and status 1 becomes 0.
#
# Usage: run-session.sh <command> [args...]
export PILOTI_SESSION_PID=$$

# Load centralized session resource priority settings (if present).
# Defaults match /etc/default/piloti-session.
PILOTI_SESSION_CPU_WEIGHT="${PILOTI_SESSION_CPU_WEIGHT:-500}"
PILOTI_SESSION_IO_WEIGHT="${PILOTI_SESSION_IO_WEIGHT:-500}"
PILOTI_SESSION_OOM_PREFERENCE="${PILOTI_SESSION_OOM_PREFERENCE:-avoid}"
if [ -f /etc/default/piloti-session ]; then
  # shellcheck source=/dev/null
  . /etc/default/piloti-session
fi

# Run inside a prioritized systemd user scope when cgroup v2 user scopes work.
scope_cmd=""
if command -v systemd-run >/dev/null 2>&1 \
   && systemd-run --user --scope --quiet \
        -p "CPUWeight=${PILOTI_SESSION_CPU_WEIGHT}" \
        -p "IOWeight=${PILOTI_SESSION_IO_WEIGHT}" \
        -p "ManagedOOMPreference=${PILOTI_SESSION_OOM_PREFERENCE}" \
        -- true 2>/dev/null; then
  scope_cmd="systemd-run --user --scope --quiet --unit=piloti-session-${$} --description=Piloti-Desktop-Session -p CPUWeight=${PILOTI_SESSION_CPU_WEIGHT} -p IOWeight=${PILOTI_SESSION_IO_WEIGHT} -p ManagedOOMPreference=${PILOTI_SESSION_OOM_PREFERENCE} --"
fi

# A background job starts with /dev/null as input and SIGINT and SIGQUIT ignored,
# which every program of the desktop would inherit: put both back.
# A shell that starts a background job from /dev/null (dash does it before
# applying the job's own redirections) would also lose the standard input: keep
# it on descriptor 3.
exec 3<&0
if env --default-signal=INT,QUIT true 2>/dev/null; then
  ${scope_cmd} env --default-signal=INT,QUIT "$@" <&3 3<&- &
else
  ${scope_cmd} "$@" <&3 3<&- &
fi
exec 3<&-
desktop=$!
trap 'kill -TERM "${desktop}" 2>/dev/null' HUP INT TERM

# A trapped signal cuts `wait` short: wait again while the desktop is up.
while :; do
  wait "${desktop}"
  status=$?
  kill -0 "${desktop}" 2>/dev/null || break
done

[ "${status}" -ne 1 ] || status=0
exit "${status}"
