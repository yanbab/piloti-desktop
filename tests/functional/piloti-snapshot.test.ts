// piloti-snapshot on a real Btrfs image (a loop device): needs root, `btrfs` and `mkfs.btrfs`.
// Skipped everywhere else (a developer's machine, most CI jobs without sudo).
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const canRun =
  process.getuid?.() === 0 &&
  spawnSync("sh", ["-c", "command -v mkfs.btrfs && command -v losetup && grep -qw btrfs /proc/filesystems"]).status === 0;

const SCRIPT = `
set -eu
D=$(mktemp -d); IMG=$D/disk.img; M=$D/mnt
trap 'umount -R "$M" 2>/dev/null; losetup -d "$L" 2>/dev/null; rm -rf "$D"' EXIT
truncate -s 400M "$IMG"; mkfs.btrfs -q -f "$IMG"
L=$(losetup -f --show "$IMG"); mkdir -p "$D/top" "$M"
mount "$L" "$D/top"
for s in @ @home @snapshots @home-snapshots; do btrfs subvolume create "$D/top/$s" >/dev/null; done
btrfs subvolume set-default "$(btrfs subvolume list "$D/top" | awk '$NF=="@"{print $2}')" "$D/top"
umount "$D/top"
mount "$L" "$M"; mkdir -p "$M/home" "$M/.snapshots"
mount -o subvol=@home "$L" "$M/home"; mkdir -p "$M/home/.snapshots"
mount -o subvol=@snapshots "$L" "$M/.snapshots"; mount -o subvol=@home-snapshots "$L" "$M/home/.snapshots"
export PILOTI_SNAP_ROOT=$M
P=$PWD/rootfs/usr/libexec/piloti-desktop/piloti-snapshot
echo v1 > "$M/etc-file"; echo doc1 > "$M/home/a.txt"
$P create root --kind pre-update >/dev/null
echo "reuse:$($P create root --kind pre-update | tail -n1)"
$P create home --kind timeline >/dev/null
echo "unchanged:$($P create home --kind timeline)"
echo doc2 > "$M/home/a.txt"
$P create home --kind timeline >/dev/null
echo "home-v1:$(cat "$M/home/.snapshots/1/snapshot/a.txt")"
echo "pending:$($P list root --json | grep -c pending)"
$P mark ok
echo "marked:$($P list root --json | grep -c '"status":"ok"')"
echo v2 > "$M/etc-file"
$P rollback 1 >/dev/null
echo "kept:$($P list root --json | grep -c pre-rollback)"
echo "prune-ok:$($P prune >/dev/null && echo yes)"
`;

describe.skipIf(!canRun)("piloti-snapshot on Btrfs", () => {
  test("create, reuse, change detection, mark, rollback, prune", () => {
    expect(existsSync("rootfs/usr/libexec/piloti-desktop/piloti-snapshot")).toBe(true);
    const r = spawnSync("bash", ["-c", SCRIPT], { encoding: "utf8" });
    expect(r.stderr.replace(/\n/g, " ")).toBe("");
    expect(r.status).toBe(0);
    const out = r.stdout;
    expect(out).toContain("reuse:piloti-snapshot: root snapshot 1 is recent, reused");
    expect(out).toContain("unchanged:piloti-snapshot: no change in home");
    expect(out).toContain("home-v1:doc1");
    expect(out).toContain("pending:1");
    expect(out).toContain("marked:1");
    expect(out).toContain("kept:1");
    expect(out).toContain("prune-ok:yes");
  });
});
