import { describe, expect, test } from "bun:test";
import { Err, Ok } from "@cprussin/option-result";
import { documentHash, moduleDocument, moduleInstance } from "@/core/data/app-modules";
import {
  createModuleChannel,
  IPC_SEND,
  IPC_SERVICE,
  newModuleId,
  parseAppDragEvent,
  parseRequestWords,
  parseStateWords,
  requestWords,
  type ShellMessage,
  stateWords,
} from "@/core/apps/module-channel";
import { createModuleShell } from "@/core/apps/module-shell";
import { createCallClient, createShellCalls, runShellCall } from "@/core/ports/shell-calls";
import type { ShellWindow } from "@/core/ports/shell-host";
import { toShellWindows } from "@/core/windows/shell-windows";

/** A module's host: records the programs run, and `signal` plays the shell. */
function fakeHost() {
  const ran: string[][] = [];
  let controller: ReadableStreamDefaultController<unknown>;
  const items = new ReadableStream({ start: (c) => void (controller = c) });
  const host = {
    processes: {
      run: async (argv: string[]) => {
        ran.push(argv);
        return Ok({ code: 0, stdout: "", stderr: "" });
      },
    },
    dbus: { match: async () => Ok({ items }) },
  } as never;
  // The shape the SDK delivers, as seen on Linux.
  const signal = async (message: ShellMessage) => {
    controller.enqueue({ kind: 0, item: { body: [JSON.stringify(message)] } });
    await new Promise((r) => setTimeout(r, 5));
  };
  return { host, ran, signal };
}

describe("module channel", () => {
  test("sends the whole state, once per change", async () => {
    const { host, ran } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    await channel.publish({ menu: { "x:y": { checked: true } } });
    await channel.publish({ size: { width: 10, height: 20 } });
    await channel.publish({ size: { width: 10, height: 20 } });
    expect(ran).toHaveLength(2);
    expect(ran[1]!.slice(0, 2)).toEqual(["piloti", "send"]);
    expect(parseStateWords(ran[1]!.slice(2))).toEqual({
      id: "a-1",
      state: { menu: { "x:y": { checked: true } }, size: { width: 10, height: 20 } },
    });
  });

  test("changes made while a send waits share it", async () => {
    const { host, ran } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    void channel.publish({ ready: true });
    void channel.publish({ size: { width: 1, height: 2 } });
    await channel.publish({ menu: { "x:y": { checked: true } } });
    expect(ran).toHaveLength(1);
    expect(parseStateWords(ran[0]!.slice(2))?.state).toEqual({
      ready: true,
      size: { width: 1, height: 2 },
      menu: { "x:y": { checked: true } },
    });
  });

  test("hears its own actions only, and resends when asked", async () => {
    const { host, ran, signal } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    const got: string[] = [];
    channel.onAction((actionId) => got.push(actionId));
    await signal({ to: "other", type: "action", actionId: "x:not-mine" });
    await signal({ to: "a-1", type: "action", actionId: "x:one" });
    expect(got).toEqual(["x:one"]);
    await signal({ to: "a-1", type: "sync" });
    expect(ran).toHaveLength(1);
  });

  test("a state stays one word, whatever it holds", () => {
    const state = { menu: { "a b'\"": { checked: false } } };
    const words = stateWords("a-1", state);
    expect(words[2]).not.toMatch(/\s/);
    expect(parseStateWords(words)).toEqual({ id: "a-1", state });
    expect(parseStateWords(["open", "texts"])).toBeNull();
    expect(parseStateWords(["piloti-ipc", "a-1", "%"])).toBeNull();
  });

  test("a module's URL carries its file and its name", () => {
    const id = newModuleId();
    const url = `domicile://app-abc/${documentHash("/a & b#.txt", id)}`;
    expect(moduleDocument(url)).toBe("/a & b#.txt");
    expect(moduleInstance(url)).toBe(id);
    const blank = `domicile://app-abc/${documentHash("", id)}`;
    expect(moduleDocument(blank)).toBeNull();
    expect(moduleInstance(blank)).toBe(id);
  });

  test("asks the shell after the states it already sent", async () => {
    const { host, ran } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    void channel.publish({ ready: true });
    await channel.request({ do: "open", path: "/w 1" });
    expect(ran).toHaveLength(2);
    expect(parseStateWords(ran[0]!.slice(2))?.state).toEqual({ ready: true });
    expect(parseRequestWords(ran[1]!.slice(2))).toEqual({
      id: "a-1",
      request: { do: "open", path: "/w 1" },
    });
  });

  test("a request is one word, and only a known one is read", () => {
    const words = requestWords("a-1", { do: "open", path: "/a b'\"" });
    expect(words[2]).not.toMatch(/\s/);
    expect(parseRequestWords(words)?.request).toEqual({ do: "open", path: "/a b'\"" });
    expect(parseRequestWords(["piloti-ipc-do", "a-1", encodeURIComponent('{"do":"rm -rf"}')])).toBeNull();
    expect(parseRequestWords(stateWords("a-1", {}))).toBeNull();
    expect(parseStateWords(words)).toBeNull();
  });

  test("a module asks the shell to open", () => {
    const read = (request: unknown) =>
      parseRequestWords(["piloti-ipc-do", "a-1", encodeURIComponent(JSON.stringify(request))])?.request ?? null;
    // Launching is a call on the contract now.
    expect(read({ do: "launch", appId: "texts" })).toBeNull();
    const app = { appId: "texts", desktopId: "piloti-texts.desktop", label: "Texts" };
    expect(read({ do: "open", path: "/home/u/a.txt", kind: "file", preferApp: app, extra: 1 })).toEqual({
      do: "open",
      path: "/home/u/a.txt",
      kind: "file",
      preferApp: app,
    });
    // Only absolute paths, and only the kinds there are.
    expect(read({ do: "open", path: "a.txt" })).toBeNull();
    expect(read({ do: "open", path: "/a", kind: "socket" })).toEqual({ do: "open", path: "/a" });
    expect(read({ do: "drop-items", paths: ["/a", "b", 3], x: -12.5, y: 40, copy: true })).toEqual({
      do: "drop-items",
      paths: ["/a"],
      x: -12.5,
      y: 40,
      copy: true,
    });
    expect(read({ do: "drop-items", paths: ["/a"], x: "1", y: 2 })).toBeNull();
    // A drag's paths; none (or none usable) ends it.
    expect(read({ do: "drag-items", paths: ["/a", "b"] })).toEqual({ do: "drag-items", paths: ["/a"] });
    expect(read({ do: "drag-items", paths: "x" })).toEqual({ do: "drag-items", paths: [] });
    // Where the ghost sits around the pointer: kept when plausible, else dropped.
    const ghost = { icon: { x: -20, y: -30, size: 64 }, label: { x: -50, y: 40, width: 112 } };
    expect(read({ do: "drag-items", paths: ["/a"], ghost })).toEqual({ do: "drag-items", paths: ["/a"], ghost });
    expect(read({ do: "drag-items", paths: ["/a"], ghost: { icon: { x: 0, y: 0, size: 64 }, label: { x: "a" } } })).toEqual({
      do: "drag-items",
      paths: ["/a"],
      ghost: { icon: { x: 0, y: 0, size: 64 } },
    });
    expect(read({ do: "drag-items", paths: ["/a"], ghost: { icon: { x: 0, y: 0, size: 1e9 } } })).toEqual({ do: "drag-items", paths: ["/a"] });
    // Which drag it is, so a late start after its end is not followed.
    expect(read({ do: "drag-items", paths: ["/a"], seq: 4 })).toEqual({ do: "drag-items", paths: ["/a"], seq: 4 });
    expect(read({ do: "drag-items", paths: ["/a"], seq: -1 })).toEqual({ do: "drag-items", paths: ["/a"] });
    // The items' cells and the press, for the shell to cut them out of the window's picture.
    const cells = [{ x: 10, y: 20, width: 100, height: 90 }];
    expect(read({ do: "drag-items", paths: ["/a"], ghost: { ...ghost, cells, press: { x: 40, y: 50 } } })).toEqual({
      do: "drag-items",
      paths: ["/a"],
      ghost: { ...ghost, cells, press: { x: 40, y: 50 } },
    });
    expect(read({ do: "drag-items", paths: ["/a"], ghost: { ...ghost, cells } })).toEqual({ do: "drag-items", paths: ["/a"], ghost });
    expect(read({ do: "drag-items", paths: ["/a"], ghost: { ...ghost, cells: [{ x: 0, y: 0, width: 0, height: 9 }], press: { x: 0, y: 0 } } })).toEqual({
      do: "drag-items",
      paths: ["/a"],
      ghost,
    });
  });

  test("uses dbus.call when available without spawning piloti send", async () => {
    const ran: string[][] = [];
    const dbusCalls: unknown[] = [];
    const items = new ReadableStream({ start() {} });
    const host = {
      processes: {
        run: async (argv: string[]) => {
          ran.push(argv);
          return Ok({ code: 0, stdout: "", stderr: "" });
        },
      },
      dbus: {
        match: async () => Ok({ items }),
        call: async (req: unknown) => {
          dbusCalls.push(req);
          return Ok([]);
        },
      },
    } as never;

    const channel = createModuleChannel(host, "a-1");
    await channel.publish({ ready: true });
    await channel.request({ do: "open", path: "/home/user/a.txt" });

    expect(ran).toEqual([]);
    expect(dbusCalls).toHaveLength(2);
    expect(dbusCalls[0]).toMatchObject({
      destination: IPC_SERVICE,
      ...IPC_SEND,
      signature: "s",
    });
    const sentWords = JSON.parse(
      (dbusCalls[1] as { body: [string] }).body[0],
    ) as string[];
    expect(parseRequestWords(sentWords)?.request).toEqual({
      do: "open",
      path: "/home/user/a.txt",
    });
  });

  test("falls back to piloti send when dbus.call fails", async () => {
    const ran: string[][] = [];
    const items = new ReadableStream({ start() {} });
    const host = {
      processes: {
        run: async (argv: string[]) => {
          ran.push(argv);
          return Ok({ code: 0, stdout: "", stderr: "" });
        },
      },
      dbus: {
        match: async () => Ok({ items }),
        call: async () => Err({ kind: 7, message: "org.freedesktop.DBus.Error.ServiceUnknown" }),
      },
    } as never;

    const channel = createModuleChannel(host, "a-1");
    await channel.publish({ ready: true });

    expect(ran).toHaveLength(1);
    expect(ran[0]!.slice(0, 2)).toEqual(["piloti", "send"]);
    expect(parseStateWords(ran[0]!.slice(2))?.state).toEqual({ ready: true });
  });
});

describe("a drag the shell owns", () => {
  test("reads each event back, and nothing else", () => {
    expect(parseAppDragEvent({ state: "outside" })).toEqual({ state: "outside" });
    expect(parseAppDragEvent({ state: "look", x: 1 })).toEqual({ state: "look" });
    expect(parseAppDragEvent({ state: "leave", x: 1 })).toEqual({ state: "leave" });
    expect(parseAppDragEvent({ state: "ended", moved: true })).toEqual({ state: "ended", moved: true });
    expect(parseAppDragEvent({ state: "ended", moved: "yes" })).toEqual({ state: "ended" });
    expect(parseAppDragEvent({ to: "m", type: "drag", state: "over", paths: ["/a", "b"], x: 3, y: 4 })).toEqual({
      state: "over",
      paths: ["/a"],
      x: 3,
      y: 4,
    });
    expect(parseAppDragEvent({ state: "drop", paths: ["/a"], x: 1, y: 2, copy: true })).toEqual({
      state: "drop",
      paths: ["/a"],
      x: 1,
      y: 2,
      copy: true,
    });
    // A place and a usable path, or nothing.
    expect(parseAppDragEvent({ state: "drop", paths: ["/a"], x: "1", y: 2 })).toBeNull();
    expect(parseAppDragEvent({ state: "over", paths: ["a"], x: 1, y: 2 })).toBeNull();
    expect(parseAppDragEvent({ state: "fly" })).toBeNull();
    expect(parseAppDragEvent(null)).toBeNull();
  });
});

describe("module shell", () => {
  const windows: ShellWindow[] = [
    { id: "w1", appId: "texts", title: "a.txt" },
    { id: "wayland:2", appId: "org.gnome.Nautilus", title: "Home", pid: 42 },
  ];

  test("watches the windows while someone listens", async () => {
    const { host, ran, signal } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    const shell = createModuleShell(channel);
    const seen: (readonly ShellWindow[])[] = [];
    const stop = shell.watchWindows((w) => seen.push(w));
    await new Promise((r) => setTimeout(r, 5));
    expect(parseStateWords(ran.at(-1)!.slice(2))?.state.watch).toEqual(["windows"]);

    await signal({ to: "other", type: "windows", windows: [] });
    await signal({ to: "a-1", type: "windows", windows });
    expect(seen).toEqual([windows]);

    // A second listener gets what is known without asking again.
    const second: (readonly ShellWindow[])[] = [];
    const stopSecond = shell.watchWindows((w) => second.push(w));
    expect(second).toEqual([windows]);
    expect(ran).toHaveLength(1);

    stopSecond();
    stop();
    await new Promise((r) => setTimeout(r, 5));
    expect(parseStateWords(ran.at(-1)!.slice(2))?.state.watch).toEqual([]);
  });

  test("closes and focuses through the contract", async () => {
    const { host, ran } = fakeHost();
    const shell = createModuleShell(createModuleChannel(host, "a-1"));
    shell.closeWindow("w1");
    shell.focusWindow("w2");
    await new Promise((r) => setTimeout(r, 5));
    expect(ran.map((argv) => parseRequestWords(argv.slice(2))?.request)).toMatchObject([
      { do: "call", path: "windows.close", args: ["w1"] },
      { do: "call", path: "windows.focus", args: ["w2"] },
    ]);
  });

  test("the shell gives its windows without its own fields", () => {
    expect(
      toShellWindows([
        { id: "w1", appId: "texts", title: "a.txt", pid: null },
        { id: "w2", appId: "x", title: "X", pid: 7 },
        { id: "w3", appId: "nautilus", title: "Music", pid: null, payload: "/home/u/Music" },
        { id: "w4", appId: "settings", title: "Settings", pid: null, payload: "wifi" },
      ]),
    ).toEqual([
      { id: "w1", appId: "texts", title: "a.txt" },
      { id: "w2", appId: "x", title: "X", pid: 7 },
      { id: "w3", appId: "nautilus", title: "Music", path: "/home/u/Music" },
      { id: "w4", appId: "settings", title: "Settings" },
    ]);
  });
});

describe("app contract calls", () => {
  test("a call goes to the shell and its reply comes back to the caller", async () => {
    const { host, ran, signal } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    const calls = createShellCalls(channel.call) as { apps: { list(): Promise<unknown> } };
    const answer = calls.apps.list();
    await new Promise((r) => setTimeout(r, 5));
    const sent = parseRequestWords(ran.at(-1)!.slice(2))!.request;
    expect(sent).toMatchObject({ do: "call", path: "apps.list", args: [] });
    const callId = (sent as { callId: string }).callId;
    await signal({ to: "other", type: "reply", callId, ok: true, value: ["not mine"] });
    await signal({ to: "a-1", type: "reply", callId, ok: true, value: ["texts"] });
    expect(await answer).toEqual(["texts"]);
  });

  test("a refused or failing call rejects", async () => {
    const { host, ran, signal } = fakeHost();
    const channel = createModuleChannel(host, "a-1");
    const answer = channel.call("apps.launch", ["x"]);
    await new Promise((r) => setTimeout(r, 5));
    const callId = (parseRequestWords(ran.at(-1)!.slice(2))!.request as { callId: string }).callId;
    const failure = answer.then(
      () => null,
      (error: Error) => error.message,
    );
    await signal({ to: "a-1", type: "reply", callId, ok: false, error: "boom" });
    expect(await failure).toBe("boom");
  });

  test("the shell runs only what the contract names", async () => {
    const log: unknown[] = [];
    const api = {
      apps: { launch: (id: string) => void log.push(id), list: async () => ["a"] },
      secret: () => "no",
    };
    expect(await runShellCall(api, { callId: "1", path: "apps.list", args: [] })).toEqual({
      callId: "1",
      ok: true,
      value: ["a"],
    });
    await runShellCall(api, { callId: "2", path: "apps.launch", args: ["texts"] });
    expect(log).toEqual(["texts"]);
    const refused = await runShellCall(api, { callId: "3", path: "secret" as never, args: [] });
    expect(refused).toMatchObject({ ok: false });
    const missing = await runShellCall(api, { callId: "4", path: "notify", args: [] });
    expect(missing).toMatchObject({ ok: false });
    // A call comes only in the shape the contract names.
    const words = (request: unknown) => ["piloti-ipc-do", "a-1", encodeURIComponent(JSON.stringify(request))];
    expect(parseRequestWords(words({ do: "call", callId: "1", path: "secret" }))).toBeNull();
    expect(parseRequestWords(words({ do: "call", path: "apps.list" }))).toBeNull();
  });

  test("a call the shell never answers gives up", async () => {
    const sent: unknown[] = [];
    const client = createCallClient((c) => void sent.push(c), { timeoutMs: 10 });
    const failure = await client.call("notify", []).then(
      () => null,
      (error: Error) => error.message,
    );
    expect(failure).toContain("did not answer");
    expect(sent).toHaveLength(1);
  });
});

describe("app contract arguments", () => {
  const run = (path: string, args: unknown[]) =>
    runShellCall(
      { apps: { launch: (...a: unknown[]) => a, list: async (...a: unknown[]) => a }, openUrl: (...a: unknown[]) => a },
      { callId: "1", path: path as never, args },
    );

  test("only the named arguments of the right type go through", async () => {
    expect(await run("apps.launch", ["texts", { payload: "/a", evil: 1 }])).toEqual({
      callId: "1",
      ok: true,
      value: ["texts", { payload: "/a" }],
    });
    expect(await run("apps.launch", [])).toMatchObject({ ok: false });
    expect(await run("apps.launch", [{ toString: 1 }])).toMatchObject({ ok: false });
    expect(await run("apps.launch", ["texts", { payload: 5 }])).toMatchObject({ ok: false });
    expect(await run("apps.list", [{ deferIconDataLoad: true, applicationDirs: ["/x"] }])).toEqual({
      callId: "1",
      ok: true,
      value: [{ deferIconDataLoad: true }],
    });
    expect(await run("openUrl", ["javascript"])).toMatchObject({ ok: false });
    expect(await run("openUrl", ["https://example.org", { asApp: "yes" }])).toMatchObject({ ok: false });
    expect(await run("openUrl", ["https://example.org"])).toMatchObject({ ok: true });
  });
});
