/**
 * `/usr/bin` of piloti-webos: a read-only folder that lists the OS's commands,
 * so `ls /usr/bin`, completion and `which` behave as on Linux. Each entry is a
 * small text stub; the command itself runs through `OsPort.run`.
 */
export const BIN_DIR = "/usr/bin";

/** Every command of the standard set; a test keeps it equal to what `createWebOs` registers. */
export const WEBOS_COMMAND_NAMES: readonly string[] = [
  "cat", "cp", "echo", "ln", "ls", "mkdir", "mv", "pwd", "rm", "rmdir", "touch", "uname", "which",
];

export const inBin = (path: string) => path === BIN_DIR || path.startsWith(`${BIN_DIR}/`);

export function createBin(names: () => readonly string[] = () => WEBOS_COMMAND_NAMES) {
  const stub = (name: string) => `#!/usr/bin/env piloti-webos\n# built-in command: ${name}\n`;
  return {
    list(path: string): { name: string; kind: "file" | "directory" }[] | null {
      if (path !== BIN_DIR) return null;
      return [...names()].sort().map((name) => ({ name, kind: "file" as const }));
    },
    read(path: string): string | null {
      const name = path.slice(BIN_DIR.length + 1);
      return names().includes(name) ? stub(name) : null;
    },
  };
}
