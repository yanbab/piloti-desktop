import { beforeEach, describe, expect, test } from "bun:test";
import { devlog, readDevlog, resetDevlog, setDevlogVerbose } from "@/core/devlog/devlog";
import { activeVfsWatchers, loggedVfs, resetActiveVfsWatchers, vfsWatchInfo } from "@/core/devlog/logged-vfs";
import { traceApi } from "@/core/devlog/trace-api";
import { runShellCall } from "@/core/ports/shell-calls";
import type { Vfs } from "@/core/ports/vfs";
import { appendLogEntries, matchesLogFilter } from "@/ui/apps/logs/filter";

beforeEach(() => {
  resetDevlog();
  resetActiveVfsWatchers();
});

describe("devlog", () => {
  test("reads by id, oldest first", () => {
    devlog("api", "info", "a");
    devlog("api", "info", "b");
    expect(readDevlog().entries.map((e) => e.message)).toEqual(["a", "b"]);
    const { entries, lastId } = readDevlog(1);
    expect(entries.map((e) => e.message)).toEqual(["b"]);
    expect(lastId).toBe(2);
  });

  test("drops debug lines, without building them, until verbose", () => {
    let built = 0;
    devlog("vfs", "debug", () => `x${++built}`);
    expect(built).toBe(0);
    expect(readDevlog().entries).toHaveLength(0);
    setDevlogVerbose(true);
    devlog("vfs", "debug", () => `x${++built}`);
    expect(readDevlog().entries.map((e) => e.message)).toEqual(["x1"]);
  });

  test("keeps a bounded log and shortens long lines", () => {
    for (let i = 0; i < 4000; i++) devlog("ipc", "info", "m");
    expect(readDevlog(0, 100000).entries.length).toBeLessThanOrEqual(3250);
    devlog("ipc", "info", "z".repeat(1000));
    expect(readDevlog(4000).entries[0]!.message.length).toBeLessThan(450);
  });
});

describe("logged vfs", () => {
  const fake = {
    write: async () => undefined,
    readText: async () => "x",
    remove: async () => {
      throw new Error("denied");
    },
    watch: () => () => undefined,
  } as unknown as Vfs;

  test("logs writes with their size, reads only when verbose", async () => {
    const vfs = loggedVfs(fake);
    await vfs.write("/a", "hello");
    await vfs.readText("/a");
    expect(readDevlog().entries.map((e) => e.message)).toEqual(["write /a (5 B)"]);
    setDevlogVerbose(true);
    await vfs.readText("/a");
    expect(readDevlog().entries.at(-1)!.message).toBe("readText /a");
  });

  test("counts watches, and says when one is stopped (once)", () => {
    setDevlogVerbose(true);
    const vfs = loggedVfs(fake);
    const stopA = vfs.watch("/a", () => undefined);
    const stopB = vfs.watch("/b", () => undefined);
    expect(activeVfsWatchers()).toBe(2);
    const stopA2 = vfs.watch("/a", () => undefined);
    expect(vfsWatchInfo().watchedPaths).toEqual(["/a ×2", "/b"]);
    stopA2();
    stopA();
    stopA();
    expect(activeVfsWatchers()).toBe(1);
    stopB();
    expect(activeVfsWatchers()).toBe(0);
    expect(readDevlog().entries.map((e) => e.message)).toEqual([
      "watch /a (1 active)",
      "watch /b (2 active)",
      "watch /a (3 active)",
      "unwatch /a (2 active)",
      "unwatch /a (1 active)",
      "unwatch /b (0 active)",
    ]);
  });

  test("a failure is a warning, and still rejects", async () => {
    await expect(loggedVfs(fake).remove("/a")).rejects.toThrow("denied");
    const entry = readDevlog().entries[0]!;
    expect(entry.level).toBe("warn");
    expect(entry.message).toContain("remove /a failed: denied");
  });
});

describe("api calls", () => {
  const api = { apps: traceApi("apps", { launch: (..._args: unknown[]) => undefined }), devlog: { read: () => ({ entries: [], lastId: 0 }) } };

  test("a call is traced with its arguments; reading the trace is not", async () => {
    await runShellCall(api, { callId: "1", path: "apps.launch", args: ["files", {}] });
    await runShellCall(api, { callId: "2", path: "devlog.read", args: [] });
    const lines = readDevlog().entries;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ category: "api", message: 'apps.launch("files", {})' });
  });

  test("devlog.read refuses bad arguments", async () => {
    const reply = await runShellCall(api, { callId: "1", path: "devlog.read", args: ["x"] });
    expect(reply.ok).toBe(false);
  });
});

describe("logs filter", () => {
  const entry = { id: 1, ts: 0, category: "vfs", level: "info", message: "write /Home/a.txt" } as const;
  const all = new Set(["vfs", "api"] as const);

  test("by category, level and text", () => {
    expect(matchesLogFilter(entry, { categories: all, level: "info", text: "a.txt" })).toBe(true);
    expect(matchesLogFilter(entry, { categories: new Set(["api"]), level: "info", text: "" })).toBe(false);
    expect(matchesLogFilter(entry, { categories: all, level: "warn", text: "" })).toBe(false);
    expect(matchesLogFilter(entry, { categories: all, level: "debug", text: "nope" })).toBe(false);
  });

  test("appends only newer lines, bounded", () => {
    const a = { ...entry, id: 1 };
    const b = { ...entry, id: 2 };
    expect(appendLogEntries([a], [a, b]).map((e) => e.id)).toEqual([1, 2]);
    expect(appendLogEntries([a, b], [b], 1).map((e) => e.id)).toEqual([1, 2]);
    expect(appendLogEntries([a], [b], 1).map((e) => e.id)).toEqual([2]);
  });
});
