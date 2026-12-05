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

# Load centralized session priority settings (if present).
# Note: we intentionally stay inside the logind session scope (do NOT wrap in
# `systemd-run --user --scope`), because moving the compositor out of
# session-*.scope breaks logind/libseat DRM & input access.
PILOTI_SESSION_IO_CLASS="${PILOTI_SESSION_IO_CLASS:-2}"
PILOTI_SESSION_IO_PRIO="${PILOTI_SESSION_IO_PRIO:-0}"
if [ -f /etc/default/piloti-session ]; then
  # shellcheck source=/dev/null
  . /etc/default/piloti-session
fi

prio_cmd=""
if command -v ionice >/dev/null 2>&1 \
   && ionice -c "${PILOTI_SESSION_IO_CLASS}" -n "${PILOTI_SESSION_IO_PRIO}" true 2>/dev/null; then
  prio_cmd="ionice -c ${PILOTI_SESSION_IO_CLASS} -n ${PILOTI_SESSION_IO_PRIO}"
fi

# A background job starts with /dev/null as input and SIGINT and SIGQUIT ignored,
# which every program of the desktop would inherit: put both back.
# A shell that starts a background job from /dev/null (dash does it before
# applying the job's own redirections) would also lose the standard input: keep
# it on descriptor 3.
exec 3<&0
if env --default-signal=INT,QUIT true 2>/dev/null; then
  ${prio_cmd} env --default-signal=INT,QUIT "$@" <&3 3<&- &
else
  ${prio_cmd} "$@" <&3 3<&- &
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
