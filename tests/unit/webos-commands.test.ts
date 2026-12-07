import { describe, expect, test } from "bun:test";
import type { Vfs } from "@/core/ports/vfs";
import { createWebOs, createFileCommands, createBin, WEBOS_COMMAND_NAMES } from "@/platform/web/webos";

/** Folders are `null`, files their text. */
function fakeVfs(files: Map<string, string | null>): Vfs {
  const kind = (path: string) => (files.get(path) === null ? "directory" : "file") as "directory" | "file";
  const entry = (path: string) => ({ name: path.slice(path.lastIndexOf("/") + 1), path, kind: kind(path) });
  const under = (path: string) => [...files.keys()].filter((p) => p === path || p.startsWith(`${path}/`));
  const copy = async (from: string, to: string) => {
    for (const p of under(from)) files.set(to + p.slice(from.length), files.get(p)!);
  };
  const remove = async (path: string) => void under(path).forEach((p) => files.delete(p));
  return {
    stat: async (p: string) => (files.has(p) ? { ...entry(p), realPath: p } : null),
    list: async (dir: string) =>
      files.get(dir) === null
        ? [...files.keys()].filter((p) => p !== dir && p.slice(0, p.lastIndexOf("/")) === dir).map(entry)
        : null,
    readText: async (p: string) => files.get(p) ?? null,
    write: async (p: string, data: string) => void files.set(p, data),
    createDir: async (p: string) => void files.set(p, null),
    copy,
    move: async (from: string, to: string) => {
      await copy(from, to);
      await remove(from);
    },
    remove,
  } as unknown as Vfs;
}

function setup() {
  const files = new Map<string, string | null>([["/h", null]]);
  const vfs = fakeVfs(files);
  const os = createWebOs(createFileCommands(() => vfs));
  const run = (...argv: string[]) => os.run(argv, { cwd: "/h" });
  return { files, os, run };
}

describe("piloti-webos file commands", () => {
  test("registers the usual names", async () => {
    const { os } = setup();
    expect(await os.listCommands()).toEqual(
      [...WEBOS_COMMAND_NAMES].sort(),
    );
  });

  test("mkdir, touch, ls, cat and echo", async () => {
    const { run, files } = setup();
    expect((await run("mkdir", "-p", "a/b")).code).toBe(0);
    expect(files.get("/h/a/b")).toBeNull();
    files.set("/h/a", null); // the fake does not create parents
    files.set("/h/a/f.txt", "hi\n");
    expect((await run("ls", "a")).stdout).toBe("b\nf.txt\n");
    expect((await run("cat", "a/f.txt")).stdout).toBe("hi\n");
    expect((await run("echo", "x", "y")).stdout).toBe("x y\n");
    expect((await run("pwd")).stdout).toBe("/h\n");
  });

  test("errors go to stderr with a code, like Linux", async () => {
    const { run } = setup();
    const missing = await run("cat", "nope");
    expect(missing.code).toBe(1);
    expect(missing.stderr).toContain("cat:");
    expect((await run("ls", "-z")).code).toBe(2);
    expect((await run("mkdir")).stderr).toContain("missing operand");
  });

  test("cp, mv and rm", async () => {
    const { run, files } = setup();
    files.set("/h/a", "1");
    expect((await run("cp", "a", "b")).code).toBe(0);
    expect(files.get("/h/b")).toBe("1");
    expect((await run("mv", "b", "c")).code).toBe(0);
    expect(files.has("/h/b")).toBe(false);
    expect((await run("rm", "c")).code).toBe(0);
    expect((await run("rm", "c")).code).toBe(1);
    expect((await run("rm", "-f", "c")).code).toBe(0);
  });
});

describe("piloti-webos identity and /usr/bin", () => {
  test("uname names the OS", async () => {
    const { run } = setup();
    expect((await run("uname")).stdout).toBe("piloti-webos\n");
    expect((await run("uname", "-s", "-m")).stdout).toBe("piloti-webos wasm\n");
    expect((await run("uname", "-x")).code).toBe(2);
  });

  test("which finds commands under /usr/bin", async () => {
    const { run } = setup();
    expect((await run("which", "ls")).stdout).toBe("/usr/bin/ls\n");
    expect((await run("which", "nope")).code).toBe(1);
  });

  test("/usr/bin lists every registered command", () => {
    const bin = createBin();
    expect(bin.list("/usr/bin")?.map((e) => e.name)).toEqual([...WEBOS_COMMAND_NAMES].sort());
    expect(bin.read("/usr/bin/ls")).toContain("built-in command: ls");
    expect(bin.read("/usr/bin/nope")).toBeNull();
  });
});
