import { describe, expect, test } from "bun:test";
import type { Vfs } from "@/core/ports/vfs";
import { createRepl } from "@/apps/terminal/piloti-repl";
import { createShellCommands } from "@/apps/terminal/piloti-commands";
import { createBinCommands, isShellScript, scriptLocals } from "@/apps/terminal/piloti-bin";
import { binScripts, TERMINAL_COMMAND_NAMES, WEBOS_COMMAND_NAMES } from "@/platform/web/webos";
import { topUpBin } from "@/platform/web/vfs-seed";

/** Folders are `null`, files their text. */
function fakeVfs(files: Map<string, string | null>): Vfs {
  const kind = (path: string) => (files.get(path) === null ? "directory" : "file") as "directory" | "file";
  const entry = (path: string) => ({ name: path.slice(path.lastIndexOf("/") + 1), path, kind: kind(path) });
  const under = (path: string) => [...files.keys()].filter((p) => p === path || p.startsWith(`${path}/`));
  return {
    stat: async (p: string) =>
      files.has(p) ? { ...entry(p), realPath: p, size: files.get(p)?.length ?? 0, modifiedMs: Date.UTC(2020, 0, 2) } : null,
    list: async (dir: string) =>
      files.get(dir) === null
        ? [...files.keys()].filter((p) => p !== dir && (p.slice(0, p.lastIndexOf("/")) || "/") === dir).map(entry)
        : null,
    readText: async (p: string) => files.get(p) ?? null,
    write: async (p: string, data: string) => void files.set(p, data),
    createDir: async (p: string) => void files.set(p, null),
    remove: async (path: string) => void under(path).forEach((p) => files.delete(p)),
  } as unknown as Vfs;
}

function setup() {
  const files = new Map<string, string | null>([
    ["/", null],
    ["/usr", null],
    ["/usr/bin", null],
    ["/h", null],
    ["/h/docs", null],
    ["/h/.hidden", "x"],
    ["/h/song.mp3", "abc"],
    ["/h/notes.txt", "hello\n"],
  ]);
  for (const [name, text] of Object.entries(binScripts("0.1"))) files.set(`/usr/bin/${name}`, text);
  const vfs = fakeVfs(files);
  const shell = createShellCommands({ vfs: () => vfs, home: "/h", color: true, columns: () => 80 });
  let out = "";
  let repl: ReturnType<typeof createRepl>;
  const bin = createBinCommands({
    vfs: () => vfs,
    resolve: shell.resolve,
    run: (source, name, args) =>
      repl.runScript(source, name, {
        args,
        locals: scriptLocals({ builtin: shell.commands, vfs, resolve: shell.resolve, columns: () => 80 }),
      }),
  });
  repl = createRepl({
    write: (t) => (out += t),
    scope: () => ({ ...bin.wrap(shell.commands) }),
    textCommands: new Set(Object.keys(shell.commands).filter((n) => n !== "echo")),
    glob: shell.glob,
    programs: bin.programs,
    aliases: shell.aliases,
  });
  const run = async (line: string) => {
    out = "";
    await repl.runCommand(line);
    return out.replace(/\r\n/g, "\n").replace(/\x1b\[J|\r|piloti> /g, "").trimEnd();
  };
  const builtin = async (name: string, ...args: string[]) =>
    String((await (shell.commands as Record<string, (...a: string[]) => unknown>)[name]!(...args)) ?? "");
  return { files, run, builtin };
}

describe("commands as scripts in /usr/bin", () => {
  test("ship a script for every webos command", () => {
    const scripts = binScripts("0.1");
    expect(Object.keys(scripts).sort()).toEqual([...WEBOS_COMMAND_NAMES, ...TERMINAL_COMMAND_NAMES].sort());
    for (const text of Object.values(scripts)) expect(isShellScript(text)).toBe(true);
  });

  test("the stock scripts print what the built-ins print", async () => {
    const { run, builtin } = setup();
    for (const args of [[], ["-a"], ["-l"], ["-lah"], ["docs", "notes.txt"], ["/usr"]]) {
      expect(await run(["ls", ...args].join(" "))).toBe((await builtin("ls", ...args)).trimEnd());
    }
    expect(await run("cat notes.txt")).toBe("hello");
    expect(await run("echo a $x".replace("$x", "{ b: 1 }"))).toBe('a {"b":1}');
    expect(await run("pwd")).toBe("/h");
    expect(await run("uname -a")).toBe("piloti-webos piloti 0.1 wasm");
    expect(await run("which ls cd nope")).toBe("/usr/bin/ls\ncd: shell built-in command\nnope not found");
  });

  test("file commands work and report errors as the built-ins do", async () => {
    const { run, files } = setup();
    await run("mkdir new");
    await run("touch new/a");
    expect(files.get("/h/new/a")).toBe("");
    expect(await run("ls nope")).toContain("ls: nope: no such file or folder");
    expect(await run("ls -z")).toContain("ls: unknown option -z");
    await run("rm new/a");
    await run("rmdir new");
    expect(files.has("/h/new")).toBe(false);
  });

  test("an edited script runs, a new one is a command, and without one the built-in answers", async () => {
    const { run, files } = setup();
    files.set("/usr/bin/ls", "#!/usr/bin/env piloti-shell\nreturn 'mine: ' + args.join(',')");
    expect(await run("ls -a x")).toBe("mine: -a,x");
    files.set("/usr/bin/hello", "#!/usr/bin/env piloti-shell\nreturn 'hi ' + args[0]");
    expect(await run("hello you")).toBe("hi you");
    expect(await run("/usr/bin/hello there")).toBe("hi there");
    // Not a piloti-shell script: never run.
    files.set("/usr/bin/ls", "alert(1)");
    expect(await run("ls")).toBe("docs/\nnotes.txt\n\x1b[00;36msong.mp3\x1b[0m".replace("docs/", "\x1b[01;34mdocs\x1b[0m/"));
    files.delete("/usr/bin/ls");
    expect(await run("ls docs")).toBe("");
  });
});

describe("the demo's /usr/bin seed", () => {
  test("adds missing scripts and updates only those not edited", () => {
    const entries: Parameters<typeof topUpBin>[0] = [];
    expect(topUpBin(entries)).toBe(true);
    expect(entries.find((e) => e.path === "/usr/bin/ls")?.metadata?.["piloti::mode"]).toBe(0o755);
    expect(topUpBin(entries)).toBe(false);
    const ls = entries.find((e) => e.path === "/usr/bin/ls")!;
    const cat = entries.find((e) => e.path === "/usr/bin/cat")!;
    // An old stock copy is replaced; an edited one is kept.
    ls.content = "#!/usr/bin/env piloti-shell\nold";
    ls.metadata = { ...ls.metadata, "piloti::stock": undefined };
    const { metadata } = cat;
    cat.content = "edited";
    expect(topUpBin(entries)).toBe(false);
    expect(cat.content).toBe("edited");
    expect(ls.content).toContain("old");
    cat.metadata = metadata;
    entries.splice(entries.indexOf(ls), 1);
    expect(topUpBin(entries)).toBe(true);
    expect(entries.find((e) => e.path === "/usr/bin/ls")?.content).toContain("getopt(args");
  });
});
