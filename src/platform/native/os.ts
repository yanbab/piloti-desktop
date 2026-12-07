/** The real Linux behind `OsPort`: `uname`, `$PATH` and `/proc` through programs. */
import type { OsPort, OsRunResult } from "@/core/ports/os";
import { LINUX_SYSNAME } from "@/core/ports/os";
import type { Piloti } from "@/platform/shared/piloti";
import { listPathPrograms } from "@/platform/shared/system-commands";
import { readSystemSample } from "@/platform/native/system-stats";

type Host = Pick<Piloti, "vfs" | "processes">;

export function createLinuxOs(piloti: Host): OsPort {
  const text = async (argv: string[]) => {
    const res = await piloti.processes.run(argv);
    return res.match({ Ok: (ran) => (ran.code === 0 ? ran.stdout.trim() : ""), Err: () => "" });
  };
  return {
    identity: async () => ({
      sysname: (await text(["uname", "-s"])) || LINUX_SYSNAME,
      release: await text(["uname", "-r"]),
      machine: await text(["uname", "-m"]),
    }),
    listCommands: () => listPathPrograms(piloti),
    run: async (argv, options) => {
      const command = options?.cwd ? ["sh", "-c", 'cd "$1" && shift && exec "$@"', "sh", options.cwd, ...argv] : [...argv];
      const res = await piloti.processes.run(command);
      return res.match<OsRunResult>({
        Ok: (ran) => ({ code: ran.code ?? 0, stdout: ran.stdout ?? "", stderr: ran.stderr ?? "" }),
        Err: (error) => ({ code: 127, stdout: "", stderr: `${argv[0]}: ${error.message}\n` }),
      });
    },
    sample: () => readSystemSample(piloti),
  };
}
