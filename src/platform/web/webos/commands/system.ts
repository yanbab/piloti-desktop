/** `uname` and `which` of piloti-webos: the OS names itself, and finds its commands. */
import type { OsCommand, OsIdentity } from "@/core/ports/os";

const done = (stdout: string) => ({ code: 0, stdout, stderr: "" });
const fail = (code: number, stderr: string) => ({ code, stdout: "", stderr: `${stderr}\n` });

export function createSystemCommands(identity: () => OsIdentity, names: () => readonly string[]): OsCommand[] {
  return [
    {
      name: "uname",
      flags: ["-s", "-r", "-m", "-n", "-a"],
      async run(argv) {
        const os = identity();
        const fields: Record<string, string> = { "-s": os.sysname, "-r": os.release, "-m": os.machine, "-n": "piloti" };
        if (!argv.length) return done(`${os.sysname}\n`);
        const bad = argv.find((a) => a !== "-a" && !(a in fields));
        if (bad) return fail(2, `uname: unsupported option -- '${bad}'`);
        if (argv.includes("-a")) return done(`${os.sysname} piloti ${os.release} ${os.machine}\n`);
        return done(`${argv.map((a) => fields[a]).join(" ")}\n`);
      },
    },
    {
      name: "which",
      flags: [],
      async run(argv) {
        if (!argv.length) return fail(1, "which: missing operand");
        const known = new Set(names());
        const found = argv.filter((a) => known.has(a));
        return { code: found.length === argv.length ? 0 : 1, stdout: found.map((a) => `/usr/bin/${a}\n`).join(""), stderr: "" };
      },
    },
  ];
}
