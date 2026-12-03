#!/bin/sh
# Run by Calamares (shellprocess "cleanup") inside the INSTALLED system: undo
# everything that only makes sense on the live medium. $1 = the new user's login.
# Calamares log: /root/.cache/calamares/session.log (live system).
set -u
user=${1:-}

# 1. The live autologin: service, script, static SDDM drop-ins, launcher.
systemctl disable piloti-live-autologin.service >/dev/null 2>&1 || true
rm -f /etc/systemd/system/piloti-live-autologin.service \
      /etc/systemd/system/multi-user.target.wants/piloti-live-autologin.service \
      /etc/sddm.conf.d/10-piloti-autologin.conf \
      /etc/sddm.conf.d/zz-piloti-autologin.conf \
      /usr/lib/piloti-image/live-autologin.sh \
      /usr/lib/piloti-image/piloti-install.desktop \
      /usr/lib/piloti-image/launch-installer
sed -i '/^\(User\|Session\|Relogin\)=/d' /etc/sddm.conf 2>/dev/null || true

# 2. SDDM logs the new user into Piloti (Log Out brings the greeter back).
if [ -n "$user" ]; then
  mkdir -p /etc/sddm.conf.d
  cat > /etc/sddm.conf.d/10-piloti-autologin.conf <<CONF
[Autologin]
User=$user
Session=piloti.desktop
Relogin=false
CONF
fi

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
