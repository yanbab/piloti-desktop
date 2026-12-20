import { parseDisks, parseInstallEvent, type InstallDisk, type InstallEvent } from "@/core/install/disks";
import type { Piloti } from "@/platform/shared/piloti";
import { runText } from "./exec";

const INSTALL_DISK = "/usr/lib/piloti-image/install-disk";

/** The disks of this computer, the one Piloti runs from marked as blocked. */
export async function listInstallDisks(piloti: Piloti): Promise<InstallDisk[]> {
  const out = await runText(piloti, [
    "lsblk", "--json", "--bytes", "--output", "NAME,PATH,TYPE,SIZE,MODEL,RM,RO,MOUNTPOINTS",
  ]);
  return out ? parseDisks(out) : [];
}

/**
 * Runs `install-disk` (root through sudo, the live user has it without a
 * password) and reports each progress line; the last event is returned.
 */
export async function runInstall(
  piloti: Piloti,
  disk: string,
  onEvent: (event: InstallEvent) => void,
): Promise<InstallEvent> {
  const failed: InstallEvent = { step: "error", error: "install-disk could not be started" };
  try {
    const spawned = await piloti.processes.spawn(
      ["sudo", "-n", INSTALL_DISK, "--disk", disk, "--yes", "--json-progress"],
      {},
    );
    return await spawned.match<Promise<InstallEvent>>({
      Ok: async (proc) => {
        let last: InstallEvent = { step: "error", error: "the installation stopped" };
        const reader = proc.stdout.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (value) buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split("\n");
          buffer = done ? "" : (lines.pop() ?? "");
          for (const line of done ? lines.concat(buffer) : lines) {
            const event = parseInstallEvent(line.trim());
            if (!event) continue;
            last = event;
            onEvent(event);
          }
          if (done) break;
        }
        await proc.exited;
        return last;
      },
      Err: async (error) => ({ ...failed, error: error.message || failed.error }),
    });
  } catch (error) {
    return { ...failed, error: error instanceof Error ? error.message : failed.error };
  }
}
