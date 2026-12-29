import { parseDisks, parseInstallEvent, type InstallDisk, type InstallEvent } from "@/core/install/disks";
import type { FirstBootRequest } from "@/core/install/first-boot";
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

export interface RunningInstall {
  /**
   * Hands over the account and settings (one JSON line on `install-disk`'s
   * standard input, never a command line). It may come before or after the
   * copy ends: `install-disk` reads it when it gets there.
   */
  sendConfig(config: FirstBootRequest): void;
  /** The last event: `done`, or an error. */
  finished: Promise<InstallEvent>;
}

/**
 * Starts `install-disk` (root through sudo, the live user has it without a
 * password) and reports each progress line.
 */
export async function startInstall(
  piloti: Piloti,
  disk: string,
  onEvent: (event: InstallEvent) => void,
): Promise<RunningInstall> {
  const failed: InstallEvent = { step: "error", error: "install-disk could not be started" };
  const fail = (error: unknown): RunningInstall => ({
    sendConfig: () => undefined,
    finished: Promise.resolve({ ...failed, error: error instanceof Error && error.message ? error.message : failed.error }),
  });
  try {
    const spawned = await piloti.processes.spawn(
      ["sudo", "-n", INSTALL_DISK, "--disk", disk, "--yes", "--json-progress", "--config-stdin"],
      { stdin: true },
    );
    return spawned.match<RunningInstall>({
      Ok: (proc) => {
        let closed = false;
        const finished = (async (): Promise<InstallEvent> => {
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
          closed = true;
          return last;
        })();
        return {
          sendConfig: (config) => {
            if (closed) return;
            proc.write(new TextEncoder().encode(`${JSON.stringify(config)}\n`));
            proc.closeStdin();
          },
          finished,
        };
      },
      Err: (error) => fail(error),
    });
  } catch (error) {
    return fail(error);
  }
}
