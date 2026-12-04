#!/bin/sh
# Runs at every live boot, after live-config created the live user and before
# greetd starts: make greetd log that exact user into Piloti (initial_session).
# Why at boot: the user is created at boot (live-config), so the name is only
# known now.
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
# with the password "live" (a TTY or the greeter), and its account is unlocked.
echo "$user:live" | chpasswd
passwd -u "$user" >/dev/null 2>&1 || true
echo "live-autologin: live user is '$user' (password: live)"

if [ ! -d "/home/$user/.local/share/flatpak" ] && [ -d /etc/skel/.local/share/flatpak ]; then
  install -d -o "$user" -g "$user" "/home/$user/.local/share"
  cp -a /etc/skel/.local/share/flatpak "/home/$user/.local/share/flatpak"
  chown -R "$user:$user" "/home/$user/.local/share/flatpak"
fi

# greetd runs initial_session once, at the first start: that is the autologin.
# Log Out ends the session and greetd falls back to default_session, Piloti's
# own login screen (piloti-greeter).
session=/usr/bin/piloti-session
test -x "$session" || echo "live-autologin: $session is missing" >&2

mkdir -p /etc/greetd
cat > /etc/greetd/config.toml <<CONF
# Written at every live boot by piloti-live-autologin.service.
[terminal]
vt = 1

[default_session]
command = "/usr/bin/piloti-greeter"
user = "_greetd"

[initial_session]
command = "$session"
user = "$user"
CONF

# "Install Piloti" icon on the live user's desktop (this script only runs on the
# live system: the installer removes it). Piloti shows the XDG Desktop folder.
desktop=$(runuser -u "$user" -- sh -c 'xdg-user-dir DESKTOP 2>/dev/null' || true)
[ -n "$desktop" ] && [ "$desktop" != "/home/$user" ] || desktop="/home/$user/Desktop"
if [ -x /usr/bin/calamares ]; then
  install -d -o "$user" -g "$user" "$desktop"
  # Own launcher (Calamares' one runs pkexec): runs as the live user, no polkit.
  cat > "$desktop/piloti-install.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Install Piloti
Comment=Install Piloti to this computer
Icon=calamares
Exec=/usr/lib/piloti-image/launch-installer
Terminal=false
Categories=System;
DESK
  chown "$user:$user" "$desktop/piloti-install.desktop"
  chmod 0755 "$desktop/piloti-install.desktop"
fi
