/**
 * The installer's disks: reads `lsblk --json --bytes` and the partition layout
 * `install-disk` writes. Pure: the machine is read by the caller.
 */

export const MIN_DISK_BYTES = 20 * 1024 ** 3;
export const MIB = 1024 ** 2;

export interface InstallDisk {
  /** `/dev/vda`. */
  path: string;
  name: string;
  model: string;
  sizeBytes: number;
  removable: boolean;
  /** Why it cannot be chosen; `null` when it can. */
  blocked: "too-small" | "live-medium" | "in-use" | "read-only" | null;
}

interface LsblkNode {
  name?: string;
  path?: string;
  type?: string;
  size?: number | string;
  model?: string | null;
  rm?: boolean | string | number;
  ro?: boolean | string | number;
  mountpoints?: Array<string | null>;
  children?: LsblkNode[];
}

/** Block devices that are not disks to install on: compressed RAM, RAM disks, loop devices, floppies. */
const VIRTUAL_DISK = /^(zram|ram|loop|fd|nbd|md)\d+$/;

const truthy = (value: unknown): boolean => value === true || value === 1 || value === "1" || value === "true";

function mountedAnywhere(node: LsblkNode): string[] {
  const own = (node.mountpoints ?? []).filter((m): m is string => Boolean(m));
  return [...own, ...(node.children ?? []).flatMap(mountedAnywhere)];
}

/**
 * Whole disks from `lsblk -J -b -o NAME,PATH,TYPE,SIZE,MODEL,RM,RO,MOUNTPOINTS`.
 * The disk the live system runs from (`/run/live/medium`) is listed but blocked.
 */
export function parseDisks(json: string): InstallDisk[] {
  let parsed: { blockdevices?: LsblkNode[] };
  try {
    parsed = JSON.parse(json) as { blockdevices?: LsblkNode[] };
  } catch {
    return [];
  }
  const disks: InstallDisk[] = [];
  for (const node of parsed.blockdevices ?? []) {
    if (node.type !== "disk" || !node.name || VIRTUAL_DISK.test(node.name)) continue;
    const sizeBytes = Number(node.size ?? 0);
    const mounts = mountedAnywhere(node);
    let blocked: InstallDisk["blocked"] = null;
    if (truthy(node.ro)) blocked = "read-only";
    else if (mounts.some((m) => m.startsWith("/run/live") || m === "/lib/live/mount/medium")) blocked = "live-medium";
    else if (mounts.length > 0) blocked = "in-use";
    else if (sizeBytes < MIN_DISK_BYTES) blocked = "too-small";
    disks.push({
      path: node.path ?? `/dev/${node.name}`,
      name: node.name,
      model: (node.model ?? "").trim(),
      sizeBytes,
      removable: truthy(node.rm),
      blocked,
    });
  }
  return disks.sort((a, b) => Number(a.blocked !== null) - Number(b.blocked !== null) || a.path.localeCompare(b.path));
}

export interface PartitionPlan {
  /** In MiB from the start of the disk. */
  bios: { start: number; size: number };
  esp: { start: number; size: number };
  root: { start: number; size: number };
}

export const ESP_MIB = 300;

/** GPT with a BIOS boot partition, an ESP and the root: the same on BIOS and UEFI. */
export function planPartitions(diskBytes: number): PartitionPlan | null {
  const totalMiB = Math.floor(diskBytes / MIB);
  // 1 MiB gap, 1 MiB bios_grub, the ESP, and at least 4 GiB of root; 1 MiB left for the backup GPT.
  const rootStart = 1 + 1 + ESP_MIB;
  const rootSize = totalMiB - rootStart - 1;
  if (rootSize < 4096) return null;
  return {
    bios: { start: 1, size: 1 },
    esp: { start: 2, size: ESP_MIB },
    root: { start: rootStart, size: rootSize },
  };
}

/** "238 GB" the way disks are sold (powers of ten). */
export function formatDiskSize(bytes: number): string {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(bytes >= 1e13 ? 0 : 1)} TB`;
  return `${Math.round(bytes / 1e9)} GB`;
}

/** One line of `install-disk --json-progress`. */
export interface InstallEvent {
  step: string;
  percent?: number;
  message?: string;
  error?: string;
  done?: boolean;
}

export function parseInstallEvent(line: string): InstallEvent | null {
  try {
    const parsed = JSON.parse(line) as InstallEvent;
    return typeof parsed.step === "string" ? parsed : null;
  } catch {
    return null;
  }
}
