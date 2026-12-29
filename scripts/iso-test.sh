#!/bin/bash
# iso-test.sh: install a Piloti ISO to a virtual disk in QEMU, in BIOS and in UEFI mode, and check it.
#
#   scripts/iso-test.sh packaging/live-iso/output/piloti-live_X-trixie.iso [--mode bios|uefi|both]
#                       [--out DIR] [--keep] [--boot-wait SECONDS]
#
# For each mode:
#   1. boot the ISO (virtual disk 24 GB, ssh forwarded to 127.0.0.1:2222; the live user is user/live);
#   2. over ssh, run `install-disk --json-progress` on /dev/vda and require the final "done" event;
#   3. still in the live system, mount the new disk and check it: first-boot marker, no live user,
#      greetd without initial_session, fstab by UUID, GRUB in the MBR (BIOS) and the EFI removable path;
#   4. power off, boot the DISK ALONE with the same firmware, wait, take a screenshot of the screen
#      (OUT/<mode>-first-boot.ppm): the first boot must show something (not a black or empty
#      screen). The first-boot assistant itself is for a person to look at in that picture.
# Needs: qemu-system-x86_64, sshpass, python3, and for UEFI the OVMF firmware (apt: ovmf). KVM is used when
# /dev/kvm is there; without it everything is about 10 times slower (raise --boot-wait).
# Exit status is 0 only if every mode passed. Not run in CI by default: see .github/workflows/build-image.yml.
set -euo pipefail

ISO="" MODE=both OUT=iso-test-out KEEP=0 BOOT_WAIT=${BOOT_WAIT:-600} PORT=${PORT:-2222}
while [ $# -gt 0 ]; do
  case $1 in
    --mode) MODE=$2; shift 2 ;;
    --out) OUT=$2; shift 2 ;;
    --keep) KEEP=1; shift ;;
    --boot-wait) BOOT_WAIT=$2; shift 2 ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "iso-test: unknown option $1" >&2; exit 2 ;;
    *) ISO=$1; shift ;;
  esac
done
[ -f "$ISO" ] || { echo "usage: $0 <iso> [--mode bios|uefi|both] [--out DIR]" >&2; exit 2; }
for tool in qemu-system-x86_64 qemu-img sshpass python3; do
  command -v "$tool" >/dev/null || { echo "iso-test: $tool is missing" >&2; exit 2; }
done
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)

ACCEL=tcg; [ -w /dev/kvm ] && ACCEL=kvm
CPU=max; [ "$ACCEL" = kvm ] && CPU=host
SSH=(sshpass -p live ssh -p "$PORT" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=5 -o LogLevel=ERROR user@127.0.0.1)
FAILED=0 SNAP_FAIL=0
QEMU_PID=""

ovmf_code() { for f in /usr/share/OVMF/OVMF_CODE_4M.fd /usr/share/OVMF/OVMF_CODE.fd /usr/share/edk2/ovmf/OVMF_CODE.fd /usr/share/qemu/OVMF.fd; do [ -f "$f" ] && { echo "$f"; return; }; done; return 1; }
ovmf_vars() { for f in /usr/share/OVMF/OVMF_VARS_4M.fd /usr/share/OVMF/OVMF_VARS.fd /usr/share/edk2/ovmf/OVMF_VARS.fd; do [ -f "$f" ] && { echo "$f"; return; }; done; return 1; }

# start_vm <mode> <with-iso: 1|0>
start_vm() {
  local mode=$1 with_iso=$2 work=$OUT/$1
  local args=(-machine "q35,accel=$ACCEL" -cpu "$CPU" -smp 2 -m 3G -display none -no-reboot
    -drive "file=$work/disk.qcow2,if=virtio,format=qcow2"
    -netdev "user,id=n0,hostfwd=tcp:127.0.0.1:$PORT-:22" -device virtio-net-pci,netdev=n0
    -device virtio-vga -serial "file:$work/serial-$with_iso.log"
    -monitor "unix:$work/monitor.sock,server,nowait")
  if [ "$with_iso" = 1 ]; then
    if [ "$mode" = uefi ]; then
      # Once the disk is installed, its own boot entry (NVRAM) would win over -boot d: the CD goes first by bootindex.
      args+=(-drive "file=$ISO,media=cdrom,if=none,id=cd0,readonly=on" -device ide-cd,drive=cd0,bootindex=0)
    else
      args+=(-cdrom "$ISO" -boot d)
    fi
  fi
  if [ "$mode" = uefi ]; then
    args+=(-drive "if=pflash,format=raw,readonly=on,file=$(ovmf_code)" -drive "if=pflash,format=raw,file=$work/OVMF_VARS.fd")
  fi
  qemu-system-x86_64 "${args[@]}" >"$work/qemu-$with_iso.log" 2>&1 &
  QEMU_PID=$!
}
stop_vm() { [ -n "$QEMU_PID" ] && kill "$QEMU_PID" 2>/dev/null || true; wait "$QEMU_PID" 2>/dev/null || true; QEMU_PID=""; }
trap stop_vm EXIT

wait_ssh() {
  local deadline=$((SECONDS + BOOT_WAIT))
  until "${SSH[@]}" true 2>/dev/null; do
    kill -0 "$QEMU_PID" 2>/dev/null || { echo "  qemu exited before ssh came up"; return 1; }
    [ $SECONDS -lt $deadline ] || { echo "  no ssh after ${BOOT_WAIT}s"; return 1; }
    sleep 5
  done
}

screenshot() { # <file.ppm>
  python3 - "$OUT/$1/monitor.sock" "$2" <<'PY'
import socket, sys, time
s = socket.socket(socket.AF_UNIX); s.connect(sys.argv[1]); s.settimeout(5)
time.sleep(0.5); s.recv(4096)
s.sendall(("screendump %s\n" % sys.argv[2]).encode()); time.sleep(2)
PY
}

# The check on the new disk, run on the live system as root (a here-document over ssh).
CHECK='
set -u; ok=1
fail() { echo "  FAIL: $*"; ok=0; }
mkdir -p /mnt/t && mount /dev/vda3 /mnt/t && mount /dev/vda2 /mnt/t/boot/efi || { echo "  FAIL: cannot mount the new disk"; exit 1; }
[ -e /mnt/t/var/lib/piloti/first-boot ] || fail "no first-boot marker"
grep -q "^user:" /mnt/t/etc/passwd && fail "the live user is in the installed system"
grep -q "initial_session" /mnt/t/etc/greetd/config.toml && fail "greetd has an initial_session"
grep -q "piloti-greeter" /mnt/t/etc/greetd/config.toml || fail "greetd does not start the greeter"
grep -q "^UUID=" /mnt/t/etc/fstab || fail "fstab is not by UUID"
[ -s /mnt/t/etc/machine-id ] && fail "machine-id is not empty"
[ -e /mnt/t/boot/grub/grub.cfg ] || fail "no grub.cfg"
[ -e /mnt/t/boot/efi/EFI/BOOT/BOOTX64.EFI ] || fail "no EFI removable loader"
[ "$(findmnt -no FSTYPE /mnt/t)" = btrfs ] || fail "root is not Btrfs"
for sv in @ @home @snapshots @home-snapshots @log @cache @tmp; do btrfs subvolume list /mnt/t | grep -q " path $sv\$" || fail "no subvolume $sv"; done
btrfs subvolume get-default /mnt/t | grep -q "path @\$" || fail "@ is not the default subvolume"
grep -E "[[:space:]]/[[:space:]]" /mnt/t/etc/fstab | grep -q "subvol=" && fail "fstab: / has a subvol= option"
[ -e /mnt/t/etc/piloti/uki ] && fail "UKI marker on the installed system"
ls /mnt/t/boot/vmlinuz-* >/dev/null 2>&1 || fail "no kernel in /boot of @"
[ -x /mnt/t/etc/grub.d/42_piloti_snapshots ] || fail "no snapshot entries script for GRUB"
[ -x /mnt/t/usr/libexec/piloti-desktop/piloti-snapshot ] || fail "no piloti-snapshot"
[ -e /mnt/t/usr/bin/fwupdmgr ] || fail "no fwupd"
[ -e /mnt/t/usr/lib/piloti-image/firstboot ] || fail "no first-boot service"
[ -e /mnt/t/usr/lib/piloti-image/install-disk ] && fail "install-disk left on the installed system"
[ -e /mnt/t/usr/lib/systemd/system/piloti-firstboot.socket ] || [ -e /mnt/t/etc/systemd/system/piloti-firstboot.socket ] || fail "no first-boot socket unit"
[ -e /mnt/t/etc/systemd/system/sockets.target.wants/piloti-firstboot.socket ] || fail "first-boot socket not enabled"
dd if=/dev/vda bs=512 count=1 2>/dev/null | grep -aq GRUB || fail "no GRUB in the MBR"
umount -R /mnt/t
[ $ok = 1 ] && echo "  checks passed"
[ $ok = 1 ]
'


live_up() { start_vm "$1" 1; wait_ssh; }
live_down() { "${SSH[@]}" 'sudo poweroff' || true; wait "$QEMU_PID" 2>/dev/null || true; QEMU_PID=""; }
# Boot the installed disk until it powers itself off (the marker unit), or give up.
disk_until_poweroff() {
  start_vm "$1" 0
  local deadline=$((SECONDS + BOOT_WAIT))
  while kill -0 "$QEMU_PID" 2>/dev/null; do
    [ $SECONDS -lt $deadline ] || { echo "  the installed system did not power off in ${BOOT_WAIT}s"; stop_vm; return 1; }
    sleep 5
  done
  wait "$QEMU_PID" 2>/dev/null || true; QEMU_PID=""
}
# On the live system: the new disk at /mnt/t as the installed system sees itself (chroot-ready).
MOUNT_DISK='
set -eu
mkdir -p /mnt/t; mount /dev/vda3 /mnt/t; mkdir -p /mnt/t/.snapshots
mount -o subvol=@snapshots /dev/vda3 /mnt/t/.snapshots; mount /dev/vda2 /mnt/t/boot/efi
for m in dev dev/pts proc sys run; do mount --bind /$m /mnt/t/$m; done
'
# A unit that records which root the system booted from and powers off: it tells a snapshot boot from a normal one.
MARKER_ON='
cat > /mnt/t/etc/systemd/system/piloti-test-marker.service <<UNIT
[Unit]
Description=iso-test marker
After=local-fs.target
[Service]
Type=oneshot
ExecStart=/bin/sh -c "findmnt -no SOURCE / > /piloti-test-source; sync; systemctl poweroff"
[Install]
WantedBy=multi-user.target
UNIT
mkdir -p /mnt/t/etc/systemd/system/multi-user.target.wants
ln -sf ../piloti-test-marker.service /mnt/t/etc/systemd/system/multi-user.target.wants/piloti-test-marker.service
'
SNAP=/mnt/t/usr/libexec/piloti-desktop/piloti-snapshot

# Boot a previous state from the GRUB menu, then go back to it for good. Scripts go over ssh on stdin.
snapshot_scenario() { # <mode>
  local mode=$1
  echo "  snapshot: make a restore point, add the marker, write the boot menu"
  { echo "$MOUNT_DISK"; echo "$MARKER_ON"; cat <<EOF
PILOTI_SNAP_ROOT=/mnt/t bash $SNAP create root --kind manual
chroot /mnt/t update-grub >/tmp/update-grub.log 2>&1 || { cat /tmp/update-grub.log; echo "  FAIL: update-grub"; exit 1; }
grep -q "piloti-snapshot-1" /mnt/t/boot/grub/grub.cfg || { echo "  FAIL: no snapshot entry in grub.cfg"; grep -n "submenu\|menuentry" /mnt/t/boot/grub/grub.cfg | head -20; exit 1; }
chroot /mnt/t grub-reboot "piloti-snapshots>piloti-snapshot-1"
sync; umount -R /mnt/t
EOF
  } | "${SSH[@]}" 'sudo bash -s' || return 1
  live_down

  echo "  snapshot: boot the previous state from the menu"
  disk_until_poweroff "$mode" || return 1
  live_up "$mode" || return 1
  { echo "$MOUNT_DISK"; cat <<EOF
src=\$(cat /mnt/t/.snapshots/1/snapshot/piloti-test-source 2>/dev/null || true)
echo "  booted from: \$src"
case "\$src" in *@snapshots/1/snapshot*) ;; *) echo "  FAIL: the previous state did not boot from its snapshot"; exit 1 ;; esac
[ ! -e /mnt/t/piloti-test-source ] || { echo "  FAIL: the normal system ran too"; exit 1; }
echo "  snapshot: go back to it for good"
rm -f /mnt/t/.snapshots/1/snapshot/piloti-test-source
PILOTI_SNAP_ROOT=/mnt/t bash $SNAP rollback 1
sync; umount -R /mnt/t
EOF
  } | "${SSH[@]}" 'sudo bash -s' || return 1
  live_down

  echo "  snapshot: boot the restored system"
  disk_until_poweroff "$mode" || return 1
  live_up "$mode" || return 1
  { echo "$MOUNT_DISK"; cat <<EOF
src=\$(cat /mnt/t/piloti-test-source 2>/dev/null || true)
echo "  booted from: \$src"
[ -n "\$src" ] || { echo "  FAIL: the restored system did not boot"; exit 1; }
case "\$src" in *@snapshots*) echo "  FAIL: still booted from a snapshot"; exit 1 ;; esac
[ -d /mnt/t/.snapshots/2/snapshot ] || { echo "  FAIL: the system before the return was not kept"; exit 1; }
rm -f /mnt/t/etc/systemd/system/piloti-test-marker.service /mnt/t/etc/systemd/system/multi-user.target.wants/piloti-test-marker.service /mnt/t/piloti-test-source
sync; umount -R /mnt/t
echo "  snapshot scenario passed"
EOF
  } | "${SSH[@]}" 'sudo bash -s'
}

run_mode() {
  local mode=$1 work=$OUT/$1
  echo "== $mode"
  rm -rf "$work"; mkdir -p "$work"
  qemu-img create -q -f qcow2 "$work/disk.qcow2" 24G
  if [ "$mode" = uefi ]; then cp "$(ovmf_vars)" "$work/OVMF_VARS.fd"; fi

  echo "  boot the ISO"
  start_vm "$mode" 1
  wait_ssh || return 1
  if [ "$mode" = uefi ]; then "${SSH[@]}" 'test -d /sys/firmware/efi' || { echo "  the live system did not boot in UEFI mode"; return 1; }
  else "${SSH[@]}" '! test -d /sys/firmware/efi' || { echo "  the live system booted in UEFI mode"; return 1; }; fi

  echo "  install-disk"
  "${SSH[@]}" 'sudo /usr/lib/piloti-image/install-disk --disk /dev/vda --yes --json-progress' | tee "$work/install.jsonl" | tail -n 2
  tail -n 1 "$work/install.jsonl" | grep -q '"done":true' || { echo "  install-disk did not end with done"; "${SSH[@]}" 'sudo tail -n 40 /var/log/piloti-install.log' || true; return 1; }

  echo "  checks on the new disk"
  "${SSH[@]}" "sudo bash -c '$CHECK'" || return 1
  if snapshot_scenario "$mode"; then :; else echo "  snapshot scenario FAILED"; SNAP_FAIL=1; fi
  # The scenario ends with the live system up; after a failure it may be down.
  if [ -n "$QEMU_PID" ] && kill -0 "$QEMU_PID" 2>/dev/null; then live_down; else QEMU_PID=""; fi

  echo "  boot the disk alone"
  start_vm "$mode" 0
  if [ "$ACCEL" = kvm ]; then sleep 90; else sleep 300; fi
  kill -0 "$QEMU_PID" 2>/dev/null || { echo "  the installed system stopped (see $work/qemu-0.log)"; return 1; }
  screenshot "$mode" "$work/first-boot.ppm"
  # A screen with one colour (black) means no greeter and no firmware: the file is then tiny once compressed.
  python3 - "$work/first-boot.ppm" "$mode" <<'PY' || { echo "  the screen is blank: look at $work/first-boot.ppm"; return 1; }
import base64, re, struct, sys, zlib
data = open(sys.argv[1], "rb").read()
m = re.match(rb"P6\s+(\d+)\s+(\d+)\s+255\s", data)
w, h = int(m.group(1)), int(m.group(2))
pixels = data[m.end():]
distinct = len(set(pixels[i:i + 3] for i in range(0, len(pixels), 3 * 97)))
print("  screen %dx%d: %d distinct colours sampled" % (w, h, distinct))
# A quarter-size PNG in the log (the artifact may not be reachable): base64 between the markers.
f = 4
rows = b"".join(b"\0" + b"".join(pixels[(y * w + x) * 3:(y * w + x) * 3 + 3] for x in range(0, w, f)) for y in range(0, h, f))
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", len(range(0, w, f)), len(range(0, h, f)), 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")
print("PNG-BEGIN-%s" % sys.argv[2]); print(base64.b64encode(png).decode()); print("PNG-END")
sys.exit(0 if distinct > 3 else 1)
PY
  stop_vm
  [ "$SNAP_FAIL" = 0 ] || return 1
  echo "  $mode: passed (screenshot $work/first-boot.ppm: the first-boot assistant should be on it)"
}

for mode in bios uefi; do
  [ "$MODE" = both ] || [ "$MODE" = "$mode" ] || continue
  if [ "$mode" = uefi ] && ! ovmf_code >/dev/null; then echo "== uefi: OVMF is missing (apt install ovmf)"; FAILED=1; continue; fi
  if ! run_mode "$mode"; then echo "  $mode: FAILED (logs in $OUT/$mode)"; FAILED=1; fi
  stop_vm
  [ "$KEEP" = 1 ] || rm -f "$OUT/$mode/disk.qcow2"
done
exit $FAILED
