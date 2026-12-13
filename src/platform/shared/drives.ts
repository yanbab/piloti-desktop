/**
 * The removable drives, as `hardware().drives`, on their own: Folders needs
 * nothing else of the machine, and the rest (sound, Wi-Fi, Bluetooth…) is a
 * sixth of the code its window would load to open.
 */
import { ejectSystemDrive, mountSystemDrive, watchSystemDrives } from "@/platform/native/drives";
import type { Hardware } from "@/core/ports/hardware";

export const nativeDrives: Hardware["drives"] = {
  watch: watchSystemDrives,
  mount: mountSystemDrive,
  eject: ejectSystemDrive,
};

let current = nativeDrives;

/** Called by `setHardware`. */
export function setDrives(next: Hardware["drives"]): void {
  current = next;
}

export const drives = (): Hardware["drives"] => current;
