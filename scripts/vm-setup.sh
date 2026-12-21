#!/bin/bash
# Run in the VMware VM, right after installing the ISO (needs sudo): `vm-setup.sh run`.
#   vm-setup.sh ip                 print this VM's IP only
#   vm-setup.sh run [--key "<ssh public key>"] [--no-test-deps] [--no-samba]
#
# Sets the VM up for scripts/try.sh and the checks on it:
#   - apt packages: git, build tools, nodejs + npm, rsync, openssh-server, open-vm-tools,
#     jq, curl, shellcheck, and the libraries Playwright's Chromium needs (--no-test-deps skips them);
#   - ssh enabled at boot, your Mac's public key added to ~/.ssh/authorized_keys (--key),
#     and passwordless sudo for this user so try.sh works without a terminal;
#   - `~/.cache/piloti-try` created (the clone try.sh fills);
#   - Samba test shares (vm-samba.sh), unless --no-samba;
#   - at the end, the VM's IP and the lines to paste on the Mac.
# Safe to run again. Test VM only: it relaxes sudo.
set -euo pipefail

# ---- Configuration: edit the package lists here -------------------------------------------
BASE_PKGS=(git ca-certificates curl rsync jq build-essential python3 nodejs npm
  openssh-server open-vm-tools shellcheck unzip xz-utils)
# Chromium's runtime libraries (Playwright's own browser is installed by npm, not here).
TEST_PKGS=(libnss3 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libgbm1 libxkbcommon0
  libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libpango-1.0-0 libcairo2 libasound2t64 xvfb)
MIN_NODE=20                       # major version; a warning below it
CLONE_DIR="$HOME/.cache/piloti-try"
# --------------------------------------------------------------------------------------------

if [ "${1:-}" = ip ]; then
  ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1
  exit 0
fi
if [ "${1:-}" != run ]; then
  sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi
shift
KEY="" TEST_DEPS=1 SAMBA=1
while [ $# -gt 0 ]; do
  case $1 in
    --key) KEY=${2:?--key needs a public key}; shift 2 ;;
    --no-test-deps) TEST_DEPS=0; shift ;;
    --no-samba) SAMBA=0; shift ;;
    *) echo "vm-setup: unknown option $1" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" -ne 0 ] || { echo "vm-setup: run as your normal user, not root (it uses sudo)" >&2; exit 2; }
HERE="$(cd "$(dirname "$0")" && pwd)"
step() { printf '\n==> %s\n' "$*"; }

step "sudo"
sudo -v
if ! sudo -n true 2>/dev/null || [ ! -f "/etc/sudoers.d/piloti-test-$USER" ]; then
  echo "$USER ALL=(ALL) NOPASSWD:ALL" | sudo tee "/etc/sudoers.d/piloti-test-$USER" >/dev/null
  sudo chmod 440 "/etc/sudoers.d/piloti-test-$USER"
  sudo visudo -cf "/etc/sudoers.d/piloti-test-$USER" >/dev/null
fi

step "apt packages"
PKGS=("${BASE_PKGS[@]}")
if [ "$TEST_DEPS" = 1 ]; then PKGS+=("${TEST_PKGS[@]}"); fi
sudo apt-get update -qq
# A package missing on this Debian/Ubuntu release must not stop the rest.
missing=()
for p in "${PKGS[@]}"; do
  apt-cache show "$p" >/dev/null 2>&1 || missing+=("$p")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "not available here, skipped: ${missing[*]}"
  keep=()
  for p in "${PKGS[@]}"; do
    case " ${missing[*]} " in *" $p "*) ;; *) keep+=("$p") ;; esac
  done
  PKGS=("${keep[@]}")
fi
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "${PKGS[@]}"

step "node"
node_v=$(node -v 2>/dev/null || echo none)
echo "node $node_v, npm $(npm -v 2>/dev/null || echo none)"
node_major=${node_v#v}; node_major=${node_major%%.*}
case $node_major in
  '' | *[!0-9]*) node_major=0 ;;
esac
if [ "$node_major" -lt "$MIN_NODE" ]; then
  echo "WARNING: the project needs Node $MIN_NODE or newer; install one (nodesource, nvm) before try.sh."
fi

step "ssh and VMware tools"
sudo systemctl enable --now ssh 2>/dev/null || sudo systemctl enable --now sshd
sudo systemctl enable --now open-vm-tools 2>/dev/null || true
if [ -n "$KEY" ]; then
  mkdir -p ~/.ssh && chmod 700 ~/.ssh
  touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
  grep -qxF "$KEY" ~/.ssh/authorized_keys || echo "$KEY" >> ~/.ssh/authorized_keys
  echo "key added to ~/.ssh/authorized_keys"
fi

step "try.sh clone folder"
mkdir -p "$CLONE_DIR"

if [ "$SAMBA" = 1 ] && [ -f "$HERE/vm-samba.sh" ]; then
  step "samba test shares"
  bash "$HERE/vm-samba.sh" run || echo "samba setup failed (not needed to continue)"
fi

step "network"
# The address of the default route, else the first global IPv4.
IP=$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1)
[ -n "$IP" ] || IP=$(hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9]+\.' | head -1 || true)
[ -n "$IP" ] || { echo "no IPv4 address found: is the VM's network adapter connected (NAT or bridged)?" >&2; exit 1; }
echo "IP: $IP    user: $USER    ssh: $(systemctl is-active ssh 2>/dev/null || systemctl is-active sshd)"

cat <<OUT

Done. On the Mac:

  # 1. let the Mac log in without a password (skip if you passed --key)
  ssh-copy-id $USER@$IP

  # 2. tell try.sh where the VM is (scripts/try.local.conf is ignored by git)
  echo "PILOTI_VM_DEFAULT=$USER@$IP" >> scripts/try.local.conf

  # 3. try the latest main
  sh scripts/try.sh main vm        # or: deb

The IP comes from DHCP and can change: run \`vm-setup.sh ip\` here, or on the Mac
\`vmrun getGuestIPAddress <vmx>\`.
OUT
