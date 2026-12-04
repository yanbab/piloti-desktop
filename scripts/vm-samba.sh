#!/usr/bin/env bash
# Run on the test VM (needs sudo): `vm-samba.sh run`: sets up Samba shares to try Folders' network://.
#   [public]  guest read/write, no login        -> /srv/piloti-guest
#   [private] needs a login (user piloti)       -> /srv/piloti-private
# Password for `piloti` is "piloti" (test VM only). Safe to run again.
set -euo pipefail

if [ "${1:-}" != run ]; then
  sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi

sudo apt-get install -y samba >/dev/null
sudo mkdir -p /srv/piloti-guest /srv/piloti-private
sudo chmod 777 /srv/piloti-guest
echo "hello from a guest share" | sudo tee /srv/piloti-guest/readme.txt >/dev/null
echo "hello from a private share" | sudo tee /srv/piloti-private/secret.txt >/dev/null
sudo mkdir -p /srv/piloti-private/subfolder /srv/piloti-guest/subfolder

id piloti >/dev/null 2>&1 || sudo useradd -M -s /usr/sbin/nologin piloti
sudo chown -R piloti:piloti /srv/piloti-private
printf 'piloti\npiloti\n' | sudo smbpasswd -s -a piloti

sudo sed -i '/^# BEGIN piloti-test/,/^# END piloti-test/d' /etc/samba/smb.conf
sudo tee -a /etc/samba/smb.conf >/dev/null <<'CONF'
# BEGIN piloti-test
[public]
   path = /srv/piloti-guest
   browseable = yes
   read only = no
   guest ok = yes
   force user = nobody

[private]
   path = /srv/piloti-private
   browseable = yes
   read only = no
   guest ok = no
   valid users = piloti
# END piloti-test
CONF
sudo sed -i 's/^\s*map to guest.*/   map to guest = Bad User/' /etc/samba/smb.conf
grep -q 'map to guest' /etc/samba/smb.conf || sudo sed -i '/^\[global\]/a\   map to guest = Bad User' /etc/samba/smb.conf
sudo testparm -s >/dev/null
sudo systemctl enable --now smbd nmbd >/dev/null 2>&1 || true
sudo systemctl restart smbd
echo "Try: smb://localhost/ (lists both), smb://localhost/public (Guest), smb://localhost/private (user piloti / password piloti)."
