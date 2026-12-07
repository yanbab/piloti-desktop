/**
 * piloti-webos: the browser demo's own small operating system. Only the web
 * engine imports this folder (`tests/unit/webos-boundary.test.ts`). The fake `/proc` lives here;
 * commands and `/usr/bin` move here in the next steps.
 */
import type { OsCommand, OsPort } from "@/core/ports/os";
import { WEBOS_SYSNAME } from "@/core/ports/os";
import { parseSystemSample } from "@/core/system/system-stats";
import { demoProc } from "@/platform/web/webos/proc";
export { createFileCommands } from "@/platform/web/webos/commands/files";

export const WEBOS_RELEASE = "0.1";

export function createWebOs(commands: readonly OsCommand[] = []): OsPort {
  const byName = new Map(commands.map((command) => [command.name, command]));
  return {
    identity: async () => ({ sysname: WEBOS_SYSNAME, release: WEBOS_RELEASE, machine: "wasm" }),
    listCommands: async () => [...byName.keys()].sort(),
    run: async (argv, options) => {
      const command = byName.get(argv[0] ?? "");
      if (!command) return { code: 127, stdout: "", stderr: `${argv[0] ?? ""}: command not found\n` };
      return command.run(argv.slice(1), options ?? {});
    },
    sample: async () => parseSystemSample(demoProc().sampleText()),
  };
}
