#!/bin/sh
# Runs at every live boot, after live-config created the live user and before
# SDDM starts: make SDDM log that exact user into Piloti.
# Why at boot: the user is created at boot (live-config), and a leftover
# /etc/sddm.conf or a later drop-in could override a file fixed at build time.
set -eu

user=$(getent passwd 1000 | cut -d: -f1 || true)
if [ -z "$user" ]; then
  # live-config did not create the user: do it here (login: user / password: live).
  user=user
  useradd -m -u 1000 -s /bin/bash "$user"
  echo "$user:live" | chpasswd
  for g in audio video plugdev netdev cdrom sudo render input; do
    getent group "$g" >/dev/null && usermod -aG "$g" "$user" || true
  done
fi

# Whatever live-config did (or did not do), the live user can always log in
# with the password "live" (a TTY or SDDM prompt), and its account is unlocked.
echo "$user:live" | chpasswd
passwd -u "$user" >/dev/null 2>&1 || true
echo "live-autologin: live user is '$user' (password: live)"

# The session file name SDDM looks for (wayland-sessions, then xsessions).
session=piloti.desktop
test -f "/usr/share/wayland-sessions/$session" || echo "live-autologin: $session is missing" >&2

# An old-style /etc/sddm.conf wins over drop-ins: drop its autologin keys.
if [ -f /etc/sddm.conf ]; then
  sed -i '/^\(User\|Session\|Relogin\)=/d' /etc/sddm.conf
fi

mkdir -p /etc/sddm.conf.d
# "zz-" sorts last, so it wins over every other drop-in.
cat > /etc/sddm.conf.d/zz-piloti-autologin.conf <<CONF
[Autologin]
User=$user
Session=$session
Relogin=false
CONF

# "Install Piloti" icon on the live user's desktop (this script only runs on the
# live system: the installer removes it). Piloti shows the XDG Desktop folder.
desktop=$(runuser -u "$user" -- sh -c 'xdg-user-dir DESKTOP 2>/dev/null' || true)
[ -n "$desktop" ] && [ "$desktop" != "/home/$user" ] || desktop="/home/$user/Desktop"
if [ -x /usr/bin/calamares ]; then
  install -d -o "$user" -g "$user" "$desktop"
  install -o "$user" -g "$user" -m 0755 /usr/lib/piloti-image/piloti-install.desktop "$desktop/piloti-install.desktop"
fi
