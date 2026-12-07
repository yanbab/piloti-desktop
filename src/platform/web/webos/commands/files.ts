/**
 * The file commands of piloti-webos, as programs: argv in, stdout/stderr and an
 * exit code out, like their Linux twins. A documented subset of the flags; any
 * other flag exits 2 ("unsupported option"). They work on the web VFS.
 */
import { resolveVfsPath, WEB_VFS_HOME } from "@/core/files/vfs-paths";
import { baseName, joinPath, parentPath, type Vfs } from "@/core/ports/vfs";
import type { OsCommand, OsRunResult } from "@/core/ports/os";

class Usage extends Error {}
class Failure extends Error {}

const done = (stdout = ""): OsRunResult => ({ code: 0, stdout, stderr: "" });

interface Parsed {
  flags: Set<string>;
  rest: string[];
}

function parse(name: string, argv: readonly string[], allowed: string): Parsed {
  const flags = new Set<string>();
  const rest: string[] = [];
  let ended = false;
  for (const arg of argv) {
    if (!ended && arg === "--") ended = true;
    else if (!ended && arg.length > 1 && arg.startsWith("-")) {
      for (const flag of arg.slice(1)) {
        if (!allowed.includes(flag)) throw new Usage(`${name}: unsupported option -- '${flag}'`);
        flags.add(flag);
      }
    } else rest.push(arg);
  }
  return { flags, rest };
}

/** Wraps a body so that errors become `name: message` on stderr and an exit code. */
function command(
  name: string,
  flags: string,
  body: (args: Parsed, at: (path: string) => string) => Promise<string | void>,
): OsCommand {
  return {
    name,
    flags: [...flags].map((f) => `-${f}`),
    async run(argv, options) {
      const cwd = options.cwd ?? WEB_VFS_HOME;
      const at = (path: string) => resolveVfsPath(cwd, path.startsWith("~/") ? `${WEB_VFS_HOME}/${path.slice(2)}` : path === "~" ? WEB_VFS_HOME : path);
      try {
        return done((await body(parse(name, argv, flags), at)) ?? "");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const text = message.startsWith(`${name}:`) ? message : `${name}: ${message}`;
        return { code: error instanceof Usage ? 2 : 1, stdout: "", stderr: `${text}\n` };
      }
    },
  };
}

export function createFileCommands(vfs: () => Vfs): OsCommand[] {
  const need = (name: string, list: string[], count = 1) => {
    if (list.length < count) throw new Usage(`${name}: missing operand`);
    return list;
  };
  const exists = async (name: string, path: string) => {
    const stat = await vfs().stat(path);
    if (!stat) throw new Failure(`${name}: cannot access '${path}': No such file or directory`);
    return stat;
  };

  const transfer = async (name: "cp" | "mv", paths: string[], recursive: boolean, at: (p: string) => string) => {
    need(name, paths, 2);
    const target = at(paths[paths.length - 1]!);
    const intoFolder = (await vfs().stat(target))?.kind === "directory";
    const sources = paths.slice(0, -1);
    if (sources.length > 1 && !intoFolder) throw new Failure(`${name}: target '${paths[paths.length - 1]}' is not a directory`);
    for (const source of sources) {
      const from = at(source);
      const stat = await exists(name, from);
      const to = intoFolder ? joinPath(target, baseName(from)) : target;
      if (name === "cp" && stat.kind === "directory" && !recursive) {
        throw new Failure(`cp: -r not specified; omitting directory '${source}'`);
      }
      if (to === from) throw new Failure(`${name}: '${source}' and '${to}' are the same file`);
      if (to.startsWith(`${from}/`)) throw new Failure(`${name}: cannot copy a directory, '${source}', into itself`);
      const taken = await vfs().stat(to);
      if (name === "mv") await vfs().move(from, to, { overwrite: !!taken && taken.kind !== "directory" });
      else {
        if (taken && taken.kind !== "directory") await vfs().remove(to);
        await vfs().copy(from, to);
      }
    }
  };

  return [
    command("pwd", "", async (_args, at) => `${at(".")}\n`),
    { name: "echo", flags: [], run: async (argv) => done(`${argv.join(" ")}\n`) },
    command("cat", "", async ({ rest }, at) => {
      let out = "";
      for (const path of need("cat", rest)) {
        const stat = await exists("cat", at(path));
        if (stat.kind === "directory") throw new Failure(`cat: ${path}: Is a directory`);
        out += (await vfs().readText(at(path))) ?? "";
      }
      return out;
    }),
    command("ls", "a1", async ({ flags, rest }, at) => {
      const blocks: string[] = [];
      const targets = rest.length ? rest : ["."];
      for (const target of targets) {
        const stat = await exists("ls", at(target));
        const names =
          stat.kind === "directory"
            ? ((await vfs().list(at(target))) ?? [])
                .map((e) => e.name)
                .filter((n) => flags.has("a") || !n.startsWith("."))
                .sort((a, b) => a.localeCompare(b))
            : [target];
        blocks.push((targets.length > 1 ? `${target}:\n` : "") + names.map((n) => `${n}\n`).join(""));
      }
      return blocks.join("\n");
    }),
    command("touch", "", async ({ rest }, at) => {
      for (const path of need("touch", rest)) if (!(await vfs().stat(at(path)))) await vfs().write(at(path), "");
    }),
    command("mkdir", "p", async ({ flags, rest }, at) => {
      for (const path of need("mkdir", rest)) {
        const full = at(path);
        if (!flags.has("p")) {
          if (await vfs().stat(full)) throw new Failure(`mkdir: cannot create directory '${path}': File exists`);
          if (!(await vfs().stat(parentPath(full)))) {
            throw new Failure(`mkdir: cannot create directory '${path}': No such file or directory`);
          }
        }
        await vfs().createDir(full);
      }
    }),
    command("rm", "rRf", async ({ flags, rest }, at) => {
      if (!flags.has("f")) need("rm", rest);
      for (const path of rest) {
        const full = at(path);
        if (full === "/" || `${WEB_VFS_HOME}/`.startsWith(`${full}/`)) throw new Failure(`rm: refusing to remove '${full}'`);
        const entry = (await vfs().list(parentPath(full)))?.find((e) => e.name === baseName(full));
        if (!entry) {
          if (flags.has("f")) continue;
          throw new Failure(`rm: cannot remove '${path}': No such file or directory`);
        }
        if (entry.kind === "directory" && !entry.isSymlink && !flags.has("r") && !flags.has("R")) {
          throw new Failure(`rm: cannot remove '${path}': Is a directory`);
        }
        await vfs().remove(full);
      }
    }),
    command("rmdir", "", async ({ rest }, at) => {
      for (const path of need("rmdir", rest)) {
        const entries = await vfs().list(at(path));
        if (!entries) throw new Failure(`rmdir: failed to remove '${path}': No such file or directory`);
        if (entries.length) throw new Failure(`rmdir: failed to remove '${path}': Directory not empty`);
        await vfs().remove(at(path));
      }
    }),
    command("cp", "rRf", async ({ flags, rest }, at) => transfer("cp", rest, flags.has("r") || flags.has("R"), at)),
    command("mv", "f", async ({ rest }, at) => transfer("mv", rest, true, at)),
    command("ln", "s", async ({ flags, rest }, at) => {
      if (!flags.has("s")) throw new Usage("ln: only symbolic links are supported (-s)");
      const [target, link] = need("ln", rest, 2) as [string, string];
      await vfs().symlink(at(target), at(link));
    }),
  ];
}
