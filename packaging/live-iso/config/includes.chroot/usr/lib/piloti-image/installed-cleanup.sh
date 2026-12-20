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
      /usr/share/applications/piloti-install.desktop \
      /etc/xdg/autostart/piloti-install.desktop \
      /usr/lib/piloti-image/live-autologin.sh \
      /usr/lib/piloti-image/launch-installer \
      /usr/lib/piloti-image/install-disk \
      /usr/lib/piloti-image/follow-input-sources \
      /etc/systemd/system/installer.slice \
      /usr/share/glib-2.0/schemas/90_piloti-live.gschema.override
glib-compile-schemas /usr/share/glib-2.0/schemas >/dev/null 2>&1 || true

# Live ssh (password login for the public live user): the installed system's ssh is
# Debian's own. The sshd drop-in is written at live boot, so it should not be in the
# copied image anyway.
systemctl disable piloti-live-ssh.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/piloti-live-ssh.service \
      /etc/systemd/system/multi-user.target.wants/piloti-live-ssh.service \
      /usr/lib/piloti-image/live-ssh.sh \
      /etc/ssh/sshd_config.d/10-piloti-live-debug.conf

# 2. greetd: Piloti's login screen, and the new user logged in at boot
# (initial_session runs once per boot; Log Out brings the greeter back).
# Calamares' "log in automatically" box is not visible to this script, so
# autologin is always on: delete the [initial_session] block to turn it off.
mkdir -p /etc/greetd
{
  cat <<CONF
[terminal]
vt = 1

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

rm -f /usr/bin/calamares_polkit
dpkg-divert --local --rename --remove /usr/bin/calamares_polkit >/dev/null 2>&1 || true

# 3. No live-only packages or leftovers on the installed system.
DEBIAN_FRONTEND=noninteractive apt-get -y purge live-boot live-boot-initramfs-tools \
  live-config live-config-systemd calamares >/dev/null 2>&1 || true
# No file server on a new desktop (gvfs keeps libsmbclient for browsing).
for p in samba winbind; do
  dpkg -s "$p" >/dev/null 2>&1 || continue
  DEBIAN_FRONTEND=noninteractive apt-get -s purge "$p" | grep -E '^Remv (gvfs|piloti-desktop|domicile)' >/dev/null ||
    DEBIAN_FRONTEND=noninteractive apt-get -y purge "$p" >/dev/null 2>&1 || true
done
DEBIAN_FRONTEND=noninteractive apt-get -y autoremove --purge >/dev/null 2>&1 || true
rm -rf /etc/calamares
# The live user does not exist on the installed system; make sure nothing keeps it.
if getent passwd user >/dev/null 2>&1 && [ "$user" != user ]; then
  userdel -r user >/dev/null 2>&1 || true
fi
rm -f /etc/sudoers.d/live
# 4. Regenerate unique SSH host keys so sshd starts cleanly on first boot.
if [ -x /usr/bin/ssh-keygen ]; then
  rm -f /etc/ssh/ssh_host_*_key /etc/ssh/ssh_host_*_key.pub
  ssh-keygen -A >/dev/null 2>&1 || true
fi
# 5. The text consoles get the keyboard chosen in the installer: it is read at boot
# from the keymap saved here.
setupcon --save-only >/dev/null 2>&1 || true
# The splash theme comes from the .deb (data/files) and is the default already
# (the squashfs carries /etc/plymouth); set it again so the final initramfs has it.
plymouth-set-default-theme piloti >/dev/null 2>&1 || true
update-initramfs -u -k all >/dev/null 2>&1 || true
exit 0
