#!/bin/sh
# Live debugging only: runs at boot when the kernel line has piloti.ssh=1 (boot menu
# entry "Debug: ssh enabled"), before ssh.service starts. Without that option sshd does
# not run at all on the live system (see ssh.service.d/10-piloti-live.conf).
#
# What it does: makes sure sshd has host keys (the image build deletes them), lets the
# live user log in with its password ("live"), and tells how to connect on the
# consoles (tty2 and the other text logins show it above the login prompt).
# Root cannot log in over ssh. Log: journalctl -t piloti-live-ssh
set -eu
exec 2>&1
tag() { logger -t piloti-live-ssh -- "$*" 2>/dev/null || true; echo "live-ssh: $*"; }

user=$(getent passwd 1000 | cut -d: -f1 || true)
[ -n "$user" ] || user=user
# piloti-live-autologin.service sets this too; do it again in case it did not run.
if getent passwd "$user" >/dev/null 2>&1; then
  echo "$user:live" | chpasswd || true
  passwd -u "$user" >/dev/null 2>&1 || true
fi

# Host keys: the build removes them, and sshd -t refuses to start without one.
ssh-keygen -A >/dev/null

mkdir -p /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/10-piloti-live-debug.conf <<CONF
# Written at boot by live-ssh.sh (piloti.ssh=1). The first value of a keyword wins, and
# the Include of this folder comes first in Debian's sshd_config.
PasswordAuthentication yes
KbdInteractiveAuthentication yes
PermitEmptyPasswords no
PermitRootLogin no
AllowUsers $user
CONF

# Shown by getty/agetty above the login prompt of every text console (\4 = IPv4 address).
mkdir -p /run/issue.d
cat > /run/issue.d/10-piloti-ssh.issue <<ISSUE
ssh is enabled (piloti.ssh=1): ssh $user@\4  or  ssh $user@$(hostname).local   password: live
ISSUE

if ! sshd -t; then
  tag "sshd -t failed: ssh.service will not start (see journalctl -u ssh)"
  exit 0
fi
tag "ssh enabled for '$user' (password authentication)"
