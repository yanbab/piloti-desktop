/**
 * Piloti Shell in a text console (kmscon, a VT, ssh): `piloti-shell` runs this under Node,
 * on the real files, with no desktop. The desktop-only names (`windows`, `launch`, `set`…)
 * are absent; file commands, programs of `$PATH`, scripts and JavaScript work as in the Terminal.
 */
import "@/platform/console/home";
import { spawn } from "node:child_process";
import { accessSync, constants } from "node:fs";
import os from "node:os";
import { delimiter } from "node:path";
import { createNodeVfs } from "@/platform/console/node-vfs";
import { createRepl, formatValue, type ProgramRunner } from "@/apps/terminal/piloti-repl";
import { complete } from "@/apps/terminal/piloti-completion";
import { createShellCommands, SHELL_COMMAND_HELP } from "@/apps/terminal/piloti-commands";
import {
  parseHistory,
  parseHistoryTimes,
  parseShellConfig,
  readShellConfig,
  saveAliases,
  saveEnv,
  saveHistory,
  SHELL_CONFIG,
  SHELL_HISTORY,
} from "@/apps/terminal/piloti-shell-config";
import { PILOTI_VERSION } from "@/core/util/version";

const home = process.env.HOME || os.homedir();
const vfs = createNodeVfs(home);
const out = process.stdout;
const warn = (what: string) => (error: unknown) => console.warn(`[piloti-shell] could not save the ${what}`, error);

if (process.argv.includes("--version") || process.argv.includes("-v")) {
  out.write(`piloti-shell ${PILOTI_VERSION}\n`);
  process.exit(0);
}
const scriptArg = process.argv.slice(2).find((a) => !a.startsWith("-"));
if (!scriptArg && !process.stdin.isTTY) {
  out.write("piloti-shell: needs a terminal (run it from a console, not a pipe)\n");
  process.exit(1);
}

const history: string[] = [];
const historyTimes: (number | undefined)[] = [];
const shellCommands = createShellCommands({
  vfs: () => vfs,
  history: () => history.map((command, i) => ({ command, ...(historyTimes[i] === undefined ? {} : { date: new Date(historyTimes[i]!).toISOString() }) })),
  clearHistory: () => {
    history.length = 0;
    historyTimes.length = 0;
    void saveHistory(vfs, historyPath, history, historyTimes).catch(warn("command history"));
  },
  home,
  color: true,
  columns: () => out.columns || 80,
  onEnv: (env) => void saveEnv(vfs, shellCommands.resolve(SHELL_CONFIG), env).catch(warn("environment")),
  onAliases: (aliases) => void saveAliases(vfs, shellCommands.resolve(SHELL_CONFIG), aliases).catch(warn("aliases")),
});

const historyPath = shellCommands.resolve(SHELL_HISTORY);
const pathDirs = () => (process.env.PATH ?? "").split(delimiter).filter(Boolean);
const executable = (path: string) => {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
};
const isProgram = async (name: string) =>
  name.includes("/") ? executable(shellCommands.resolve(name)) : pathDirs().some((dir) => executable(`${dir}/${name}`));

let repl: ReturnType<typeof createRepl>;

/** Programs get the console itself while they run. */
const programs: ProgramRunner = {
  has: isProgram,
  run: (argv) =>
    new Promise((done, fail) => {
      process.stdin.setRawMode(false);
      const [name, ...args] = shellCommands.withEnvironment(argv.map((a, i) => (i === 0 && a.startsWith("~") ? shellCommands.resolve(a) : a)));
      const child = spawn(name!, args, { stdio: "inherit", cwd: shellCommands.cwd() });
      const back = () => {
        process.stdin.setRawMode(true);
        process.stdin.resume();
      };
      child.on("error", (error) => {
        back();
        fail(error);
      });
      child.on("exit", (code, signal) => {
        back();
        done(code || signal ? `[${signal ?? `exit ${code}`}]` : undefined);
      });
    }),
};

const fileCommands = shellCommands.commands as Record<string, unknown>;
const scope = (): Record<string, unknown> => ({
  ...fileCommands,
  clear: () => out.write("\x1b[2J\x1b[H"),
  source: async (path: string, ...args: unknown[]) => {
    const text = await vfs.readText(shellCommands.resolve(String(path)));
    if (text === null) throw new Error(`source: ${path}: no such file`);
    return repl.runScript(text, String(path), { args });
  },
  about: () => `Piloti Shell ${PILOTI_VERSION}\n${os.hostname()}, ${os.type()} ${os.release()}, ${os.cpus().length} CPU, ${Math.round(os.totalmem() / 2 ** 20)} MiB`,
  exit: () => process.exit(0),
  quit: () => process.exit(0),
  run: (cmd: string) =>
    new Promise((done) => {
      const child = spawn("/bin/sh", ["-c", String(cmd)], { cwd: shellCommands.cwd() });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("close", (code) => done({ code, stdout, stderr }));
    }),
  help: () =>
    [
      "Piloti Shell, console edition: JavaScript, file commands and programs; no desktop.",
      "Commands can be typed shell-style: name arg 'other arg' calls name('arg', 'other arg').",
      "Use $name, $(expression), {...} or [...] to pass JavaScript values. Tab completes.",
      "",
      SHELL_COMMAND_HELP,
      "source file [arg]  run a script, line by line (or ./file.psh)",
      "run(cmd)           run a Linux command, returns { code, stdout, stderr }",
      "about              this computer",
      "clear, exit        clear the screen, leave (Ctrl+D too)",
    ].join("\n"),
});

repl = createRepl({
  history,
  historyTimes,
  onHistory: (list, times) => void saveHistory(vfs, historyPath, list, times).catch(warn("command history")),
  write: (text) => out.write(text),
  scope,
  prompt: () => `\x1b[38;2;53;132;228m${shellCommands.shortCwd().replace(/[\x00-\x1f\x7f-\x9f]/g, "?") || "~"}>\x1b[0m `,
  aliases: shellCommands.aliases,
  textCommands: new Set(Object.keys(shellCommands.commands).filter((name) => name !== "echo")),
  glob: shellCommands.glob,
  columns: () => out.columns || 80,
  complete: (text) =>
    complete(text, {
      scope: scope(),
      programs: async () => [...shellCommands.aliases.keys()],
      vfs,
      resolve: shellCommands.resolve,
    }),
  programs,
});

if (scriptArg) {
  // `piloti-shell file.psh [args]`, also what `#!/usr/bin/env piloti-shell` runs: no prompt.
  const [, , file, ...args] = process.argv;
  const text = await vfs.readText(shellCommands.resolve(file!));
  if (text === null) {
    out.write(`piloti-shell: ${file}: no such file\n`);
    process.exit(127);
  }
  repl = createRepl({ write: (t) => out.write(t), scope, aliases: shellCommands.aliases, glob: shellCommands.glob, programs });
  try {
    const result = formatValue(await repl.runScript(text, file!, { args }), out.columns || 80);
    if (result) out.write(`${result}\n`);
    process.exit(0);
  } catch (error) {
    out.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

process.stdin.setRawMode(true);
process.stdin.setEncoding("utf8");
process.stdin.on("data", (data: string) => {
  // Ctrl+D leaves, as in any shell, but only at an empty prompt: the REPL sees the rest.
  if (data === "\x04") {
    out.write("\r\n");
    process.exit(0);
  }
  repl.onData(data);
});
process.stdin.on("end", () => process.exit(0));
process.on("exit", () => {
  try {
    process.stdin.setRawMode(false);
  } catch {
    /* already closed */
  }
});

repl.start(async () => {
  const config = parseShellConfig(await readShellConfig(vfs, shellCommands.resolve(SHELL_CONFIG)));
  shellCommands.setAliases(config.aliases);
  shellCommands.setEnv(config.env);
  const saved = await readShellConfig(vfs, historyPath);
  history.push(...parseHistory(saved));
  historyTimes.push(...parseHistoryTimes(saved));
  if (config.aboutAtStart) await repl.runCommand("about");
  const text = await vfs.readText(shellCommands.resolve("~/.config/piloti-shell/autoexec.psh"));
  if (text !== null) await repl.runScript(text, "autoexec.psh", { keepGoing: true });
});
