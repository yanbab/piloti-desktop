#!/bin/sh
# Run by Calamares (shellprocess "cleanup") inside the INSTALLED system: undo
# everything that only makes sense on the live medium. $1 = the new user's login.
# Calamares log: /root/.cache/calamares/session.log (live system).
set -u
user=${1:-}

# 1. The live autologin: service, script and launcher.
systemctl disable piloti-live-autologin.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/piloti-live-autologin.service \
      /etc/systemd/system/multi-user.target.wants/piloti-live-autologin.service \
      /usr/lib/piloti-image/live-autologin.sh \
      /usr/lib/piloti-image/piloti-install.desktop \
      /usr/lib/piloti-image/launch-installer

# 2. greetd: Piloti's login screen, and the new user logged in at boot
# (initial_session runs once per boot; Log Out brings the greeter back).
# Calamares' "log in automatically" box is not visible to this script, so
# autologin is always on: delete the [initial_session] block to turn it off.
mkdir -p /etc/greetd
{
  cat <<CONF
[terminal]
vt = 7

[default_session]
command = "/usr/bin/piloti-greeter"
user = "_greetd"
CONF
  if [ -n "$user" ]; then
    cat <<CONF

[initial_session]
command = "/usr/bin/piloti-session"
user = "$user"
CONF
  fi
} > /etc/greetd/config.toml

# 3. No live-only packages or leftovers on the installed system.
DEBIAN_FRONTEND=noninteractive apt-get -y purge live-boot live-boot-initramfs-tools \
  live-config live-config-systemd calamares >/dev/null 2>&1 || true
DEBIAN_FRONTEND=noninteractive apt-get -y autoremove --purge >/dev/null 2>&1 || true
rm -rf /etc/calamares
# The live user does not exist on the installed system; make sure nothing keeps it.
if getent passwd user >/dev/null 2>&1 && [ "$user" != user ]; then
  userdel -r user >/dev/null 2>&1 || true
fi
rm -f /etc/sudoers.d/live
update-initramfs -u -k all >/dev/null 2>&1 || true
exit 0
