import { beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Ok } from "@cprussin/option-result";
import { createModuleChannel, type ShellMessage, stateWords } from "@/core/apps/module-channel";
import { APP_MODULES, documentHash, initAppModules, SPARE_REQUEST } from "@/core/data/app-modules";
import { receiveModuleCommand } from "@/platform/shared/module-ipc";
import { claimSpare, expectSpare, hasSpare, leftSpares, withoutSpare } from "@/platform/shared/spare-module";

const origin = (id: string) => {
  const dir = APP_MODULES.find((m) => m.id === id)!.dir;
  return `domicile://app-${createHash("sha256").update(dir).digest("hex").slice(0, 32)}/`;
};
const page = (id: string, app = "files", hash = "") => ({ id, url: `${origin(app)}${hash}` });
const ids = (windows: readonly { id: string }[]) => windows.map((w) => w.id);

/** A shell whose messages to modules are kept. */
function fakePiloti() {
  const sent: string[] = [];
  const piloti = { processes: { launch: (argv: string[]) => void sent.push(argv.join(" ")), run: async (argv: string[]) => (sent.push(argv.join(" ")), Ok({ code: 0, stdout: "", stderr: "" })) } };
  return { piloti: piloti as never, sent };
}

const again = () => {};

beforeAll(initAppModules);

describe("a window started in advance", () => {
  test("is hidden until claimed, then told what to open once it listens", async () => {
    const { piloti, sent } = fakePiloti();
    const before = page("1");
    expect(ids(withoutSpare([before]))).toEqual(["1"]);
    expect(claimSpare(piloti, "files", "/usr", again)).toBe(false);

    expectSpare();
    expect(hasSpare()).toBe(true);
    // Another app's window is not it.
    expect(ids(withoutSpare([before, page("2", "texts")]))).toEqual(["1", "2"]);
    expect(ids(withoutSpare([before, page("3")]))).toEqual(["1"]);
    const waiting = page("3", "files", documentHash(SPARE_REQUEST, "s-3"));
    expect(ids(withoutSpare([before, waiting]))).toEqual(["1"]);
    expect(leftSpares([before, waiting])).toEqual([]);

    expect(claimSpare(piloti, "texts", "", again)).toBe(false);
    expect(claimSpare(piloti, "files", "/usr", again)).toBe(true);
    expect(hasSpare()).toBe(false);
    expect(ids(withoutSpare([before, waiting]))).toEqual(["1", "3"]);
    expect(sent).toEqual([]);

    receiveModuleCommand(stateWords("s-3", { waiting: true }));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("/usr");
    receiveModuleCommand(stateWords("s-3", { waiting: false, ready: true }));
    await new Promise((r) => setTimeout(r, 150));
    expect(sent).toHaveLength(1);
    // The next window of the app is the user's.
    expect(ids(withoutSpare([before, waiting, page("4")]))).toEqual(["1", "3", "4"]);
  });

  test("one that closed is not claimed", () => {
    expectSpare();
    withoutSpare([page("10")]);
    withoutSpare([]);
    expect(claimSpare(fakePiloti().piloti, "files", "", again)).toBe(false);
  });

  test("one whose page died is closed, and another opened", async () => {
    const closed: string[] = [];
    let opened = 0;
    const { piloti, sent } = fakePiloti();
    Object.assign(piloti, { browser: { close: (id: string) => closed.push(id) } });
    expectSpare();
    withoutSpare([page("30", "files", documentHash(SPARE_REQUEST, "s-30"))]);
    receiveModuleCommand(stateWords("s-30", { waiting: true }));
    expect(claimSpare(piloti, "files", "/etc", () => void opened++)).toBe(true);
    await new Promise((r) => setTimeout(r, 2300));
    expect(sent.length).toBeGreaterThan(1);
    expect([closed, opened]).toEqual([["30"], 1]);
  });

  test("one left by the shell before is hidden, and named to be closed", () => {
    const left = page("20", "files", documentHash(SPARE_REQUEST, "s-20"));
    expect(withoutSpare([left])).toEqual([]);
    expect(leftSpares([left])).toEqual(["20"]);
  });

  test("the module says it waits, and takes the shell's answer", async () => {
    const states: string[] = [];
    let controller!: ReadableStreamDefaultController<unknown>;
    const items = new ReadableStream({ start: (c) => void (controller = c) });
    const host = {
      processes: { run: async (argv: string[]) => (states.push(decodeURIComponent(argv.at(-1)!)), Ok({ code: 0, stdout: "", stderr: "" })) },
      dbus: { match: async () => Ok({ items }) },
    } as never;
    const given = createModuleChannel(host, "m-1").waitForOpen();
    await new Promise((r) => setTimeout(r, 5));
    expect(JSON.parse(states[0]!)).toEqual({ waiting: true });
    const message: ShellMessage = { to: "m-1", type: "open", path: "/etc" };
    controller.enqueue({ kind: 0, item: { body: [JSON.stringify(message)] } });
    expect(await given).toBe("/etc");
    await new Promise((r) => setTimeout(r, 5));
    expect(JSON.parse(states[1]!)).toEqual({ waiting: false });
  });
});
