#!/bin/bash
# Run on the Mac: `vm-create.sh <iso> [name] [options]` makes a VMware Fusion VM that boots straight
# from a Piloti ISO (blank disk, UEFI or BIOS, 3D acceleration, NAT), and starts it.
#
#   scripts/vm-create.sh packaging/live-iso/output/piloti-live_X-trixie.iso
#   scripts/vm-create.sh piloti.iso "Piloti test" --cpus 4 --ram 8192 --disk 40 --bios --no-start
#
#   --cpus N (2)  --ram MB (2048)  --disk GB (20)  --vram MB (512)  --dir FOLDER (Virtual Machines.localized)
#   --bios        legacy BIOS instead of UEFI       --no-start   write the files, do not power on
#   --force       replace a VM of the same name
# Then, in the VM: install, reboot, and run scripts/vm-setup.sh (it prints the IP for try.conf).
# `vm-create.sh --ip <name>` prints the IP of a running VM made by this script.

# ---- Configuration (defaults; each can be overridden with the options above) ----
CPUS=2          # virtual CPUs
RAM=2048        # memory in MB
DISK=20         # disk size in GB
VRAM=512        # video memory in MB
FIRMWARE=efi    # efi or bios
DIR="$HOME/Virtual Machines.localized"
# ----------------------------------------------------------------------------------
set -euo pipefail

FUSION="/Applications/VMware Fusion.app/Contents/Library"
VMRUN="$FUSION/vmrun"
VDISK="$FUSION/vmware-vdiskmanager"

if [ "${1:-}" = --ip ]; then
  vmx="$DIR/${2:?name}.vmwarevm/${2}.vmx"
  exec "$VMRUN" getGuestIPAddress "$vmx" -wait
fi
if [ $# -eq 0 ] || [ "$1" = -h ] || [ "$1" = --help ]; then
  sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0
fi

ISO=$1; shift
NAME="Piloti $(date +%Y-%m-%d)"
if [ $# -gt 0 ] && [ "${1#-}" = "$1" ]; then NAME=$1; shift; fi
START=1 FORCE=0
while [ $# -gt 0 ]; do
  case $1 in
    --cpus) CPUS=$2; shift 2 ;;
    --ram) RAM=$2; shift 2 ;;
    --disk) DISK=$2; shift 2 ;;
    --vram) VRAM=$2; shift 2 ;;
    --dir) DIR=$2; shift 2 ;;
    --bios) FIRMWARE=bios; shift ;;
    --no-start) START=0; shift ;;
    --force) FORCE=1; shift ;;
    *) echo "vm-create: unknown option $1" >&2; exit 2 ;;
  esac
done

[ -f "$ISO" ] || { echo "vm-create: no such ISO: $ISO" >&2; exit 2; }
ISO="$(cd "$(dirname "$ISO")" && pwd)/$(basename "$ISO")"
[ -x "$VMRUN" ] || { echo "vm-create: VMware Fusion not found in /Applications" >&2; exit 2; }
case $NAME in */* | *\"*) echo "vm-create: bad VM name" >&2; exit 2 ;; esac

BUNDLE="$DIR/$NAME.vmwarevm"
VMX="$BUNDLE/$NAME.vmx"
if [ -e "$BUNDLE" ]; then
  [ "$FORCE" = 1 ] || { echo "vm-create: $BUNDLE exists (use --force to replace it)" >&2; exit 1; }
  "$VMRUN" stop "$VMX" hard 2>/dev/null || true
  rm -rf "$BUNDLE"
fi
mkdir -p "$BUNDLE"

"$VDISK" -c -s "${DISK}GB" -a lsilogic -t 0 "$BUNDLE/disk.vmdk" >/dev/null

cat > "$VMX" <<VMX
.encoding = "UTF-8"
config.version = "8"
virtualHW.version = "21"
displayName = "$NAME"
guestOS = "arm-debian12-64"
firmware = "$FIRMWARE"
numvcpus = "$CPUS"
memsize = "$RAM"
sata0.present = "TRUE"
sata0:0.present = "TRUE"
sata0:0.fileName = "disk.vmdk"
sata0:1.present = "TRUE"
sata0:1.deviceType = "cdrom-image"
sata0:1.fileName = "$ISO"
sata0:1.startConnected = "TRUE"
bios.bootOrder = "cdrom,hdd"
ethernet0.present = "TRUE"
ethernet0.connectionType = "nat"
ethernet0.virtualDev = "e1000e"
ethernet0.addressType = "generated"
mks.enable3d = "TRUE"
svga.graphicsMemoryKB = "$((VRAM * 1024))"
svga.autodetect = "TRUE"
usb.present = "TRUE"
usb_xhci.present = "TRUE"
tools.syncTime = "TRUE"
isolation.tools.copy.disable = "FALSE"
isolation.tools.paste.disable = "FALSE"
hgfs.mapRootShare = "FALSE"
VMX

# amd64 ISO: pick the guest type that matches the host.
if [ "$(uname -m)" != arm64 ]; then
  sed -i '' 's/arm-debian12-64/debian12-64/' "$VMX"
else
  echo "vm-create: warning: Apple Silicon host. An amd64 Piloti ISO will not boot here (VMware cannot emulate x86)." >&2
fi

echo "VM written: $VMX"
if [ "$START" = 1 ]; then
  "$VMRUN" -T fusion start "$VMX" gui
  echo "Started. After the install and a reboot, run scripts/vm-setup.sh in the VM."
  echo "Its IP, from the Mac:  scripts/vm-create.sh --ip \"$NAME\""
fi
