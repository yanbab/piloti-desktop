/**
 * piloti-webos: the browser demo's own small operating system. Only the web
 * engine imports this folder (`tests/unit/webos-boundary.test.ts`). The fake
 * `/proc`, the virtual `/usr/bin` and the commands live here.
 */
import type { OsCommand, OsPort } from "@/core/ports/os";
import { WEBOS_SYSNAME } from "@/core/ports/os";
import { parseSystemSample } from "@/core/system/system-stats";
import { demoProc } from "@/platform/web/webos/proc";
import { createSystemCommands } from "@/platform/web/webos/commands/system";
export { BIN_DIR, binScripts, inBin, TERMINAL_COMMAND_NAMES, WEBOS_COMMAND_NAMES } from "@/platform/web/webos/bin";
export { createFileCommands } from "@/platform/web/webos/commands/files";

export const WEBOS_RELEASE = "0.1";

export function createWebOs(commands: readonly OsCommand[] = []): OsPort {
  const identity = () => ({ sysname: WEBOS_SYSNAME, release: WEBOS_RELEASE, machine: "wasm" });
  const byName = new Map<string, OsCommand>();
  const names = () => [...byName.keys()];
  for (const command of [...commands, ...createSystemCommands(identity, names)]) byName.set(command.name, command);
  return {
    identity: async () => identity(),
    listCommands: async () => [...byName.keys()].sort(),
    run: async (argv, options) => {
      const command = byName.get(argv[0] ?? "");
      if (!command) return { code: 127, stdout: "", stderr: `${argv[0] ?? ""}: command not found\n` };
      return command.run(argv.slice(1), options ?? {});
    },
    sample: async () => parseSystemSample(demoProc().sampleText()),
  };
}
