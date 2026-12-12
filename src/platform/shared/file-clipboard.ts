/**
 * The files on the session's clipboard (`piloti-file-clipboard.py`): what is
 * copied here can be pasted in another window or file manager, and back.
 */
import type { FileClipboardBackend, VfsClipboardState } from "@/core/files/vfs-clipboard";
import type { Piloti } from "@/platform/shared/piloti";

const SCRIPT = "/usr/share/piloti-desktop/piloti-file-clipboard.py";

export function createFileClipboard({ processes }: Pick<Piloti, "processes">): FileClipboardBackend {
  return {
    async read() {
      const ran = (await processes.run(["python3", "-I", SCRIPT, "get"])).match({
        Ok: (result) => result,
        Err: (error) => {
          throw new Error(error.message);
        },
      });
      if (ran.code !== 0) throw new Error(ran.stderr.trim());
      return JSON.parse(ran.stdout) as VfsClipboardState | null;
    },
    async write(state) {
      const spawned = await processes.spawn(["python3", "-I", SCRIPT, state ? "set" : "clear"], { stdin: true });
      const child = spawned.match({
        Ok: (started) => started,
        Err: (error) => {
          throw new Error(error.message);
        },
      });
      if (state) child.write(JSON.stringify(state));
      child.closeStdin();
      const ended = await child.exited;
      const code = typeof ended === "number" ? ended : (ended as { code?: number } | undefined)?.code;
      if (code) throw new Error(`exit ${code}`);
    },
  };
}
